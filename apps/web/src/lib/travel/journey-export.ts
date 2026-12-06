import { publicJourney, journeyStops, type JourneyPlan } from "@tlc/shared";
import { activityCopy } from "./activity-copy";

/** Export the same public projection as a share link; private notes and budget stay out. */
export function journeyText(plan: JourneyPlan, names: Record<string, string>) {
  const snapshot = publicJourney(plan);
  const route = journeyStops(plan.brief)
    .map(
      (stop) =>
        `${names[stop.destinationSlug] || stop.destinationSlug} (${stop.nights}N)`,
    )
    .join(" → ");
  const lines = [
    snapshot.title,
    `${snapshot.nights} nights / ${snapshot.days.length} days`,
    route,
    "",
    snapshot.summary,
  ];
  if (snapshot.design?.routeReason)
    lines.push("", "WHY THIS ROUTE", snapshot.design.routeReason);
  for (const day of snapshot.days) {
    lines.push("", `DAY ${day.day}: ${day.title}`);
    if (day.overview) lines.push(day.overview);
    for (const activity of day.activities) {
      const period =
        activity.timeOfDay && activity.timeOfDay !== "flexible"
          ? `${activity.timeOfDay[0].toUpperCase()}${activity.timeOfDay.slice(1)} · `
          : "";
      lines.push(`• ${period}${activity.title}: ${activityCopy(activity)}`);
    }
    if (!day.activities.some((activity) => activity.kind === "departure"))
      lines.push(
        `Overnight: ${names[day.destinationSlug] || day.destinationSlug} · stay to be selected`,
      );
  }
  if (snapshot.design?.travelNotes.length)
    lines.push(
      "",
      "TRAVEL NOTES",
      ...snapshot.design.travelNotes.map((note) => `• ${note}`),
    );
  if (snapshot.design?.extras.length)
    lines.push(
      "",
      "OPTIONAL EXTRAS · NOT INCLUDED",
      ...snapshot.design.extras.map(
        (extra) => `• ${extra.title}: ${extra.description}`,
      ),
    );
  if (snapshot.design?.stays.length)
    lines.push(
      "",
      "STAYS TO CONSIDER · SUBJECT TO AVAILABILITY",
      ...snapshot.design.stays.map(
        (stay) =>
          `• ${names[stay.destinationSlug] || stay.destinationSlug}: ${stay.name} — ${stay.description}`,
      ),
    );
  lines.push(
    "",
    "Suggested itinerary by TLC Holidays. Transport, stays, meals, activities, inclusions and prices are confirmed separately in your quote.",
  );
  return lines.join("\n");
}
