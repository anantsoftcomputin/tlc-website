"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  MapPin,
  NotebookPen,
  Footprints,
  Plane,
  Pause,
  Play,
  LogIn,
} from "lucide-react";
const stops = [
  {
    title: "Route",
    icon: MapPin,
    hint: "Your overview brings the overnight stops together so you can see the whole route.",
  },
  {
    title: "Days",
    icon: Footprints,
    hint: "Open any day to explore its stops. Ask Tara for a slower pace or a different activity.",
  },
  {
    title: "Notes",
    icon: NotebookPen,
    hint: "Save a restaurant idea or a reminder beside the day you’ll need it.",
  },
];
export function PlanningLoader({
  query,
  signedIn,
  guestName,
  loginHref,
  onLogin,
  phase = "planning",
}: {
  query: string;
  signedIn: boolean;
  guestName?: string;
  loginHref: string;
  onLogin: () => void;
  phase?: "starting" | "planning";
}) {
  const [stop, setStop] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setPlaying(!preference.matches);
    sync();
    preference.addEventListener("change", sync);
    return () => preference.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(
      () => setStop((current) => (current + 1) % stops.length),
      5000,
    );
    return () => window.clearInterval(timer);
  }, [playing]);
  const [longWait, setLongWait] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLongWait(true), 45000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <section
      className="planning-loader tara-loader"
      aria-label="Creating your personalised itinerary"
    >
      <div role="status" aria-live="polite">
        <h2>
          {phase === "starting"
            ? "Opening your planning space."
            : "Tara is planning your trip"}
        </h2>
        <p>
          {longWait
            ? "This request is taking a little longer. Keep this page open while Tara finishes."
            : phase === "starting"
              ? "Connecting to your private workspace…"
              : "You’ll be able to review the itinerary and change individual days."}
        </p>
      </div>
      <div className="tara-route-preview" data-stop={stop}>
        <button
          type="button"
          className="tara-route-toggle"
          aria-label={
            playing ? "Pause itinerary preview" : "Play itinerary preview"
          }
          onClick={() => setPlaying(!playing)}
        >
          {playing ? <Pause size={15} /> : <Play size={15} />}
        </button>
        <div className="tara-route-sky" aria-hidden="true">
          <svg
            className="tara-route-landscape"
            viewBox="0 0 320 78"
            preserveAspectRatio="none"
            focusable="false"
          >
            <circle cx="244" cy="19" r="10" fill="#e8c3a4" />
            <path
              d="M0 66 46 36 78 54 132 13 175 48 209 30 265 56 298 34 320 43V78H0Z"
              fill="#e8ddd4"
            />
            <path d="m112 29 20-16 18 15-13-6-6 5-4-4Z" fill="#fffaf6" />
            <path
              d="M0 64Q43 44 82 60T169 55T252 59T320 49V78H0Z"
              fill="#d8c5be"
            />
            <path d="M0 72Q66 56 128 68T229 65T320 64V78H0Z" fill="#c5aaaa" />
          </svg>
          <Plane className="tara-route-plane" />
        </div>
        <div
          className="tara-route-stops"
          role="group"
          aria-label="Explore your itinerary features"
        >
          {stops.map(({ title, icon: Icon }, index) => (
            <button
              key={title}
              type="button"
              aria-pressed={index === stop}
              onClick={() => {
                setPlaying(false);
                setStop(index);
              }}
            >
              <span>
                <Icon size={18} />
              </span>
              {title}
            </button>
          ))}
        </div>
        <p aria-live={playing ? "off" : "polite"}>{stops[stop].hint}</p>
      </div>
      <blockquote>{query}</blockquote>
      {signedIn ? (
        guestName && <p>Planning for {guestName}</p>
      ) : (
        <Link href={loginHref} onClick={onLogin}>
          <LogIn size={16} /> Sign in for a more personal trip
        </Link>
      )}
    </section>
  );
}
