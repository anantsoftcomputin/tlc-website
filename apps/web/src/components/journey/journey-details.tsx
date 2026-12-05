"use client";
import { ChildrenAges } from "./children-ages";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowDown,
  X,
  Route,
  CalendarDays,
  Sparkles,
  Check,
  Plus,
} from "lucide-react";
import {
  journeyBriefSchema,
  journeyStops,
  type JourneyBrief,
} from "@tlc/shared";
export function JourneyDetails({
  brief,
  destinations,
  onSave,
  onClose,
}: {
  brief: JourneyBrief;
  destinations: { slug: string; name: string }[];
  onSave: (brief: JourneyBrief) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(brief);
  const [themeText, setThemeText] = useState(brief.themes?.join(", ") || "");
  const [avoidText, setAvoidText] = useState(brief.avoid?.join("\n") || "");
  const [mustVisitText, setMustVisitText] = useState(
    brief.mustVisit?.join("\n") || "",
  );
  const [ages, setAges] = useState(
    brief.rooms.map((room) => room.childrenAges.join(", ")),
  );
  const [error, setError] = useState("");
  const modal = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    modal.current?.querySelector<HTMLElement>("button")?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);
  const stops = journeyStops(draft);
  const names = Object.fromEntries(
    destinations.map((destination) => [destination.slug, destination.name]),
  );
  function moveStop(index: number, direction: number) {
    const ordered = [...stops];
    [ordered[index], ordered[index + direction]] = [
      ordered[index + direction],
      ordered[index],
    ];
    setDraft({
      ...draft,
      destinationSlugs: ordered.map((stop) => stop.destinationSlug),
      stopNights: ordered.map((stop) => stop.nights),
    });
  }
  return (
    <div
      ref={modal}
      className="journey-modal journey-edit-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Trip details"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
        if (event.key !== "Tab") return;
        const controls = [
          ...(modal.current?.querySelectorAll<HTMLElement>(
            "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]",
          ) || []),
        ].filter((element) => element.getClientRects().length);
        const first = controls[0],
          last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = journeyBriefSchema.safeParse({
            ...draft,
            themes: themeText
              .split(",")
              .map((value) => value.trim())
              .filter(Boolean),
            avoid: avoidText
              .split("\n")
              .map((value) => value.trim())
              .filter(Boolean),
            mustVisit: mustVisitText
              .split("\n")
              .map((value) => value.trim())
              .filter(Boolean),
            rooms: draft.rooms.map((room, index) => ({
              ...room,
              childrenAges: ages[index]?.trim()
                ? ages[index]
                    .split(",")
                    .map((value) => (value.trim() ? Number(value) : NaN))
                : [],
            })),
          });
          if (!parsed.success) {
            setError(parsed.error.issues[0].message);
            return;
          }
          onSave(parsed.data);
        }}
      >
        <header>
          <div>
            <span className="journey-edit-kicker">
              <Sparkles size={14} /> A little more you
            </span>
            <h2>Make it yours</h2>
            <p>Fine-tune the details. We’ll bring the journey together.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trip details"
          >
            <X />
          </button>
        </header>
        <div className="journey-edit-body">
          <div className="journey-edit-section-heading">
            <Route size={19} />
            <div>
              <h3>Your journey</h3>
              <p>Choose your stops and give each one time.</p>
            </div>
          </div>
          <label>
            Starting city
            <input
              value={draft.originCity || ""}
              maxLength={120}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  originCity: event.target.value || undefined,
                })
              }
            />
          </label>
          <fieldset>
            <legend>Your route · up to 5 destinations</legend>
            <div className="journey-destination-picks">
              {destinations.map((destination) => (
                <label key={destination.slug}>
                  <input
                    type="checkbox"
                    checked={draft.destinationSlugs.includes(destination.slug)}
                    disabled={
                      !draft.destinationSlugs.includes(destination.slug) &&
                      draft.destinationSlugs.length >= 5
                    }
                    onChange={(event) => {
                      const selected = event.target.checked
                        ? [...draft.destinationSlugs, destination.slug]
                        : draft.destinationSlugs.filter(
                            (slug) => slug !== destination.slug,
                          );
                      setDraft({
                        ...draft,
                        destinationSlugs: selected,
                        nights: Math.max(draft.nights, selected.length),
                        stopNights: undefined,
                      });
                    }}
                  />
                  {destination.name}
                </label>
              ))}
            </div>
            <small>
              Adding or removing a stop redistributes the total nights. Adjust
              each stay below.
            </small>
            <ol className="journey-stop-editor">
              {stops.map((stop, index) => (
                <li key={stop.destinationSlug}>
                  <div>
                    <strong>
                      {index + 1}. {names[stop.destinationSlug]}
                    </strong>
                    <small>
                      {stop.checkIn
                        ? `${stop.checkIn} – ${stop.checkOut}`
                        : "Flexible dates"}
                    </small>
                  </div>

                  <label>
                    Nights
                    <input
                      aria-label={`Nights in ${names[stop.destinationSlug]}`}
                      type="number"
                      min={1}
                      max={30}
                      value={stop.nights}
                      onChange={(event) => {
                        const allocation = stops.map((item, i) =>
                          i === index
                            ? Number(event.target.value)
                            : item.nights,
                        );
                        setDraft({
                          ...draft,
                          stopNights: allocation,
                          nights: allocation.reduce(
                            (sum, nights) => sum + nights,
                            0,
                          ),
                        });
                      }}
                    />
                  </label>
                  <div className="journey-stop-order">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => moveStop(index, -1)}
                      aria-label={`Move ${names[stop.destinationSlug]} earlier`}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      type="button"
                      disabled={index === stops.length - 1}
                      onClick={() => moveStop(index, 1)}
                      aria-label={`Move ${names[stop.destinationSlug]} later`}
                    >
                      <ArrowDown size={16} />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          </fieldset>
          <div className="journey-edit-section-heading">
            <CalendarDays size={19} />
            <div>
              <h3>The essentials</h3>
              <p>Your dates, budget and way of travelling.</p>
            </div>
          </div>
          <div className="journey-details-grid">
            <label>
              Start date
              <input
                type="date"
                value={draft.startDate || ""}
                onChange={(event) =>
                  setDraft({ ...draft, startDate: event.target.value || null })
                }
              />
              <small>Leave empty for flexible dates.</small>
            </label>
            <label>
              Nights
              <input
                type="number"
                min={1}
                max={30}
                value={draft.nights}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    nights: Number(event.target.value),
                    stopNights: undefined,
                  })
                }
              />
              <small>
                Changing the total redistributes nights across your stops.
              </small>
            </label>
            <label>
              Total holiday budget (₹)
              <input
                type="number"
                min={1}
                max={10000000}
                value={draft.budget || ""}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    budget: event.target.value
                      ? Number(event.target.value)
                      : null,
                  })
                }
              />
            </label>
            <label>
              Pace
              <select
                value={draft.pace}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    pace: event.target.value as JourneyBrief["pace"],
                  })
                }
              >
                <option value="relaxed">Relaxed</option>
                <option value="balanced">Balanced</option>
                <option value="active">Active</option>
              </select>
            </label>
            <label>
              Minimum hotel stars
              <select
                value={draft.minStars}
                onChange={(event) =>
                  setDraft({ ...draft, minStars: Number(event.target.value) })
                }
              >
                {[1, 2, 3, 4, 5].map((stars) => (
                  <option key={stars} value={stars}>
                    {stars} stars and up
                  </option>
                ))}
              </select>
            </label>
            <label>
              Nationality (country code)
              <input
                maxLength={2}
                pattern="[A-Z]{2}"
                value={draft.nationality}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    nationality: event.target.value.toUpperCase(),
                  })
                }
              />
            </label>
          </div>
          <fieldset className="journey-specific-preferences">
            <legend>Your kind of trip</legend>
            <label>
              Interests or theme
              <input
                value={themeText}
                maxLength={610}
                onChange={(event) => setThemeText(event.target.value)}
                placeholder="Anime, vegetarian food, contemporary architecture…"
              />
              <small>Separate up to six interests with commas.</small>
            </label>
            <label>
              Places you don’t want to miss
              <textarea
                value={mustVisitText}
                maxLength={1120}
                rows={3}
                onChange={(event) => setMustVisitText(event.target.value)}
                placeholder="One place per line"
              />
            </label>
            <label>
              Things to avoid or access needs
              <textarea
                value={avoidText}
                maxLength={1120}
                rows={3}
                onChange={(event) => setAvoidText(event.target.value)}
                placeholder="For example: no nightclubs, avoid stairs. One preference per line."
              />
            </label>
          </fieldset>
          {draft.rooms.map((room, index) => (
            <fieldset key={index}>
              <legend>Room {index + 1}</legend>
              <div className="journey-details-grid">
                <label>
                  Adults
                  <input
                    aria-label={`Room ${index + 1} adults`}
                    type="number"
                    min={1}
                    max={8}
                    value={room.adults}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        rooms: draft.rooms.map((item, i) =>
                          i === index
                            ? { ...item, adults: Number(event.target.value) }
                            : item,
                        ),
                      })
                    }
                  />
                </label>
                <ChildrenAges
                  room={index + 1}
                  value={ages[index] || ""}
                  onChange={(value) =>
                    setAges(ages.map((age, i) => (i === index ? value : age)))
                  }
                />
              </div>
              {draft.rooms.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft({
                      ...draft,
                      rooms: draft.rooms.filter((_, i) => i !== index),
                    });
                    setAges(ages.filter((_, i) => i !== index));
                  }}
                >
                  Remove room
                </button>
              )}
            </fieldset>
          ))}
          {draft.rooms.length < 4 && (
            <button
              type="button"
              className="journey-text-button"
              onClick={() => {
                setDraft({
                  ...draft,
                  rooms: [...draft.rooms, { adults: 2, childrenAges: [] }],
                });
                setAges([...ages, ""]);
              }}
            >
              <Plus size={16} /> Add another room
            </button>
          )}
          <label className="journey-check">
            <input
              type="checkbox"
              checked={draft.includeFlights}
              onChange={(event) =>
                setDraft({ ...draft, includeFlights: event.target.checked })
              }
            />{" "}
            Include flights in my TLC quote
          </label>
          <label>
            Anything else that matters?
            <textarea
              value={draft.notes}
              maxLength={2000}
              onChange={(event) =>
                setDraft({ ...draft, notes: event.target.value })
              }
            />
          </label>
          {error && (
            <p className="journey-edit-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <footer className="journey-edit-footer">
          <p className="journey-fineprint">
            Changing the route, dates, travellers or interests reshapes your
            daily itinerary. Your private notes are preserved.
          </p>
          <button className="journey-primary" type="submit">
            <Check size={18} /> Update my trip
          </button>
        </footer>
      </form>
    </div>
  );
}
