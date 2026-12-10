"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ChevronDown,
  Compass,
  MapPin,
  Sparkles,
} from "lucide-react";
import { TravelImage } from "@/components/ui/travel-image";
import type { PlanningDestination } from "@/lib/travel/journey-planner";
import { TravelComposer } from "./travel-composer";

export function PlannerStart({
  destinations,
  text,
  onChange,
  onSend,
  onVoiceSend,
  disabled,
  firstVisit,
  connecting,
}: {
  destinations: PlanningDestination[];
  text: string;
  onChange: (value: string) => void;
  onSend: (value: string) => void;
  onVoiceSend: (value: string) => void;
  disabled: boolean;
  firstVisit: boolean;
  connecting: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  function choose(idea: string) {
    if (!firstVisit) {
      onSend(idea);
      return;
    }
    onChange(idea);
    field.current?.focus();
  }
  const featured = ["thailand", "japan", "bali", "dubai"];
  const ordered = [
    ...featured.flatMap((slug) => destinations.filter((d) => d.slug === slug)),
    ...destinations.filter((d) => !featured.includes(d.slug)),
  ];
  return (
    <div className="planner-start">
      <section className="planner-intro">
        <div className="planner-intro-copy">
          <div className="planner-byline">
            <span>
              <Sparkles size={16} />
            </span>{" "}
            Plan with Tara
          </div>
          <h1>Where would you like to go?</h1>
          <p>
            Tell me who’s coming, what you love and what you’d like to spend.
            I’ll help you put a trip together.
          </p>
          {firstVisit && (
            <TravelComposer
              value={text}
              onChange={onChange}
              onSend={onSend}
              onVoiceSend={onVoiceSend}
              disabled={disabled}
              placeholder="A week in Thailand with my family…"
              sendLabel="Send message to Tara"
              submitText="Plan my trip"
              textareaRef={field}
            />
          )}
          {connecting && <small role="status">Connecting with Tara…</small>}
          <button
            className="planner-unsure"
            disabled={disabled}
            onClick={() => onSend("Help me choose a destination")}
          >
            <Compass size={16} /> Help me choose a destination{" "}
            <ArrowUpRight size={15} />
          </button>
        </div>
        <figure className="planner-postcard">
          <TravelImage
            src="/images/destinations/japan-kiyomizu.jpg"
            alt="A pagoda above Kyoto at sunset"
            fill
            priority
            sizes="(max-width: 680px) 100vw, 45vw"
          />
          <figcaption>
            <MapPin size={15} /> Kyoto, Japan
          </figcaption>
        </figure>
      </section>
      <section className="planner-places">
        <header>
          <h2>Start with a destination</h2>
          {ordered.length > 4 && (
            <button
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Show fewer" : "See all places"}{" "}
              <ChevronDown size={16} />
            </button>
          )}
        </header>
        <div className="planner-place-grid">
          {(expanded ? ordered : ordered.slice(0, 4)).map((d) => (
            <button
              key={d.slug}
              disabled={disabled}
              onClick={() => choose(`Plan a relaxed 6-day trip to ${d.name}`)}
              aria-label={`Plan a trip to ${d.name}`}
            >
              <span className="planner-place-image">
                <TravelImage
                  src={d.image}
                  fallbackSrc="/images/destination-panorama.png"
                  alt=""
                  fill
                  sizes="(max-width:680px) 45vw, 240px"
                />
              </span>
              <span className="planner-place-name">
                <b>{d.name}</b>
                <ArrowUpRight size={17} />
              </span>
            </button>
          ))}
        </div>
      </section>
      <Link className="planner-search-link" href="/plan-my-trip?mode=search">
        Search stays and flights by date <ArrowUpRight size={16} />
      </Link>
    </div>
  );
}
