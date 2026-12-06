import type { JourneyBrief } from "@tlc/shared";
import {
  parseJourneyMessage,
  type PlanningDestination,
} from "./journey-planner";
import { positiveTravelRequest } from "./request-language";
import { tripContextSchema } from "../validation/trip-context";

export type TravelMessage = { role: "user" | "assistant"; content: string };

/** User decisions, in order. Assistant suggestions never become trip constraints. */
export function travelConversation(
  turns: TravelMessage[],
  destinations: PlanningDestination[],
  current: Partial<JourneyBrief> = {},
) {
  let brief = { ...current };
  const userTurns = turns.filter((turn) => turn.role === "user");
  for (const turn of userTurns) {
    const patch = parseJourneyMessage(turn.content, destinations, brief);
    if (patch.avoid?.length) {
      const remaining = brief.destinationSlugs?.filter(
        (slug) =>
          !patch.avoid!.some((value) =>
            [slug, destinations.find((item) => item.slug === slug)?.name].some(
              (name) => name?.toLowerCase() === value.toLowerCase(),
            ),
          ),
      );
      if (remaining && remaining.length !== brief.destinationSlugs?.length) {
        brief.destinationSlugs = remaining;
        brief.requestedDestinations = remaining.map(
          (slug) => destinations.find((item) => item.slug === slug)!.name,
        );
      }
    }
    if (patch.requestedDestinations?.length && !patch.destinationSlugs?.length)
      brief = { ...brief, destinationSlugs: [] };
    if (patch.destinationSlugs?.length && !patch.requestedDestinations)
      patch.requestedDestinations = patch.destinationSlugs.map(
        (slug) => destinations.find((item) => item.slug === slug)!.name,
      );
    if (
      patch.destinationSlugs &&
      patch.destinationSlugs.join() !== brief.destinationSlugs?.join()
    )
      delete brief.stopNights;
    brief = { ...brief, ...patch };
  }
  const names = brief.destinationSlugs?.length
    ? brief.destinationSlugs.map(
        (slug) => destinations.find((item) => item.slug === slug)?.name || slug,
      )
    : brief.requestedDestinations || [];
  // Keep preference wording, but replace historical destination mentions with the resolved route.
  let searchText = userTurns
    .map((turn) => positiveTravelRequest(turn.content))
    .join(" ");
  for (const destination of destinations) {
    for (const alias of [
      destination.name,
      destination.slug,
      ...(destination.aliases || []),
    ])
      searchText = searchText.replace(
        new RegExp(
          `\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
          "gi",
        ),
        " ",
      );
  }
  return {
    brief,
    names,
    searchText: `${names.join(" ")} ${searchText}`,
    named: names.length > 0,
  };
}

/** A bounded transcript survives navigation; the server still validates every field. */
export function readPlanningHandoff(value: string | null): TravelMessage[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (parsed.version !== 1 || !Array.isArray(parsed.messages)) return [];
    return parsed.messages
      .slice(-12)
      .filter(
        (item: TravelMessage) =>
          (item.role === "user" || item.role === "assistant") &&
          typeof item.content === "string" &&
          item.content.length <= 4000,
      );
  } catch {
    return [];
  }
}

export function readHandoffTripContext(
  value: string | null,
): Partial<JourneyBrief> | undefined {
  if (!value) return undefined;
  try {
    const handoff = JSON.parse(value);
    if (handoff.version !== 1) return undefined;
    const parsed = tripContextSchema.safeParse(handoff.tripContext);
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
