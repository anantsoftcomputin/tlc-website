import { describe, it, expect, vi } from "vitest";
import { writeFile } from "node:fs/promises";
vi.mock("server-only", () => ({}));
import { planJourney } from "./journey-engine";
import { rajasthanPlanningGuides } from "../travel/__fixtures__/rajasthan";
import { journeyText } from "../travel/journey-export";
import { loadTransferRoadTravel } from "../travel/journey-transfers";
import { assertJourneyGrounded } from "../travel/journey-planner";

// Explicit opt-in. Calls the configured model, with no Firebase or supplier mutations.
describe.skipIf(process.env.PLANNING_VERIFY_LIVE !== "1")(
  "live itinerary quality benchmark",
  () => {
    it("creates a complete Rajasthan honeymoon proposal from sourced city guides", async () => {
      const destinations = rajasthanPlanningGuides;
      const result = await planJourney(
        "Plan a 6-night / 7-day Rajasthan honeymoon for 2 adults: Jaipur (2N) -> Jaisalmer (2N) -> Udaipur (2N). We want romantic sightseeing, sensible travel days and optional special experiences. Dates are flexible and we will decide the budget later. Reply in English.",
        destinations,
        undefined,
        { loadTransfer: loadTransferRoadTravel },
      );
      expect(result.usedModel).toBe(true);
      const plan = result.plan!;
      expect(plan.brief.destinationSlugs).toEqual([
        "jaipur",
        "jaisalmer",
        "udaipur",
      ]);
      expect(plan.brief.stopNights).toEqual([2, 2, 2]);
      expect(plan.days).toHaveLength(7);
      for (const index of [1, 3, 5]) {
        expect(
          plan.days[index].activities.some(
            (activity) => activity.kind === "experience",
          ),
        ).toBe(true);
        expect(plan.days[index].title).not.toMatch(/transfer/i);
      }
      const visits = plan.days
        .flatMap((day) => day.activities)
        .map((activity) => activity.title);
      expect(visits).toContain("Amber Fort");
      expect(visits).toContain("Lake Pichola");
      expect(plan.design?.routeReason.length).toBeGreaterThan(60);
      expect(plan.design?.extras.length).toBeGreaterThan(0);
      expect(
        plan.days
          .slice(0, -1)
          .every((day) => day.overview && day.overview.length > 30),
      ).toBe(true);
      expect(
        plan.days
          .flatMap((day) => day.activities)
          .filter((activity) => activity.planningNote).length,
      ).toBeGreaterThanOrEqual(4);
      for (const day of plan.days.filter((day) =>
        day.activities.some(
          (activity) =>
            activity.kind === "arrival" || activity.kind === "transfer",
        ),
      )) {
        expect(
          day.activities.filter((activity) => activity.kind === "experience")
            .length,
        ).toBeLessThanOrEqual(1);
      }
      expect(() => assertJourneyGrounded(plan, destinations)).not.toThrow();
      const names = Object.fromEntries(
        destinations.map((destination) => [destination.slug, destination.name]),
      );
      await writeFile(
        "/tmp/tlc-rajasthan-honeymoon-example.txt",
        journeyText(plan, names),
      );
      await writeFile(
        "/tmp/tlc-rajasthan-honeymoon-example.json",
        JSON.stringify(
          {
            plan,
            provider: result.generation,
            message: result.message,
            question: result.question,
          },
          null,
          2,
        ),
      );
      console.log(
        JSON.stringify({
          provider: result.generation,
          days: plan.days.length,
          structuredProposal: true,
          example: "/tmp/tlc-rajasthan-honeymoon-example.txt",
        }),
      );
    }, 90000);
  },
);
