"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Compass,
  MapPinned,
  Route,
  CalendarHeart,
  Sparkles,
  HeartHandshake,
  LogIn,
} from "lucide-react";

const moments = [
  {
    icon: Compass,
    title: "A great journey starts with you.",
    text: "Your places, your pace, your idea of a brilliant holiday. Tara is working on your request.",
    tip: "A useful itinerary leaves room for the unexpected—a café, a view, or a little time to do nothing.",
  },
  {
    icon: MapPinned,
    title: "Less searching. More imagining.",
    text: "Good planning considers real places, your interests and what belongs together geographically.",
    tip: "Have a must-see place or a favourite kind of food? You can ask Tara to work it into your trip.",
  },
  {
    icon: Route,
    title: "The journey matters, too.",
    text: "A thoughtful route balances sightseeing with getting between places and time to settle in.",
    tip: "Fewer hotel changes can mean more time enjoying a destination. Your TLC expert can help fine-tune the route.",
  },
  {
    icon: CalendarHeart,
    title: "Days worth looking forward to.",
    text: "We’re shaping your itinerary around your brief, with space for the moments you’ll remember.",
    tip: "Your plan is a starting point. Change a day, slow the pace or add an experience once it’s ready.",
  },
  {
    icon: HeartHandshake,
    title: "Personal planning. Human care.",
    text: "Tara helps shape the ideas. Your TLC travel expert can confirm the details and bring the holiday together.",
    tip: "Your itinerary is saved privately. Hotel rooms, transport and inclusions are confirmed separately in your TLC quote.",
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
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(
      () => setElapsed(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, []);
  const moment = moments[Math.floor(elapsed / 9) % moments.length];
  const Icon = moment.icon;
  return (
    <section
      className="planning-loader"
      aria-label="Creating your personalised itinerary"
    >
      <span className="planning-loader-kicker">
        <Sparkles size={16} />{" "}
        {phase === "starting"
          ? "CONNECTING WITH TARA"
          : "A LITTLE ANTICIPATION"}
      </span>
      <div className="planning-loader-orbit" aria-hidden="true">
        <span />
        <i />
        <div key={Math.floor(elapsed / 9)}>
          <Icon size={38} strokeWidth={1.4} />
        </div>
        <b>
          <MapPinned size={18} />
        </b>
        <em>
          <CalendarHeart size={18} />
        </em>
      </div>
      <div
        className="planning-loader-story"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        <h2>
          {phase === "starting" ? "Opening your planning space." : moment.title}
        </h2>
        <p>
          {phase === "starting"
            ? "Your holiday idea is ready. We’re getting Tara and your private workspace ready to continue."
            : elapsed >= 45
              ? "This request is taking a little longer. Tara is still working; keep this page open and your itinerary will appear here when it’s ready."
              : moment.text}
        </p>
      </div>
      <aside className="planning-loader-personal">
        <span className="planning-loader-personal-icon">
          <HeartHandshake size={22} />
        </span>
        <div>
          <h3>
            {signedIn
              ? guestName
                ? `Lovely to see you, ${guestName}.`
                : "Your holiday, a little more personal."
              : "Travelled with TLC before?"}
          </h3>
          <p>
            {signedIn
              ? "Your request guides this plan. Where you’ve enabled personalisation, Tara can also use your saved preferences."
              : "Sign in so Tara can use the saved preferences you’ve chosen to share. Planning with TLC for the first time? You can happily continue as a guest."}
          </p>
          {!signedIn && (
            <Link href={loginHref} onClick={onLogin}>
              <LogIn size={17} /> Sign in for a more personal trip
            </Link>
          )}
        </div>
      </aside>
      <div className="planning-loader-request">
        <small>YOUR INSPIRATION</small>
        <p>“{query.length > 200 ? `${query.slice(0, 197)}…` : query}”</p>
      </div>
      <div className="planning-loader-ribbon" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
        <span />
      </div>
      <aside className="planning-loader-tip">
        <span>
          <Sparkles size={18} /> WHILE YOU DREAM
        </span>
        <p>{moment.tip}</p>
      </aside>
      <small className="planning-loader-footnote">
        Thoughtfully planned with Tara. Personally supported by TLC.
      </small>
    </section>
  );
}
