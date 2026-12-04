import "server-only";
import { createHash } from "node:crypto";
import { googlePlacesKey, placeDetails, searchPlaces } from "@tlc/integrations";
import type { VacationBrief, VacationOption } from "@tlc/shared";

type SearchOptions = {
  placesKey?: string | null;
  ratesKey?: string;
  http?: typeof fetch;
  now?: number;
};
const safeHttps = (value: unknown) => {
  try {
    const url = new URL(String(value));
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
};
export function googleHotelLink(name: string, brief: VacationBrief) {
  const party = brief.rooms.reduce(
    (count, room) => count + room.adults + room.childrenAges.length,
    0,
  );
  const query = `${name} hotels ${brief.checkIn} to ${brief.checkOut} ${party} guests ${brief.rooms.length} rooms`;
  return `https://www.google.com/travel/search?q=${encodeURIComponent(query)}`;
}
const idFor = (value: string) =>
  `google-hotel-${createHash("sha256").update(value).digest("hex").slice(0, 24)}`;

/** Google Places has no nightly hotel rates. A separately configured Hotels data API supplies comparisons. */
export async function findGoogleHotelOptions(
  brief: VacationBrief,
  destination: string,
  options: SearchOptions = {},
) {
  const key =
    options.placesKey === undefined ? googlePlacesKey() : options.placesKey;
  const ratesKey =
    options.ratesKey === undefined
      ? process.env.SERPAPI_API_KEY?.trim()
      : options.ratesKey;
  const http = options.http || fetch;
  const checkedAt = new Date(options.now ?? Date.now()).toISOString();
  const notices: string[] = [];
  const multiRoom =
    brief.rooms.length !== 1 || brief.rooms[0].childrenAges.includes(0);
  if (ratesKey && !multiRoom) {
    try {
      const room = brief.rooms[0];
      const url = new URL("https://serpapi.com/search.json");
      const params: Record<string, string> = {
        engine: "google_hotels",
        q: `${destination} hotels`,
        check_in_date: brief.checkIn,
        check_out_date: brief.checkOut,
        adults: String(room.adults),
        children: String(room.childrenAges.length),
        currency: "INR",
        hl: "en",
        gl: brief.nationality.toLowerCase(),
        api_key: ratesKey,
        hotel_class: Array.from(
          { length: 6 - brief.minStars },
          (_, i) => i + brief.minStars,
        )
          .filter((n) => n >= 2)
          .join(","),
      };
      if (room.childrenAges.length)
        params.children_ages = room.childrenAges.join(",");
      // These filters are supported by Google Hotels; unsupported meal/facility promises stay unconfirmed.
      if (brief.refundableOnly) params.free_cancellation = "true";
      for (const [name, value] of Object.entries(params))
        url.searchParams.set(name, value);
      const response = await http(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
        redirect: "error",
      });
      if (!response.ok) throw new Error("Hotel comparison unavailable");
      const data = (await response.json()) as {
        error?: string;
        properties?: HotelProperty[];
      };
      if (data.error) throw new Error("Hotel comparison unavailable");
      const results = (data.properties || [])
        .filter(
          (hotel) =>
            hotel.name &&
            (!hotel.type || hotel.type === "hotel") &&
            (!hotel.extracted_hotel_class ||
              hotel.extracted_hotel_class >= brief.minStars),
        )
        .slice(0, 8)
        .map((hotel): VacationOption => {
          const total = hotel.total_rate?.extracted_lowest;
          const nightly = hotel.rate_per_night?.extracted_lowest;
          const amount =
            typeof total === "number" && total > 0 ? total : nightly;
          return {
            id: idFor(hotel.property_token || hotel.name!),
            kind: "hotel",
            title: hotel.name!.slice(0, 240),
            description: (
              hotel.description ||
              "Explore this hotel on Google and ask TLC to confirm suitability for your trip."
            ).slice(0, 1800),
            source: "google_hotels",
            image: safeHttps(hotel.images?.[0]?.thumbnail),
            gallery: (hotel.images || [])
              .map((image) => safeHttps(image.thumbnail))
              .filter((url): url is string => Boolean(url))
              .slice(0, 6),
            href: googleHotelLink(`${hotel.name}, ${destination}`, brief),
            availability: "on_request",
            checkedAt,
            starRating: hotel.extracted_hotel_class,
            reviewRating: hotel.overall_rating,
            reviewCount: hotel.reviews,
            reasons: [
              "Found on Google Hotels",
              "TLC will confirm room and booking conditions",
            ],
            details: [
              `Comparison for ${brief.checkIn} to ${brief.checkOut}, ${room.adults} adults${room.childrenAges.length ? ` and ${room.childrenAges.length} children` : ""}, one room.`,
              "Meals, requested facilities and cancellation terms must be verified before booking.",
            ],
            ...(Number.isFinite(amount) && amount! > 0
              ? {
                  comparisonRate: {
                    amount: amount!,
                    currency: "INR",
                    basis:
                      typeof total === "number" && total > 0 ? "stay" : "night",
                    checkIn: brief.checkIn,
                    checkOut: brief.checkOut,
                    checkedAt,
                    taxes: "Check taxes and fees on Google",
                  },
                }
              : {}),
          };
        });
      if (results.length)
        return {
          options: results,
          notices: [
            "Google comparison prices can change. TLC confirms the room, taxes, cancellation rules and final quote before booking.",
          ],
        };
    } catch {
      notices.push(
        "Google price comparison is temporarily unavailable. You can still explore hotels and check rates on Google.",
      );
    }
  }
  if (multiRoom)
    notices.push(
      "TLC will check exact prices for multiple rooms or infants. Comparison links do not confirm the requested occupancy.",
    );
  else if (!ratesKey)
    notices.push(
      "Explore hotels from Google Maps and use “Check rates on Google” for current prices. TLC will confirm your final room rate.",
    );
  if (!key) return { options: [] as VacationOption[], notices };
  try {
    const places = await searchPlaces(`Hotels in ${destination}`, {
      key,
      limit: 12,
      http,
      includePhotos: true,
    });
    const hotels = places
      .filter((place) =>
        place.types.some((type) =>
          [
            "lodging",
            "hotel",
            "resort_hotel",
            "extended_stay_hotel",
            "bed_and_breakfast",
            "guest_house",
          ].includes(type),
        ),
      )
      .slice(0, 8);
    return {
      options: hotels.map((place): VacationOption => ({
        id: idFor(place.id),
        kind: "hotel",
        source: "google_places",
        googlePlaceId: place.id,
        title: place.name.slice(0, 240),
        description: (
          place.summary ||
          "A hotel to explore for your holiday. TLC will check the room category and your requested facilities."
        ).slice(0, 1800),
        location: place.address.slice(0, 180),
        photoAttributions: place.photoAttributions,
        photoMapsUri: place.photoMapsUri,
        image: place.photoName
          ? `/api/hotels/photo?name=${encodeURIComponent(place.photoName)}`
          : undefined,
        href: googleHotelLink(`${place.name}, ${destination}`, brief),
        reviewRating: place.rating,
        reviewCount: place.ratingCount,
        availability: "on_request",
        checkedAt,
        reasons: [
          "Found on Google Maps",
          "Review suitability with your TLC expert",
        ],
        details: [
          "Google review scores are guest ratings, not hotel star classifications.",
          "Hotel class, accessibility, meals, room availability and requested facilities need confirmation.",
        ],
      })),
      notices,
    };
  } catch {
    return {
      options: [] as VacationOption[],
      notices: [
        ...notices,
        "Google hotel discovery is temporarily unavailable. Your TLC expert can source stays for this destination.",
      ],
    };
  }
}
type HotelProperty = {
  name?: string;
  property_token?: string;
  type?: string;
  description?: string;
  hotel_class?: string;
  extracted_hotel_class?: number;
  overall_rating?: number;
  reviews?: number;
  images?: { thumbnail?: string }[];
  rate_per_night?: { extracted_lowest?: number };
  total_rate?: { extracted_lowest?: number };
};

/** Persist durable Place IDs and traveller selections, not copied Google Places content. */
export function persistableHotelOptions(
  options: VacationOption[],
): VacationOption[] {
  return options.map((option) =>
    option.source === "google_places"
      ? {
          id: option.id,
          kind: "hotel",
          source: option.source,
          googlePlaceId: option.googlePlaceId,
          title: "Selected Google hotel",
          description:
            "Open Google for current hotel details. TLC will confirm this stay.",
          availability: "on_request",
          reasons: ["Selected for consultant review"],
          details: [],
        }
      : option,
  );
}
export async function hydrateHotelOptions(
  options: VacationOption[],
  brief: VacationBrief,
) {
  const key = googlePlacesKey();
  return Promise.all(
    options.map(async (option) => {
      if (option.source !== "google_places" || !option.googlePlaceId || !key)
        return option;
      const place = await placeDetails(option.googlePlaceId, {
        key,
        includePhotos: true,
      }).catch(() => null);
      if (!place) return option;
      return {
        ...option,
        title: place.name.slice(0, 240),
        description: (
          place.summary ||
          "TLC will check the room category and facilities for your trip."
        ).slice(0, 1800),
        location: place.address.slice(0, 180),
        reviewRating: place.rating,
        reviewCount: place.ratingCount,
        photoAttributions: place.photoAttributions,
        photoMapsUri: place.photoMapsUri,
        image: place.photoName
          ? `/api/hotels/photo?name=${encodeURIComponent(place.photoName)}`
          : undefined,
        href: googleHotelLink(place.name, brief),
        checkedAt: new Date().toISOString(),
      };
    }),
  );
}
