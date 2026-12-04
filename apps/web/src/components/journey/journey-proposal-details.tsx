import { BedDouble, Heart, Route } from "lucide-react";
import type { JourneyPlan } from "@tlc/shared";

type Design = NonNullable<JourneyPlan["design"]>;
export function JourneyRouteAdvice({ design }: { design?: Design }) {
  if (!design?.routeReason) return null;
  return (
    <section className="journey-route-advice">
      <span>
        <Route size={18} /> Why this route
      </span>
      <p>{design.routeReason}</p>
    </section>
  );
}

export function JourneyProposalDetails({
  design,
  names,
}: {
  design?: Design;
  names: Record<string, string>;
}) {
  if (!design) return null;
  return (
    <div className="journey-proposal-details">
      {design.travelNotes.length > 0 && (
        <section>
          <header>
            <Route size={20} />
            <h3>Travel notes</h3>
          </header>
          <ul>
            {design.travelNotes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </ul>
        </section>
      )}
      {design.extras.length > 0 && (
        <section>
          <header>
            <Heart size={20} />
            <h3>Make it more personal</h3>
          </header>
          <p>
            Optional ideas to discuss with TLC. These are separate from your
            confirmed inclusions.
          </p>
          <div className="journey-extra-grid">
            {design.extras.map((extra, index) => (
              <article key={index}>
                <h4>{extra.title}</h4>
                <p>{extra.description}</p>
              </article>
            ))}
          </div>
        </section>
      )}
      <section>
        <header>
          <BedDouble size={20} />
          <h3>Stays to consider</h3>
        </header>
        <p>
          Suggestions from TLC’s published collection. Rooms, rates and
          availability are checked for your travel dates.
        </p>
        {design.stays.length ? (
          <div className="journey-extra-grid">
            {design.stays.map((stay) => (
              <article key={stay.sourceId}>
                <small>
                  {names[stay.destinationSlug] || stay.destinationSlug}
                </small>
                <h4>{stay.name}</h4>
                <p>{stay.description}</p>
              </article>
            ))}
          </div>
        ) : (
          <p className="journey-stay-next">
            Open “Stays &amp; flights” to search for your dates, or ask your
            consultant to suggest stays along this route.
          </p>
        )}
      </section>
    </div>
  );
}
