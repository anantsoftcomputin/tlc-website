"use client";
import { useEffect, useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { journeyDate } from "@tlc/shared";
type CalendarDay = { id: string; day: number; title: string };
export function TripCalendar({
  days,
  startDate,
  onSelect,
  onDates,
}: {
  days: CalendarDay[];
  startDate: string | null;
  onSelect: (id: string) => void;
  onDates?: () => void;
}) {
  const [month, setMonth] = useState(() =>
    startDate ? startDate.slice(0, 7) : new Date().toISOString().slice(0, 7),
  );
  useEffect(() => {
    if (startDate) setMonth(startDate.slice(0, 7));
  }, [startDate]);
  const [year, number] = month.split("-").map(Number),
    first = new Date(Date.UTC(year, number - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7,
    total = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const dates = new Map(
    startDate
      ? days.map((day, index) => [journeyDate(startDate, index), day])
      : [],
  );
  function shift(amount: number) {
    const date = new Date(Date.UTC(year, number - 1 + amount, 1));
    setMonth(date.toISOString().slice(0, 7));
  }
  const label = first.toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return (
    <details className="trip-calendar-card">
      <summary aria-label="Your trip calendar">
        <CalendarDays size={18} />
        <span>
          <b>Your trip calendar</b>
          <small>
            {startDate
              ? `${days.length} days · ${new Date(`${startDate}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`
              : "Dates still flexible"}
          </small>
        </span>
        <ChevronDown size={18} />
      </summary>
      <div className="trip-calendar-body">
        <header>
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => shift(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <b aria-live="polite">{label}</b>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => shift(1)}
          >
            <ChevronRight size={18} />
          </button>
        </header>
        {!startDate && (
          <p>
            {onDates
              ? "Choose a start date to see your days on the calendar."
              : "This itinerary has flexible dates. Follow the numbered days below."}
          </p>
        )}
        <div className="trip-calendar-grid" aria-label={label}>
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <span key={d} className="calendar-weekday">
              {d}
            </span>
          ))}
          {Array.from({ length: offset }, (_, i) => (
            <span key={`blank-${i}`} aria-hidden="true" />
          ))}
          {Array.from({ length: total }, (_, i) => {
            const date = `${month}-${String(i + 1).padStart(2, "0")}`,
              day = dates.get(date);
            return day ? (
              <button
                type="button"
                key={date}
                className="is-trip-date"
                aria-label={`${i + 1} ${label}, day ${day.day}: ${day.title}`}
                onClick={() => onSelect(day.id)}
              >
                <b>{i + 1}</b>
                <small>D{day.day}</small>
              </button>
            ) : (
              <span key={date} className="calendar-date">
                {i + 1}
              </span>
            );
          })}
        </div>
        <footer>
          <span>
            <i /> Tap a trip date to explore that day
          </span>
          {onDates && (
            <button type="button" onClick={onDates}>
              {startDate ? "Change dates" : "Set dates"}
              <ChevronRight size={14} />
            </button>
          )}
        </footer>
      </div>
    </details>
  );
}
