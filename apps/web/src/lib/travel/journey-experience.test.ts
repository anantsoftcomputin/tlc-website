import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { journeyBriefSchema } from "@tlc/shared";
import { buildJourney, type PlanningDestination } from "./journey-planner";
import {
  journeyAlternatives,
  compatibleShortlists,
} from "./journey-experience";
import { persistableJourney, hydrateJourneyPlaces } from "./journey-places";
import { placeDetails, googlePlacesKey } from "@tlc/integrations";
vi.mock("@tlc/integrations", () => ({
  googlePlacesKey: vi.fn(() => "test"),
  placeDetails: vi.fn(),
}));
const destination: PlanningDestination = {
  slug: "dubai",
  name: "Dubai",
  country: "UAE",
  image: "/dubai.jpg",
  description: "",
  styles: ["family"],
  experiences: Array.from({ length: 12 }, (_, i) => ({
    title: `TLC experience ${i}`,
    note: `TLC description ${i}`,
  })),
};
const brief = journeyBriefSchema.parse({
  destinationSlugs: ["dubai"],
  nights: 5,
  startDate: "2027-02-01",
  rooms: [{ adults: 2, childrenAges: [7] }],
  budget: 250000,
});

describe("connected planning", () => {
  it("offers genuinely different schedules while preserving dates, guests, budget and private notes", () => {
    const plan = buildJourney(brief, [destination]);
    plan.days[0].activities.push({
      id: "private-note",
      title: "My idea",
      description: "For the consultant",
      kind: "note",
    });
    const alternatives = journeyAlternatives(plan, [destination]);
    expect(alternatives.map((item) => item.id)).toEqual([
      "relaxed",
      "balanced",
      "active",
    ]);
    for (const alternative of alternatives) {
      expect(alternative.plan.brief).toMatchObject({
        rooms: brief.rooms,
        budget: 250000,
        startDate: brief.startDate,
        nights: 5,
      });
      expect(
        alternative.plan.days
          .flatMap((day) => day.activities)
          .some((activity) => activity.id === "private-note"),
      ).toBe(true);
    }
    const visits = (index: number) =>
      alternatives[index].plan.days
        .flatMap((day) => day.activities)
        .filter((activity) => activity.kind === "experience").length;
    expect(visits(0)).toBeLessThan(visits(2));
  });
  it("invalidates saved options after a date, stop or party change", () => {
    const shortlist = {
      searchId: "a".repeat(48),
      brief: {
        destinationSlug: "dubai",
        checkIn: "2027-02-01",
        checkOut: "2027-02-06",
        rooms: brief.rooms,
        nationality: "IN",
      },
      options: [],
      selectedAt: "2026-11-26",
    } as never;
    const plan = buildJourney(brief, [destination]);
    expect(compatibleShortlists(plan, [shortlist])).toHaveLength(1);
    expect(
      compatibleShortlists(
        { ...plan, brief: { ...brief, startDate: "2027-02-02" } },
        [shortlist],
      ),
    ).toHaveLength(0);
    expect(
      compatibleShortlists(
        {
          ...plan,
          brief: { ...brief, rooms: [{ adults: 1, childrenAges: [] }] },
        },
        [shortlist],
      ),
    ).toHaveLength(0);
  });
  it("stores Place IDs and user choices without copying Google content, and refreshes labels on reopening", async () => {
    const plan = buildJourney(brief, [destination]);
    plan.days[1].activities = [
      {
        id: "visit",
        kind: "experience",
        sourceId: "dubai:p:ChIJ_test",
        title: "Copied business name",
        description: "Google address and reviewer rating",
      },
    ];
    const stored = persistableJourney(plan);
    expect(JSON.stringify(stored)).not.toMatch(
      /Copied business name|Google address and reviewer rating/,
    );
    expect(stored.days[1].activities[0].sourceId).toBe("dubai:p:ChIJ_test");
    vi.mocked(placeDetails).mockResolvedValue({
      id: "ChIJ_test",
      name: "Fresh place name",
      address: "Current address",
      types: [],
      summary: "Current editorial description",
    });
    const live = await hydrateJourneyPlaces(stored);
    expect(live.days[1].activities[0].title).toBe("Fresh place name");
    expect(stored.days[1].activities[0].title).toBe("Suggested visit");
    vi.mocked(googlePlacesKey).mockReturnValueOnce(null as never);
    expect(await hydrateJourneyPlaces(stored)).toEqual(stored);
  });
});
