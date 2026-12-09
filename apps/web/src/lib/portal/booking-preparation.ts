import { z } from "zod";
import {
  discoveryInterests,
  journeyBriefSchema,
  journeyPlanSchema,
  type JourneyPlan,
} from "@tlc/shared";
import { checklist, checklistKey } from "@tlc/shared";
export { checklist };
export const coverageTopics = [
  "Emergency medical",
  "Evacuation",
  "Trip cancellation",
  "Baggage and delay",
  "Adventure activities",
  "Policy exclusions",
] as const;
export const policySchema = z
  .object({
    insurer: z.string().trim().min(1).max(120),
    from: z.iso.date(),
    until: z.iso.date(),
    travellers: z.number().int().min(1).max(80),
    destination: z.string().trim().max(100).optional(),
    minimumAge: z.number().int().min(0).max(120).optional(),
    maximumAge: z.number().int().min(0).max(120).optional(),
  })
  .refine(
    (v) => v.until >= v.from && (v.minimumAge ?? 0) <= (v.maximumAge ?? 120),
  );
export const preparationCommand = z.discriminatedUnion("op", [
  z.object({ op: z.literal("view") }),
  z.object({
    op: z.literal("check"),
    key: checklistKey,
    complete: z.boolean(),
  }),
  z.object({ op: z.literal("insurance"), policy: policySchema.nullable() }),
  z.object({
    op: z.literal("assistance"),
    topics: z.array(z.enum(coverageTopics)).min(1).max(6),
  }),
  z.object({ op: z.literal("utility"), enabled: z.boolean() }),
  z.object({
    op: z.literal("recommend"),
    allowance: z.number().nonnegative().max(100000000).multipleOf(0.01),
    interests: z.array(z.enum(discoveryInterests)).max(9),
  }),
  z.object({
    op: z.literal("enquire"),
    sessionId: z.string().regex(/^[a-z0-9-]{1,96}$/),
    amount: z.number().nonnegative(),
    sessionRevision: z.number().int().positive(),
    allowance: z.number().nonnegative().max(100000000).multipleOf(0.01),
    interests: z.array(z.enum(discoveryInterests)).max(9),
  }),
]);
export type PreparationCommand = z.infer<typeof preparationCommand>;
type Item = {
  kind: string;
  itemStatus: string;
  dates: { start: string; end: string };
  supplierRef?: string;
  source?: string;
};
export function bookingPlan(
  items: Item[],
  destinations: unknown,
  linked: unknown,
): JourneyPlan | null {
  const dates = items.flatMap((i) => [i.dates?.start, i.dates?.end]).sort();
  if (
    !dates.length ||
    !dates.every((date) => z.iso.date().safeParse(date).success)
  )
    return null;
  const start = dates[0],
    nights = (Date.parse(dates.at(-1)!) - Date.parse(start)) / 86400000;
  if (nights < 1 || nights > 30) return null;
  const old = journeyPlanSchema.safeParse(linked);
  if (
    old.success &&
    old.data.brief.startDate === start &&
    old.data.brief.nights === nights
  )
    return old.data;
  if (!Array.isArray(destinations) || destinations.length !== 1) return null;
  const brief = journeyBriefSchema.safeParse({
    startDate: start,
    nights,
    destinationSlugs: destinations,
  });
  if (!brief.success) return null;
  return {
    title: "Confirmed trip",
    summary: "Confirmed travel dates",
    brief: brief.data,
    days: Array.from({ length: nights + 1 }, (_, i) => ({
      id: "day-" + i,
      day: i + 1,
      destinationSlug: destinations[0],
      title: "Day " + (i + 1),
      activities: [],
    })),
  };
}
export function bookingParty(travellers: { dob: string }[], date: string) {
  if (
    !travellers?.length ||
    !travellers.every(
      (t) => z.iso.date().safeParse(t.dob).success && t.dob <= date,
    )
  )
    return null;
  const ages = travellers.map(
    (t) =>
      Number(date.slice(0, 4)) -
      Number(t.dob.slice(0, 4)) -
      Number(date.slice(5) < t.dob.slice(5)),
  );
  return {
    adults: ages.filter((a) => a >= 18).length,
    childCount: ages.filter((a) => a < 18).length,
    ages: ages.filter((a) => a < 18),
  };
}
