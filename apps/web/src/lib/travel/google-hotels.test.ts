import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@tlc/integrations", () => ({
  googlePlacesKey: () => "places-key",
  searchPlaces: vi.fn(),
  placeDetails: vi.fn(),
}));
import { searchPlaces } from "@tlc/integrations";
import { vacationBriefSchema, vacationShortlistSchema } from "@tlc/shared";
import {
  findGoogleHotelOptions,
  persistableHotelOptions,
  googleHotelLink,
} from "./google-hotels";

const brief = vacationBriefSchema.parse({
  destinationSlug: "x-tokyo",
  destinationName: "Tokyo",
  destinationCountry: "Japan",
  checkIn: "2027-02-10",
  checkOut: "2027-02-14",
  rooms: [{ adults: 2, childrenAges: [] }],
  minStars: 4,
});
const hotel = {
  id: "google-verified-hotel",
  name: "Tokyo stay",
  address: "Tokyo, Japan",
  rating: 4.7,
  ratingCount: 510,
  types: ["lodging"],
  summary: "Current Google hotel details",
  photoName: "places/google-verified-hotel/photos/photo-reference",
  photoAttributions: [
    {
      displayName: "Property owner",
      uri: "https://maps.google.com/contrib/owner",
    },
  ],
};
afterEach(() => vi.clearAllMocks());
describe("Google hotels while supplier availability is pending", () => {
  it("discovers real hotels for cities outside the catalogue without inventing rates or stars", async () => {
    vi.mocked(searchPlaces).mockResolvedValue([
      hotel,
      { ...hotel, id: "museum", types: ["museum"] },
    ]);
    const result = await findGoogleHotelOptions(brief, "Tokyo, Japan", {
      ratesKey: "",
    });
    expect(searchPlaces).toHaveBeenCalledWith(
      "Hotels in Tokyo, Japan",
      expect.objectContaining({ key: "places-key", includePhotos: true }),
    );
    expect(result.options).toHaveLength(1);
    expect(result.options[0]).toMatchObject({
      source: "google_places",
      availability: "on_request",
      reviewRating: 4.7,
      googlePlaceId: hotel.id,
      photoAttributions: hotel.photoAttributions,
    });
    expect(result.options[0].starRating).toBeUndefined();
    expect(result.options[0].comparisonRate).toBeUndefined();
    expect(result.options[0].image).toContain("photo-reference");
    expect(result.options[0].image).not.toContain("places-key");
  });
  it("sends exact dates and guests to the rate provider and labels returned rates as comparisons", async () => {
    const http = vi.fn(async (_request: RequestInfo | URL) =>
      Response.json({
        properties: [
          {
            name: "A real Tokyo hotel",
            type: "hotel",
            hotel_class: "5-star hotel",
            extracted_hotel_class: 5,
            total_rate: { extracted_lowest: 84000 },
            rate_per_night: { extracted_lowest: 21000 },
            overall_rating: 4.8,
            reviews: 200,
          },
        ],
      }),
    );
    const requested = {
      ...brief,
      rooms: [{ adults: 2, childrenAges: [8] }],
      refundableOnly: true,
    };
    const result = await findGoogleHotelOptions(requested, "Tokyo, Japan", {
      ratesKey: "rate-secret",
      http: http as typeof fetch,
      now: Date.parse("2026-12-04T10:00:00Z"),
    });
    const url = http.mock.calls[0][0] as unknown as URL;
    expect(url.searchParams.get("check_in_date")).toBe("2027-02-10");
    expect(url.searchParams.get("check_out_date")).toBe("2027-02-14");
    expect(url.searchParams.get("children_ages")).toBe("8");
    expect(url.searchParams.get("free_cancellation")).toBe("true");
    expect(result.options[0]).toMatchObject({
      starRating: 5,
      availability: "on_request",
      comparisonRate: {
        amount: 84000,
        basis: "stay",
        currency: "INR",
        checkIn: brief.checkIn,
        checkOut: brief.checkOut,
        checkedAt: "2026-12-04T10:00:00.000Z",
      },
    });
    expect(JSON.stringify(result)).not.toContain("rate-secret");
    expect(() =>
      vacationShortlistSchema.parse({
        searchId: "test",
        brief,
        options: result.options,
        selectedAt: "2026-12-04T10:00:00Z",
      }),
    ).not.toThrow();
  });
  it("does not price multiple rooms or infants using a one-room rate", async () => {
    vi.mocked(searchPlaces).mockResolvedValue([hotel]);
    const http = vi.fn();
    for (const rooms of [
      [
        { adults: 2, childrenAges: [] },
        { adults: 1, childrenAges: [] },
      ],
      [{ adults: 2, childrenAges: [0] }],
    ]) {
      const result = await findGoogleHotelOptions(
        { ...brief, rooms },
        "Tokyo, Japan",
        { ratesKey: "rate-key", http },
      );
      expect(result.options[0].comparisonRate).toBeUndefined();
      expect(result.notices.join(" ")).toMatch(/multiple rooms or infants/);
    }
    expect(http).not.toHaveBeenCalled();
  });
  it("falls back to Places if the rate provider fails", async () => {
    vi.mocked(searchPlaces).mockResolvedValue([hotel]);
    const result = await findGoogleHotelOptions(brief, "Tokyo, Japan", {
      ratesKey: "rate-key",
      http: vi.fn(async () => new Response(null, { status: 503 })),
    });
    expect(result.options[0].source).toBe("google_places");
    expect(result.notices.join(" ")).toMatch(/temporarily unavailable/);
  });
  it("removes invalid price amounts and uses the extracted hotel classification", async () => {
    const result = await findGoogleHotelOptions(brief, "Tokyo, Japan", {
      ratesKey: "rate-key",
      http: vi.fn(async () =>
        Response.json({
          properties: [
            { name: "Three star stay", extracted_hotel_class: 3 },
            {
              name: "Premium stay",
              hotel_class: "5-star hotel",
              extracted_hotel_class: 5,
              total_rate: { extracted_lowest: -50 },
            },
          ],
        }),
      ),
    });
    expect(result.options).toHaveLength(1);
    expect(result.options[0].title).toBe("Premium stay");
    expect(result.options[0].comparisonRate).toBeUndefined();
  });
  it("keeps only durable Place IDs and choices in persistent hotel snapshots", async () => {
    vi.mocked(searchPlaces).mockResolvedValue([hotel]);
    const result = await findGoogleHotelOptions(brief, "Tokyo, Japan", {
      ratesKey: "",
    });
    const saved = persistableHotelOptions(result.options);
    expect(saved[0].googlePlaceId).toBe(hotel.id);
    expect(saved[0].id).toBe(result.options[0].id);
    expect(JSON.stringify(saved)).not.toMatch(
      /Tokyo stay|510|4\.7|photo-reference|Property owner|Current Google/,
    );
  });
  it("provides a rate-check link with date and occupancy context", () => {
    const link = new URL(googleHotelLink("東京 日本", brief));
    expect(link.hostname).toBe("www.google.com");
    expect(link.searchParams.get("q")).toContain(
      "2027-02-10 to 2027-02-14 2 guests 1 rooms",
    );
  });
});
