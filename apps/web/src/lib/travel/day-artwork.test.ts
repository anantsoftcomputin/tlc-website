import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { dayArtwork } from "./day-artwork";
import type { JourneyPlan } from "@tlc/shared";
function day(
  slug: string,
  title = "A day to explore",
): JourneyPlan["days"][number] {
  return { id: "day-1", day: 1, title, destinationSlug: slug, activities: [] };
}
describe("honest, resilient day imagery", () => {
  it("uses a verified Bangkok image and labels city inspiration rather than claiming an unrelated activity", () => {
    const image = dayArtwork(day("bangkok", "Children’s Discovery Museum"));
    expect(image.src).toBe("/images/bangkok-wat-arun.jpg");
    expect(image.label).toBe("Bangkok inspiration");
    expect(image.alt).toContain("Wat Arun");
  });
  it.each([
    ["The Grand Palace", "palace"],
    ["SEA LIFE Bangkok", "aquarium"],
    ["Safari World", "giraffes"],
    ["Chinatown Bangkok (Yaowarat)", "chinatown"],
  ])("matches and credits the photograph for %s", (title, slug) => {
    const image = dayArtwork(day("bangkok", title));
    expect(image.src).toBe(`/images/bangkok-${slug}.jpg`);
    expect(
      existsSync(resolve(process.cwd(), "public", image.src.slice(1))),
    ).toBe(true);
    expect(image.attributions?.[1].uri).toMatch(
      /^https:\/\/creativecommons.org\/licenses\//,
    );
  });
  it("resolves all bundled fallbacks to real files", () => {
    for (const slug of [
      "bangkok",
      "phuket",
      "dubai",
      "singapore",
      "bali",
      "japan",
      "jaipur",
      "kerala",
      "goa",
      "unknown-city",
    ]) {
      const image = dayArtwork(day(slug));
      expect(
        existsSync(resolve(process.cwd(), "public", image.src.slice(1))),
        `${slug}: ${image.src}`,
      ).toBe(true);
    }
  });
  it("uses exact landmark artwork only when that landmark is in the day", () => {
    expect(dayArtwork(day("bali", "A visit to Tanah Lot")).label).toBe(
      "Tanah Lot",
    );
    expect(dayArtwork(day("bali", "Ubud market")).label).toContain(
      "inspiration",
    );
  });
});
