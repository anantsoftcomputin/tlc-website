"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Sparkles, LogIn } from "lucide-react";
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
      <div className="tara-loader-mark">
        <Sparkles aria-hidden="true" />
      </div>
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
