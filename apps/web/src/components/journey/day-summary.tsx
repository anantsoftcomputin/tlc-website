"use client";

import { BedDouble, ChevronDown, PlaneTakeoff } from "lucide-react";
import { type JourneyPlan } from "@tlc/shared";
import { TravelImage } from "@/components/ui/travel-image";
import type { DayArtwork } from "@/lib/travel/day-artwork";

const dayDate = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export function DaySummary({
  day,
  location,
  date,
  artwork,
  onSelect,
}: {
  day: JourneyPlan["days"][number];
  location: string;
  date: string | null;
  artwork: DayArtwork;
  onSelect: () => void;
}) {
  const publicActivities = day.activities.filter(
    (activity) => activity.kind !== "note",
  );
  const highlights = publicActivities.filter(
    (activity) => activity.kind !== "free_time",
  );
  const preview = (highlights.length > 1 ? highlights : publicActivities).slice(
    0,
    3,
  );
  const departing = publicActivities.some(
    (activity) => activity.kind === "departure",
  );

  return (
    <summary className="journey-day-summary journal-summary" onClick={onSelect}>
      <span className="journal-scene">
        <span className="day-card-artwork journal-picture">
          <TravelImage
            src={artwork.src}
            alt={artwork.alt}
            fill
            sizes="(max-width: 900px) 100vw, 75vw"
            unoptimized={artwork.src.startsWith("/api/")}
          />
        </span>
        <span className="journal-dateline">
          <strong>Day {day.day}</strong>
          {date && (
            <time dateTime={date}>
              {dayDate.format(new Date(date + "T12:00:00Z"))}
            </time>
          )}
        </span>
        <span className="journal-sheet">
          <span className="journal-story">
            <span className="journal-location">
              {departing ? <PlaneTakeoff size={14} /> : <BedDouble size={14} />}
              {departing ? `Depart ${location}` : `Stay in ${location}`}
            </span>
            <strong className="journal-title">{day.title}</strong>
          </span>
          <span className="journal-caption">
            <span className="journal-highlights">
              {preview.length
                ? preview.map((activity) => activity.title).join(" · ")
                : "Time to explore at your own pace"}
            </span>
            <span className="journal-disclosure">
              <span className="day-card-more">Day details</span>
              <span className="day-card-less">Close details</span>
              <ChevronDown size={15} />
            </span>
          </span>
        </span>
      </span>
    </summary>
  );
}
