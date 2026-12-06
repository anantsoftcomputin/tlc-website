import { journeyStops, type JourneyPlan } from "@tlc/shared";

/** Explain a saved draft without rebuilding it or making availability claims. */
export function answerJourneyQuestion(
  message: string,
  plan: JourneyPlan,
): string | null {
  if (
    !/^(?:what(?:’s|'s| is| are| do| does)?|where|which|why|how (?:many|long|much|do)|tell me about|explain|can you (?:explain|tell))\b/i.test(
      message.trim(),
    ) ||
    /\b(?:what if|how about|change|replace|add|remove|switch|make it)\b/i.test(
      message,
    )
  )
    return null;
  const names = Object.fromEntries(
    plan.brief.destinationDetails.map((item) => [item.slug, item.name]),
  );
  const name = (slug: string) =>
    names[slug] || slug.replace(/^x-/, "").replaceAll("-", " ");
  const dayNumber = /\bday\s+(\d{1,2})\b/i.exec(message)?.[1];
  if (dayNumber) {
    const day = plan.days.find((item) => item.day === Number(dayNumber));
    if (!day)
      return `This itinerary has ${plan.days.length} days. Which day would you like to explore?`;
    return `Day ${day.day}: ${day.title}. ${day.activities
      .filter((item) => item.kind !== "note")
      .map(
        (item) =>
          `${item.timeOfDay && item.timeOfDay !== "flexible" ? `${item.timeOfDay}: ` : ""}${item.title}`,
      )
      .join(
        "; ",
      )}.${day.activities.some((item) => item.kind === "departure") ? " This is your departure day." : ` Overnight in ${name(day.destinationSlug)}; the stay is still to be confirmed.`}`;
  }
  if (/\b(?:route|stay|sleep|overnight|nights|long|days)\b/i.test(message))
    return `${plan.days.length} days and ${plan.brief.nights} nights: ${journeyStops(
      plan.brief,
    )
      .map(
        (stop) =>
          `${name(stop.destinationSlug)} (${stop.nights} ${stop.nights === 1 ? "night" : "nights"})`,
      )
      .join(
        " → ",
      )}. ${plan.design?.routeReason || "The route follows your current trip preferences."} Hotels and transport remain to be confirmed by TLC.`;
  if (
    /\b(?:budget|cost|price|included|inclusions|flights|hotel)\b/i.test(message)
  )
    return `${plan.brief.budget ? `Your total budget is ₹${plan.brief.budget.toLocaleString("en-IN")}. This is your requested budget, not a quoted price. ` : "You haven’t set a total budget yet. "}${plan.brief.includeFlights ? "Flights are requested in your quote." : "Flights are not currently requested."} No stays, transport or experiences are reserved. Open Stays & flights to compare options, or request a TLC quote for confirmed inclusions and costs.`;
  return `Your draft: ${plan.summary} Ask about a day, your route, nights or requested services. TLC can help verify opening times, accessibility and booking details. Your itinerary hasn’t changed.`;
}
