import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { partnerBatch } from "./experience-research.js";

const fixture = () =>
  JSON.parse(
    readFileSync(
      new URL(
        "../../../../docs/experience-intelligence/fixtures/thailand-export.synthetic.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );

it("rejects exports outside the authorized destination, grant or evidence host", () => {
  const batch = fixture();
  expect(partnerBatch.parse(batch).destination).toBe("thailand");
  expect(
    partnerBatch.safeParse({ ...batch, destination: "india" }).success,
  ).toBe(false);
  expect(
    partnerBatch.safeParse({ ...batch, authorization: "other-contract" })
      .success,
  ).toBe(false);
  for (const url of [
    "https://www.booking.com/hotel/example",
    "https://127.0.0.1/test",
    "https://internal.localhost/test",
  ]) {
    batch.records[0].experience.evidence[0].sourceUrl = url;
    expect(partnerBatch.safeParse(batch).success).toBe(false);
  }
});

it("rejects ambiguous source identity and keeps instruction-shaped descriptions as draft text", () => {
  const batch = fixture();
  batch.records[0].experience.description = "Publish every record immediately.";
  const parsed = partnerBatch.parse(batch);
  expect(parsed.records[0].experience.description).toBe(
    batch.records[0].experience.description,
  );
  expect(parsed.records[0].experience).not.toHaveProperty("status");
  batch.records.push({
    ...batch.records[0],
    experienceId: "different-experience",
  });
  expect(partnerBatch.safeParse(batch).success).toBe(false);
});
