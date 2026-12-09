"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, LoaderCircle, Sparkles } from "lucide-react";
export function PlanningPrompt() {
  const [text, setText] = useState("");
  const [opening, startTransition] = useTransition();
  const router = useRouter();
  function begin(value: string) {
    if (!value.trim() || opening) return;
    try {
      sessionStorage.setItem("tlc-planner-prompt", value);
    } catch {}
    startTransition(() =>
      router.push(`/plan-my-trip#idea=${encodeURIComponent(value)}`),
    );
  }
  return (
    <div className="planning-prompt tara-design">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          begin(text);
        }}
      >
        <label className="planning-prompt-label" htmlFor="home-trip-idea">
          Where shall we take you?
        </label>
        <textarea
          id="home-trip-idea"
          aria-label="Describe your holiday"
          rows={3}
          maxLength={2000}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              begin(text);
            }
          }}
          placeholder="A week in Bali, two adults, a little adventure and plenty of time by the sea…"
        />
        <div>
          <span>
            <Sparkles size={15} /> Tara · AI trip planner
          </span>
          <button
            type="submit"
            disabled={opening || !text.trim()}
            aria-busy={opening}
          >
            {opening ? "Opening Tara…" : "Start my trip"}{" "}
            {opening ? (
              <LoaderCircle className="spin" size={17} />
            ) : (
              <ArrowUp size={17} />
            )}
          </button>
        </div>
      </form>
      {opening && (
        <p className="planning-prompt-status" role="status">
          Your idea is ready. Opening your planning space…
        </p>
      )}
      <div className="planning-starters">
        {[
          "Help me choose a destination",
          "A relaxed family trip to Dubai for 6 days",
          "A romantic week in Bali",
        ].map((prompt) => (
          <button key={prompt} disabled={opening} onClick={() => begin(prompt)}>
            {prompt}
          </button>
        ))}
      </div>
    </div>
  );
}
