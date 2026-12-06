import type { JourneyPlan } from "@tlc/shared";
import type { Trip } from "@/types";
/** A view of the published itinerary; never changes a package, booking, or live inventory. */
export function packageDays(
  trip: Pick<
    Trip,
    "slug" | "destination" | "destinationSlug" | "route" | "itinerary" | "image"
  >,
) {
  let location = trip.route[0] || trip.destination;
  const names: Record<string, string> = {};
  const days: JourneyPlan["days"] = trip.itinerary.map((day, index) => {
    const copy = `${day.title} ${day.description}`.toLowerCase();
    const mentions = trip.route
      .map((name) => ({ name, position: copy.lastIndexOf(name.toLowerCase()) }))
      .filter((item) => item.position >= 0)
      .sort((a, b) => a.position - b.position);
    location = mentions.at(-1)?.name || location;
    const slug =
      location
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || trip.destinationSlug;
    names[slug] = location;
    const kind =
      index === trip.itinerary.length - 1 &&
      /depart|fly home|journey home|farewell|check.?out/i.test(day.title)
        ? "departure"
        : index === 0 && /arriv|welcome/i.test(day.title)
          ? "arrival"
          : /transfer|fly to|travel to|head to/i.test(day.title)
            ? "transfer"
            : "experience";
    const highlight = day.description.split(/(?<=[.!?])\s/)[0];
    return {
      id: `${trip.slug}-${day.day}`,
      day: day.day,
      title: day.title,
      destinationSlug: slug,
      activities: [
        {
          id: `${trip.slug}-${day.day}-visit`,
          kind,
          title:
            highlight.length <= 160
              ? highlight
              : `${highlight.slice(0, 150).replace(/\s+\S*$/, "")}…`,
          description: day.description,
          timeOfDay: "flexible",
        },
      ],
    };
  });
  return {
    days,
    names,
    destinationImages: Object.fromEntries(
      Object.keys(names).map((slug) => [slug, trip.image]),
    ),
  };
}
