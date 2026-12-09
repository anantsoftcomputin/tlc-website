import {
  experienceRecordSchema,
  experienceProductSchema,
  sessionRateSchema,
  familyEligibility,
  familyPrice,
  publicExperience,
  publicationIssue,
  companionSettings,
  type ActivityChoice,
  type CompanionState,
  type CompanionView,
  type HolidayDiscovery,
  type JourneyPlan,
} from "@tlc/shared";
import { buildPersonalBudgets } from "@tlc/integrations";
import { experienceCatalogue } from "./journey-planner";

export const emptyCompanion = (): CompanionState => ({
  revision: 0,
  selected: [],
  expenses: [],
  windows: [],
  dismissed: [],
  settings: companionSettings.parse({}),
});
export type SourceSession = {
  id: string;
  orgId: string;
  revision: number;
  reserved: number;
  rate: unknown;
  experience: unknown;
  product: unknown;
};
export type ActivityScores = { scores: Map<string, number>; version: string };
export const rulesOnly = (): ActivityScores => ({
  scores: new Map(),
  version: "rules-v1",
});
const dayMs = 86400000;
const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const normal = (s: string) => s.trim().toLowerCase();
const overlaps = (a: number, b: number, c: number, d: number) => a < d && c < b;

export function assessSession(
  row: SourceSession,
  org: string,
  plan: JourneyPlan,
  d: HolidayDiscovery,
  state: CompanionState,
  now: number,
  neural: ActivityScores,
): ActivityChoice | null {
  const e = experienceRecordSchema.safeParse(row.experience),
    p = experienceProductSchema.safeParse(row.product),
    r = sessionRateSchema.safeParse(row.rate);
  if (
    !e.success ||
    !p.success ||
    !r.success ||
    row.orgId !== org ||
    e.data.orgId !== org ||
    p.data.orgId !== org ||
    r.data.experienceId !== e.data.id ||
    r.data.productId !== p.data.id
  )
    return null;
  const exp = publicExperience(e.data, now),
    rate = r.data;
  if (
    !exp ||
    !exp.durationMinutes ||
    p.data.status !== "published" ||
    publicationIssue(p.data, now)
  )
    return null;
  if (
    !d.adults ||
    d.childCount === undefined ||
    (d.ages?.length ?? 0) !== d.childCount ||
    !d.departure ||
    !d.returnDate ||
    !plan.brief.startDate ||
    d.departure !== plan.brief.startDate ||
    rate.date < d.departure ||
    rate.date > d.returnDate
  )
    return null;
  const index =
    (Date.parse(rate.date) - Date.parse(plan.brief.startDate)) / dayMs;
  if (
    plan.days[index]?.destinationSlug !== exp.destinationSlug ||
    plan.days[index].activities.some(
      (a) =>
        a.kind === "transfer" &&
        index > 0 &&
        plan.days[index - 1]?.destinationSlug !== exp.destinationSlug,
    )
  )
    return null;
  const terms = rate.planning,
    tags = [exp.name, exp.category, ...exp.interests].map(normal);
  if (
    terms?.closesAtLocal &&
    minutes(rate.localTime) + exp.durationMinutes > minutes(terms.closesAtLocal)
  )
    return null;
  if (
    [...state.settings.exclusions, ...plan.brief.avoid].some((x) =>
      tags.some((t) => t.includes(normal(x))),
    ) ||
    ((state.settings.stepFree ||
      plan.brief.avoid.some((x) => /stairs|steps/i.test(x))) &&
      terms?.stepFree !== true) ||
    (plan.brief.avoid.some((x) => /crowds?/i.test(x)) &&
      terms?.crowd === "busy") ||
    terms?.closedMonths?.includes(Number(rate.date.slice(5, 7)))
  )
    return null;
  if (
    state.settings.locality &&
    normal(state.settings.locality) !== normal(exp.locality)
  )
    return null;
  for (const rec of [e.data, p.data]) {
    if (rec === p.data && !Object.keys(rec.restrictions).length) continue;
    const evidence = rec.evidence.some(
      (v) =>
        v.fields.includes("restrictions") &&
        Date.parse(v.verifiedAt) <= now &&
        now < Date.parse(v.reviewAt),
    );
    if (
      familyEligibility(rec.restrictions, d.ages ?? [], d.adults, evidence)
        .status !== "meets-known-requirements" ||
      rec.restrictions.maximumAge !== undefined ||
      (rec.restrictions.minimumAge ?? 0) > 18
    )
      return null;
  }
  let amount: number;
  try {
    amount = familyPrice(
      rate,
      { adults: d.adults, ages: d.ages ?? [] },
      "INR",
      row.reserved,
      now,
    ).sellPrice;
  } catch {
    return null;
  }
  const match = d.interests?.filter((x) => tags.includes(normal(x))) ?? [];
  const reasons = ["Current session and admission evidence for your party."];
  if (terms?.bookBy)
    reasons.push(
      "Supplier booking deadline: " +
        new Date(terms.bookBy).toLocaleString("en-GB", {
          timeZone: rate.timeZone,
        }) +
        " " +
        rate.timeZone +
        ".",
    );
  if (rate.date.slice(5) >= "12-24" || rate.date.slice(5) <= "01-01")
    reasons.push("Dated holiday-period rate.");
  if (d.preferQuiet && !terms?.crowd)
    reasons.push("Crowd levels have not been verified.");
  if (exp.visitorGuidance) reasons.push(exp.visitorGuidance);
  if (terms?.crowd === "busy") reasons.push("Operator expects a busy session.");
  if (match.length) reasons.push("Matches " + match.join(", ") + ".");
  if (exp.environment === "indoor") reasons.push("Indoor option.");
  if (terms?.crowd === "quiet")
    reasons.push("Operator reports a quieter session.");
  if (state.settings.locality) reasons.push("In your chosen locality.");
  const budget = buildPersonalBudgets({
    scope: "experiences",
    discovery: d,
    expenses: state.expenses,
    selected: state.selected,
  }).remaining;
  const fraction = budget && budget > 0 ? Math.min(1, amount / budget) : 0;
  const priceFit =
    state.settings.value === "premium"
      ? fraction
      : state.settings.value === "best"
        ? 1 - fraction
        : 1 - Math.abs(0.45 - fraction);
  const model = terms?.linkedOfferId
    ? neural.scores.get(terms.linkedOfferId + "|" + exp.destinationSlug)
    : undefined;
  const score =
    30 * Math.min(1, match.length) +
    20 * priceFit +
    15 +
    (state.settings.locality ? 15 : exp.durationMinutes <= 180 ? 10 : 5) +
    (d.preferQuiet
      ? terms?.crowd === "quiet"
        ? 10
        : terms?.crowd === "busy"
          ? 0
          : 3
      : 5) +
    10 +
    (model ?? 0) * 0.05;
  const item = experienceCatalogue([], [exp])[0];
  const expiry = Math.min(
    Date.parse(rate.startsAt),
    Date.parse(rate.priceExpiresAt),
    Date.parse(rate.availabilityExpiresAt),
    rate.currency !== "INR" && rate.fx
      ? Date.parse(rate.fx.expiresAt)
      : Infinity,
    ...[...e.data.evidence, ...p.data.evidence]
      .filter((v) => Date.parse(v.reviewAt) > now)
      .map((v) => Date.parse(v.reviewAt)),
  );
  return {
    id: row.id,
    sourceId: item.id,
    revision: row.revision,
    title: item.title,
    description: item.description,
    destination: item.destinationSlug,
    locality: exp.locality,
    date: rate.date,
    time: rate.localTime,
    zone: rate.timeZone,
    duration: exp.durationMinutes,
    pickup: terms?.pickupMinutes ?? 0,
    ...(exp.environment ? { environment: exp.environment } : {}),
    amount,
    expiresAt: new Date(expiry).toISOString(),
    reasons,
    ...(model !== undefined ? { modelRanked: true } : {}),
    score,
  };
}
export function scheduleIssue(
  c: ActivityChoice,
  selected: ActivityChoice[],
  state: CompanionState,
  d: HolidayDiscovery,
  plan: JourneyPlan,
) {
  if (selected.some((s) => s.sourceId === c.sourceId))
    return "Already in your itinerary.";
  const sameDay = selected.filter((s) => s.date === c.date);
  const max = Math.min(
    state.settings.dailyLimit,
    plan.brief.pace === "relaxed" ? 2 : plan.brief.pace === "active" ? 5 : 3,
  );
  if (sameDay.length >= max) return "Daily activity limit reached.";
  const start = minutes(c.time) - c.pickup,
    end = minutes(c.time) + c.duration;
  if (
    start < 0 ||
    end > 1440 ||
    overlaps(start, end, 12 * 60 + 30, 13 * 60 + 30)
  )
    return "Keep the lunch break and the session on its local day.";
  if (
    (c.date === d.departure && start < 14 * 60) ||
    (c.date === d.returnDate && end > 10 * 60)
  )
    return "Allow time for arrival or departure.";
  if (
    d.flight === "booked" &&
    (c.date === d.departure || c.date === d.returnDate) &&
    !state.windows.some((w) => w.date === c.date && w.kind === "flight")
  )
    return "Protect your actual flight and airport transfer times first.";
  const gap = d.restBreaks || d.childCount ? 60 : 30;
  const conflict = (station: string, from: number, to: number) =>
    (station && normal(station) !== normal(c.locality)) ||
    overlaps(start - gap, end + gap, from, to);
  if (
    sameDay.some(
      (s) =>
        s.zone !== c.zone ||
        conflict(
          s.locality,
          minutes(s.time) - s.pickup,
          minutes(s.time) + s.duration,
        ),
    )
  )
    return "Allow enough time for travel and rest between sessions.";
  if (
    state.windows.some(
      (w) =>
        w.date === c.date &&
        conflict(w.locality, minutes(w.start), minutes(w.end)),
    )
  )
    return "Conflicts with a protected time or locality.";
  return null;
}
// Bounded search keeps several feasible partial schedules so that a costly first
// session cannot crowd out a better combination later in the week.
function valuePlans(
  choices: ActivityChoice[],
  remaining: number | null,
  state: CompanionState,
  d: HolidayDiscovery,
  plan: JourneyPlan,
): CompanionView["suggestedPlans"] {
  if (remaining === null || choices.length < 2 || state.selected.length >= 59)
    return [];
  const limit = Math.round(remaining * 100),
    result: CompanionView["suggestedPlans"] = [];
  const pool = [
    ...new Map(
      [
        ...choices.slice(0, 24),
        ...[...choices].sort((a, b) => a.amount - b.amount).slice(0, 16),
      ].map((c) => [c.id, c]),
    ).values(),
  ];
  for (const value of ["best", "balanced", "premium"] as const) {
    let beam = [{ items: [] as ActivityChoice[], cents: 0, quality: 0 }];
    const utility = (x: (typeof beam)[number]) =>
      x.quality +
      (limit ? x.cents / limit : 0) *
        { best: -85, balanced: -25, premium: 35 }[value];
    for (const c of pool) {
      const next = beam.flatMap((x) => {
        const cents = x.cents + Math.round(c.amount * 100);
        if (
          cents > limit ||
          x.items.length >= Math.min(5, 60 - state.selected.length) ||
          scheduleIssue(c, [...state.selected, ...x.items], state, d, plan)
        )
          return [];
        const differentDay = !x.items.some((i) => i.date === c.date);
        return [
          {
            items: [...x.items, c],
            cents,
            quality: x.quality + c.score + (differentDay ? 12 : 0),
          },
        ];
      });
      beam = [...beam, ...next]
        .sort((a, b) => utility(b) - utility(a) || a.cents - b.cents)
        .slice(0, 24);
    }
    const best = beam.find((x) => x.items.length > 1);
    if (!best) continue;
    const items = best.items.sort((a, b) =>
      (a.date + a.time + a.id).localeCompare(b.date + b.time + b.id),
    );
    const signature = items
      .map((c) => [c.id, c.revision, Math.round(c.amount * 100)].join(":"))
      .join("|");
    if (!result.some((r) => r.signature === signature))
      result.push({
        signature,
        label: {
          best: "Best value",
          balanced: "Balanced value",
          premium: "Premium within budget",
        }[value],
        amount: best.cents / 100,
        activities: items,
      });
  }
  return result;
}
export function companionView(
  rows: SourceSession[],
  org: string,
  plan: JourneyPlan,
  d: HolidayDiscovery,
  state: CompanionState,
  now = Date.now(),
  neural = rulesOnly(),
  confirmedParty = false,
): CompanionView {
  const budget = buildPersonalBudgets({
    scope: "experiences",
    discovery: d,
    expenses: state.expenses,
    selected: state.selected,
  });
  const roomAges = plan.brief.rooms
    .flatMap((r) => r.childrenAges)
    .sort((a, b) => a - b);
  const mismatch =
    confirmedParty &&
    (plan.brief.rooms.reduce((n, r) => n + r.adults, 0) !== d.adults ||
      roomAges.join(",") !==
        [...(d.ages ?? [])].sort((a, b) => a - b).join(","));
  const eligible = (mismatch ? [] : rows)
    .map((r) => assessSession(r, org, plan, d, state, now, neural))
    .filter((x): x is ActivityChoice => !!x)
    .sort(
      (a, b) =>
        b.score - a.score || a.amount - b.amount || a.id.localeCompare(b.id),
    );
  const needsReview = state.selected
    .filter(
      (s) =>
        !eligible.some(
          (c) =>
            c.id === s.id &&
            c.revision === s.revision &&
            c.amount === s.amount &&
            c.duration === s.duration &&
            c.locality === s.locality &&
            !scheduleIssue(
              c,
              state.selected.filter((other) => other.id !== s.id),
              state,
              d,
              plan,
            ),
        ),
    )
    .map((s) => s.id);
  const options = eligible.filter(
    (c) =>
      (!state.settings.focusDate || c.date === state.settings.focusDate) &&
      !state.dismissed.includes(c.id) &&
      !state.selected.some((s) => s.id === c.id),
  );
  const choices = options.filter(
    (c) =>
      budget.remaining !== null &&
      c.amount <= budget.remaining &&
      !scheduleIssue(c, state.selected, state, d, plan),
  );
  const replacements = state.selected.flatMap((old) => {
    const choice = options
      .filter(
        (c) =>
          (c.amount < old.amount ||
            needsReview.includes(old.id) ||
            (old.environment === "outdoor" &&
              c.environment === "indoor" &&
              c.date === old.date)) &&
          budget.remaining !== null &&
          c.amount <= budget.remaining + old.amount &&
          !scheduleIssue(
            c,
            state.selected.filter((x) => x.id !== old.id),
            state,
            d,
            plan,
          ),
      )
      .sort((a, b) => a.amount - b.amount)[0];
    return choice ? [{ remove: old.id, choice }] : [];
  });
  const lowest = options.length
    ? Math.min(...options.map((c) => c.amount))
    : null;
  const notice = mismatch
    ? "The itinerary and holiday summary list different travellers. Confirm the party and ages before selecting sessions."
    : budget.remaining === null
      ? "Confirm your holiday budget and allowances with Tara."
      : !d.departure ||
          !d.returnDate ||
          !d.adults ||
          d.childCount === undefined ||
          (d.ages?.length ?? 0) !== d.childCount
        ? "Confirm travel dates, adults and child ages with Tara."
        : choices.length
          ? ""
          : lowest !== null && lowest > budget.remaining
            ? "The lowest eligible price exceeds the remaining allowance by ₹" +
              (lowest - budget.remaining).toLocaleString("en-IN") +
              "."
            : "No verified sessions fit these dates, preferences and protected times.";
  return {
    state,
    ...budget,
    choices,
    suggestedPlans: valuePlans(choices, budget.remaining, state, d, plan),
    replacements,
    needsReview,
    notice,
    method:
      choices.some((c) => c.modelRanked) ||
      replacements.some((r) => r.choice.modelRanked)
        ? "hybrid"
        : "rules",
  };
}
