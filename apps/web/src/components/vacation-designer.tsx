"use client";

import Link from "next/link";
import { useState, useEffect, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  LoaderCircle,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import {
  vacationAmenities,
  vacationBriefSchema,
  vacationInterests,
  journeyStops,
  journeyVacationMismatch,
  type JourneyBrief,
  type VacationBrief,
  type JourneySelection,
  type VacationOption,
  type VacationSearchResponse,
  type VacationShortlist,
} from "@tlc/shared";
import { publicRequestHeaders } from "@/lib/firebase/client";
import { InquiryForm } from "@/components/inquiry-form";
import { OptionPhoto, FlightDetails } from "./journey/option-details";
import { ChildrenAges } from "./journey/children-ages";
import { AirportField } from "./journey/airport-field";
import { Planner } from "@/components/planner";

const labels: Record<string, string> = {
  beach: "Beach",
  culture: "Culture",
  adventure: "Adventure",
  family: "Family time",
  wellness: "Wellness",
  romance: "Romance",
  nature: "Nature",
  luxury: "Luxury",
  pool: "Pool",
  spa: "Spa",
  kids: "Children’s facilities",
  fitness: "Gym",
  wifi: "Wi-Fi",
  airportTransfer: "Airport transfers",
};
const dateAfter = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

export function VacationDesigner({
  destinations,
  initialBrief,
  journeySelection,
  journeyBrief,
  savedShortlist,
  onSaveShortlist,
  onReview,
}: {
  destinations: { slug: string; name: string; country?: string }[];
  initialBrief?: Partial<VacationBrief>;
  journeySelection?: JourneySelection;
  journeyBrief?: JourneyBrief;
  savedShortlist?: VacationShortlist;
  onSaveShortlist?: (
    selection: { searchId: string; optionIds: string[] } | null,
  ) => Promise<void>;
  onReview?: () => void;
}) {
  const [simple, setSimple] = useState(false);
  const [result, setResult] = useState<VacationSearchResponse | undefined>(
    () =>
      savedShortlist
        ? {
            ...savedShortlist,
            expiresAt: new Date(
              Date.parse(savedShortlist.selectedAt) + 48 * 3600000,
            ).toISOString(),
            notices: [],
          }
        : undefined,
  );
  const [selected, setSelected] = useState<string[]>(
    savedShortlist?.options.map((option) => option.id) || [],
  );
  const [saving, setSaving] = useState(false);
  const [compare, setCompare] = useState(false);
  const [sort, setSort] = useState("recommended");
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const [review, setReview] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rooms, setRooms] = useState(() =>
    (initialBrief?.rooms || [{ adults: 2, childrenAges: [] }]).map((room) => ({
      adults: room.adults,
      ages: room.childrenAges.join(", "),
    })),
  );
  const [interests, setInterests] = useState<VacationBrief["interests"]>(
    initialBrief?.interests || [],
  );
  const [amenities, setAmenities] = useState<VacationBrief["amenities"]>(
    initialBrief?.amenities || [],
  );
  const [includeFlights, setIncludeFlights] = useState(
    Boolean(initialBrief?.flights) ||
      Boolean(
        journeyBrief?.includeFlights &&
        journeyBrief.destinationSlugs.length === 1,
      ),
  );
  const [initialDates] = useState(() => ({
    start: initialBrief?.checkIn || dateAfter(30),
    end:
      initialBrief?.checkOut ||
      dateAfter(
        30 +
          (journeyBrief
            ? journeyStops(journeyBrief).find(
                (stop) =>
                  stop.destinationSlug === initialBrief?.destinationSlug,
              )?.nights || 5
            : 5),
      ),
    min: dateAfter(1),
  }));
  const chosen =
    result?.options.filter((option) => selected.includes(option.id)) || [];

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const value = vacationBriefSchema.safeParse({
      destinationSlug: form.get("destination"),
      destinationName: destinations.find(
        (destination) => destination.slug === form.get("destination"),
      )?.name,
      destinationCountry: destinations.find(
        (destination) => destination.slug === form.get("destination"),
      )?.country,
      checkIn: form.get("checkIn"),
      checkOut: form.get("checkOut"),
      nationality: String(form.get("nationality") || "IN"),
      rooms: rooms.map((room) => ({
        adults: room.adults,
        childrenAges: room.ages.trim()
          ? room.ages
              .split(",")
              .map((age) => (age.trim() === "" ? NaN : Number(age.trim())))
          : [],
      })),
      budget: form.get("budget") ? Number(form.get("budget")) : undefined,
      minStars: Number(form.get("stars")),
      interests,
      amenities,
      mealPlan: form.get("mealPlan"),
      refundableOnly: form.get("refundable") === "on",
      ...(includeFlights
        ? {
            flights: {
              origin: form.get("origin"),
              destination: form.get("arrivalAirport"),
              cabinClass: form.get("cabin"),
              directOnly: form.get("direct") === "on",
            },
          }
        : {}),
    });
    if (!value.success) {
      setError(value.error.issues[0]?.message || "Check your trip details.");
      return;
    }
    const mismatch =
      journeyBrief && journeyVacationMismatch(journeyBrief, value.data);
    if (mismatch) {
      setError(mismatch);
      return;
    }
    setBusy(true);
    // A new search always replaces old choices, preventing selections from other dates.
    setResult(undefined);
    setSelected([]);
    try {
      const response = await fetch("/api/vacations/search", {
        method: "POST",
        headers: await publicRequestHeaders(),
        body: JSON.stringify(value.data),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error || "Your options could not be loaded.");
      setResult(payload as VacationSearchResponse);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(option: VacationOption) {
    if (saving || !result) return;
    const next = selected.includes(option.id)
      ? selected.filter((id) => id !== option.id)
      : selected.length < 8
        ? [...selected, option.id]
        : selected;
    setSaving(true);
    setError("");
    try {
      await onSaveShortlist?.(
        next.length ? { searchId: result.searchId, optionIds: next } : null,
      );
      setSelected(next);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not save your shortlist. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (simple)
    return (
      <section className="vacation-simple">
        <button className="vacation-back" onClick={() => setSimple(false)}>
          <ArrowLeft /> Browse personalised options
        </button>
        <Planner />
      </section>
    );
  if (review && result)
    return (
      <section className="vacation-review">
        {!sent && (
          <button className="vacation-back" onClick={() => setReview(false)}>
            <ArrowLeft /> Back to my options
          </button>
        )}
        <div className="vacation-review-grid">
          <aside>
            <span className="eyebrow">Your holiday shortlist</span>
            <h1>
              {destinations.find(
                (item) => item.slug === result.brief.destinationSlug,
              )?.name || result.brief.destinationSlug}
            </h1>
            <p>
              {result.brief.checkIn} to {result.brief.checkOut} ·{" "}
              {result.brief.rooms.length} room(s)
            </p>
            <p>
              {result.brief.rooms.reduce((sum, room) => sum + room.adults, 0)}{" "}
              adults ·{" "}
              {result.brief.rooms.flatMap((room) => room.childrenAges).length}{" "}
              children / infants
            </p>
            {result.brief.budget && (
              <p>
                Holiday budget: ₹{result.brief.budget.toLocaleString("en-IN")}
              </p>
            )}
            <ul>
              {chosen.map((option) => (
                <li key={option.id}>
                  <b>{option.title}</b>
                  <span>
                    {option.roomName || option.description.slice(0, 100)}
                  </span>
                </li>
              ))}
            </ul>
            <p>
              These are alternatives for your consultant to discuss. Rooms and
              seats are not reserved. TLC will confirm availability, inclusions
              and the full price in your quote.
            </p>
          </aside>
          <InquiryForm
            key={`${result.searchId}-${selected.join(",")}`}
            source="plan_my_trip"
            title="Let’s turn this into your holiday."
            description="Send your shortlist to a TLC expert. Add any experiences, transfers or changes you’d like included."
            compact
            shortlistMode
            defaults={{
              destinationIds: [result.brief.destinationSlug],
              interests: result.brief.interests,
              travelMonth: result.brief.checkIn,
              journeySelection,
              vacationSelection: {
                searchId: result.searchId,
                optionIds: selected,
              },
              requirements: "",
            }}
            onSuccess={() => setSent(true)}
          />
        </div>
      </section>
    );

  return (
    <div className="vacation-designer">
      <header className={`vacation-hero ${journeyBrief ? "is-embedded" : ""}`}>
        <span className="eyebrow">
          <Sparkles size={16} /> Designed around you
        </span>
        {journeyBrief ? (
          <h3>Stays for this stop</h3>
        ) : (
          <h1>Your holiday. Your kind of stay.</h1>
        )}
        <p>
          Tell us what matters, explore suitable stays and flights, and choose
          the options you’d like TLC to turn into a personal quote.
        </p>
        {!journeyBrief && (
          <button onClick={() => setSimple(true)}>
            Still exploring? Send a simple travel brief <ArrowRight size={16} />
          </button>
        )}
        {journeyBrief && (
          <p>
            Stay dates and travellers follow your itinerary. Use Trip details to
            change them before searching. You can still adjust hotel preferences
            here.
          </p>
        )}
      </header>
      <form className="vacation-search" onSubmit={search}>
        <fieldset disabled={busy}>
          <legend>1. Where, when and who?</legend>
          <div className="vacation-fields">
            <label>
              Destination
              <select
                aria-readonly={Boolean(journeyBrief)}
                name="destination"
                required
                defaultValue={initialBrief?.destinationSlug || ""}
              >
                <option value="" disabled>
                  Choose a destination
                </option>
                {destinations.map((destination) => (
                  <option key={destination.slug} value={destination.slug}>
                    {destination.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Arrival date
              <input
                type="date"
                readOnly={Boolean(journeyBrief?.startDate)}
                name="checkIn"
                min={initialDates.min}
                defaultValue={initialDates.start}
                required
              />
            </label>
            <label>
              Departure date
              <input
                type="date"
                readOnly={Boolean(journeyBrief?.startDate)}
                name="checkOut"
                min={initialDates.min}
                defaultValue={initialDates.end}
                required
              />
            </label>
            <label>
              Total holiday budget (₹)
              <input
                type="number"
                name="budget"
                defaultValue={initialBrief?.budget}
                min={1}
                max={10000000}
                placeholder="Optional, for the whole party"
              />
            </label>
            <label>
              Guest nationality
              <select
                name="nationality"
                defaultValue={initialBrief?.nationality || "IN"}
              >
                <option value="IN">India</option>
                <option value="AE">United Arab Emirates</option>
                <option value="GB">United Kingdom</option>
                <option value="US">United States</option>
                <option value="SG">Singapore</option>
                <option value="AU">Australia</option>
                <option value="CA">Canada</option>
                <option value="NZ">New Zealand</option>
                <option value="DE">Germany</option>
                <option value="FR">France</option>
              </select>
            </label>
            <label>
              Minimum hotel rating
              <select name="stars" defaultValue={initialBrief?.minStars || 3}>
                <option value="1">Any rating</option>
                <option value="3">3 stars and up</option>
                <option value="4">4 stars and up</option>
                <option value="5">5 stars</option>
              </select>
            </label>
          </div>
          <div className="vacation-rooms">
            {rooms.map((room, index) => (
              <div key={index}>
                <b>Room {index + 1}</b>
                <label>
                  Adults
                  <input
                    aria-label={`Adults in room ${index + 1}`}
                    type="number"
                    min={1}
                    max={8}
                    value={room.adults}
                    onChange={(event) =>
                      setRooms(
                        rooms.map((item, i) =>
                          i === index
                            ? { ...item, adults: Number(event.target.value) }
                            : item,
                        ),
                      )
                    }
                    required
                  />
                </label>
                <ChildrenAges
                  value={room.ages}
                  room={index + 1}
                  onChange={(ages) =>
                    setRooms(
                      rooms.map((item, i) =>
                        i === index ? { ...item, ages } : item,
                      ),
                    )
                  }
                />
                {rooms.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove room ${index + 1}`}
                    onClick={() =>
                      setRooms(rooms.filter((_, i) => i !== index))
                    }
                  >
                    <X size={18} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {rooms.length < 4 && (
            <button
              type="button"
              className="vacation-text-button"
              onClick={() => setRooms([...rooms, { adults: 2, ages: "" }])}
            >
              <Plus size={16} /> Add a room
            </button>
          )}
        </fieldset>
        <details className="vacation-preferences">
          <summary>Hotel preferences, meals & flights</summary>
          <fieldset disabled={busy}>
            <legend>2. Make it yours</legend>
            <p>What would you enjoy?</p>
            <div className="vacation-chips">
              {vacationInterests.map((interest) => (
                <label key={interest}>
                  <input
                    type="checkbox"
                    checked={interests.includes(interest)}
                    onChange={(event) =>
                      setInterests(
                        event.target.checked
                          ? [...interests, interest]
                          : interests.filter((item) => item !== interest),
                      )
                    }
                  />
                  <span>{labels[interest]}</span>
                </label>
              ))}
            </div>
            <p>Facilities you prefer</p>
            <div className="vacation-chips">
              {vacationAmenities.map((amenity) => (
                <label key={amenity}>
                  <input
                    type="checkbox"
                    checked={amenities.includes(amenity)}
                    onChange={(event) =>
                      setAmenities(
                        event.target.checked
                          ? [...amenities, amenity]
                          : amenities.filter((item) => item !== amenity),
                      )
                    }
                  />
                  <span>{labels[amenity]}</span>
                </label>
              ))}
            </div>
            <div className="vacation-fields">
              <label>
                Meals
                <select name="mealPlan" defaultValue="any">
                  <option value="any">Any meal plan</option>
                  <option value="breakfast">Breakfast included</option>
                  <option value="allInclusive">All inclusive</option>
                </select>
              </label>
              <label className="vacation-check">
                <input type="checkbox" name="refundable" /> Prefer refundable
                rooms only
              </label>
            </div>
          </fieldset>
          <fieldset disabled={busy}>
            <legend>3. Add flights, if you’d like</legend>
            <label className="vacation-check">
              <input
                type="checkbox"
                checked={includeFlights}
                onChange={(event) => setIncludeFlights(event.target.checked)}
              />{" "}
              Find return flights for these dates
            </label>
            {includeFlights && (
              <div className="vacation-fields">
                <AirportField
                  name="origin"
                  label="Departure city or airport"
                  initialCode={initialBrief?.flights?.origin}
                />
                <AirportField
                  name="arrivalAirport"
                  label="Arrival city or airport"
                  initialCode={initialBrief?.flights?.destination}
                />
                <label>
                  Cabin
                  <select name="cabin" defaultValue="economy">
                    <option value="economy">Economy</option>
                    <option value="premiumEconomy">Premium economy</option>
                    <option value="business">Business</option>
                    <option value="first">First</option>
                  </select>
                </label>
                <label className="vacation-check">
                  <input type="checkbox" name="direct" /> Direct flights only
                </label>
              </div>
            )}
          </fieldset>
        </details>
        <div className="vacation-search-action">
          <p>
            Facilities help us rank stays. TLC will confirm room conditions and
            your total package price.
          </p>
          <button className="button button-gold" disabled={busy} type="submit">
            {busy ? (
              <>
                <LoaderCircle className="spin" /> Finding your options…
              </>
            ) : (
              <>
                Find my options <ArrowRight />
              </>
            )}
          </button>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}{" "}
            <button type="button" onClick={() => setSimple(true)}>
              Send a travel brief instead
            </button>
          </p>
        )}
      </form>

      {error && result && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {saving && <p role="status">Saving your choices to this trip…</p>}
      {result && (
        <section className="vacation-results" aria-live="polite">
          <header>
            <div>
              <span className="eyebrow">Your possibilities</span>
              <h2>Choose what feels right.</h2>
              <p>
                {result.brief.checkIn} to {result.brief.checkOut}. Select up to
                8 alternatives for TLC to compare.
              </p>
            </div>
            <span>{selected.length} / 8 shortlisted</span>
          </header>
          <div className="vacation-results-tools">
            <label>
              Show first{" "}
              <select
                aria-label="Sort stay options"
                value={sort}
                onChange={(event) => setSort(event.target.value)}
              >
                <option value="recommended">Best matches</option>
                <option value="stars">Highest star rating</option>
                <option value="availability">Available when checked</option>
              </select>
            </label>
            <button
              type="button"
              disabled={chosen.length < 2}
              onClick={() => setCompare(!compare)}
            >
              {compare
                ? "Close comparison"
                : `Compare shortlisted (${chosen.length})`}
            </button>
          </div>
          {compare && chosen.length > 1 && (
            <div
              className="vacation-compare"
              tabIndex={0}
              aria-label="Shortlisted options comparison"
            >
              <table>
                <caption>
                  Compare your alternatives · final prices confirmed by TLC
                </caption>
                <thead>
                  <tr>
                    <th>What matters</th>
                    {chosen.map((option) => (
                      <th key={option.id}>{option.title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[
                    [
                      "Room / option",
                      (option: VacationOption) =>
                        option.roomName || option.description,
                    ],
                    [
                      "Hotel rating",
                      (option: VacationOption) =>
                        option.starRating ? `${option.starRating} star` : "—",
                    ],
                    [
                      "Meals",
                      (option: VacationOption) =>
                        option.mealPlan || "To be confirmed",
                    ],
                    [
                      "Cancellation",
                      (option: VacationOption) =>
                        option.refundable === undefined
                          ? "To be confirmed"
                          : option.refundable
                            ? "Refund conditions apply"
                            : "Non-refundable",
                    ],
                    [
                      "Why it fits",
                      (option: VacationOption) => option.reasons.join(" · "),
                    ],
                  ].map(([label, value]) => (
                    <tr key={String(label)}>
                      <th>{String(label)}</th>
                      {chosen.map((option) => (
                        <td key={option.id}>
                          {(value as (option: VacationOption) => string)(
                            option,
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="vacation-notice">
            {result.options.some((option) => option.source)
              ? "Hotels found for your destination. TLC will confirm the fit for your rooms, facilities and travel dates."
              : result.recommendation?.method === "tlc-model"
                ? "Ordered around your stated preferences. TLC will confirm suitability and availability."
                : "Matched to your selected interests and hotel preferences."}
          </p>
          {result.notices.map((notice) => (
            <p className="vacation-notice" key={notice}>
              {notice}
            </p>
          ))}
          {(["hotel", "flight", "trip"] as const).map((kind) => {
            const options = result.options
              .filter((option) => option.kind === kind)
              .sort((a, b) =>
                sort === "stars"
                  ? (b.starRating || 0) - (a.starRating || 0)
                  : sort === "availability"
                    ? Number(
                        b.availability === "live" &&
                          Date.parse(b.expiresAt || "") > now,
                      ) -
                      Number(
                        a.availability === "live" &&
                          Date.parse(a.expiresAt || "") > now,
                      )
                    : 0,
              );
            if (!options.length) return null;
            return (
              <div key={kind}>
                <h3>
                  {kind === "hotel"
                    ? options.some((option) => option.source)
                      ? "Hotels to explore for your trip"
                      : "Stays matched to your preferences"
                    : kind === "flight"
                      ? "Flight options"
                      : "Itineraries to make your own"}
                </h3>
                <div className="vacation-options">
                  {options.map((option) => (
                    <article
                      className={selected.includes(option.id) ? "selected" : ""}
                      key={option.id}
                    >
                      <OptionPhoto option={option} />
                      <div className="vacation-option-body">
                        <span
                          className={`vacation-availability ${option.availability}`}
                        >
                          {option.availability === "on_request"
                            ? "Availability on request"
                            : option.availability === "test"
                              ? "Test availability · preview"
                              : Date.parse(option.expiresAt || "") <= now
                                ? "Availability needs a fresh check"
                                : "Available when searched"}
                        </span>
                        {option.reviewRating !== undefined && (
                          <p className="hotel-rating">
                            ★ {option.reviewRating.toFixed(1)} / 5
                            {option.reviewCount !== undefined
                              ? ` · ${option.reviewCount.toLocaleString()} Google reviews`
                              : ""}
                          </p>
                        )}
                        {option.starRating && (
                          <span
                            className="vacation-stars"
                            aria-label={`${option.starRating} star hotel`}
                          >
                            {"★".repeat(
                              Math.min(5, Math.round(option.starRating)),
                            )}{" "}
                            <small>{option.starRating} star</small>
                          </span>
                        )}
                        <h4>{option.title}</h4>
                        {option.location && (
                          <p className="vacation-option-location">
                            {option.location}
                          </p>
                        )}
                        <FlightDetails option={option} />
                        {option.checkedAt && (
                          <small className="vacation-checked">
                            Checked{" "}
                            {new Date(option.checkedAt).toLocaleString(
                              "en-IN",
                              {
                                day: "numeric",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              },
                            )}{" "}
                            · refreshed before TLC quotes
                          </small>
                        )}
                        <p>
                          {option.roomName || option.description.slice(0, 180)}
                        </p>
                        {option.mealPlan && (
                          <p>
                            {option.mealPlan} ·{" "}
                            {option.refundable
                              ? "Refundable conditions apply"
                              : "Non-refundable rate"}
                          </p>
                        )}
                        {option.comparisonRate &&
                        now - Date.parse(option.comparisonRate.checkedAt) <
                          15 * 60_000 ? (
                          <div className="hotel-comparison-rate">
                            <span>Indicative Google comparison</span>
                            <strong>
                              ₹
                              {option.comparisonRate.amount.toLocaleString(
                                "en-IN",
                              )}
                              <small>
                                {" "}
                                /{" "}
                                {option.comparisonRate.basis === "stay"
                                  ? "stay · 1 room"
                                  : "night · 1 room"}
                              </small>
                            </strong>
                            <small>
                              {option.comparisonRate.checkIn} –{" "}
                              {option.comparisonRate.checkOut} ·{" "}
                              {option.comparisonRate.taxes}
                            </small>
                            <small>
                              Subject to change. TLC confirms your final quote.
                            </small>
                          </div>
                        ) : option.source ? (
                          <div className="hotel-comparison-rate">
                            <span>Room rate for your dates</span>
                            <b>Check current rates on Google</b>
                            <small>
                              TLC will confirm occupancy, taxes and
                              availability.
                            </small>
                          </div>
                        ) : null}
                        <ul className="vacation-reasons">
                          {option.reasons.map((reason) => (
                            <li key={reason}>
                              <Check size={14} />
                              {reason}
                            </li>
                          ))}
                        </ul>
                        {option.details.length > 0 && (
                          <details>
                            <summary>Details to consider</summary>
                            <ul>
                              {option.details.map((detail, index) => (
                                <li key={index}>{detail}</li>
                              ))}
                            </ul>
                          </details>
                        )}
                        <div className="vacation-option-actions">
                          {option.href && (
                            <Link
                              href={option.href}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {option.source
                                ? "Check rates on Google"
                                : "Explore details"}
                            </Link>
                          )}
                          <button
                            type="button"
                            aria-pressed={selected.includes(option.id)}
                            disabled={
                              saving ||
                              (!selected.includes(option.id) &&
                                selected.length >= 8)
                            }
                            onClick={() => void toggle(option)}
                          >
                            {selected.includes(option.id) ? (
                              <>
                                <Check size={16} /> Shortlisted
                              </>
                            ) : (
                              <>
                                <Plus size={16} /> Shortlist
                              </>
                            )}
                          </button>
                        </div>
                        {option.source && (
                          <p className="hotel-google-credit">
                            Hotel information from{" "}
                            <span translate="no" className="google-attribution">
                              {option.source === "google_places"
                                ? "Google Maps"
                                : "Google Hotels"}
                            </span>
                            .
                          </p>
                        )}
                        {option.photoMapsUri && (
                          <a
                            className="hotel-photo-source"
                            href={option.photoMapsUri}
                            target="_blank"
                            rel="noreferrer"
                          >
                            View photo on Google Maps
                          </a>
                        )}
                        {option.photoAttributions?.map((author) => (
                          <small key={author.displayName}>
                            Photo:{" "}
                            {author.uri ? (
                              <a
                                href={author.uri}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {author.displayName}
                              </a>
                            ) : (
                              author.displayName
                            )}
                          </small>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            );
          })}
          {!result.options.length && (
            <div className="vacation-empty">
              <h3>Let’s have a travel expert find your fit.</h3>
              <p>
                There are no matching options online for this search. Change
                your dates or preferences, or send TLC a brief.
              </p>
              <button
                className="button button-dark"
                onClick={() => setSimple(true)}
              >
                Talk through my holiday
              </button>
            </div>
          )}
          {chosen.length > 0 && (
            <div className="vacation-shortlist-bar">
              <div>
                <b>
                  {chosen.length} option{chosen.length === 1 ? "" : "s"} on your
                  shortlist
                </b>
                <span>TLC will build a quote around your choices.</span>
              </div>
              <button
                className="button button-gold"
                onClick={() => {
                  if (onReview) {
                    onReview();
                    return;
                  }
                  setReview(true);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                {onReview
                  ? "Review my complete trip"
                  : "Review & request a quote"}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
