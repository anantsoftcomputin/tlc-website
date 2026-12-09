import "server-only";
import { eligiblePlanningModel } from "@/lib/ai/planning-neural";
import { createHash } from "node:crypto";
import {
  Timestamp,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";
import {
  currentPatternOffer,
  experienceKey,
  offerFeatures,
  type CompanionCommand,
  type CompanionState,
  type CompanionView,
  type HolidayDiscovery,
  type JourneyPlan,
} from "@tlc/shared";
import { getAdminFirestore } from "@/lib/firebase/admin";
import { personalClientContext } from "@/lib/personalization/client-context";
import {
  companionView,
  emptyCompanion,
  rulesOnly,
  type SourceSession,
} from "@/lib/travel/trip-companion";
import { JourneyInputError } from "@/lib/travel/journey-dates";
import { JourneyAccessError, JourneyConflict } from "./journey-repository";

export async function activeScores(db: Firestore, org: string, id: string) {
  const result = rulesOnly();
  try {
    const [models, rows, customer] = await Promise.all([
      db
        .collection("models")
        .where("orgId", "==", org)
        .where("status", "==", "active")
        .limit(1)
        .get(),
      db
        .collection("propensity")
        .where("orgId", "==", org)
        .where("customerId", "==", id)
        .limit(100)
        .get(),
      db.collection("customers").doc(id).get(),
    ]);
    const model = models.docs[0]?.data(),
      data = customer.data();
    if (
      data?.orgId !== org ||
      !data.communicationPreferences?.personalization ||
      !eligiblePlanningModel(model, org)
    )
      return result;
    const version = String(model?.version || models.docs[0].id),
      now = Date.now(),
      fresh = Math.max(
        now - 86400000,
        ...[
          data.featureStore?.generatedAt,
          data.lastFeedbackAt,
          data.communicationPreferencesConfirmedAt,
        ].map((v) => Date.parse(v) || 0),
      );
    const valid = rows.docs
      .map((doc) => doc.data())
      .filter(
        (s) =>
          s.modelVersion === version &&
          Number.isFinite(s.score) &&
          s.score >= 0 &&
          s.score <= 100 &&
          Date.parse(s.computedAt) >= fresh &&
          Date.parse(s.computedAt) <= now &&
          typeof s.offerId === "string" &&
          /^[\w-]{1,96}$/.test(s.offerId),
      );
    if (!valid.length) return result;
    const offers = await db.getAll(
      ...valid.map((s) => db.collection("offers").doc(s.offerId)),
    );
    for (const [i, snapshot] of offers.entries()) {
      const offer = snapshot.data(),
        s = valid[i];
      if (
        offer?.orgId === org &&
        offer.type === "experience" &&
        currentPatternOffer(
          offer as Parameters<typeof currentPatternOffer>[0],
        ) &&
        Date.parse(s.computedAt) >= (Date.parse(offer.updatedAt) || 0)
      ) {
        for (const slug of offer.destinations)
          result.scores.set(
            s.offerId + "|" + String(slug).toLowerCase(),
            s.score,
          );
      }
    }
    result.version = version;
  } catch {
    return rulesOnly();
  }
  return result;
}
function upsert<T extends { id: string }>(items: T[], item: T, max: number) {
  if (items.length >= max && !items.some((x) => x.id === item.id))
    throw new JourneyInputError("Trip limit reached.");
  return [...items.filter((x) => x.id !== item.id), item];
}
export function changeCompanion(
  view: CompanionView,
  c: CompanionCommand,
  d: HolidayDiscovery,
) {
  const s = view.state;
  if (c.op === "view") return;
  if (c.op === "check") s.checks = { ...s.checks, [c.key]: c.complete };
  else if (c.op === "add") {
    const choice = c.replace
      ? view.replacements.find(
          (r) => r.remove === c.replace && r.choice.id === c.id,
        )?.choice
      : view.choices.find((x) => x.id === c.id);
    if (!choice || choice.revision !== c.revision || choice.amount !== c.amount)
      throw new JourneyConflict(
        "This session, price or trip has changed. Refresh the available choices.",
      );
    s.selected = upsert(
      s.selected.filter((x) => x.id !== c.replace),
      choice,
      60,
    );
  } else if (c.op === "addPlan") {
    const offer = view.suggestedPlans.find((x) => x.signature === c.signature);
    if (!offer)
      throw new JourneyConflict(
        "The suggested schedule changed. Review the current options.",
      );
    s.selected.push(...offer.activities);
  } else if (c.op === "remove")
    s.selected = s.selected.filter((x) => x.id !== c.id);
  else if (c.op === "dismiss") {
    if (!view.choices.some((x) => x.id === c.id))
      throw new JourneyInputError("Unknown choice.");
    s.dismissed = [...new Set([...s.dismissed, c.id])].slice(-100);
  } else if (c.op === "resetDismissed") s.dismissed = [];
  else if (c.op === "expense") s.expenses = upsert(s.expenses, c.expense, 80);
  else if (c.op === "settings") s.settings = c.settings;
  else if (c.op === "removeWindow")
    s.windows = s.windows.filter((x) => x.id !== c.id);
  else if (c.op === "window") {
    if (
      !d.departure ||
      !d.returnDate ||
      c.window.date < d.departure ||
      c.window.date > d.returnDate
    )
      throw new JourneyInputError("Choose a date within the trip.");
    s.windows = upsert(s.windows, c.window, 60);
  }
  s.revision++;
}

export async function sourceRows(
  tx: Transaction,
  db: Firestore,
  org: string,
  plan: JourneyPlan,
  d: HolidayDiscovery,
  selected: CompanionState["selected"],
  focusDate?: string,
) {
  if (!plan.brief.startDate || !d.departure || !d.returnDate)
    return { rows: [], limited: false };
  const root = db.collection("orgs").doc(org),
    sessions = root.collection("experienceSessions");
  const end = new Date(
    Date.parse(plan.brief.startDate) + plan.brief.nights * 86400000,
  )
    .toISOString()
    .slice(0, 10);
  const page = await tx.get(
    sessions
      .where("rate.date", ">=", focusDate ?? plan.brief.startDate)
      .where("rate.date", "<=", focusDate ?? end)
      .orderBy("rate.date")
      .limit(201),
  );
  const docs = page.docs.slice(0, 200);
  const extra = selected.filter((s) => !docs.some((doc) => doc.id === s.id));
  const snapshots = [
    ...docs,
    ...(extra.length
      ? await tx.getAll(...extra.map((s) => sessions.doc(s.id)))
      : []),
  ];
  const refs = new Map<string, FirebaseFirestore.DocumentReference>();
  const raw = snapshots.flatMap((doc) => {
    const value = doc.data(),
      r = value?.rate;
    if (
      value?.orgId !== org ||
      !experienceKey.safeParse(r?.experienceId).success ||
      !experienceKey.safeParse(r?.productId).success ||
      !Number.isInteger(value.revision) ||
      !Number.isInteger(value.reserved) ||
      value.reserved < 0
    )
      return [];
    const parent = root.collection("travelExperiences").doc(r.experienceId),
      product = parent.collection("experienceProducts").doc(r.productId);
    refs.set(parent.path, parent);
    refs.set(product.path, product);
    return [
      {
        id: doc.id,
        orgId: org,
        rate: r,
        reserved: value.reserved,
        revision: value.revision,
        parent: parent.path,
        product: product.path,
      },
    ];
  });
  const records = refs.size ? await tx.getAll(...refs.values()) : [];
  const data = new Map(records.map((s) => [s.ref.path, s.data()]));
  const ids = [...new Set<string>(raw.map((v) => v.rate.experienceId))],
    blocked = new Set<string>();
  // A newer restriction under review takes precedence over previously published guidance.
  for (let offset = 0; offset < ids.length; offset += 30) {
    const group = ids.slice(offset, offset + 30);
    const reviews = await tx.get(
      root
        .collection("experienceReviewQueue")
        .where("experienceId", "in", group)
        .where("status", "==", "pending")
        .where("conflicts", "array-contains", "restrictions")
        .limit(101),
    );
    const uncertain =
      reviews.size === 101
        ? group
        : reviews.docs.map((r) => String(r.get("experienceId")));
    for (const id of uncertain) blocked.add(id);
  }
  const rows: SourceSession[] = raw
    .filter((v) => !blocked.has(v.rate.experienceId))
    .map((v) => ({
      ...v,
      experience: data.get(v.parent),
      product: data.get(v.product),
    }));
  return { rows, limited: page.size > 200 };
}
export async function runCompanion(input: {
  org: string;
  sessionId: string;
  planId: string;
  revision: number;
  requestId: string;
  companionRevision: number;
  command: CompanionCommand;
  offset?: number;
}) {
  const db = getAdminFirestore(),
    { org, command } = input,
    personal = await personalClientContext().catch(() => null);
  const scores = personal
    ? await activeScores(db, org, personal.customerId)
    : rulesOnly();
  const planRef = db.collection("journeyPlans").doc(input.planId),
    stateRef = planRef.collection("privateTripCompanions").doc("current");
  return db.runTransaction(async (tx) => {
    const [trip, stored] = await tx.getAll(planRef, stateRef),
      owner = trip.data(),
      data = stored.data();
    if (
      owner?.orgId !== org ||
      owner.sessionId !== input.sessionId ||
      Date.parse(owner.expiresAt) <= Date.now()
    )
      throw new JourneyAccessError("Trip unavailable.");
    if (owner.revision !== input.revision)
      throw new JourneyConflict(
        "Reload the itinerary to use its latest revision.",
      );
    const replay = data?.lastRequestId === input.requestId,
      state: CompanionState = data?.state ?? emptyCompanion();
    if (
      command.op !== "view" &&
      !replay &&
      state.revision !== input.companionRevision
    )
      throw new JourneyConflict(
        "The trip ledger changed. Refresh before saving.",
      );
    const discovery: HolidayDiscovery = owner.holidayDiscovery ?? {},
      plan: JourneyPlan = owner.plan;
    const { rows, limited } = await sourceRows(
      tx,
      db,
      org,
      plan,
      discovery,
      state.selected,
      command.op === "settings"
        ? command.settings.focusDate
        : state.settings.focusDate,
    );
    const customer = personal
      ? (
          await tx.get(db.collection("customers").doc(personal.customerId))
        ).data()
      : undefined;
    const consent =
      customer?.orgId === org &&
      customer.communicationPreferences?.personalization === true;
    const makeView = () =>
      companionView(
        rows,
        org,
        plan,
        discovery,
        state,
        Date.now(),
        consent ? scores : rulesOnly(),
        owner.provenance?.confirmedFields?.includes("rooms") === true,
      );
    const previousSelected = state.selected.map((x) => x.id);
    let view = makeView();
    if (command.op !== "view" && !replay) {
      changeCompanion(view, command, discovery);
      view = makeView();
    }
    const offset = input.offset ?? 0,
      total = view.choices.length;
    view.choices = view.choices.slice(offset, offset + 8);
    if (limited)
      view.notice +=
        " Showing a limited inventory window. Focus on a local date to narrow the search.";
    if (
      consent &&
      customer.modelTrainingAllowed === true &&
      personal &&
      !replay
    ) {
      const refFor = (id: string) =>
        db.collection("planningExposures").doc(
          createHash("sha256")
            .update(
              JSON.stringify([org, personal.customerId, input.planId, id]),
            )
            .digest("hex"),
        );
      const shown = [
        ...new Map(
          [
            ...view.choices,
            ...view.replacements.map((x) => x.choice),
            ...view.suggestedPlans.flatMap((x) => x.activities),
          ].map((c) => [c.id, c]),
        ).values(),
      ];
      const after = state.selected.map((x) => x.id);
      const interactions = [
        ...after
          .filter((id) => !previousSelected.includes(id))
          .map((id) => ({ id, kind: "add" })),
        ...previousSelected
          .filter((id) => !after.includes(id))
          .map((id) => ({ id, kind: "remove" })),
        ...(command.op === "dismiss"
          ? [{ id: command.id, kind: "dismiss" }]
          : []),
      ];
      const refs = [
        ...new Set([
          ...shown.map((x) => x.id),
          ...interactions.map((x) => x.id),
        ]),
      ];
      const previous = refs.length ? await tx.getAll(...refs.map(refFor)) : [];
      const docs = new Map(refs.map((id, i) => [id, previous[i]]));
      for (const c of shown) {
        if (docs.get(c.id)?.exists) continue;
        tx.create(refFor(c.id), {
          orgId: org,
          customerId: personal.customerId,
          sessionId: input.sessionId,
          exposureKind: "trip-experience",
          experienceId: c.sourceId,
          modelVersion: c.modelRanked ? scores.version : "rules-v1",
          destinationSlug: c.destination,
          offerFeatures: offerFeatures({
            destinations: [c.destination],
            priceBand: "",
            type: "experience",
            durationDays: c.duration / 1440,
          }),
          createdAt: new Date().toISOString(),
          deleteAfter: Timestamp.fromDate(new Date(owner.expiresAt)),
        });
      }
      for (const { id, kind } of interactions) {
        if (docs.get(id)?.exists)
          tx.set(refFor(id).collection("events").doc(input.requestId), {
            kind,
            createdAt: new Date().toISOString(),
            deleteAfter: Timestamp.fromDate(new Date(owner.expiresAt)),
          });
      }
    }
    if (command.op !== "view" && !replay)
      tx.set(stateRef, {
        state,
        lastRequestId: input.requestId,
        deleteAfter: Timestamp.fromDate(new Date(owner.expiresAt)),
      });
    return { ...view, total };
  });
}
