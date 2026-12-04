"use client";
import { TravelImage } from "@/components/ui/travel-image";
import { useState } from "react";
import type { VacationOption } from "@tlc/shared";

export function OptionPhoto({ option }: { option: VacationOption }) {
  const [index, setIndex] = useState(0);
  const photos = option.gallery?.length
    ? option.gallery
    : option.image
      ? [option.image]
      : [];
  return (
    <div className="vacation-option-photo">
      <TravelImage
        src={photos[index] || photos[0]}
        alt={`${option.title} · photo ${index + 1}`}
        fill
        unoptimized={Boolean(option.source)}
        sizes="(max-width: 700px) 100vw, 33vw"
      />
      {photos.length > 1 && (
        <div className="vacation-photo-controls">
          <button
            type="button"
            aria-label={`Previous photo of ${option.title}`}
            onClick={() =>
              setIndex((index - 1 + photos.length) % photos.length)
            }
          >
            Previous
          </button>
          <span aria-live="polite">
            {index + 1} / {photos.length}
          </span>
          <button
            type="button"
            aria-label={`Next photo of ${option.title}`}
            onClick={() => setIndex((index + 1) % photos.length)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
export function FlightDetails({ option }: { option: VacationOption }) {
  if (!option.flight) return null;
  return (
    <div className="vacation-flight-details">
      {option.flight.legs.map((leg, index) => (
        <section key={index}>
          <header>
            <b>{index === 0 ? "Outbound" : "Return"}</b>
            <span>
              {Math.floor(leg.durationMinutes / 60)}h {leg.durationMinutes % 60}
              m ·{" "}
              {leg.segments.length === 1
                ? "Non-stop"
                : `${leg.segments.length - 1} stop(s)`}
            </span>
          </header>
          {leg.segments.map((segment, i) => (
            <div key={i}>
              <b>
                {segment.origin} – {segment.destination}
              </b>
              <span>
                {segment.departureAt.replace("T", " ").slice(0, 16)} –{" "}
                {segment.arrivalAt.replace("T", " ").slice(0, 16)}
              </span>
              <small>
                {segment.carrierCode} {segment.flightNumber}
              </small>
            </div>
          ))}
        </section>
      ))}
      <p>
        {option.flight.cabin} ·{" "}
        {option.flight.baggage || "Baggage to be confirmed"}
      </p>
      <small>
        Schedule as supplied by the airline. TLC confirms timings and fare
        conditions.
      </small>
    </div>
  );
}
