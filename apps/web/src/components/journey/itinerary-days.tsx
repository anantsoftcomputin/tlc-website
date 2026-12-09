"use client";
import { onRequestName } from "@/lib/travel/journey-planner";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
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
import { DaySummary } from "./day-summary";
import { NoteButton } from "@/components/notes/travel-notebook";
import { dayArtwork, type DayArtwork } from "@/lib/travel/day-artwork";
import { TripCalendar } from "./trip-calendar";
import { activityCopy } from "@/lib/travel/activity-copy";

type Days = JourneyPlan["days"];
export function ItineraryDays({
  days,
  startDate,
  names = {},
  destinationImages = {},
  dayImages = {},
  companionSchedule,
  noteKey,
  noteHref,
  onDates,
  stops = [],
  onChange,
  onReplace,
  onAsk,
  onSave,
  dirty = false,
}: {
  days: Days;
  startDate: string | null;
  names?: Record<string, string>;
  destinationImages?: Record<string, string>;
  dayImages?: Record<string, DayArtwork>;
  companionSchedule?: import("@tlc/shared").JourneyRecord["companionSchedule"];
  noteKey?: string;
  noteHref?: string;
  onDates?: () => void;
  stops?: { destinationSlug: string; nights: number }[];
  onChange?: (days: Days) => void;
  onReplace?: (activityId: string) => void;
  onAsk?: (day: Days[number]) => void;
  onSave?: () => void;
  dirty?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [activeDay, setActiveDay] = useState(days[0]?.id);
  useEffect(() => {
    const node = container.current;
    if (!node || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) => a.boundingClientRect.top - b.boundingClientRect.top,
          )[0];
        const id = visible?.target
          .closest(".journey-day")
          ?.id.replace("itinerary-", "");
        if (id) setActiveDay(id);
      },
      {
        root: node.closest(".journey-canvas"),
        rootMargin: "-60px 0px -50% 0px",
        threshold: 0,
      },
    );
    node
      .querySelectorAll(".journey-day-summary")
      .forEach((day) => observer.observe(day));
    return () => observer.disconnect();
  }, [days]);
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
  function turnPage(from: number, to: number) {
    const cards = container.current?.querySelectorAll<HTMLDetailsElement>(
      ".journey-day-content",
    );
    if (!cards?.[to]) return;
    cards[from].open = false;
    showDay(days[to].id);
    cards[to].querySelector("summary")?.focus({ preventScroll: true });
  }
  const openedHash = useRef("");
  useEffect(() => {
    const openHash = () => {
      const hash = window.location.hash;
      if (hash === openedHash.current) return;
      let id = "";
      try {
        id = decodeURIComponent(hash.replace(/^#itinerary-/, ""));
      } catch {
        return;
      }
      if (hash.startsWith("#itinerary-") && days.some((day) => day.id === id)) {
        openedHash.current = hash;
        showDay(id);
      }
    };
    openHash();
    window.addEventListener("hashchange", openHash);
    return () => window.removeEventListener("hashchange", openHash);
    // Day anchors open the existing card; edits must not restart scrolling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);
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
  const visits: { first: Days[number]; last: Days[number] }[] = [];
  for (const day of days) {
    const previous = visits.at(-1);
    if (previous?.first.destinationSlug === day.destinationSlug)
      previous.last = day;
    else visits.push({ first: day, last: day });
  }
  const stopsMatchVisits =
    !stops.length ||
    (stops.length === visits.length &&
      stops.every(
        (stop, index) =>
          stop.destinationSlug === visits[index].first.destinationSlug,
      ));
  return (
    <div className="journey-days" ref={container}>
      <div
        className={`journey-macro-intro ${Math.max(stops.length, visits.length) < 2 ? "is-single-stop" : ""}`}
      >
        {visits.length > 1 && stopsMatchVisits ? (
          <ol
            className="journey-macro-route journal-route"
            aria-label="Destinations by day"
          >
            {visits.map(({ first, last }, index) => {
              const location =
                names[first.destinationSlug] ||
                onRequestName(first.destinationSlug);
              const stop = stops[index];
              return (
                <li key={first.id}>
                  <button type="button" onClick={() => showDay(first.id)}>
                    <span>
                      {first.day === last.day
                        ? `Day ${first.day}`
                        : `Days ${first.day}–${last.day}`}
                    </span>
                    <strong>{location}</strong>
                    {stop?.destinationSlug === first.destinationSlug && (
                      <small>
                        {stop.nights} {stop.nights === 1 ? "night" : "nights"}
                      </small>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          stops.length > 0 && (
            <ol
              className="journey-macro-route"
              aria-label="Trip route and nights"
            >
              {stops.map((stop, index) => (
                <li key={`${stop.destinationSlug}-${index}`}>
                  {index === 0 ? (
                    <Route size={17} />
                  ) : (
                    <ChevronRight size={16} />
                  )}
                  <span>
                    {names[stop.destinationSlug] ||
                      onRequestName(stop.destinationSlug)}{" "}
                    <small>
                      {stop.nights} {stop.nights === 1 ? "night" : "nights"}
                    </small>
                  </span>
                </li>
              ))}
            </ol>
          )
        )}
      </div>
      <div className="journey-day-controls">
        <div className="journey-days-toolbar">
          <label className="journey-day-select">
            <span>Jump to</span>
            <select
              aria-label="Jump to a day"
              value={
                days.some((day) => day.id === activeDay)
                  ? activeDay
                  : days[0]?.id
              }
              onChange={(event) => showDay(event.target.value)}
            >
              {days.map((day) => (
                <option key={day.id} value={day.id}>
                  Day {day.day}
                </option>
              ))}
            </select>
          </label>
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
                aria-label={
                  editing
                    ? dirty && onSave
                      ? "Save itinerary"
                      : "Done editing"
                    : "Edit itinerary"
                }
                onClick={() => {
                  if (!editing) expandDays(true);
                  if (editing && dirty) onSave?.();
                  setEditing(!editing);
                }}
              >
                {editing ? <Check size={15} /> : <Pencil size={15} />}
                {editing
                  ? dirty && onSave
                    ? "Save itinerary"
                    : "Done editing"
                  : "Edit"}
              </button>
            )}
            <details className="journey-view-options">
              <summary>
                View <ChevronDown size={14} />
              </summary>
              <div>
                <button type="button" onClick={() => expandDays(true)}>
                  Expand all
                </button>
                <button type="button" onClick={() => expandDays(false)}>
                  Collapse all
                </button>
              </div>
            </details>
          </div>
        </div>
        <TripCalendar
          days={days}
          startDate={startDate}
          onSelect={showDay}
          onDates={onDates}
        />
      </div>
      <div className="journey-day-grid journal-stack">
        {days.map((day, index) => {
          const artwork =
            dayImages[day.id] || dayArtwork(day, destinationImages);
          return (
            <section
              className="journey-day"
              id={`itinerary-${day.id}`}
              key={day.id}
            >
              {noteKey && (
                <div className="day-card-note">
                  <NoteButton
                    context={{
                      key: `journey:${noteKey}:day:${day.id}`,
                      title: `Day ${day.day} · ${day.title}`,
                      href:
                        (noteHref
                          ? `${noteHref.split("#")[0]}#itinerary-${day.id}`
                          : undefined) ||
                        `/plan-my-trip${noteKey !== "draft" ? `?plan=${encodeURIComponent(noteKey)}` : ""}#itinerary-${day.id}`,
                    }}
                  />
                </div>
              )}
              <details className="journey-day-content">
                <DaySummary
                  day={day}
                  location={
                    names[day.destinationSlug] ||
                    onRequestName(day.destinationSlug)
                  }
                  date={startDate ? journeyDate(startDate, index) : null}
                  artwork={artwork}
                  onSelect={() => setActiveDay(day.id)}
                />
                {startDate && companionSchedule && (
                  <>
                    {companionSchedule.windows
                      .filter((w) => w.date === journeyDate(startDate, index))
                      .map((w) => (
                        <p key={w.id}>
                          <strong>
                            {w.start}–{w.end} · {w.title}
                          </strong>{" "}
                          · Protected time
                        </p>
                      ))}
                    {companionSchedule.selected
                      .filter(
                        (s) =>
                          s.destination === day.destinationSlug &&
                          s.date === journeyDate(startDate, index),
                      )
                      .sort((a, b) => a.time.localeCompare(b.time))
                      .map((s) => (
                        <p key={s.id}>
                          <strong>
                            {s.time} {s.zone} · {s.title}
                          </strong>{" "}
                          · {s.duration} min · Planned session
                        </p>
                      ))}
                  </>
                )}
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
                                    ? {
                                        ...item,
                                        description: event.target.value,
                                      }
                                    : item,
                                ),
                              })
                            }
                          />
                        </>
                      ) : (
                        <>
                          <h4>{activity.title}</h4>
                          <p>{activityCopy(activity)}</p>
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
                      {activity.kind === "experience" &&
                        editing &&
                        onReplace && (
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
                {onAsk && !editing && (
                  <button
                    className="journey-day-ask"
                    onClick={() => onAsk(day)}
                  >
                    <MapPin size={15} /> Ask Tara about this day{" "}
                    <ChevronRight size={15} />
                  </button>
                )}
                {days.length > 1 && !editing && (
                  <nav
                    className="journal-paging"
                    aria-label={`Navigate from day ${day.day}`}
                  >
                    {index > 0 && (
                      <button
                        type="button"
                        aria-label={`Previous day: Day ${days[index - 1].day}`}
                        onClick={() => turnPage(index, index - 1)}
                      >
                        <ChevronLeft size={16} /> Day {days[index - 1].day}
                      </button>
                    )}
                    {index + 1 < days.length && (
                      <button
                        type="button"
                        className="journal-next"
                        aria-label={`Next day: Day ${days[index + 1].day}`}
                        onClick={() => turnPage(index, index + 1)}
                      >
                        Day {days[index + 1].day} <ChevronRight size={16} />
                      </button>
                    )}
                  </nav>
                )}
              </details>
              <div
                className={`day-card-photo-credit${artwork.attributions?.length ? " has-author" : ""}`}
              >
                {artwork.label}
                {artwork.attributions?.map((credit, i) =>
                  credit.uri && /^https:\/\//.test(credit.uri) ? (
                    <a
                      key={i}
                      href={credit.uri}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {credit.displayName}
                    </a>
                  ) : (
                    <span key={i}>{credit.displayName}</span>
                  ),
                )}
              </div>
            </section>
          );
        })}
      </div>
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
