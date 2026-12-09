import { expect, it } from "vitest";
import {
  sessionRateSchema,
  familyPrice,
  compareHotelOffers,
  hotelComparisonOffer,
} from "./experience-commerce.js";
const now = Date.parse("2026-12-09T00:00:00Z"),
  session = sessionRateSchema.parse({
    experienceId: "walk",
    productId: "morning",
    date: "2026-12-25",
    localTime: "09:00",
    startsAt: "2026-12-25T02:00:00Z",
    timeZone: "Asia/Bangkok",
    capacity: 6,
    status: "supplier-confirmed",
    currency: "THB",
    scheduleSource: "test",
    priceSource: "test",
    verifiedAt: "2026-12-01T00:00:00Z",
    priceExpiresAt: "2026-12-24T00:00:00Z",
    availabilityExpiresAt: "2026-12-22T00:00:00Z",
    adult: { net: 80, retail: 100 },
    children: [
      { min: 0, max: 11, net: 20, retail: 30 },
      { min: 12, max: 17, net: 40, retail: 50 },
    ],
    mandatoryPerPerson: { net: 1, retail: 2 },
    mandatoryPerGroup: { net: 2, retail: 3 },
    fx: {
      to: "INR",
      rate: 2,
      source: "test FX",
      asOf: "2026-12-08T00:00:00Z",
      expiresAt: "2026-12-10T00:00:00Z",
    },
  });
const party = { adults: 2, ages: [10, 12] };
it("prices all travellers and compulsory charges using independently fresh FX", () => {
  expect(familyPrice(session, party, "INR", 0, now)).toMatchObject({
    costPrice: 452,
    sellPrice: 582,
  });
  expect(() =>
    familyPrice(session, party, "INR", 0, Date.parse(session.fx!.expiresAt)),
  ).toThrow(/conversion/);
  expect(() =>
    familyPrice(
      { ...session, priceExpiresAt: new Date(now).toISOString() },
      party,
      "INR",
      0,
      now,
    ),
  ).toThrow(/expired/);
  expect(() =>
    familyPrice({ ...session, status: "closed" }, party, "THB", 0, now),
  ).toThrow(/unavailable/);
  expect(() => familyPrice(session, party, "THB", 3, now)).toThrow(
    /unavailable/,
  );
  expect(
    familyPrice(
      { ...session, group: { maxPeople: 4, net: 90, retail: 100 } },
      party,
      "THB",
      0,
      now,
    ).sellPrice,
  ).toBe(111);
  expect(
    sessionRateSchema.safeParse({ ...session, timeZone: "UTC" }).success,
  ).toBe(false);
});
it("requires like-for-like current hotel totals for the same party", () => {
  const hotel = hotelComparisonOffer.parse({
    propertyId: "fixture",
    checkIn: "2026-12-25",
    checkOut: "2027-01-01",
    rooms: 1,
    occupancy: [party],
    roomType: "family",
    mealPlan: "breakfast",
    cancellation: "until Dec 15",
    refundable: true,
    paymentTerms: "at property",
    allTaxesAndSupplementsIncluded: true,
    currency: "INR",
    total: 55000,
    source: "synthetic",
    verifiedAt: session.verifiedAt,
    expiresAt: session.priceExpiresAt,
  });
  expect(
    compareHotelOffers(hotel, { ...hotel, total: 50000 }, now).difference,
  ).toBe(5000);
  expect(
    compareHotelOffers(hotel, { ...hotel, mealPlan: "room only" }, now)
      .difference,
  ).toBeNull();
});
