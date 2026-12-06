import type { DayArtwork } from "./day-artwork";
import "server-only";
import { googlePlacesKey, placeDetails } from "@tlc/integrations";
import type { JourneyPlan } from "@tlc/shared";

export const googlePlaceId = (source = "") =>
  source.match(/^[a-z0-9-]+:p:([A-Za-z0-9_-]+)$/)?.[1];

/** Persist identifiers and the traveller's own choices, not Google's ratings, addresses or editorial copy. */
export function persistableJourney<
  T extends { days: JourneyPlan["days"]; summary?: string },
>(plan: T): T {
  const hasPlaces = plan.days.some((day) =>
    day.activities.some((activity) => googlePlaceId(activity.sourceId)),
  );
  if (!hasPlaces) return plan;
  const names = plan.days
    .flatMap((day) =>
      day.activities
        .filter(
          (activity) =>
            googlePlaceId(activity.sourceId) &&
            activity.title !== "Suggested visit",
        )
        .map((activity) => activity.title),
    )
    .sort((a, b) => b.length - a.length);
  const scrub = (copy: string) =>
    names.reduce(
      (text, name) => text.replaceAll(name, "a sightseeing stop"),
      copy,
    );
  return {
    ...plan,
    ...(plan.summary !== undefined ? { summary: scrub(plan.summary) } : {}),
    days: plan.days.map((day) => ({
      ...day,
      ...(day.overview ? { overview: scrub(day.overview) } : {}),
      title: day.activities
        .filter(
          (activity) =>
            googlePlaceId(activity.sourceId) &&
            activity.title !== "Suggested visit",
        )
        .reduce(
          (title, activity) =>
            title.replaceAll(activity.title, "a sightseeing stop"),
          day.title,
        ),
      activities: day.activities.map((activity) =>
        googlePlaceId(activity.sourceId)
          ? {
              ...activity,
              ...(activity.planningNote
                ? { planningNote: scrub(activity.planningNote) }
                : {}),
              title: "Suggested visit",
              description:
                "Open the Google Maps link for current place details. TLC will confirm timings and tickets.",
            }
          : activity,
      ),
    })),
  };
}

export async function hydrateJourneyPlaces<
  T extends { days: JourneyPlan["days"] },
>(plan: T): Promise<T & { dayImages?: Record<string, DayArtwork> }> {
  const key = googlePlacesKey();
  if (!key) return plan;
  const ids = [
    ...new Set(
      plan.days.flatMap((day) =>
        day.activities
          .map((activity) => googlePlaceId(activity.sourceId))
          .filter((id): id is string => Boolean(id)),
      ),
    ),
  ].slice(0, 120);
  const heroIds = new Set(
    plan.days
      .map((day) =>
        day.activities
          .map((activity) => googlePlaceId(activity.sourceId))
          .find(Boolean),
      )
      .filter(Boolean),
  );
  const places = new Map(
    await Promise.all(
      ids.map(
        async (id) =>
          [
            id,
            await placeDetails(id, {
              key,
              includePhotos: heroIds.has(id),
            }).catch(() => null),
          ] as const,
      ),
    ),
  );
  const dayImages: Record<string, DayArtwork> = {};
  for (const day of plan.days) {
    const place = day.activities
      .map((activity) => places.get(googlePlaceId(activity.sourceId) || ""))
      .find((place) => place?.photoName);
    if (place?.photoName && !dayImages[day.id])
      dayImages[day.id] = {
        src: `/api/places/photo?name=${encodeURIComponent(place.photoName)}`,
        alt: place.name,
        label: place.name,
        attributions: place.photoAttributions,
      };
  }
  return {
    ...plan,
    ...(Object.keys(dayImages).length ? { dayImages } : {}),
    days: plan.days.map((day) => ({
      ...day,
      activities: day.activities.map((activity) => {
        const place = places.get(googlePlaceId(activity.sourceId) || "");
        return place
          ? {
              ...activity,
              title: place.name.slice(0, 180),
              description: [
                place.type || "Place to visit",
                place.summary,
                "Timings and tickets to be confirmed by TLC.",
              ]
                .filter(Boolean)
                .join(". ")
                .slice(0, 1600),
            }
          : activity;
      }),
    })),
  };
}
