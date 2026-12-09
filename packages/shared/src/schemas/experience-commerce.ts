import { z } from "zod";
import { currencySchema, isoDateTimeSchema } from "./base.js";
import { experienceKey } from "./experience.js";
const money = z.number().finite().nonnegative().max(10000000);
const band = z
  .object({
    min: z.number().int().min(0).max(17),
    max: z.number().int().min(0).max(17),
    net: money,
    retail: money,
  })
  .refine((b) => b.min <= b.max);
const pair = z.object({ net: money, retail: money });
export const sessionRateSchema = z
  .strictObject({
    experienceId: experienceKey,
    productId: experienceKey,
    date: z.iso.date(),
    localTime: z.iso.time({ precision: -1 }),
    timeZone: z
      .string()
      .min(1)
      .max(80)
      .refine((s) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: s });
          return true;
        } catch {
          return false;
        }
      }),
    startsAt: isoDateTimeSchema,
    capacity: z.number().int().min(0).max(10000),
    status: z.enum([
      "indicative",
      "estimated-range",
      "supplier-confirmed",
      "live-bookable",
      "closed",
    ]),
    currency: currencySchema,
    scheduleSource: z.string().min(1).max(500),
    planning: z
      .object({
        crowd: z.enum(["quiet", "moderate", "busy"]).optional(),
        stepFree: z.boolean().optional(),
        closesAtLocal: z.iso.time({ precision: -1 }).optional(),
        bookBy: isoDateTimeSchema.optional(),
        weatherStatus: z
          .enum(["operating", "suspended", "reconfirm"])
          .optional(),
        pickupMinutes: z.number().int().min(0).max(180).optional(),
        closedMonths: z
          .array(z.number().int().min(1).max(12))
          .max(12)
          .optional(),
        linkedOfferId: z
          .string()
          .regex(/^[a-zA-Z0-9_-]{1,96}$/)
          .optional(),
      })
      .optional(),
    priceSource: z.string().min(1).max(500),
    verifiedAt: isoDateTimeSchema,
    priceExpiresAt: isoDateTimeSchema,
    availabilityExpiresAt: isoDateTimeSchema,
    adult: pair,
    children: z.array(band).max(18),
    group: pair
      .extend({ maxPeople: z.number().int().positive().max(100) })
      .optional(),
    addOns: z
      .array(
        z.object({
          id: experienceKey,
          name: z.string().min(1).max(100),
          basis: z.enum(["per-person", "per-group"]),
          price: pair,
        }),
      )
      .max(12)
      .default([]),
    estimateHighRetail: money.optional(),
    mandatoryPerPerson: pair,
    mandatoryPerGroup: pair, // amounts include all applicable taxes
    fx: z
      .object({
        to: currencySchema,
        rate: z.number().positive().max(100000),
        source: z.string().min(1).max(200),
        asOf: isoDateTimeSchema,
        expiresAt: isoDateTimeSchema,
      })
      .optional(),
  })
  .superRefine((s, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    if (
      Date.parse(s.verifiedAt) >=
      Math.min(
        Date.parse(s.priceExpiresAt),
        Date.parse(s.availabilityExpiresAt),
      )
    )
      issue("Review dates must follow verification.");
    if (s.fx && Date.parse(s.fx.asOf) >= Date.parse(s.fx.expiresAt))
      issue("FX dates are invalid.");
    if (new Set(s.addOns.map((a) => a.id)).size !== s.addOns.length)
      issue("Duplicate add-on identifier.");
    if (s.status === "estimated-range" && s.estimateHighRetail === undefined)
      issue("An estimated range needs an upper retail bound.");
    if (
      s.children.some((b, i) =>
        s.children.some((c, j) => i !== j && b.min <= c.max && b.max >= c.min),
      )
    )
      issue("Child price bands overlap.");
    try {
      const parts = Object.fromEntries(
        new Intl.DateTimeFormat("en-GB", {
          timeZone: s.timeZone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        })
          .formatToParts(new Date(s.startsAt))
          .map((p) => [p.type, p.value]),
      );
      if (
        s.date !== [parts.year, parts.month, parts.day].join("-") ||
        s.localTime !== parts.hour + ":" + parts.minute
      )
        issue("Session instant and local time differ.");
    } catch {
      issue("Invalid session instant or time zone.");
    }
  });
export type SessionRate = z.infer<typeof sessionRateSchema>;
export const activityParty = z.object({
  adults: z.number().int().min(1).max(40),
  ages: z.array(z.number().int().min(0).max(17)).max(40),
});
export const activitySelection = z.object({
  sessionId: experienceKey,
  revision: z.number().int().positive(),
  party: activityParty,
  addOns: z.array(experienceKey).max(12).default([]),
  conditionsConfirmed: z.boolean().default(false),
});
export function familyPrice(
  s: SessionRate,
  party: z.infer<typeof activityParty>,
  currency: z.infer<typeof currencySchema>,
  reserved: number,
  now: number,
  addOns: string[] = [],
) {
  const size = party.adults + party.ages.length;
  if (
    !["supplier-confirmed", "live-bookable"].includes(s.status) ||
    s.planning?.closedMonths?.includes(Number(s.date.slice(5, 7))) ||
    ["suspended", "reconfirm"].includes(s.planning?.weatherStatus ?? "") ||
    (s.planning?.bookBy !== undefined &&
      Date.parse(s.planning.bookBy) <= now) ||
    s.capacity - reserved < size
  )
    throw new Error("Session unavailable for this party.");
  if (
    Date.parse(s.verifiedAt) > now ||
    now >=
      Math.min(
        Date.parse(s.startsAt),
        Date.parse(s.priceExpiresAt),
        Date.parse(s.availabilityExpiresAt),
      )
  )
    throw new Error("Session or source price expired.");
  let conversion = 1;
  if (currency !== s.currency) {
    if (
      !s.fx ||
      s.fx.to !== currency ||
      now < Date.parse(s.fx.asOf) ||
      now >= Date.parse(s.fx.expiresAt)
    )
      throw new Error("Current currency conversion required.");
    conversion = s.fx.rate;
  }
  if (
    new Set(addOns).size !== addOns.length ||
    addOns.some((id) => !s.addOns.some((a) => a.id === id))
  )
    throw new Error("Unknown or repeated add-on.");
  function total(k: "net" | "retail") {
    let base = 0;
    if (s.group) {
      if (size > s.group.maxPeople)
        throw new Error("Group exceeds the product limit.");
      base = s.group[k];
    } else {
      base = s.adult[k] * party.adults;
      for (const age of party.ages) {
        const band = s.children.find((b) => b.min <= age && age <= b.max);
        if (!band) throw new Error("A child has no applicable rate.");
        base += band[k];
      }
    }
    const extra = s.addOns
      .filter((a) => addOns.includes(a.id))
      .reduce(
        (total, a) =>
          total + a.price[k] * (a.basis === "per-person" ? size : 1),
        0,
      );
    return (
      Math.round(
        (base +
          extra +
          s.mandatoryPerPerson[k] * size +
          s.mandatoryPerGroup[k]) *
          conversion *
          100,
      ) / 100
    );
  }
  return { costPrice: total("net"), sellPrice: total("retail"), currency };
}
export const hotelComparisonOffer = z
  .strictObject({
    propertyId: z.string().min(1).max(160),
    checkIn: z.iso.date(),
    checkOut: z.iso.date(),
    roomType: z.string().min(1).max(160),
    rooms: z.number().int().positive().max(20),
    occupancy: z.array(activityParty).min(1).max(20),
    mealPlan: z.string().min(1).max(160),
    cancellation: z.string().min(1).max(500),
    refundable: z.boolean(),
    paymentTerms: z.string().min(1).max(500),
    allTaxesAndSupplementsIncluded: z.boolean(),
    currency: currencySchema,
    total: money,
    source: z.string().min(1).max(300),
    verifiedAt: isoDateTimeSchema,
    expiresAt: isoDateTimeSchema,
  })
  .refine((s) => s.checkIn < s.checkOut && s.rooms === s.occupancy.length);
export function compareHotelOffers(
  tlc: z.infer<typeof hotelComparisonOffer>,
  external: z.infer<typeof hotelComparisonOffer>,
  now: number,
) {
  const terms = (s: typeof tlc) => ({
    ...s,
    occupancy: s.occupancy
      .map((room) =>
        JSON.stringify([room.adults, [...room.ages].sort((a, b) => a - b)]),
      )
      .sort(),
  });
  const a = terms(tlc),
    b = terms(external);
  const mismatches = (
    [
      "propertyId",
      "checkIn",
      "checkOut",
      "rooms",
      "roomType",
      "occupancy",
      "mealPlan",
      "cancellation",
      "refundable",
      "currency",
      "paymentTerms",
    ] as const
  )
    .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .map(String);
  if (
    !tlc.allTaxesAndSupplementsIncluded ||
    !external.allTaxesAndSupplementsIncluded
  )
    mismatches.push("taxes and mandatory supplements");
  if (
    [tlc, external].some(
      (o) => Date.parse(o.verifiedAt) > now || Date.parse(o.expiresAt) <= now,
    )
  )
    mismatches.push("source freshness");
  return {
    mismatches,
    difference: mismatches.length
      ? null
      : Math.round((tlc.total - external.total) * 100) / 100,
    currency: tlc.currency,
  };
}
