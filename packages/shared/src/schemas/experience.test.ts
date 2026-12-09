import { describe, expect, it } from "vitest";
import {
  experienceInputSchema,
  productInputSchema,
  restrictionsSchema,
  familyEligibility,
  publicExperience,
  publicationIssue,
  type ExperienceRecord,
} from "./experience.js";

const verifiedAt = "2026-12-01T00:00:00Z";
const now = Date.parse("2026-12-25T00:00:00Z");
const evidence = {
  provider: "Synthetic operator",
  sourceUrl: "https://example.invalid/fixture",
  rights: "supplier-authorized",
  permissionReference: "test-only",
  method: "test fixture",
  retrievedAt: verifiedAt,
  verifiedAt,
  reviewAt: "2027-01-02T00:00:00Z",
  fields: ["description", "restrictions"],
};
const record: ExperienceRecord = {
  ...experienceInputSchema.parse({
    name: "Synthetic family walk",
    destinationSlug: "thailand",
    country: "Thailand",
    locality: "Bangkok",
    category: "Nature",
    description: "Test fixture only",
    status: "published",
    restrictions: { minimumAge: 8, operatorGuidance: "Walk with an adult." },
    evidence: [evidence],
  }),
  orgId: "test-org",
  id: "fixture",
  revision: 1,
  everPublished: true,
  createdBy: "editor",
  updatedBy: "editor",
  createdAt: verifiedAt,
  updatedAt: verifiedAt,
};
describe("Thailand catalogue foundation", () => {
  it("projects only approved fields and rechecks freshness at read time", () => {
    const view = publicExperience(record, now);
    expect(view?.name).toBe(record.name);
    expect(view).not.toHaveProperty("evidence");
    expect(view).not.toHaveProperty("orgId");
    expect(publicExperience(record, Date.parse(evidence.reviewAt))).toBeNull();
    expect(publicExperience({ ...record, status: "draft" }, now)).toBeNull();
  });
  it("requires specific evidence for safety and guidance claims", () => {
    expect(
      publicationIssue(
        {
          ...record,
          evidence: [{ ...record.evidence[0], fields: ["description"] }],
        },
        now,
      ),
    ).toContain("restrictions");
    expect(
      publicationIssue({ ...record, visitorGuidance: "Test" }, now),
    ).toContain("guidance");
    expect(publicationIssue({ ...record, evidence: [] }, now)).toBeTruthy();
  });
  it("preserves unknowns and checks each child before considering alternatives", () => {
    expect(familyEligibility({}, [10, 12], 2, false).status).toBe(
      "insufficient-information",
    );
    expect(
      familyEligibility(
        { ...record.restrictions, minimumAge: 12 },
        [12, 10],
        2,
        true,
      ).status,
    ).toBe("ineligible");
    expect(
      familyEligibility(
        { ...record.restrictions, wildlife: "riding" },
        [10, 12],
        2,
        true,
      ).status,
    ).toBe("conditional");
    expect(
      familyEligibility(record.restrictions, [10, 12], 2, true).status,
    ).toBe("meets-known-requirements");
  });
  it("rejects invalid age bounds, restricted media and accidental supplier prices", () => {
    expect(
      restrictionsSchema.safeParse({ minimumAge: 15, maximumAge: 10 }).success,
    ).toBe(false);
    const input = experienceInputSchema.parse({
      name: "Fixture",
      country: "Thailand",
      locality: "Krabi",
      category: "Nature",
      description: "Fixture",
      destinationSlug: "thailand",
      status: "draft",
    });
    expect(
      experienceInputSchema.safeParse({
        ...input,
        media: {
          sourceUrl: "https://example.invalid/photo",
          commercialUse: false,
        },
      }).success,
    ).toBe(false);
    expect(
      productInputSchema.safeParse({
        name: "Morning walk",
        supplierId: "test",
        supplierReference: "test",
        bookingConditions: "Fixture",
        status: "draft",
        supplierNet: 200,
      }).success,
    ).toBe(false);
  });
});
