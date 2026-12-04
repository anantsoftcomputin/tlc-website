import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase/admin", () => ({
  isFirebaseAdminConfigured: false,
  getAdminFirestore: vi.fn(),
}));
import { googlePlacesKey, searchPlaces } from "@tlc/integrations";
import * as journeyModel from "./journey-model";
import { planJourney } from "./journey-engine";
import {
  resolveDestination,
  loadDestinationPlaces,
} from "../travel/destination-places";
import { loadTransferRoadTravel } from "../travel/journey-transfers";
import { assertJourneyGrounded } from "../travel/journey-planner";
import { journeyText } from "../travel/journey-export";

// Real providers, zero preloaded destinations, no Firebase or supplier writes.
describe.skipIf(process.env.PLANNING_VERIFY_LIVE !== "1")(
  "worldwide live itinerary generation",
  () => {
    afterEach(() => vi.restoreAllMocks());
    beforeAll(async () => {
      const key = googlePlacesKey();
      expect(key).toBeTruthy();
      expect(
        (await searchPlaces("Tokyo, Japan", { key: key!, limit: 5 })).length,
      ).toBeGreaterThan(0);
      await mkdir("/tmp/tlc-worldwide-itineraries", { recursive: true });
    }, 20000);
    const cases = [
      {
        id: "tokyo-anime-food",
        query:
          "Plan 4 nights in Tokyo, Japan for 2 adults. Theme: anime, manga and vegetarian street food. No nightclubs. Dates are flexible. Keep visits geographically sensible.",
        nights: 4,
        theme: /anime|manga|vegetarian/i,
      },
      {
        id: "vienna-architecture",
        query:
          "A 3-night Vienna, Austria trip for 2 adults focused on modern architecture and art museums. One traveller needs step-free access; avoid stairs and confirm accessibility rather than assuming it. Dates flexible.",
        nights: 3,
        theme: /architecture|art|access|step-free/i,
      },
      {
        id: "cape-town-photography",
        query:
          "4 nights in Cape Town, South Africa for 2 adults. Coastal photography, gardens and outdoor viewpoints, relaxed pace, no shopping malls. Dates flexible.",
        nights: 4,
        theme: /photograph|coast|outdoor|viewpoint/i,
      },
      {
        id: "portugal-city-bases",
        query:
          "Plan 6 nights in Portugal for two adults, food and architecture theme. Choose two suitable city bases within Portugal and allocate the nights sensibly. Keep dates flexible and allow time for the intercity journey.",
        nights: 6,
        theme: /food|architecture/i,
        multiCity: true,
      },
    ];
    for (const example of cases)
      it(
        example.id,
        async () => {
          const originalGenerate = journeyModel.generateModelResponse;
          const calls: { name: string; text: string }[] = [];
          const spy = vi
            .spyOn(journeyModel, "generateModelResponse")
            .mockImplementation(async (input) => {
              const result = await originalGenerate(input);
              calls.push({ name: input.name, text: result.text });
              return result;
            });
          const result = await planJourney(example.query, [], undefined, {
            resolvePlace: resolveDestination,
            loadPlaces: (destination, themes) =>
              loadDestinationPlaces(destination, themes, {
                persistReferences: false,
              }),
            loadTransfer: loadTransferRoadTravel,
          });
          spy.mockRestore();
          await writeFile(
            `/tmp/tlc-worldwide-itineraries/${example.id}-model.json`,
            JSON.stringify(calls, null, 2),
          );
          await writeFile(
            `/tmp/tlc-worldwide-itineraries/${example.id}-result.json`,
            JSON.stringify(result, null, 2),
          );
          expect(result.plan, result.message).toBeDefined();
          expect(
            result.usedModel,
            "Final itinerary model response was not accepted",
          ).toBe(true);
          const plan = result.plan!;
          expect(plan.brief.nights).toBe(example.nights);
          expect(plan.brief.language).toBe("English");
          expect(plan.days).toHaveLength(example.nights + 1);
          expect(plan.brief.themes.join(" ")).toMatch(example.theme);
          expect(
            plan.brief.destinationDetails.every(
              (item) => item.placeId && item.country,
            ),
          ).toBe(true);
          if (example.multiCity)
            expect(plan.brief.destinationSlugs).toHaveLength(2);
          const visits = plan.days
            .flatMap((day) => day.activities)
            .filter((activity) => activity.kind === "experience");
          expect(visits.length).toBeGreaterThanOrEqual(3);
          expect(
            visits.every((activity) => /:p:/.test(activity.sourceId || "")),
          ).toBe(true);
          expect(
            new Set(visits.map((activity) => activity.sourceId)).size,
          ).toBe(visits.length);
          expect(() =>
            assertJourneyGrounded(plan, result.destinations),
          ).not.toThrow();
          expect(plan.design?.routeReason.length).toBeGreaterThan(30);
          const sources = new Map<string, { interests: string[] }>(
            result.destinations.flatMap((destination) =>
              (destination.places || []).map(
                (place) =>
                  [`${destination.slug}:p:${place.id}`, place] as const,
              ),
            ),
          );
          const fullDays = plan.days.filter(
            (day, index) =>
              index > 0 &&
              index < plan.days.length - 1 &&
              !day.activities.some((activity) => activity.kind === "transfer"),
          );
          for (const day of fullDays)
            expect(
              day.activities.some((activity) =>
                sources
                  .get(activity.sourceId || "")
                  ?.interests.some(
                    (query) =>
                      plan.brief.themes.includes(query) ||
                      plan.brief.mustVisit.includes(query),
                  ),
              ),
              `Day ${day.day} does not reflect a specific requested theme`,
            ).toBe(true);
          const names = Object.fromEntries(
            result.destinations.map((destination) => [
              destination.slug,
              destination.name,
            ]),
          );
          const exported = journeyText(plan, names);
          expect(exported).not.toMatch(/\bE\d{3,4}\b/);
          expect(exported).not.toMatch(/\b(yeh|aapko|karein|rakhein)\b/i);
          await writeFile(
            `/tmp/tlc-worldwide-itineraries/${example.id}.txt`,
            journeyText(plan, names),
          );
          await writeFile(
            `/tmp/tlc-worldwide-itineraries/${example.id}.json`,
            JSON.stringify(
              {
                plan,
                generation: result.generation,
                message: result.message,
                question: result.question,
              },
              null,
              2,
            ),
          );
          console.log(
            JSON.stringify({
              case: example.id,
              generation: result.generation,
              cities: plan.brief.destinationDetails.map(
                (item) => `${item.name}, ${item.country}`,
              ),
              themes: plan.brief.themes,
              sourcedVisits: visits.length,
            }),
          );
        },
        100000,
      );
    it("suggests verified destinations for an open-ended theme", async () => {
      const result = await planJourney(
        "Suggest destinations worldwide for a jazz and vegetarian food break, four nights, two adults. I have not chosen a city.",
        [],
        undefined,
        {
          resolvePlace: resolveDestination,
          loadPlaces: (destination, themes) =>
            loadDestinationPlaces(destination, themes, {
              persistReferences: false,
            }),
        },
      );
      expect(result.plan).toBeUndefined();
      expect(result.suggestions.length).toBeGreaterThanOrEqual(2);
      expect(
        result.suggestions.every((item) => item.query && item.reason),
      ).toBe(true);
      console.log(
        JSON.stringify({
          case: "theme-only",
          suggestions: result.suggestions.map((item) => ({
            name: item.name,
            query: item.query,
          })),
        }),
      );
    }, 60000);
  },
);
