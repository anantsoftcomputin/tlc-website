"use client";
import { useEffect, useState } from "react";
import { PlanningLoader } from "@/components/journey/planning-loader";

/** Visible while the route is awaiting its server data, before the workspace hydrates. */
export default function PlanningPageLoading() {
  const [query, setQuery] = useState("Your next holiday");
  useEffect(() => {
    let idea = new URLSearchParams(window.location.hash.slice(1)).get("idea");
    try {
      idea ||= sessionStorage.getItem("tlc-planner-prompt");
    } catch {}
    if (idea) setQuery(idea);
  }, []);
  return (
    <main className="planner-route-loading" aria-busy="true">
      <PlanningLoader
        query={query}
        phase="starting"
        signedIn={false}
        loginHref="/login?next=%2Fplan-my-trip"
        onLogin={() => {}}
      />
    </main>
  );
}
