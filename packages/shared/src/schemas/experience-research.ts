import { z } from "zod";
import { experienceInputSchema, experienceKey } from "./experience.js";

// A partner export is data. Source URLs are provenance identifiers and are never fetched.
const sourceCandidate = z.strictObject({
  sourceId: experienceKey,
  experienceId: experienceKey,
  experience: experienceInputSchema.omit({ status: true, googlePlaceId: true }),
});
export const partnerBatch = z
  .strictObject({
    provider: experienceKey,
    destination: experienceKey,
    authorization: z.string().trim().min(1).max(180),
    records: z.array(sourceCandidate).min(1).max(100),
  })
  .superRefine((batch, ctx) => {
    const identities = new Map<string, string>();
    for (const [index, r] of batch.records.entries()) {
      if (
        identities.has(r.sourceId) &&
        identities.get(r.sourceId) !== r.experienceId
      )
        ctx.addIssue({
          code: "custom",
          path: ["records", index],
          message: "Source record cannot identify two experiences.",
        });
      identities.set(r.sourceId, r.experienceId);
      for (const e of r.experience.evidence) {
        const host = /^https:\/\/([a-z0-9.-]+)(?:\/|$)/i
          .exec(e.sourceUrl)?.[1]
          ?.toLowerCase()
          .replace(/\.$/, "");
        if (
          !host ||
          !host.includes(".") ||
          host.endsWith(".localhost") ||
          host === "localhost" ||
          host.startsWith("[") ||
          /^\d+\./.test(host) ||
          /(^|\.)(booking\.com|makemytrip\.com|googleapis\.com|google\.com)$/.test(
            host,
          )
        )
          ctx.addIssue({
            code: "custom",
            path: ["records", index],
            message: "Restricted or non-public evidence source.",
          });
      }
      if (
        r.experience.destinationSlug !== batch.destination ||
        !r.experience.evidence.some(
          (e) =>
            e.permissionReference === batch.authorization &&
            e.fields.includes("description"),
        )
      )
        ctx.addIssue({
          code: "custom",
          path: ["records", index],
          message:
            "Each record needs matching destination and authorized description evidence.",
        });
    }
  });
export type PartnerBatch = z.infer<typeof partnerBatch>;
