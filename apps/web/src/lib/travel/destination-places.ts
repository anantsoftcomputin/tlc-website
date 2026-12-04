import "server-only";
import { createHash } from "node:crypto";
import {
  getAdminFirestore,
  isFirebaseAdminConfigured,
} from "@/lib/firebase/admin";
import {
  googlePlacesKey,
  searchPlaces,
  placeDetails,
  type Place,
} from "@tlc/integrations";
import type { PlanningDestination, PlanningPlace } from "./journey-planner";

/** Extra searches for what the traveller enjoys. Interests without a clear public-place search are left out. */
const interestQueries: Record<string, string> = {
  beach: "best beaches in",
  family: "family-friendly attractions and things to do with kids in",
  culture: "temples, heritage sites and museums in",
  adventure: "adventure activities and outdoor experiences in",
  nature: "scenic viewpoints, waterfalls and nature spots in",
  romance: "romantic sunset viewpoints and scenic spots in",
  wellness: "spas and wellness experiences in",
  luxury: "luxury experiences in",
};
/** Businesses that sell travel rather than places to visit. */
const excluded = new Set([
  "lodging",
  "hotel",
  "resort_hotel",
  "travel_agency",
  "tour_agency",
  "car_rental",
  "real_estate_agency",
  "corporate_office",
  "airport",
  "bus_station",
  "train_station",
  "transit_station",
  "taxi_stand",
  "gas_station",
  "bank",
  "atm",
]);
const cache = new Map<string, { at: number; places: PlanningPlace[] }>();
const freshMs = 6 * 3600_000;
const retryMs = 60_000;

export function placesConfigured() {
  return Boolean(googlePlacesKey());
}

/**
 * Confirms a place the traveller named exists and returns Google's spelling of it,
 * so "run of Kutch" becomes "Rann of Kutch". Businesses are not destinations.
 */
export async function resolveDestination(name: string): Promise<{
  name: string;
  country: string;
  placeId: string;
  location?: { lat: number; lng: number };
} | null> {
  const key = googlePlacesKey();
  if (!key) return null;
  const candidates = await searchPlaces(name, { key, limit: 5 }).catch(
    () => [] as Place[],
  );
  const geographic = new Set([
    "locality",
    "administrative_area_level_1",
    "administrative_area_level_2",
    "country",
    "sublocality",
    "sublocality_level_1",
    "natural_feature",
    "national_park",
    "archipelago",
  ]);
  const eligible = candidates.filter(
    (place) =>
      !place.types.some(
        (type) =>
          excluded.has(type) ||
          /restaurant|store|shop|school|hospital/.test(type),
      ),
  );
  const place =
    eligible.find((place) =>
      place.types.some((type) => geographic.has(type)),
    ) || eligible[0];
  if (!place) return null;
  return {
    name: place.name.slice(0, 140),
    country: place.country || "",
    placeId: place.id,
    ...(place.location ? { location: place.location } : {}),
  };
}

/** Turns search results into planner ideas: source-identified, visitable, de-duplicated. */
export function rankPlaces(
  results: { interest?: string; places: Place[] }[],
  limit = 24,
): PlanningPlace[] {
  const found = new Map<string, PlanningPlace>();
  for (const { interest, places } of results)
    for (const place of [...places].sort(
      (a, b) => (b.ratingCount ?? 0) - (a.ratingCount ?? 0),
    )) {
      if (
        place.id.length > 150 ||
        (place.rating !== undefined && place.rating < 3) ||
        place.types.some(
          (type) =>
            excluded.has(type) &&
            !(
              /\b(hotels?|resorts?|stays?|wellness|spa|retreats?)\b/i.test(
                interest || "",
              ) && ["lodging", "hotel", "resort_hotel"].includes(type)
            ),
        )
      )
        continue;
      // Google often lists one sight under several entries; keep the first, best-known one.
      const label = place.name
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
      const existing =
        found.get(place.id) ||
        [...found.values()].find(
          (item) =>
            item.title
              .toLowerCase()
              .replace(/[^\p{L}\p{N}]+/gu, " ")
              .trim() === label,
        );
      if (existing) {
        if (interest && !existing.interests.includes(interest))
          existing.interests.push(interest);
        continue;
      }
      found.set(place.id, {
        id: place.id,
        // Listings typed in capitals read as shouting in an itinerary.
        title: (/[a-z]/.test(place.name)
          ? place.name
          : place.name
              .toLowerCase()
              .replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
        ).slice(0, 180),
        note: [
          `${place.type || "Place to visit"}${place.address ? ` in ${place.address}` : ""}.`,
          place.summary ? place.summary.replace(/\.?$/, ".") : "",
          ...(place.rating !== undefined
            ? [
                `Rated ${place.rating.toFixed(1)}${place.ratingCount !== undefined ? ` by ${place.ratingCount.toLocaleString("en-IN")} Google reviewers` : " on Google"}.`,
              ]
            : []),
          "Timings and tickets to be confirmed by TLC.",
        ]
          .filter(Boolean)
          .join(" ")
          .slice(0, 1600),
        ...(place.location
          ? { lat: place.location.lat, lng: place.location.lng }
          : {}),
        interests: interest ? [interest] : [],
        ...(place.openingHours ? { openingHours: place.openingHours } : {}),
        score: (place.rating || 3) * Math.log10((place.ratingCount || 1) + 1),
      });
    }
  const ranked = [...found.values()].sort((a, b) => b.score - a.score);
  const queries = [
    ...new Set(
      results
        .map((result) => result.interest)
        .filter((interest): interest is string => Boolean(interest)),
    ),
  ].sort(
    (a, b) =>
      Number(Boolean(interestQueries[a])) - Number(Boolean(interestQueries[b])),
  );
  const selected: PlanningPlace[] = [];
  const included = new Set<string>();
  // A popular general category must not crowd out a narrow theme or a low-review local venue.
  while (selected.length < limit) {
    let added = false;
    for (const query of queries) {
      const next = ranked.find(
        (place) => !included.has(place.id) && place.interests.includes(query),
      );
      if (next) {
        included.add(next.id);
        selected.push(next);
        added = true;
      }
      if (selected.length >= limit) break;
    }
    if (!added) break;
  }
  for (const place of ranked) {
    if (selected.length >= limit) break;
    if (!included.has(place.id)) {
      included.add(place.id);
      selected.push(place);
    }
  }
  return selected;
}

/**
 * Real places for one destination from Google Places. Results are held in this server's
 * memory for a few hours. Only Place IDs and our query interests are persisted,
 * so later visits can refresh current details without building a copied Places database.
 * Any failure returns no places, so planning continues from TLC's own collection.
 */
export async function loadDestinationPlaces(
  destination: Pick<
    PlanningDestination,
    "slug" | "name" | "country" | "location" | "placeId"
  >,
  interests: string[] = [],
  options: { persistReferences?: boolean } = {},
): Promise<PlanningPlace[]> {
  const key = googlePlacesKey();
  if (!key) return [];
  const wanted = [
    ...new Set(interests.map((interest) => interest.trim()).filter(Boolean)),
  ].slice(0, 6);
  const identity =
    destination.placeId || `${destination.name}|${destination.country}`;
  const cacheKey = `${destination.slug}|${identity}|${wanted.join(",")}`;
  const cached = cache.get(cacheKey);
  if (
    cached &&
    Date.now() - cached.at < (cached.places.length ? freshMs : retryMs)
  )
    return cached.places;
  const where =
    destination.country &&
    destination.country.toLowerCase() !== destination.name.toLowerCase()
      ? `${destination.name}, ${destination.country}`
      : destination.name;
  const searches = [
    {
      interest: undefined as string | undefined,
      query: `top tourist attractions in ${where}`,
      limit: 20,
    },
    ...wanted.map((interest) => ({
      interest,
      query: interestQueries[interest]
        ? `${interestQueries[interest]} ${where}`
        : `${interest.slice(0, 140)} in ${where}`,
      limit: 10,
    })),
  ];
  const orgId = process.env.TLC_ORG_ID || "tlc-vacations";
  const ref =
    isFirebaseAdminConfigured && options.persistReferences !== false
      ? getAdminFirestore()
          .collection("planningPlaceReferences")
          .doc(
            createHash("sha256").update(`${orgId}:${cacheKey}`).digest("hex"),
          )
      : undefined;
  const stored = ref
    ? await ref
        .get()
        .then((doc) => doc.data())
        .catch(() => undefined)
    : undefined;
  if (
    stored?.orgId === orgId &&
    Array.isArray(stored.placeIds) &&
    Date.parse(stored.refreshedAt) > Date.now() - 7 * 86400000
  ) {
    const refreshed = await Promise.all(
      stored.placeIds
        .slice(0, 24)
        .map((id: string) => placeDetails(id, { key }).catch(() => null)),
    );
    const places = rankPlaces(
      [
        {
          interest: wanted[0],
          places: refreshed.filter((place): place is Place => Boolean(place)),
        },
      ],
      24,
    );
    if (places.length) {
      cache.set(cacheKey, { at: Date.now(), places });
      return places;
    }
  }
  const results = await Promise.all(
    searches.map(async ({ interest, query, limit }) => ({
      interest,
      places: await searchPlaces(query, {
        key,
        limit,
        ...(destination.location ? { locationBias: destination.location } : {}),
      }).catch(() => [] as Place[]),
    })),
  );
  // An entry named after the whole destination is not a sight within it.
  const self = destination.name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const places = rankPlaces(results, 30)
    .filter(
      (place) =>
        place.title
          .toLowerCase()
          .replace(/[^\p{L}\p{N}]+/gu, " ")
          .trim() !== self,
    )
    .slice(0, 24);
  if (ref && places.length)
    await ref
      .set({
        orgId,
        destinationSlug: destination.slug,
        interests: wanted,
        placeIds: places.map((place) => place.id),
        refreshedAt: new Date().toISOString(),
      })
      .catch(() => undefined);
  if (cache.size > 300) cache.clear();
  cache.set(cacheKey, { at: Date.now(), places });
  return places;
}
