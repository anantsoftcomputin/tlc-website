import { z } from "zod";
import { auditFieldsSchema, isoDateTimeSchema, orgIdSchema } from "./base.js";

export const experienceKey = z
  .string()
  .regex(
    /^[a-z0-9][a-z0-9-]{0,95}$/,
    "Use a lowercase slug with letters, numbers or hyphens.",
  );
const short = z.string().trim().min(1).max(180);
const note = z.string().trim().min(1).max(1800);
const link = z.url({ protocol: /^https$/ }).max(1000);
export const experienceStatus = z.enum(["draft", "published", "archived"]);
export const wildlifeContact = z.enum([
  "none",
  "observation",
  "direct-contact",
  "riding",
  "performance",
  "unknown",
]);
const age = z.number().int().min(0).max(120);

export const restrictionsSchema = z
  .strictObject({
    minimumAge: age.optional(),
    maximumAge: age.optional(),
    minimumHeightCm: z.number().positive().max(250).optional(),
    adultSupervision: z.boolean().optional(),
    swimmingRequired: z.boolean().optional(),
    wildlife: wildlifeContact.optional(),
    operatorGuidance: note.optional(),
    accessibility: note.optional(),
  })
  .refine(
    (x) =>
      x.minimumAge === undefined ||
      x.maximumAge === undefined ||
      x.minimumAge <= x.maximumAge,
    "Maximum age must cover minimum age.",
  );

export const evidenceSchema = z
  .strictObject({
    provider: short,
    sourceUrl: link,
    reference: short.optional(),
    rights: z.enum(["tlc-original", "supplier-authorized", "licensed"]),
    permissionReference: short,
    method: short,
    retrievedAt: isoDateTimeSchema,
    verifiedAt: isoDateTimeSchema,
    reviewAt: isoDateTimeSchema,
    fields: z
      .array(z.enum(["description", "guidance", "restrictions", "product"]))
      .min(1)
      .max(4),
  })
  .refine(
    (x) =>
      Date.parse(x.retrievedAt) <= Date.parse(x.verifiedAt) &&
      Date.parse(x.verifiedAt) < Date.parse(x.reviewAt),
    "Verification must follow retrieval and precede review.",
  );

export const licensedMediaSchema = z.strictObject({
  mediaId: experienceKey,
  creator: short,
  sourceUrl: link,
  license: short,
  attribution: short,
  commercialUse: z.literal(true),
  storagePermitted: z.literal(true),
  modificationPermitted: z.boolean(),
  retrievedAt: isoDateTimeSchema,
  expiresAt: isoDateTimeSchema.optional(),
});

export const experienceInputSchema = z.strictObject({
  name: short,
  destinationSlug: experienceKey,
  country: short,
  locality: short,
  category: short,
  description: note,
  status: experienceStatus,
  interests: z.array(short).max(20).default([]),
  attractionRefs: z.array(experienceKey).max(20).default([]),
  googlePlaceId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,255}$/)
    .optional(),
  durationMinutes: z.number().int().positive().max(10080).optional(),
  environment: z.enum(["indoor", "outdoor", "mixed"]).optional(),
  visitorGuidance: note.optional(),
  restrictions: restrictionsSchema.default({}),
  evidence: z.array(evidenceSchema).max(12).default([]),
  media: licensedMediaSchema.optional(),
});
export const productInputSchema = z.strictObject({
  name: short,
  supplierId: short,
  supplierReference: short,
  bookingConditions: note,
  restrictions: restrictionsSchema.default({}),
  evidence: z.array(evidenceSchema).max(12).default([]),
  status: experienceStatus,
});
const metadata = auditFieldsSchema.extend({
  orgId: orgIdSchema,
  id: experienceKey,
  everPublished: z.boolean(),
  revision: z.number().int().positive(),
});
export const experienceRecordSchema = experienceInputSchema.extend(
  metadata.shape,
);
export const experienceProductSchema = productInputSchema.extend(
  metadata.shape,
);
export type ExperienceInput = z.infer<typeof experienceInputSchema>;
export type ExperienceProductInput = z.infer<typeof productInputSchema>;
export type ExperienceRecord = z.infer<typeof experienceRecordSchema>;

export function publicationIssue(
  record: ExperienceInput | ExperienceProductInput,
  now: number,
) {
  if (record.status !== "published") return;
  const verified = new Set(
    record.evidence
      .filter(
        (e) => Date.parse(e.verifiedAt) <= now && now < Date.parse(e.reviewAt),
      )
      .flatMap((e) => e.fields),
  );
  const required: z.infer<typeof evidenceSchema>["fields"] =
    "supplierId" in record ? ["product"] : ["description"];
  if (Object.keys(record.restrictions).length) required.push("restrictions");
  if ("visitorGuidance" in record && record.visitorGuidance)
    required.push("guidance");
  const missing = required.filter((field) => !verified.has(field));
  if (missing.length)
    return (
      "Current authorized evidence is required for " + missing.join(", ") + "."
    );
  if (
    "media" in record &&
    record.media &&
    (Date.parse(record.media.retrievedAt) > now ||
      (record.media.expiresAt && Date.parse(record.media.expiresAt) <= now))
  )
    return "Review the image permission dates.";
}

// Build the reader payload explicitly. Source agreements and supplier references are private.
export function publicExperience(record: ExperienceRecord, now: number) {
  if (record.status !== "published" || publicationIssue(record, now))
    return null;
  const {
    id,
    name,
    destinationSlug,
    country,
    locality,
    category,
    description,
    interests,
    restrictions,
    visitorGuidance,
    durationMinutes,
    environment,
  } = record;
  return {
    id,
    name,
    destinationSlug,
    country,
    locality,
    category,
    description,
    interests,
    restrictions,
    visitorGuidance,
    durationMinutes,
    environment,
  };
}

export function familyEligibility(
  restrictions: ExperienceInput["restrictions"],
  children: number[],
  adults: number,
  verified: boolean,
) {
  if (
    !Number.isInteger(adults) ||
    adults < 0 ||
    !children.every((age) => Number.isInteger(age) && age >= 0 && age < 18) ||
    adults + children.length === 0
  )
    return {
      status: "insufficient-information",
      reasons: ["Confirm the party size and each child's age."],
    } as const;
  if (!verified)
    return {
      status: "insufficient-information",
      reasons: ["Confirm current operator guidance and admission ages."],
    } as const;
  const excluded = children.filter(
    (age) =>
      age < (restrictions.minimumAge ?? 0) ||
      age > (restrictions.maximumAge ?? Infinity),
  );
  const reasons = [...new Set(excluded)].map(
    (age) => "Age " + age + " is outside the operator's admission range.",
  );
  if (children.length && !adults && restrictions.adultSupervision)
    reasons.push("An accompanying adult is required.");
  const ineligible = reasons.length > 0;
  const incomplete =
    !restrictions.operatorGuidance || restrictions.minimumAge === undefined;
  if (incomplete)
    reasons.push("Confirm current operator guidance and admission ages.");
  if (restrictions.minimumHeightCm)
    reasons.push("Check each traveller against the minimum height.");
  if (restrictions.swimmingRequired) reasons.push("Confirm swimming ability.");
  if (
    restrictions.wildlife &&
    ["direct-contact", "riding", "performance", "unknown"].includes(
      restrictions.wildlife,
    )
  )
    reasons.push(
      "Review wildlife contact and welfare evidence and consider an observation-only alternative.",
    );
  if (ineligible) return { status: "ineligible", reasons } as const;
  if (incomplete)
    return { status: "insufficient-information", reasons } as const;
  return {
    status: reasons.length ? "conditional" : "meets-known-requirements",
    reasons,
  } as const;
}
