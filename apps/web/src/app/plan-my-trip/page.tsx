import { getSessionUser } from "@/lib/auth/session";
import Link from "next/link";
import type { Metadata } from "next";
import { VacationDesigner } from "@/components/vacation-designer";
import { JourneyWorkspace } from "@/components/journey/journey-workspace";
import { planningDestinations } from "@/lib/travel/planning-destinations";
import { getPublicContent } from "@/lib/public-content";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Plan a holiday with Tara",
  description:
    "Shape your holiday with TLC’s AI assistant. Build and edit a daily itinerary, explore stays and request a personal quote.",
};
export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{
    mode?: string;
    destination?: string;
    plan?: string;
    view?: string;
  }>;
}) {
  const params = await searchParams;
  const user = await getSessionUser();
  const { destinations, trips } = await getPublicContent();
  if (params.mode === "search")
    return (
      <main className="tara-design planner-search-page">
        <Link className="planner-back" href="/plan-my-trip">
          ← Trip planner
        </Link>
        <VacationDesigner destinations={destinations} />
      </main>
    );
  const destination = destinations.find(
    (item) => item.slug === params.destination,
  );
  return (
    <JourneyWorkspace
      destinations={planningDestinations(destinations, trips)}
      initialPrompt={
        destination ? `Plan a relaxed 6-day trip to ${destination.name}` : ""
      }
      initialPlanId={params.plan || ""}
      initialView={params.view === "quote" ? "quote" : "itinerary"}
      openCompanion={params.view === "experiences"}
      signedIn={Boolean(user)}
      companionEnabled={process.env.TLC_EXPERIENCE_CATALOGUE === "true"}
      guestName={user?.name?.trim().split(/\s+/)[0]}
    />
  );
}
