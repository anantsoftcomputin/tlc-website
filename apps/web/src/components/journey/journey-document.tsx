/* eslint-disable @next/next/no-img-element -- Native images keep the standalone print document portable. */
import {
  journeyDate,
  journeyStops,
  publicJourney,
  type JourneyPlan,
} from "@tlc/shared";
import { company, planningConditions } from "@/lib/company";
import { activityCopy } from "@/lib/travel/activity-copy";

export function documentDate(value?: string | null) {
  return value
    ? new Date(`${value}T12:00:00Z`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "Dates to be confirmed";
}

/** A separate public document: no budget, private notes, ages, chat or supplier economics. */
export function JourneyDocument({
  plan,
  names,
  coverImage,
}: {
  plan: JourneyPlan;
  names: Record<string, string>;
  coverImage?: string;
}) {
  const view = publicJourney(plan);
  const stops = journeyStops(plan.brief);
  const freeTimeNotes = new Set<string>();
  return (
    <article
      className="journey-document"
      aria-label="Branded itinerary document"
    >
      <section className="document-cover">
        <header className="document-brand">
          <img src="/images/logo.png" alt="TLC — Travel Living Comfort" />
          <span>YOUR PERSONALISED JOURNEY</span>
        </header>
        <div
          className={`document-cover-visual${coverImage ? "" : " is-text-only"}`}
        >
          {coverImage && <img src={coverImage} alt="Destination scenery" />}
          <div className="document-cover-shade" />
          <div className="document-cover-copy">
            <span>A WORLD OF POSSIBILITIES. A JOURNEY THAT’S YOURS.</span>
            <h1>{view.title}</h1>
            <p>
              {view.destinationSlugs
                .map((slug) => names[slug] || slug)
                .join(" · ")}
            </p>
          </div>
        </div>
        <div className="document-cover-details">
          <div>
            <span>THE ESCAPE</span>
            <b>
              {view.nights} nights / {view.days.length} days
            </b>
          </div>
          <div>
            <span>YOUR DATES</span>
            <b>
              {documentDate(view.startDate)}
              {view.startDate
                ? ` – ${documentDate(journeyDate(view.startDate, view.nights))}`
                : ""}
            </b>
          </div>
          <div>
            <span>THE FEELING</span>
            <b>{plan.brief.pace} pace</b>
          </div>
        </div>
        <div className="document-intro">
          <span className="document-eyebrow">
            THOUGHTFULLY PLANNED, JUST FOR YOU
          </span>
          <p>{view.summary}</p>
        </div>
        <div className="document-cover-foot">
          <span>
            {company.name} · {company.tagline}
          </span>
          <a href={company.website}>tlcholidays.in</a>
        </div>
      </section>

      <section className="document-route document-section">
        <header className="document-section-heading">
          <span className="document-eyebrow">YOUR JOURNEY AT A GLANCE</span>
          <h2>Your route</h2>
        </header>
        <ol>
          {stops.map((stop) => (
            <li key={stop.destinationSlug}>
              <span className="document-route-node" />
              <div>
                <h3>{names[stop.destinationSlug] || stop.destinationSlug}</h3>
                <p>
                  {stop.nights} {stop.nights === 1 ? "night" : "nights"}
                  {stop.checkIn
                    ? ` · ${documentDate(stop.checkIn)} – ${documentDate(stop.checkOut)}`
                    : ""}
                </p>
              </div>
            </li>
          ))}
        </ol>
        {view.design?.routeReason && (
          <p className="document-route-reason">{view.design.routeReason}</p>
        )}
      </section>

      <section className="document-section document-itinerary">
        <header className="document-section-heading">
          <span className="document-eyebrow">THE DAYS YOU’LL REMEMBER</span>
          <h2>Your itinerary, day by day.</h2>
        </header>
        {view.days.map((day) => (
          <section className="document-day" key={day.id}>
            <header>
              <span>DAY {String(day.day).padStart(2, "0")}</span>
              <div>
                <p>
                  {names[day.destinationSlug] || day.destinationSlug}
                  {view.startDate
                    ? ` · ${documentDate(journeyDate(view.startDate, day.day - 1))}`
                    : ""}
                </p>
                <h3>{day.title}</h3>
              </div>
            </header>
            {day.overview && (
              <p className="document-day-overview">{day.overview}</p>
            )}
            <div className="document-activities">
              {day.activities.map((activity) => {
                const copy = activityCopy(activity);
                const showCopy =
                  activity.kind !== "free_time" || !freeTimeNotes.has(copy);
                if (activity.kind === "free_time") freeTimeNotes.add(copy);
                return (
                  <div className="document-activity" key={activity.id}>
                    <span>
                      <small className="document-activity-day">
                        Day {day.day} ·{" "}
                      </small>
                      {activity.timeOfDay && activity.timeOfDay !== "flexible"
                        ? activity.timeOfDay
                        : "At your pace"}
                    </span>
                    <div>
                      <h4>{activity.title}</h4>
                      {showCopy && <p>{copy}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
            {!day.activities.some(
              (activity) => activity.kind === "departure",
            ) && (
              <p className="document-overnight">
                Overnight in {names[day.destinationSlug] || day.destinationSlug}{" "}
                · Hotel to be confirmed
              </p>
            )}
          </section>
        ))}
      </section>

      {view.design?.travelNotes.length ||
      view.design?.extras.length ||
      view.design?.stays.length ? (
        <section className="document-section document-finishing-touches">
          <header className="document-section-heading">
            <span className="document-eyebrow">THE FINISHING TOUCHES</span>
            <h2>Stays, notes & optional extras</h2>
          </header>
          {Boolean(view.design?.travelNotes.length) && (
            <div>
              <h3>Good to know</h3>
              <ul>
                {view.design!.travelNotes.map((note, i) => (
                  <li key={i}>{note}</li>
                ))}
              </ul>
            </div>
          )}
          {Boolean(view.design?.stays.length) && (
            <div>
              <h3>Stays to consider</h3>
              <p>
                Suggestions only. Rooms, rates and availability are confirmed in
                your quote.
              </p>
              {view.design!.stays.map((stay) => (
                <div className="document-note" key={stay.sourceId}>
                  <h4>
                    {stay.name} ·{" "}
                    {names[stay.destinationSlug] || stay.destinationSlug}
                  </h4>
                  <p>{stay.description}</p>
                </div>
              ))}
            </div>
          )}
          {Boolean(view.design?.extras.length) && (
            <div>
              <h3>Make it more personal</h3>
              <p>Optional experiences, quoted separately.</p>
              {view.design!.extras.map((extra, i) => (
                <div className="document-note" key={i}>
                  <h4>{extra.title}</h4>
                  <p>{extra.description}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      <section className="document-section document-conditions">
        <header className="document-section-heading">
          <span className="document-eyebrow">BEFORE YOU TRAVEL</span>
          <h2>Terms &amp; planning conditions</h2>
          <p>
            Your final TLC quote sets out the commercial terms for the services
            you choose.
          </p>
        </header>
        <div className="document-conditions-list">
          {planningConditions.map((item) => (
            <div key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="document-contact document-section">
        <span className="document-eyebrow">LET’S MAKE IT HAPPEN</span>
        <h2>Your TLC travel expert</h2>
        <p>
          Ready to make this trip yours? Your TLC travel expert can refine the
          details and prepare your personal quote.
        </p>
        <div className="document-contact-grid">
          <div>
            <span>CALL OR WHATSAPP</span>
            <a href={company.phoneHref}>{company.phone}</a>
            <a href={company.landlineHref}>{company.landline}</a>
            <a href={company.whatsapp}>WhatsApp TLC Holidays</a>
          </div>
          <div>
            <span>WRITE TO US</span>
            <a href={`mailto:${company.email}`}>{company.email}</a>
            <a href={company.website}>tlcholidays.in</a>
          </div>
          <div>
            <span>VISIT OUR OFFICE</span>
            <address>{company.address}</address>
          </div>
        </div>
        <footer>
          <img src="/images/logo.png" alt={company.name} />
          <span>Personal holidays. Beautifully planned.</span>
        </footer>
      </section>
    </article>
  );
}
