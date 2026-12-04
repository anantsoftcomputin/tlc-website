import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("./journey-model", () => ({
  modelConfiguration: () => null,
  generateModelResponse: vi.fn(),
}));
import { journeyIntentSchema, type JourneyIntent } from "./journey-intake";
import { planJourney, type PlacesLoader } from "./journey-engine";
import {
  buildJourney,
  onRequestDestinations,
  onRequestSlug,
} from "../travel/journey-planner";

const intent = (overrides: Partial<JourneyIntent>): JourneyIntent =>
  journeyIntentSchema.parse({
    language: "English",
    routeAction: "replace",
    destinations: [],
    suggestions: [],
    themes: null,
    avoid: null,
    mustVisit: null,
    interests: null,
    nights: null,
    originCity: null,
    budget: null,
    pace: null,
    rooms: null,
    question: "",
    ...overrides,
  });
const places = (prefix = "visit") =>
  Array.from({ length: 8 }, (_, i) => ({
    id: `${prefix}-${i}`,
    title: `${prefix} venue ${i}`,
    note: "A sourced place to visit.",
    interests: [],
    score: 20 - i,
    lat: 35 + i * 0.001,
    lng: 139 + i * 0.001,
  }));

describe("worldwide query-driven planning without catalogue destinations", () => {
  it("resolves a city named in ordinary phrasing and sends arbitrary themes to retrieval", async () => {
    const loadPlaces = vi.fn<PlacesLoader>(async () => places("tokyo"));
    const resolvePlace = vi.fn(async () => ({
      name: "Tokyo",
      country: "Japan",
      placeId: "tokyo-id",
    }));
    const result = await planJourney(
      "Tokyo anime cafés and vegetarian street food, four nights from Mumbai",
      [],
      undefined,
      {
        interpret: async () =>
          intent({
            destinations: [{ query: "Tokyo, Japan", nights: 4 }],
            nights: 4,
            originCity: "Mumbai",
            themes: ["anime and manga", "vegetarian street food"],
            avoid: ["nightclubs"],
            mustVisit: ["Ghibli Museum"],
          }),
        resolvePlace,
        loadPlaces,
      },
    );
    expect(result.plan?.brief).toMatchObject({
      destinationSlugs: ["x-tokyo"],
      themes: ["anime and manga", "vegetarian street food"],
      avoid: ["nightclubs"],
      nights: 4,
      originCity: "Mumbai",
    });
    expect(result.plan?.brief.destinationDetails).toEqual([
      { slug: "x-tokyo", name: "Tokyo", country: "Japan", placeId: "tokyo-id" },
    ]);
    expect(loadPlaces.mock.calls[0][1]).toEqual(
      expect.arrayContaining([
        "anime and manga",
        "vegetarian street food",
        "Ghibli Museum",
      ]),
    );
    expect(JSON.stringify(result.plan)).not.toMatch(/Jaipur|Rajasthan/);
  });
  it("keeps unfamiliar cities in the supplied order and honours uneven night allocations", async () => {
    const result = await planJourney(
      "Lima (2N) -> Cusco (3N), archaeology and local food",
      [],
      undefined,
      {
        interpret: async () =>
          intent({
            destinations: [
              { query: "Lima, Peru", nights: 2 },
              { query: "Cusco, Peru", nights: 3 },
            ],
            nights: 5,
            themes: ["archaeology", "local food"],
          }),
        resolvePlace: async (query) => ({
          name: query.split(",")[0],
          country: "Peru",
        }),
        loadPlaces: async (destination) => places(destination.slug),
      },
    );
    expect(result.plan?.brief.destinationSlugs).toEqual(["x-lima", "x-cusco"]);
    expect(result.plan?.brief.stopNights).toEqual([2, 3]);
    expect(result.plan?.days.map((day) => day.destinationSlug)).toEqual([
      "x-lima",
      "x-lima",
      "x-cusco",
      "x-cusco",
      "x-cusco",
      "x-cusco",
    ]);
  });
  it("supports non-Latin destination and venue names without collapsing their identities", async () => {
    const result = await planJourney(
      "京都で建築と庭園を楽しみたい、3泊",
      [],
      undefined,
      {
        interpret: async () =>
          intent({
            destinations: [{ query: "京都 日本", nights: 3 }],
            themes: ["architecture", "Japanese gardens"],
            nights: 3,
          }),
        resolvePlace: async () => ({
          name: "京都",
          country: "Japan",
          placeId: "kyoto-id",
        }),
        loadPlaces: async () =>
          places("京都").map((place, i) => ({
            ...place,
            title: [
              "金閣寺",
              "龍安寺",
              "桂離宮",
              "京都御所",
              "銀閣寺",
              "南禅寺",
              "天龍寺",
              "平安神宮",
            ][i],
          })),
      },
    );
    expect(result.plan?.brief.destinationSlugs[0]).toMatch(/^x-place-/);
    const restored = onRequestDestinations(result.plan?.brief);
    expect(restored[0]).toMatchObject({
      name: "京都",
      country: "Japan",
      placeId: "kyoto-id",
    });
    expect(
      new Set(
        result.plan?.days
          .flatMap((day) => day.activities)
          .filter((activity) => activity.kind === "experience")
          .map((activity) => activity.title),
      ).size,
    ).toBeGreaterThan(2);
  });
  it("offers verified worldwide choices for a theme-only query without choosing for the traveller", async () => {
    const loadPlaces = vi.fn<PlacesLoader>(async () => places());
    const result = await planJourney(
      "I want a jazz and food weekend, suggest somewhere",
      [],
      undefined,
      {
        interpret: async () =>
          intent({
            routeAction: "suggest",
            suggestions: [
              { query: "New Orleans, USA", reason: "Jazz and local food" },
              {
                query: "Lisbon, Portugal",
                reason: "Music and neighbourhood dining",
              },
            ],
            themes: ["jazz", "local food"],
          }),
        resolvePlace: async (query) => ({
          name: query.split(",")[0],
          country: query.split(",")[1].trim(),
        }),
        loadPlaces,
      },
    );
    expect(result.plan).toBeUndefined();
    expect(result.suggestions.map((item) => item.name)).toEqual([
      "New Orleans",
      "Lisbon",
    ]);
    expect(loadPlaces).not.toHaveBeenCalled();
  });
  it("refines a saved worldwide trip without losing its country, dates, party or new theme", async () => {
    const destination = {
      slug: onRequestSlug("Berlin"),
      name: "Berlin",
      country: "Germany",
      image: "",
      description: "",
      styles: [],
      experiences: [],
      places: places("berlin"),
      onRequest: true,
    };
    const current = buildJourney(
      {
        destinationSlugs: [destination.slug],
        nights: 3,
        startDate: "2027-03-10",
        budget: 150000,
        rooms: [{ adults: 2, childrenAges: [8] }],
        destinationDetails: [
          { slug: destination.slug, name: "Berlin", country: "Germany" },
        ],
      },
      [destination],
    );
    const loadPlaces = vi.fn<PlacesLoader>(async () => places("bauhaus"));
    const result = await planJourney(
      "Make this Bauhaus architecture and vegetarian cafés; avoid bars",
      [],
      current,
      {
        interpret: async () =>
          intent({
            routeAction: "keep",
            themes: ["Bauhaus architecture", "vegetarian cafés"],
            avoid: ["bars"],
          }),
        resolvePlace: async () => null,
        loadPlaces,
      },
    );
    expect(result.plan?.brief).toMatchObject({
      destinationSlugs: ["x-berlin"],
      startDate: "2027-03-10",
      budget: 150000,
      rooms: [{ adults: 2, childrenAges: [8] }],
      avoid: ["bars"],
      themes: ["Bauhaus architecture", "vegetarian cafés"],
    });
    expect(loadPlaces.mock.calls[0][0].country).toBe("Germany");
  });
  it("asks for a country when a city is ambiguous and does not substitute another city", async () => {
    const resolvePlace = vi.fn(async () => null);
    const result = await planJourney(
      "Springfield for architecture",
      [],
      undefined,
      {
        interpret: async () =>
          intent({
            routeAction: "clarify",
            question: "Which Springfield and country do you mean?",
          }),
        resolvePlace,
        loadPlaces: async () => [],
      },
    );
    expect(result.plan).toBeUndefined();
    expect(result.question).toContain("Springfield");
    expect(resolvePlace).not.toHaveBeenCalled();
  });
  it("keeps an unverified request instead of fabricating a worldwide itinerary", async () => {
    const result = await planJourney("Visit an obscure place", [], undefined, {
      interpret: async () =>
        intent({
          destinations: [{ query: "Unverified City", nights: 3 }],
          nights: 3,
        }),
      resolvePlace: async () => null,
      loadPlaces: async () => [],
    });
    expect(result.plan).toBeUndefined();
    expect(result.message).toContain("Unverified City");
    expect(result.suggestions).toEqual([]);
  });
  it("keeps same-named cities in different countries separate", async () => {
    const result = await planJourney(
      "4 nights: Paris in France, then Paris in Texas USA",
      [],
      undefined,
      {
        interpret: async () =>
          intent({
            destinations: [
              { query: "Paris, France", nights: 2 },
              { query: "Paris, Texas, USA", nights: 2 },
            ],
            nights: 4,
          }),
        resolvePlace: async (query) => ({
          name: "Paris",
          country: query.includes("France") ? "France" : "United States",
          placeId: query.includes("France") ? "paris-fr" : "paris-tx",
        }),
        loadPlaces: async (destination) => places(destination.slug),
      },
    );
    expect(result.plan?.brief.destinationSlugs).toHaveLength(2);
    expect(new Set(result.plan?.brief.destinationSlugs).size).toBe(2);
    expect(
      result.plan?.brief.destinationDetails.map((item) => item.country),
    ).toEqual(["France", "United States"]);
  });
  it("retains a published city's slug when Google adds its verified identity", async () => {
    const published = {
      slug: "tokyo",
      name: "Tokyo",
      country: "Japan",
      image: "",
      description: "",
      styles: [],
      experiences: [],
    };
    const result = await planJourney(
      "Four nights in Tokyo for anime",
      [published],
      undefined,
      {
        interpret: async () =>
          intent({
            destinations: [{ query: "Tokyo, Japan", nights: 4 }],
            nights: 4,
            themes: ["anime"],
          }),
        resolvePlace: async () => ({
          name: "Tokyo",
          country: "Japan",
          placeId: "tokyo-google-id",
        }),
        loadPlaces: async () => places("tokyo"),
      },
    );
    expect(result.plan?.brief.destinationSlugs).toEqual(["tokyo"]);
    expect(result.plan?.brief.destinationDetails[0].placeId).toBe(
      "tokyo-google-id",
    );
  });
});
