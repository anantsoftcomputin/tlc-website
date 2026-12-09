import { expect, it } from "vitest";
import { holidayBalance } from "@tlc/shared";
import {
  discoveryUpdate,
  discoveryReply,
  discoveryTripContext,
} from "./holiday-discovery";
it("carries the Christmas family budget across answers and corrections", () => {
  let state = discoveryUpdate(
    undefined,
    "Family trip to Thailand, 25 December 2026 to 1 January 2027, two adults and two children aged 10 and 12.",
    { destinationSlugs: ["thailand"] },
  )!;
  expect(state).toMatchObject({
    ages: [10, 12],
    departure: "2026-12-25",
    returnDate: "2027-01-01",
  });
  expect(discoveryReply(state)).toContain("booked your flights");
  state = discoveryUpdate(
    state,
    "Yes, both. I've spent ₹1,25,000, and my total budget is ₹2 lakh.",
    {},
  )!;
  expect(holidayBalance(state)).toEqual({
    paid: 125000,
    afterBookings: 75000,
    available: null,
  });
  state = discoveryUpdate(
    state,
    "₹15,000 for meals, ₹10,000 for local transport, ₹5,000 for insurance and ₹10,000 for reserve. Nature and beaches, avoid crowds, balanced pace.",
    {},
  )!;
  expect(holidayBalance(state).available).toBe(35000);
  expect(discoveryReply(state)).toContain("Christmas and New Year");
  expect(discoveryTripContext(state, {})).toMatchObject({
    rooms: [{ adults: 2, childrenAges: [10, 12] }],
    budget: 200000,
    includeFlights: false,
    nights: 7,
  });
  const split = discoveryUpdate(
    state,
    "Flights cost ₹70,000 and hotels cost ₹55,000.",
    {},
  )!;
  expect(holidayBalance(split).paid).toBe(125000);
  expect(split.combinedPaid).toBeUndefined();
  const corrected = discoveryUpdate(split, "Reserve is ₹15,000", {})!;
  expect(holidayBalance(corrected).available).toBe(30000);
  expect(discoveryUpdate(corrected, "start a new trip", {})).toEqual({});
});
it("keeps unknowns, skips, experience-only budgets and foreign currencies distinct", () => {
  expect(discoveryUpdate(undefined, "Show me Bali hotels", {})).toBeNull();
  const d = discoveryUpdate(undefined, "My total budget is USD 2000", {})!;
  expect(d.total).toBeUndefined();
  expect(
    holidayBalance({ total: 500, scope: "experiences-only", flightPaid: 200 })
      .available,
  ).toBe(500);
  expect(
    discoveryUpdate(
      {
        destination: "India",
        total: 500,
        scope: "whole-trip",
        flight: "unbooked",
        hotel: "unbooked",
        flightPlanned: 0,
        hotelPlanned: 0,
      },
      "skip",
      {},
    )?.skipped,
  ).toEqual(["allocations"]);
});

it("starts a solo intake and keeps hypothetical prices out of reported spending", () => {
  const d = discoveryUpdate(
    undefined,
    "A solo trip to Thailand for 5 nights.",
    { destinationSlugs: ["thailand"] },
  )!;
  expect(d).toMatchObject({ adults: 1, childCount: 0 });
  expect(discoveryUpdate(d, "I haven't booked my flights", {})?.flight).toBe(
    "unbooked",
  );
  expect(discoveryUpdate(d, "What if flights cost ₹90,000?", {})).toEqual(d);
  expect(discoveryUpdate(d, "Only experiences", {})?.scope).toBe(
    "experiences-only",
  );
});
