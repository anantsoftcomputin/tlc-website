import { journeyStops, type JourneyPlan, type HotelContent } from "@tlc/shared";
import type { PlanningDestination } from "./journey-planner";

import type { TransferCheck } from "./journey-transfers";

export type PlanningHotel = Pick<
  HotelContent,
  | "id"
  | "slug"
  | "name"
  | "destinationSlug"
  | "starRating"
  | "summary"
  | "styleSlugs"
>;

/** Stays come from published TLC records; an itinerary never implies a reservation. */
export function completeJourneyDesign(
  plan: JourneyPlan,
  destinations: PlanningDestination[],
  hotels: PlanningHotel[] = [],
  transfers: TransferCheck[] = [],
): JourneyPlan {
  const names = Object.fromEntries(
    destinations.map((item) => [item.slug, item.name]),
  );
  const stops = journeyStops(plan.brief);
  const romantic = plan.brief.interests.includes("romance");
  const route = stops
    .map(
      (stop) =>
        `${names[stop.destinationSlug] || stop.destinationSlug} (${stop.nights}N)`,
    )
    .join(" → ");
  const stays = stops.flatMap((stop) =>
    hotels
      .filter(
        (hotel) =>
          hotel.destinationSlug === stop.destinationSlug &&
          hotel.starRating >= plan.brief.minStars,
      )
      .sort(
        (a, b) =>
          Number(
            b.styleSlugs?.includes(romantic ? "honeymoon" : "family") || false,
          ) -
            Number(
              a.styleSlugs?.includes(romantic ? "honeymoon" : "family") ||
                false,
            ) || b.starRating - a.starRating,
      )
      .slice(0, 2)
      .map((hotel) => ({
        destinationSlug: stop.destinationSlug,
        sourceId: hotel.id,
        slug: hotel.slug,
        name: hotel.name,
        description: hotel.summary.slice(0, 500),
      })),
  );
  const extras = romantic
    ? [
        {
          title: "A private dinner for two",
          description:
            "Ask TLC to arrange one candlelit dinner at a suitable venue, with the setting, menu and cost agreed before booking.",
        },
        {
          title: "A honeymoon welcome",
          description:
            "Request flowers, a small cake or room decoration at one stay. Each hotel's arrangements and supplement need confirmation.",
        },
        {
          title: "Time together",
          description:
            "Keep an evening free for a quiet meal or a leisurely walk rather than adding another sightseeing stop.",
        },
      ]
    : plan.brief.interests.includes("family")
      ? [
          {
            title: "A family-friendly stay",
            description:
              "Ask for suitable room arrangements and age-appropriate facilities; TLC will check these against the children's ages.",
          },
        ]
      : [];
  const checkedNotes = transfers
    .filter((leg) => leg.roadTravel === "long")
    .map(
      (leg) =>
        `${names[leg.from]} → ${names[leg.to]}: the road-route check indicates a long travel leg. Keep this as a transfer day with no scheduled sightseeing. If that does not suit your holiday, ask TLC to compare another route or confirmed transport options.`,
    );
  return {
    ...plan,
    design: {
      routeReason:
        plan.design?.routeReason ||
        `${route}. ${romantic ? "Mix the signature sights with unhurried evenings for two." : "Keep the visits in each destination together and leave room to enjoy your stay."} ${stops.length > 1 ? "Transfers fall on the first day of each new stop; confirm the travel plan before committing to sightseeing that day." : "Unpack once and explore from the same destination."}`,
      travelNotes: checkedNotes.length
        ? [...checkedNotes, ...(plan.design?.travelNotes || [])].slice(0, 8)
        : plan.design?.travelNotes ||
          (stops.length > 1
            ? stops
                .slice(1)
                .map(
                  (stop, index) =>
                    `${names[stops[index].destinationSlug]} to ${names[stop.destinationSlug]}: reserve time for checkout, the intercity journey and check-in. Any arrival-day outing is optional; TLC will check the route and transport before quoting.`,
                )
            : [
                "Arrival and departure sightseeing depends on your actual flight or train times. Keep these days flexible.",
              ]),
      extras: plan.design?.extras || extras,
      stays,
    },
  };
}

/** A manual day edit may not replace server-authored advice or hotel recommendations. */
export function assertJourneyDesignUnchanged(
  plan: JourneyPlan,
  trusted: JourneyPlan,
) {
  if (JSON.stringify(plan.design) !== JSON.stringify(trusted.design))
    throw new Error("Reload the itinerary before changing its travel advice.");
  const original = new Map(
    trusted.days.flatMap((day) =>
      day.activities.map((activity) => [activity.id, activity] as const),
    ),
  );
  for (const day of plan.days) {
    const before = trusted.days.find((item) => item.id === day.id);
    if (day.overview !== undefined && day.overview !== before?.overview)
      throw new Error("Reload the daily plan before saving.");
    for (const activity of day.activities) {
      const source = original.get(activity.id);
      if (
        activity.planningNote !== source?.planningNote ||
        activity.timeOfDay !== source?.timeOfDay
      )
        throw new Error("Reload the activity advice before saving.");
    }
  }
}
