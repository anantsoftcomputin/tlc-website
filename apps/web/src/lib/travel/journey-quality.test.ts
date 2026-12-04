import { describe, expect, it, vi, afterEach } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../ai/journey-model", () => ({
  modelConfiguration: vi.fn(() => undefined),
  generateModelResponse: vi.fn(),
}));
import { journeyPlanSchema, publicJourney } from "@tlc/shared";
import { buildJourney, parseJourneyMessage } from "./journey-planner";
import { rajasthanPlanningGuides } from "./__fixtures__/rajasthan";
import { planningDestinations } from "./planning-destinations";
import {
  completeJourneyDesign,
  assertJourneyDesignUnchanged,
} from "./journey-design";
import { journeyText } from "./journey-export";
import { planJourney } from "../ai/journey-engine";
import { persistableJourney } from "./journey-places";
import { modelConfiguration, generateModelResponse } from "../ai/journey-model";

const catalogue = rajasthanPlanningGuides;
const query =
  "6 nights honeymoon: Jaipur (2N) -> Jaisalmer (2N) -> Udaipur (2N), 2 adults";
const names = Object.fromEntries(
  catalogue.map((item) => [item.slug, item.name]),
);
afterEach(() => vi.clearAllMocks());

describe("a useful travel proposal", () => {
  it("keeps every city and its exact nights in the requested order", () => {
    const brief = parseJourneyMessage(query, catalogue);
    expect(brief).toMatchObject({
      destinationSlugs: ["jaipur", "jaisalmer", "udaipur"],
      nights: 6,
      stopNights: [2, 2, 2],
      interests: ["romance"],
    });
    expect(
      buildJourney(brief, catalogue).days.map((day) => day.destinationSlug),
    ).toEqual([
      "jaipur",
      "jaipur",
      "jaisalmer",
      "jaisalmer",
      "udaipur",
      "udaipur",
      "udaipur",
    ]);
  });
  it("respects a non-even allocation and catches contradictory totals", () => {
    expect(
      parseJourneyMessage(
        "6 nights in Rajasthan: Jaipur (3N) -> Jaisalmer (1N) -> Udaipur (2N)",
        catalogue,
      ).stopNights,
    ).toEqual([3, 1, 2]);
    expect(() =>
      parseJourneyMessage(
        "8 nights: Jaipur (2N) -> Jaisalmer (2N) -> Udaipur (2N)",
        catalogue,
      ),
    ).toThrow(/do not add up/);
    expect(() =>
      parseJourneyMessage(
        "Jaipur (2N) -> Jaisalmer (2N) -> Udaipur (2N), 2027-02-01 to 2027-02-10",
        catalogue,
      ),
    ).toThrow(/do not add up/);
  });
  it("does not schedule sightseeing on a verified long transfer day", () => {
    const plan = buildJourney(
      parseJourneyMessage(query, catalogue),
      catalogue,
      [],
      [],
      ["jaipur>jaisalmer", "jaisalmer>udaipur"],
    );
    for (const index of [2, 4]) {
      expect(
        plan.days[index].activities.some(
          (activity) => activity.kind === "transfer",
        ),
      ).toBe(true);
      expect(
        plan.days[index].activities.filter(
          (activity) => activity.kind === "experience",
        ),
      ).toEqual([]);
    }
    expect(
      plan.days[1].activities.some(
        (activity) => activity.kind === "experience",
      ),
    ).toBe(true);
  });
  it("preserves an explicitly empty model transfer day instead of stuffing it with visits", () => {
    const plan = buildJourney(
      parseJourneyMessage(query, catalogue),
      catalogue,
      [],
      [
        { experienceIds: ["jaipur:0"] },
        { experienceIds: ["jaipur:1"] },
        { experienceIds: [] },
        { experienceIds: ["jaisalmer:0", "jaisalmer:3"] },
        { experienceIds: [] },
        { experienceIds: ["udaipur:0", "udaipur:1"] },
      ],
    );
    expect(
      plan.days[2].activities.some(
        (activity) => activity.kind === "experience",
      ),
    ).toBe(false);
    expect(
      plan.days[4].activities.some(
        (activity) => activity.kind === "experience",
      ),
    ).toBe(false);
  });
  it("shows optional romantic extras and only matching published stays", () => {
    const bare = buildJourney(parseJourneyMessage(query, catalogue), catalogue);
    const hotels = [
      {
        id: "stay-1",
        slug: "jaipur-stay",
        name: "Published Jaipur Stay",
        destinationSlug: "jaipur",
        starRating: 4,
        summary: "A published heritage stay.",
        styleSlugs: ["honeymoon"],
      },
      {
        id: "foreign",
        slug: "foreign-stay",
        name: "Unrelated Stay",
        destinationSlug: "bali",
        starRating: 5,
        summary: "Elsewhere.",
        styleSlugs: [],
      },
    ];
    const plan = completeJourneyDesign(bare, catalogue, hotels);
    expect(plan.design?.stays.map((stay) => stay.name)).toEqual([
      "Published Jaipur Stay",
    ]);
    expect(
      plan.design?.extras.some((extra) => /dinner/i.test(extra.title)),
    ).toBe(true);
    const text = journeyText(plan, names);
    expect(text).toContain("Jaipur (2N) → Jaisalmer (2N) → Udaipur (2N)");
    expect(text).toContain("OPTIONAL EXTRAS · NOT INCLUDED");
    expect(text.match(/Overnight:/g)).toHaveLength(6);
    expect(journeyPlanSchema.safeParse(plan).success).toBe(true);
  });
  it("does not copy private notes, budget or child ages into the forwarded proposal", () => {
    const plan = completeJourneyDesign(
      buildJourney(
        {
          ...parseJourneyMessage(query, catalogue),
          budget: 237891,
          notes: "Private contact 9876543210",
        },
        catalogue,
      ),
      catalogue,
    );
    plan.days[0].activities.push({
      id: "private",
      kind: "note",
      title: "Private phone",
      description: "9876543210",
    });
    const text = journeyText(plan, names);
    expect(text).not.toContain("9876543210");
    expect(text).not.toContain("237891");
    expect(publicJourney(plan)).toHaveProperty("design");
  });
  it("rejects a client replacing the advice while still allowing a day-title edit", () => {
    const plan = completeJourneyDesign(
      buildJourney(parseJourneyMessage(query, catalogue), catalogue),
      catalogue,
    );
    const changed = structuredClone(plan);
    changed.days[0].title = "Our first day";
    expect(() => assertJourneyDesignUnchanged(changed, plan)).not.toThrow();
    changed.design!.extras[0].description = "Guaranteed free honeymoon dinner";
    expect(() => assertJourneyDesignUnchanged(changed, plan)).toThrow(/advice/);
  });
  it("keeps authored day guidance when sanitising transient Google details", () => {
    const places = [
      {
        id: "live-id",
        title: "Live Place Name",
        note: "Live Google description",
        score: 20,
        interests: ["romance"],
      },
    ];
    const destinations = [{ ...catalogue[0], experiences: [], places }];
    const plan = buildJourney(
      { destinationSlugs: ["jaipur"], nights: 2 },
      destinations,
      [],
      [
        {
          experienceIds: ["jaipur:p:live-id"],
          overview: "Enjoy Live Place Name together.",
          visits: [
            {
              experienceId: "jaipur:p:live-id",
              timeOfDay: "afternoon",
              planningNote: "Allow a quiet afternoon for this visit.",
            },
          ],
        },
      ],
    );
    const stored = persistableJourney(plan);
    expect(JSON.stringify(stored)).not.toContain("Live Place Name");
    expect(JSON.stringify(stored)).not.toContain("Live Google description");
    expect(
      stored.days[0].activities.find((activity) => activity.sourceId)
        ?.planningNote,
    ).toBe("Allow a quiet afternoon for this visit.");
  });
  it("does not expand a region using a hardcoded country-specific route", async () => {
    const { destinations } = await import("../data");
    const result = await planJourney(
      "6 nights honeymoon in Rajasthan",
      planningDestinations(destinations),
    );
    expect(result.plan?.brief.destinationSlugs).toEqual(["rajasthan"]);
    expect(result.plan?.days).toHaveLength(7);
  });
  it("honours the exact route selected in Trip details", async () => {
    const { destinations } = await import("../data");
    const guides = planningDestinations(destinations);
    const current = buildJourney(
      { destinationSlugs: ["rajasthan"], nights: 6 },
      guides,
    );
    const result = await planJourney(
      "Update the edited trip requirements",
      guides,
      current,
      { briefOverride: current.brief },
    );
    expect(result.plan?.brief.destinationSlugs).toEqual(["rajasthan"]);
  });
  it("keeps model-written day detail and follows transfer checks", async () => {
    vi.mocked(modelConfiguration).mockReturnValueOnce({} as never);
    vi.mocked(generateModelResponse).mockResolvedValueOnce({
      text: JSON.stringify({
        message: "Your Rajasthan honeymoon is ready.",
        question: "What are your travel dates?",
        destinationSlugs: null,
        suggestedDestinationSlugs: null,
        nights: null,
        stopNights: null,
        startDate: null,
        budget: null,
        pace: null,
        rooms: null,
        interests: null,
        minStars: null,
        includeFlights: null,
        experienceIds: [],
        notes: null,
        tripTitle: "Royal Rajasthan for two",
        tripSummary: "Heritage and lakes, with evenings together.",
        design: {
          routeReason:
            "Two nights in each city, with the intercity journeys kept as dedicated travel days.",
          travelNotes: [
            "Discuss the transfer arrangements before confirming the route.",
          ],
          extras: [
            {
              title: "Dinner for two",
              description: "Request one private dinner, quoted separately.",
            },
          ],
        },
        days: Array.from({ length: 6 }, (_, index) => ({
          title: "A day together",
          overview: "Time to explore at a pace that suits the two of you.",
          experienceIds: [
            index < 2
              ? `jaipur:${index}`
              : index < 4
                ? `jaisalmer:${index - 2}`
                : `udaipur:${index - 4}`,
          ],
          visits: [
            {
              experienceId:
                index < 2
                  ? `jaipur:${index}`
                  : index < 4
                    ? `jaisalmer:${index - 2}`
                    : `udaipur:${index - 4}`,
              timeOfDay: "morning",
              planningNote:
                "Allow an unhurried visit before pausing for lunch.",
            },
          ],
        })),
      }),
      provider: "openai",
      model: "test",
    } as never);
    const result = await planJourney(query, catalogue, undefined, {
      loadTransfer: async () => "long",
    });
    expect(result.usedModel).toBe(true);
    expect(result.plan?.title).toBe("Royal Rajasthan for two");
    expect(result.plan?.days[1].overview).toContain("the two of you");
    expect(
      result.plan?.days[1].activities.find(
        (activity) => activity.kind === "experience",
      )?.planningNote,
    ).toContain("pausing for lunch");
    expect(
      result.plan?.days[2].activities.some(
        (activity) => activity.kind === "experience",
      ),
    ).toBe(false);
    expect(result.plan?.design?.travelNotes.join(" ")).toMatch(
      /long travel leg/,
    );
  });
  it("rejects model text assigned to the wrong city or transfer day", async () => {
    vi.mocked(modelConfiguration).mockReturnValueOnce({} as never);
    vi.mocked(generateModelResponse).mockResolvedValueOnce({
      text: JSON.stringify({
        message: "An invalid model plan.",
        question: "Dates?",
        destinationSlugs: null,
        suggestedDestinationSlugs: null,
        nights: null,
        startDate: null,
        budget: null,
        pace: null,
        rooms: null,
        interests: null,
        minStars: null,
        includeFlights: null,
        experienceIds: [],
        notes: null,
        tripTitle: "Misaligned fancy headline",
        days: Array.from({ length: 6 }, (_, index) => ({
          day: index + 1,
          destinationSlug:
            index < 1 ? "jaipur" : index < 3 ? "jaisalmer" : "udaipur",
          dayType:
            index === 0 ? "arrival" : index % 2 ? "transfer" : "sightseeing",
          title: "Wrong day",
          overview: "A polished but wrong itinerary.",
          experienceIds: [],
          visits: [],
        })),
      }),
      provider: "openai",
      model: "test",
    } as never);
    const result = await planJourney(query, catalogue);
    expect(result.usedModel).toBe(false);
    expect(result.plan?.title).not.toContain("Misaligned");
    expect(result.plan?.days[1].destinationSlug).toBe("jaipur");
    expect(
      result.plan?.days[1].activities.some(
        (activity) => activity.kind === "transfer",
      ),
    ).toBe(false);
    const sent = JSON.parse(
      vi.mocked(generateModelResponse).mock.calls[0][0].messages[0].content,
    );
    expect(sent.scheduleSkeleton[1]).toMatchObject({
      day: 2,
      destinationSlug: "jaipur",
      dayType: "sightseeing",
    });
    expect(sent.scheduleSkeleton[2]).toMatchObject({
      day: 3,
      destinationSlug: "jaisalmer",
      dayType: "transfer",
    });
  });
  it("keeps a suggested lunch period even when a venue's source copy mentions nightlife", () => {
    const destination = {
      slug: "test-city",
      name: "Test City",
      country: "Japan",
      image: "",
      description: "",
      styles: [],
      experiences: [
        { title: "Vegetarian noodle shop", note: "A late-night noodle shop." },
        { title: "Local art museum", note: "Art exhibitions." },
      ],
    };
    const plan = buildJourney(
      { destinationSlugs: ["test-city"], nights: 2 },
      [destination],
      [],
      [
        { experienceIds: [] },
        {
          experienceIds: ["test-city:0"],
          visits: [
            {
              experienceId: "test-city:0",
              timeOfDay: "afternoon",
              planningNote: "Stop here for lunch.",
            },
          ],
        },
      ],
    );
    expect(
      plan.days[1].activities.find(
        (activity) => activity.sourceId === "test-city:0",
      )?.timeOfDay,
    ).toBe("afternoon");
  });
  it("corrects duplicate model visits and resolves compact IDs in both activities and prose", async () => {
    vi.mocked(modelConfiguration).mockReturnValueOnce({} as never);
    const answer = (
      input: Parameters<typeof generateModelResponse>[0],
      repaired: boolean,
    ) => {
      const sent = JSON.parse(input.messages[0].content);
      const amber = sent.experiences.find(
        (item: { title: string }) => item.title === "Amber Fort",
      ).id;
      const palace = sent.experiences.find(
        (item: { title: string }) =>
          item.title === "City Palace and Jantar Mantar",
      ).id;
      return {
        provider: "openai",
        model: "test",
        text: JSON.stringify({
          message: "Your itinerary is ready.",
          question: "Dates?",
          destinationSlugs: null,
          suggestedDestinationSlugs: null,
          nights: null,
          startDate: null,
          budget: null,
          pace: null,
          rooms: null,
          interests: null,
          minStars: null,
          includeFlights: null,
          experienceIds: [],
          notes: null,
          days: [
            {
              day: 1,
              destinationSlug: "jaipur",
              dayType: "arrival",
              title: "Welcome",
              overview: "Settle in.",
              experienceIds: [palace],
              visits: [],
            },
            {
              day: 2,
              destinationSlug: "jaipur",
              dayType: "sightseeing",
              title: "Heritage",
              overview: "Explore together.",
              experienceIds: [repaired ? amber : palace],
              visits: [
                {
                  experienceId: repaired ? amber : palace,
                  timeOfDay: "morning",
                  planningNote: `Explore this stop after ${palace}.`,
                },
              ],
            },
          ],
        }),
      } as Awaited<ReturnType<typeof generateModelResponse>>;
    };
    vi.mocked(generateModelResponse)
      .mockImplementationOnce(async (input) => answer(input, false))
      .mockImplementationOnce(async (input) => answer(input, true));
    const result = await planJourney("2 nights in Jaipur", catalogue);
    expect(result.usedModel).toBe(true);
    expect(generateModelResponse).toHaveBeenCalledTimes(2);
    const visit = result.plan!.days[1].activities.find(
      (activity) => activity.kind === "experience",
    )!;
    expect(visit.sourceId).toBe("jaipur:0");
    expect(visit.planningNote).toContain("City Palace and Jantar Mantar");
    expect(visit.planningNote).not.toMatch(/E\d{3}/);
    expect(
      vi.mocked(generateModelResponse).mock.calls[1][0].messages.at(-1)!
        .content,
    ).toContain("Duplicate catalogue ID");
  });
});
