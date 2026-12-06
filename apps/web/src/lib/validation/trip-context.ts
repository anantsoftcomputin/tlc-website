import { z } from "zod";
import { journeyBriefSchema, type JourneyBrief } from "@tlc/shared";

// A conversation records only supplied fields. Inserting schema defaults here
// would incorrectly turn unknown dates, party and budget into confirmed choices.
const fields = Object.fromEntries(
  Object.entries(journeyBriefSchema.shape).map(([key, field]) => [
    key,
    (field instanceof z.ZodDefault ? field.removeDefault() : field).optional(),
  ]),
);
export const tripContextSchema = z.object({
  ...fields,
  destinationSlugs: z
    .array(journeyBriefSchema.shape.destinationSlugs.element)
    .max(5)
    .optional(),
}) as z.ZodType<Partial<JourneyBrief>>;
