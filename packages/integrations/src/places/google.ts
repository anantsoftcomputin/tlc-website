/** Google Places API (New) text search. Server callers only: the key never reaches the browser. */
export type Place = {
  id: string;
  name: string;
  /** Short locality-level address, e.g. "Ubud, Bali". */
  address: string;
  location?: { lat: number; lng: number };
  rating?: number;
  ratingCount?: number;
  /** Google's display label for the main type, e.g. "Hindu temple". */
  type?: string;
  types: string[];
  /** Google's editorial one-liner, when it has one. */
  summary?: string;
  country?: string;
  openingHours?: string[];
  photoAttributions?: { displayName: string; uri?: string }[];
  photoName?: string;
  photoMapsUri?: string;
};

export class PlacesError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "PlacesError";
  }
}

export function googlePlacesKey(
  env: Record<string, string | undefined> = process.env,
) {
  return env.GOOGLE_PLACES_API_KEY?.trim() || null;
}

const fields = [
  "id",
  "displayName",
  "shortFormattedAddress",
  "formattedAddress",
  "location",
  "rating",
  "userRatingCount",
  "primaryTypeDisplayName",
  "types",
  "editorialSummary",
  "businessStatus",
  "regularOpeningHours.weekdayDescriptions",
  "addressComponents",
]
  .map((field) => `places.${field}`)
  .join(",");

type RawPlace = {
  photos?: {
    name?: string;
    googleMapsUri?: string;
    authorAttributions?: { displayName?: string; uri?: string }[];
  }[];
  id?: string;
  displayName?: { text?: string };
  shortFormattedAddress?: string;
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  rating?: number;
  userRatingCount?: number;
  primaryTypeDisplayName?: { text?: string };
  types?: string[];
  editorialSummary?: { text?: string };
  businessStatus?: string;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  addressComponents?: { longText?: string; types?: string[] }[];
};

export async function searchPlaces(
  query: string,
  options: {
    key: string;
    limit?: number;
    languageCode?: string;
    timeoutMs?: number;
    locationBias?: { lat: number; lng: number; radius?: number };
    includePhotos?: boolean;
    http?: typeof fetch;
  },
): Promise<Place[]> {
  const response = await (options.http || fetch)(
    "https://places.googleapis.com/v1/places:searchText",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": options.key,
        "X-Goog-FieldMask":
          fields + (options.includePhotos ? ",places.photos" : ""),
      },
      body: JSON.stringify({
        textQuery: query.slice(0, 300),
        ...(options.locationBias
          ? {
              locationBias: {
                circle: {
                  center: {
                    latitude: options.locationBias.lat,
                    longitude: options.locationBias.lng,
                  },
                  radius: Math.min(
                    50000,
                    Math.max(1, options.locationBias.radius || 30000),
                  ),
                },
              },
            }
          : {}),
        languageCode: options.languageCode || "en",
        maxResultCount: Math.max(1, Math.min(20, options.limit ?? 20)),
      }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 8000),
    },
  );
  if (!response.ok)
    throw new PlacesError(
      `Google Places request failed (${response.status}).`,
      response.status,
    );
  const payload = (await response.json()) as { places?: RawPlace[] };
  return (payload.places || [])
    .filter(
      (place) =>
        place.id &&
        place.displayName?.text &&
        (!place.businessStatus || place.businessStatus === "OPERATIONAL"),
    )
    .map(placeFromRaw);
}

function placeFromRaw(place: RawPlace): Place {
  return {
    id: place.id!,
    name: place.displayName!.text!,
    address: place.shortFormattedAddress || place.formattedAddress || "",
    ...(typeof place.location?.latitude === "number" &&
    typeof place.location.longitude === "number"
      ? {
          location: {
            lat: place.location.latitude,
            lng: place.location.longitude,
          },
        }
      : {}),
    ...(typeof place.rating === "number" ? { rating: place.rating } : {}),
    ...(typeof place.userRatingCount === "number"
      ? { ratingCount: place.userRatingCount }
      : {}),
    ...(place.primaryTypeDisplayName?.text
      ? { type: place.primaryTypeDisplayName.text }
      : {}),
    types: place.types || [],
    ...(place.photos?.[0]?.name ? { photoName: place.photos[0].name } : {}),
    ...(place.photos?.[0]?.googleMapsUri?.startsWith("https://")
      ? { photoMapsUri: place.photos[0].googleMapsUri }
      : {}),
    ...(place.photos?.length
      ? {
          photoAttributions: (place.photos[0].authorAttributions || [])
            .filter((author) => author.displayName)
            .map((author) => ({
              displayName: author.displayName!,
              ...(author.uri?.startsWith("https://")
                ? { uri: author.uri }
                : {}),
            })),
        }
      : {}),
    ...(place.regularOpeningHours?.weekdayDescriptions?.length
      ? { openingHours: place.regularOpeningHours.weekdayDescriptions }
      : {}),
    ...(place.editorialSummary?.text
      ? { summary: place.editorialSummary.text }
      : {}),
    ...(() => {
      const country = place.addressComponents?.find((part) =>
        part.types?.includes("country"),
      )?.longText;
      return country ? { country } : {};
    })(),
  };
}

/** Refresh durable Place IDs with current content; no persistent details cache. */
export async function placeDetails(
  id: string,
  options: {
    key: string;
    http?: typeof fetch;
    timeoutMs?: number;
    includePhotos?: boolean;
  },
): Promise<Place | null> {
  if (!/^[A-Za-z0-9_-]{1,150}$/.test(id)) return null;
  const response = await (options.http || fetch)(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`,
    {
      headers: {
        "X-Goog-Api-Key": options.key,
        "X-Goog-FieldMask":
          fields.replaceAll("places.", "") +
          (options.includePhotos ? ",photos" : ""),
      },
      signal: AbortSignal.timeout(options.timeoutMs ?? 6000),
    },
  );
  if (!response.ok) return null;
  const place = (await response.json()) as RawPlace;
  if (
    !place.id ||
    !place.displayName?.text ||
    (place.businessStatus && place.businessStatus !== "OPERATIONAL")
  )
    return null;
  return placeFromRaw(place);
}
