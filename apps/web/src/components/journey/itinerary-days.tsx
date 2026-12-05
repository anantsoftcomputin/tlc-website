"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  Route,
  Coffee,
  BedDouble,
  Car,
  PlaneLanding,
  PlaneTakeoff,
  StickyNote,
  MapPin,
  Plus,
  Pencil,
  Check,
  Trash2,
  RefreshCw,
} from "lucide-react";
import { journeyDate, type JourneyPlan } from "@tlc/shared";

type Days = JourneyPlan["days"];
export function ItineraryDays({
  days,
  startDate,
  names = {},
  stops = [],
  onChange,
  onReplace,
}: {
  days: Days;
  startDate: string | null;
  names?: Record<string, string>;
  stops?: { destinationSlug: string; nights: number }[];
  onChange?: (days: Days) => void;
  onReplace?: (activityId: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [activeDay, setActiveDay] = useState(days[0]?.id);
  function showDay(id: string) {
    const section = container.current?.querySelector<HTMLElement>(
      `[id="itinerary-${CSS.escape(id)}"]`,
    );
    const detail = section?.querySelector("details");
    if (detail) detail.open = true;
    setActiveDay(id);
    section?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
      block: "start",
    });
  }
  function expandDays(open: boolean) {
    container.current
      ?.querySelectorAll<HTMLDetailsElement>(".journey-day-content")
      .forEach((day) => {
        day.open = open;
      });
  }
  useEffect(() => {
    let collapsed: HTMLDetailsElement[] = [];
    const before = () => {
      collapsed = Array.from(
        container.current?.querySelectorAll<HTMLDetailsElement>(
          "details:not([open])",
        ) || [],
      );
      collapsed.forEach((day) => {
        day.open = true;
      });
    };
    const after = () => {
      collapsed.forEach((day) => {
        day.open = false;
      });
      collapsed = [];
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  function update(index: number, change: Partial<Days[number]>) {
    const before = days[index].activities
      .filter((activity) => activity.kind === "experience")
      .map((activity) => activity.id)
      .join();
    const after = change.activities
      ?.filter((activity) => activity.kind === "experience")
      .map((activity) => activity.id)
      .join();
    const overview =
      after !== undefined && before !== after ? { overview: undefined } : {};
    onChange?.(
      days.map((day, i) =>
        i === index ? { ...day, ...change, ...overview } : day,
      ),
    );
  }
  return (
    <div className="journey-days" ref={container}>
      <div className="journey-macro-intro">
        <p>
          Start with the big picture. Open any day for timings, experiences and
          travel details.
        </p>
        {stops.length > 0 && (
          <ol
            className="journey-macro-route"
            aria-label="Trip route and nights"
          >
            {stops.map((stop, index) => (
              <li key={`${stop.destinationSlug}-${index}`}>
                {index === 0 ? <Route size={17} /> : <ChevronRight size={16} />}
                <span>
                  {names[stop.destinationSlug] || stop.destinationSlug}{" "}
                  <small>
                    {stop.nights} {stop.nights === 1 ? "night" : "nights"}
                  </small>
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <div className="journey-days-toolbar">
        <nav aria-label="Jump to a day" className="journey-day-jump">
          {days.map((day) => (
            <button
              type="button"
              key={day.id}
              aria-pressed={
                (days.some((item) => item.id === activeDay)
                  ? activeDay
                  : days[0]?.id) === day.id
              }
              onClick={() => showDay(day.id)}
            >
              Day {day.day}
            </button>
          ))}
        </nav>
        <div className="journey-days-actions">
          {onChange && (
            <button
              type="button"
              className="journey-edit-toggle"
              aria-pressed={editing}
              onClick={() => {
                if (!editing) expandDays(true);
                setEditing(!editing);
              }}
            >
              {editing ? <Check size={15} /> : <Pencil size={15} />}
              {editing ? "Done editing" : "Edit itinerary"}
            </button>
          )}
          <button type="button" onClick={() => expandDays(true)}>
            Expand all
          </button>
          <button type="button" onClick={() => expandDays(false)}>
            Collapse all
          </button>
        </div>
      </div>
      {days.map((day, index) => (
        <section
          className="journey-day"
          id={`itinerary-${day.id}`}
          key={day.id}
        >
          <div className="journey-day-marker">
            <b>{day.day}</b>
            <span />
          </div>
          <details className="journey-day-content">
            <summary
              className="journey-day-summary"
              onClick={() => setActiveDay(day.id)}
            >
              <span>
                <small>
                  DAY {day.day}
                  {startDate
                    ? ` · ${new Date(`${journeyDate(startDate, index)}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" })}`
                    : ""}{" "}
                  · {names[day.destinationSlug] || day.destinationSlug}
                </small>
                <b>{day.title}</b>
                <span className="journey-macro-highlights">
                  {day.activities
                    .filter(
                      (activity) =>
                        activity.kind !== "note" &&
                        activity.kind !== "free_time",
                    )
                    .slice(0, 3)
                    .map((activity) => activity.title)
                    .join(" · ") || "Time to explore at your own pace"}
                </span>
                <span className="journey-macro-overnight">
                  {day.activities.some(
                    (activity) => activity.kind === "departure",
                  ) ? (
                    <>
                      <PlaneTakeoff size={14} /> Departure day
                    </>
                  ) : (
                    <>
                      <BedDouble size={14} /> Overnight in{" "}
                      {names[day.destinationSlug] || day.destinationSlug}
                    </>
                  )}
                </span>
              </span>
              <span>
                {
                  day.activities.filter((activity) => activity.kind !== "note")
                    .length
                }{" "}
                {day.activities.filter((activity) => activity.kind !== "note")
                  .length === 1
                  ? "activity"
                  : "activities"}
                <ChevronDown size={20} className="journey-day-chevron" />
              </span>
            </summary>
            {day.overview && (
              <p className="journey-day-overview">{day.overview}</p>
            )}
            {onChange && editing && (
              <header aria-label={`Edit day ${day.day}`}>
                <label className="journey-day-title-edit">
                  <span>
                    Day title <small>Click to edit</small>
                  </span>
                  <input
                    aria-label={`Day ${day.day} title`}
                    value={day.title}
                    maxLength={180}
                    onChange={(event) =>
                      update(index, { title: event.target.value })
                    }
                  />
                </label>
              </header>
            )}
            {day.activities.map((activity, position) => (
              <article
                className={`journey-activity kind-${activity.kind}`}
                key={activity.id}
              >
                <span className="journey-activity-icon">
                  {activity.kind === "free_time" ? (
                    <Coffee size={20} />
                  ) : activity.kind === "arrival" ? (
                    <PlaneLanding size={20} />
                  ) : activity.kind === "departure" ? (
                    <PlaneTakeoff size={20} />
                  ) : activity.kind === "transfer" ? (
                    <Car size={20} />
                  ) : activity.kind === "note" ? (
                    <StickyNote size={20} />
                  ) : (
                    <MapPin size={20} />
                  )}
                </span>
                <div>
                  <span className="journey-activity-kind">
                    {activity.timeOfDay && (
                      <strong>
                        {activity.timeOfDay === "flexible"
                          ? "Flexible timing"
                          : activity.timeOfDay[0].toUpperCase() +
                            activity.timeOfDay.slice(1)}{" "}
                        ·{" "}
                      </strong>
                    )}
                    {
                      {
                        experience: "Explore",
                        free_time: "At your own pace",
                        arrival: "Arrival",
                        departure: "Departure",
                        transfer: "Getting around",
                        note: "Private note",
                      }[activity.kind]
                    }
                  </span>
                  {onChange && editing && activity.kind === "note" ? (
                    <>
                      <input
                        aria-label={`Note title on day ${day.day}`}
                        value={activity.title}
                        maxLength={180}
                        onChange={(event) =>
                          update(index, {
                            activities: day.activities.map((item) =>
                              item.id === activity.id
                                ? { ...item, title: event.target.value }
                                : item,
                            ),
                          })
                        }
                      />
                      <textarea
                        aria-label={`Note details on day ${day.day}`}
                        maxLength={1600}
                        value={activity.description}
                        onChange={(event) =>
                          update(index, {
                            activities: day.activities.map((item) =>
                              item.id === activity.id
                                ? { ...item, description: event.target.value }
                                : item,
                            ),
                          })
                        }
                      />
                    </>
                  ) : (
                    <>
                      <h4>{activity.title}</h4>
                      <p>{activity.planningNote || activity.description}</p>
                      {activity.planningNote && (
                        <details className="journey-source-detail">
                          <summary>About this stop</summary>
                          <p>{activity.description}</p>
                        </details>
                      )}
                    </>
                  )}
                  {activity.kind === "experience" && (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${activity.title} ${names[day.destinationSlug] || day.destinationSlug}`)}${/^[a-z0-9-]+:p:/.test(activity.sourceId || "") ? `&query_place_id=${encodeURIComponent(activity.sourceId!.replace(/^[a-z0-9-]+:p:/, ""))}` : ""}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {/^[a-z0-9-]+:p:/.test(activity.sourceId || "")
                        ? "View on Google Maps"
                        : "Explore on map"}{" "}
                      <ExternalLink size={12} />
                    </a>
                  )}
                  {activity.kind === "experience" && editing && onReplace && (
                    <button
                      type="button"
                      className="journey-replace"
                      onClick={() => onReplace(activity.id)}
                    >
                      <RefreshCw size={13} /> Try a different suggestion
                    </button>
                  )}
                  {activity.kind === "note" && (
                    <small>
                      Your private note · excluded from shared links
                    </small>
                  )}
                </div>
                {onChange && editing && (
                  <div className="journey-activity-controls">
                    <button
                      title="Move up"
                      aria-label={`Move ${activity.title} up`}
                      disabled={position === 0}
                      onClick={() => {
                        const items = [...day.activities];
                        [items[position - 1], items[position]] = [
                          items[position],
                          items[position - 1],
                        ];
                        update(index, { activities: items });
                      }}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      title="Move down"
                      aria-label={`Move ${activity.title} down`}
                      disabled={position === day.activities.length - 1}
                      onClick={() => {
                        const items = [...day.activities];
                        [items[position + 1], items[position]] = [
                          items[position],
                          items[position + 1],
                        ];
                        update(index, { activities: items });
                      }}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      title="Remove"
                      aria-label={`Remove ${activity.title}`}
                      onClick={() =>
                        update(index, {
                          activities: day.activities.filter(
                            (item) => item.id !== activity.id,
                          ),
                        })
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </article>
            ))}
            {!day.activities.some(
              (activity) => activity.kind === "departure",
            ) && (
              <div className="journey-day-overnight">
                <BedDouble size={17} />
                <span>
                  Overnight in{" "}
                  <b>{names[day.destinationSlug] || day.destinationSlug}</b>
                  <small>Stay to be selected and confirmed</small>
                </span>
              </div>
            )}
            {onChange && editing && day.activities.length < 10 && (
              <button
                className="journey-add-note"
                onClick={() =>
                  update(index, {
                    activities: [
                      ...day.activities,
                      {
                        id: crypto.randomUUID(),
                        kind: "note",
                        title: "Your idea",
                        description: "",
                      },
                    ],
                  })
                }
              >
                <Plus size={14} /> Add a note or an idea
              </button>
            )}
          </details>
        </section>
      ))}
      {days.some((day) =>
        day.activities.some((activity) =>
          /^[a-z0-9-]+:p:/.test(activity.sourceId || ""),
        ),
      ) && (
        <p className="journey-places-credit">
          Place names, ratings and map links from Google Maps. Opening times and
          tickets are confirmed by TLC with your quote.
        </p>
      )}
    </div>
  );
}
