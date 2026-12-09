import { expect, it } from "vitest";

import {
  companionView,
  emptyCompanion,
  type SourceSession,
} from "./trip-companion";
import {
  now,
  d,
  plan,
  meta,
  evidence,
  fixture,
  iso,
} from "../../../tests/fixtures/companion";
const view = (rows: SourceSession[], state = emptyCompanion(), discovery = d) =>
  companionView(rows, meta.orgId, plan, discovery, state, now);
it("gates age, safety, evidence, availability, FX, seasonality and destination before any neural score", () => {
  const base = fixture("walk");
  expect(view([base]).choices[0]).toMatchObject({
    sourceId: "thailand:tlc:walk",
    amount: 6000,
  });
  const denied: SourceSession[] = [
    { ...base, orgId: "other-team" },
    { ...base, experience: { ...base.experience, restrictions: {} } },
    { ...base, experience: { ...base.experience, status: "draft" } },
    {
      ...base,
      experience: {
        ...base.experience,
        restrictions: { minimumAge: 14, operatorGuidance: "Older group" },
      },
    },
    {
      ...base,
      product: { ...base.product, restrictions: { minimumHeightCm: 140 } },
    },
    {
      ...base,
      experience: {
        ...base.experience,
        evidence: [{ ...evidence, reviewAt: iso("2026-12-08") }],
      },
    },
    { ...base, reserved: 1 },
    { ...base, rate: { ...base.rate, currency: "THB" } },
    { ...base, rate: { ...base.rate, status: "closed" } },
    { ...base, rate: { ...base.rate, planning: { closedMonths: [12] } } },
    { ...base, experience: { ...base.experience, destinationSlug: "india" } },
  ];
  expect(
    companionView(denied, meta.orgId, plan, d, emptyCompanion(), now, {
      version: "test",
      scores: new Map([["offer|thailand", 100]]),
    }).choices,
  ).toEqual([]);
  expect(
    view([base], emptyCompanion(), { ...d, ages: undefined }).choices,
  ).toEqual([]);
});
it("preserves booked spending, supports independent activities, swaps, refunds and incomplete budgets", () => {
  const walk = fixture("walk"),
    garden = fixture("garden", 1000),
    state = emptyCompanion();
  expect(view([walk], state).remaining).toBe(35000);
  state.selected = [view([walk], state).choices[0]];
  const picked = view([walk, garden], state);
  expect(picked.remaining).toBe(29000);
  expect(picked.choices).toEqual([]);
  expect(picked.replacements[0].choice.amount).toBe(3000);
  state.expenses = [
    {
      id: "a",
      title: "Visa",
      category: "visa",
      status: "paid",
      amount: 444.44,
    },
  ];
  expect(view([], state).remaining).toBe(28555.56);
  expect(view([], state).needsReview).toEqual(["walk"]);
  state.expenses[0].status = "refunded";
  state.selected = [];
  expect(view([walk], state).remaining).toBe(35000);
  expect(
    view([walk], state, { ...d, insurance: undefined }).remaining,
  ).toBeNull();
  expect(
    view([walk], state, { ...d, scope: "experiences-only", total: 1000 })
      .choices,
  ).toEqual([]);
});
it("honours fixed bookings, meal breaks, mobility and local transfers", () => {
  const row = fixture("walk"),
    state = emptyCompanion();
  state.windows = [
    {
      id: "w",
      date: row.rate.date,
      start: "10:15",
      end: "11:00",
      title: "Hotel transfer",
      locality: "Bangkok",
    },
  ];
  expect(view([row], state).choices).toEqual([]);
  state.windows = [];
  state.settings.stepFree = true;
  expect(
    view([{ ...row, rate: { ...row.rate, planning: {} } }], state).choices,
  ).toEqual([]);
  expect(
    view(
      [
        {
          ...row,
          rate: {
            ...row.rate,
            localTime: "12:00",
            startsAt: "2026-12-26T05:00:00Z",
          },
        },
      ],
      state,
    ).choices,
  ).toEqual([]);
  state.settings.locality = "Phuket";
  expect(view([row], state).choices).toEqual([]);
});

it("builds multi-session value options across days without spending the reserve or duplicating an experience", () => {
  const a = fixture("garden", 4000),
    b = fixture("museum", 3000),
    expensive = fixture("over-budget", 15000);
  b.rate.date = "2026-12-27";
  b.rate.startsAt = "2026-12-27T02:00:00Z";
  const result = view([a, b, expensive]);
  expect(result.suggestedPlans[0]).toMatchObject({ amount: 21000 });
  expect(result.suggestedPlans[0].activities.map((c) => c.id)).toEqual([
    "garden",
    "museum",
  ]);
  expect(result.remaining).toBe(35000);
});

it("withholds sessions after conflicting party corrections and respects itinerary exclusions", () => {
  const row = fixture("garden");
  expect(
    companionView(
      [row],
      meta.orgId,
      plan,
      d,
      emptyCompanion(),
      now,
      undefined,
      true,
    ).notice,
  ).toMatch(/different travellers/);
  const excluded = { ...plan, brief: { ...plan.brief, avoid: ["Nature"] } };
  expect(
    companionView([row], meta.orgId, excluded, d, emptyCompanion(), now)
      .choices,
  ).toEqual([]);
});
