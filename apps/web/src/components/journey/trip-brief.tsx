"use client";
import { onRequestName } from "@/lib/travel/journey-planner";
import type { JourneyRecord } from "@tlc/shared";
export function TripBrief({
  record,
  names,
  disabled,
  onEdit,
}: {
  record: JourneyRecord;
  names: Record<string, string>;
  disabled: boolean;
  onEdit: () => void;
}) {
  const { brief } = record.plan;
  const known = record.provenance?.confirmedFields || [];
  const adults = brief.rooms.reduce((sum, room) => sum + room.adults, 0);
  const children = brief.rooms.flatMap((room) => room.childrenAges).length;
  const facts = [
    [
      "Your route",
      brief.destinationSlugs.map((slug) => names[slug] || onRequestName(slug)).join(" · "),
      false,
    ],
    [
      "When",
      brief.startDate
        ? `${new Date(`${brief.startDate}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })} · ${brief.nights} nights`
        : `${brief.nights} nights · dates flexible`,
      !known.includes("nights"),
    ],
    [
      "Travellers",
      `${adults} ${adults === 1 ? "adult" : "adults"}${children ? ` · ${children} ${children === 1 ? "child" : "children"}` : ""} · ${brief.rooms.length} ${brief.rooms.length === 1 ? "room" : "rooms"}`,
      !known.includes("rooms"),
    ],
    [
      "Total budget",
      brief.budget
        ? `₹${brief.budget.toLocaleString("en-IN")}`
        : "Add your budget",
      false,
    ],
  ];
  return (
    <section className="journey-brief-card" aria-label="Your trip requirements">
      <header>
        <div>
          <small>THE DETAILS TARA IS WORKING WITH</small>
          <h2>Your trip, at a glance</h2>
        </div>
        <button disabled={disabled} onClick={onEdit}>
          Edit details
        </button>
      </header>
      <div>
        {facts.map(([label, value, assumed]) => (
          <button disabled={disabled} key={String(label)} onClick={onEdit}>
            <small>{String(label)}</small>
            <b>{String(value)}</b>
            {assumed && <em>Starting assumption · please confirm</em>}
          </button>
        ))}
      </div>
      {brief.themes?.length > 0 && (
        <p className="journey-brief-theme">
          <b>Your focus</b> {brief.themes.join(" · ")}
        </p>
      )}
      {record.provenance?.needsChildAges && (
        <p role="status">
          Add each child’s age in Trip details before searching hotel
          availability.
        </p>
      )}
    </section>
  );
}
