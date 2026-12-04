import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase/admin", () => ({
  isFirebaseAdminConfigured: false,
  getAdminFirestore: vi.fn(),
}));
vi.mock("@tlc/integrations", () => ({
  googlePlacesKey: () => "test-key",
  searchPlaces: vi.fn(),
  placeDetails: vi.fn(),
}));
import { searchPlaces } from "@tlc/integrations";
import {
  loadDestinationPlaces,
  rankPlaces,
  resolveDestination,
} from "./destination-places";
afterEach(() => vi.clearAllMocks());
describe("worldwide place retrieval", () => {
  it("searches specific themes with the verified city/country and location bias", async () => {
    vi.mocked(searchPlaces).mockResolvedValue([
      {
        id: "niche-cafe",
        name: "Anime café",
        country: "Japan",
        address: "Tokyo",
        types: ["cafe"],
        rating: 4.5,
        ratingCount: 12,
      },
    ]);
    await loadDestinationPlaces(
      {
        slug: "test-tokyo",
        name: "Tokyo",
        country: "Japan",
        location: { lat: 35.6, lng: 139.7 },
      },
      ["anime and manga", "vegetarian street food"],
    );
    expect(vi.mocked(searchPlaces).mock.calls.map((call) => call[0])).toEqual(
      expect.arrayContaining([
        "anime and manga in Tokyo, Japan",
        "vegetarian street food in Tokyo, Japan",
      ]),
    );
    expect(vi.mocked(searchPlaces).mock.calls[0][1].locationBias).toEqual({
      lat: 35.6,
      lng: 139.7,
    });
  });
  it("retains niche venues with few reviews and distinct non-Latin names", () => {
    const ranked = rankPlaces([
      {
        interest: "tea ceremony",
        places: [
          {
            id: "tea-1",
            name: "茶室一",
            address: "Kyoto",
            types: ["tea_house"],
            rating: 4.8,
            ratingCount: 8,
          },
          {
            id: "tea-2",
            name: "茶室二",
            address: "Kyoto",
            types: ["tea_house"],
          },
        ],
      },
    ]);
    expect(ranked).toHaveLength(2);
    expect(ranked.every((place) => Number.isFinite(place.score))).toBe(true);
    expect(JSON.stringify(ranked)).not.toContain("undefined");
  });
  it("selects a geographic result rather than a similarly named business", async () => {
    vi.mocked(searchPlaces).mockResolvedValue([
      {
        id: "store",
        name: "Vienna Shop",
        address: "Elsewhere",
        types: ["store"],
      },
      {
        id: "vienna",
        name: "Vienna",
        country: "Austria",
        address: "Austria",
        types: ["locality"],
        location: { lat: 48.2, lng: 16.3 },
      },
    ]);
    expect(await resolveDestination("Vienna, Austria")).toMatchObject({
      name: "Vienna",
      country: "Austria",
      placeId: "vienna",
      location: { lat: 48.2, lng: 16.3 },
    });
  });
  it("does not reuse cached venue results for a same-named city in another country", async () => {
    vi.mocked(searchPlaces).mockImplementation(async (query) => [
      {
        id: query.includes("France") ? "paris-fr-source" : "paris-us-source",
        name: "Local art museum",
        address: query,
        types: ["museum"],
        rating: 4.5,
        ratingCount: 20,
      },
    ]);
    const france = await loadDestinationPlaces(
      {
        slug: "world-paris",
        name: "Paris",
        country: "France",
        placeId: "paris-fr",
      },
      ["art museums"],
    );
    const texas = await loadDestinationPlaces(
      {
        slug: "world-paris",
        name: "Paris",
        country: "United States",
        placeId: "paris-us",
      },
      ["art museums"],
    );
    expect(france[0].id).toBe("paris-fr-source");
    expect(texas[0].id).toBe("paris-us-source");
  });
});
