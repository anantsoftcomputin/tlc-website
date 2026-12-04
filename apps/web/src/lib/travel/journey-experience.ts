import {
  journeyVacationMismatch,
  type JourneyPlan,
  type JourneyAlternative,
  type VacationShortlist,
} from "@tlc/shared";
import {
  buildJourney,
  preserveJourneyNotes,
  type PlanningDestination,
} from "./journey-planner";

import { completeJourneyDesign } from "./journey-design";

export const journeyStyles = [
  {
    id: "relaxed",
    label: "Take it slow",
    description: "More breathing room, fewer outings and time to linger.",
  },
  {
    id: "balanced",
    label: "A little of everything",
    description: "A balance of signature sights and time to yourself.",
  },
  {
    id: "active",
    label: "See more",
    description: "Fuller sightseeing days for travellers who enjoy exploring.",
  },
] as const;

export function journeyAlternatives(
  plan: JourneyPlan,
  destinations: PlanningDestination[],
): JourneyAlternative[] {
  return journeyStyles.map((style) => ({
    ...style,
    plan:
      style.id === plan.brief.pace
        ? plan
        : (() => {
            const alternative = completeJourneyDesign(
              preserveJourneyNotes(
                plan,
                buildJourney({ ...plan.brief, pace: style.id }, destinations),
              ),
              destinations,
            );
            return {
              ...alternative,
              design: {
                ...alternative.design!,
                stays: plan.design?.stays || [],
              },
            };
          })(),
  }));
}

export function compatibleShortlists(
  plan: JourneyPlan,
  shortlists: VacationShortlist[],
) {
  return shortlists.filter(
    (item) => !journeyVacationMismatch(plan.brief, item.brief),
  );
}

export function journeyChanges(
  before: JourneyPlan | undefined,
  after: JourneyPlan,
): string[] {
  if (!before) return ["Your first itinerary is ready"];
  const changes: string[] = [];
  if (
    before.brief.destinationSlugs.join() !== after.brief.destinationSlugs.join()
  )
    changes.push("Route updated");
  if (
    before.brief.nights !== after.brief.nights ||
    before.brief.startDate !== after.brief.startDate ||
    JSON.stringify(before.brief.stopNights) !==
      JSON.stringify(after.brief.stopNights)
  )
    changes.push("Travel dates or nights updated");
  if (before.brief.pace !== after.brief.pace)
    changes.push(`Pace changed to ${after.brief.pace}`);
  if (JSON.stringify(before.brief.rooms) !== JSON.stringify(after.brief.rooms))
    changes.push("Travellers updated");
  if (before.brief.budget !== after.brief.budget)
    changes.push("Budget updated");
  if (before.brief.minStars !== after.brief.minStars)
    changes.push("Hotel preference updated");
  if (before.brief.includeFlights !== after.brief.includeFlights)
    changes.push("Flight request updated");
  if (JSON.stringify(before.days) !== JSON.stringify(after.days))
    changes.push("Daily schedule updated");
  if (
    !changes.length &&
    JSON.stringify(before.brief) !== JSON.stringify(after.brief)
  )
    changes.push("Trip preferences updated");
  return changes;
}
