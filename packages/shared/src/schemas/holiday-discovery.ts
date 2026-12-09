import { z } from "zod";
const amount = z.number().finite().nonnegative().max(100000000);
export const discoveryInterests = [
  "Nature",
  "Beaches",
  "Wildlife",
  "Theme parks",
  "Culture",
  "Shopping",
  "Adventure",
  "Relaxation",
  "Sightseeing",
] as const;
// Trip-only, reported by the traveller. Never copied into publicJourney or household memory.
export const holidayDiscoverySchema = z.strictObject({
  destination: z.string().trim().min(1).max(120).optional(),
  departure: z.iso.date().optional(),
  returnDate: z.iso.date().optional(),
  adults: z.number().int().min(1).max(40).optional(),
  childCount: z.number().int().min(0).max(20).optional(),
  ages: z.array(z.number().int().min(0).max(17)).max(20).optional(),
  scope: z.enum(["whole-trip", "experiences-only"]).optional(),
  strict: z.boolean().optional(),
  flight: z.enum(["booked", "unbooked"]).optional(),
  hotel: z.enum(["booked", "unbooked"]).optional(),
  total: amount.optional(),
  combinedPaid: amount.optional(),
  flightPaid: amount.optional(),
  hotelPaid: amount.optional(),
  flightPlanned: amount.optional(),
  hotelPlanned: amount.optional(),
  outstanding: amount.optional(),
  meals: amount.optional(),
  transport: amount.optional(),
  insurance: amount.optional(),
  reserve: amount.optional(),
  interests: z
    .array(z.enum(discoveryInterests))
    .max(discoveryInterests.length)
    .optional(),
  preferQuiet: z.boolean().optional(),
  restBreaks: z.boolean().optional(),
  insuranceHelp: z.boolean().optional(),
  skipped: z
    .array(z.enum(["interests", "allocations", "preferences"]))
    .max(3)
    .optional(),
});
export type HolidayDiscovery = z.infer<typeof holidayDiscoverySchema>;
export function holidayBalance(d: HolidayDiscovery) {
  const bookedKnown = !!d.flight && !!d.hotel;
  const paid =
    d.combinedPaid ??
    (!bookedKnown ||
    (d.flight === "booked" && d.flightPaid === undefined) ||
    (d.hotel === "booked" && d.hotelPaid === undefined)
      ? null
      : (d.flightPaid ?? 0) + (d.hotelPaid ?? 0));
  const afterBookings =
    d.total === undefined || paid === null ? null : d.total - paid;
  const amounts = [d.meals, d.transport, d.insurance, d.reserve];
  const pendingCostsKnown =
    (d.flight === "booked" || d.flightPlanned !== undefined) &&
    (d.hotel === "booked" || d.hotelPlanned !== undefined);
  const outstanding =
    (d.flight === "unbooked" ? (d.flightPlanned ?? 0) : 0) +
    (d.hotel === "unbooked" ? (d.hotelPlanned ?? 0) : 0) +
    (d.outstanding ?? 0);
  const flexible =
    d.scope === "experiences-only"
      ? (d.total ?? null)
      : d.scope !== "whole-trip" ||
          !pendingCostsKnown ||
          afterBookings === null ||
          amounts.some((n) => n === undefined)
        ? null
        : afterBookings -
          outstanding -
          amounts.reduce<number>((sum, n) => sum + (n ?? 0), 0);
  return { paid, afterBookings, available: flexible };
}
