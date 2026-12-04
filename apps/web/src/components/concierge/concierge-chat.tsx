"use client";
import { publicRequestHeaders } from "@/lib/firebase/client";

import Image from "next/image";
import { useRouter, usePathname } from "next/navigation";
import {
  ArrowUp,
  CheckCircle2,
  LoaderCircle,
  MessageCircle,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ConciergeCards } from "./concierge-cards";
import { ConciergeHandover } from "./concierge-handover";
import type { ConciergeResponse, DisplayMessage } from "./concierge-types";

const greeting: DisplayMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "Namaste — I’m Tara, TLC Holidays’ AI travel assistant. Tell me what you want this holiday to feel like, and I’ll shape a few grounded ideas from TLC’s collection.",
};
const starterPrompts = [
  "Plan a family holiday in India",
  "I want a relaxing beach escape",
  "Suggest an international trip for a couple",
];

export function ConciergeChat({
  embedded = false,
  customerId,
}: { embedded?: boolean; customerId?: string } = {}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(embedded);
  const [sessionId, setSessionId] = useState("");
  const [messages, setMessages] = useState<DisplayMessage[]>([greeting]);
  const [suggestions, setSuggestions] = useState(starterPrompts);
  const [handover, setHandover] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [confirmedMessages, setConfirmedMessages] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reset = () => {
      setMessages([greeting]);
      setSessionId("");
      setFeedback(null);
      setConfirmedMessages([]);
      setHandover(false);
      setOpen(embedded);
    };
    window.addEventListener("tlc-session-ended", reset);
    return () => window.removeEventListener("tlc-session-ended", reset);
  }, [embedded]);
  useEffect(() => {
    if (!open || sessionId) return;
    let active = true;
    void publicRequestHeaders()
      .then((headers) =>
        fetch("/api/concierge/session", { method: "POST", headers }),
      )
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to start chat.");
        return response.json();
      })
      .then((data) => {
        if (active) setSessionId(data.sessionId);
      })
      .catch(() => {
        if (active) setError("Unable to start chat. Please try again.");
      });
    return () => {
      active = false;
    };
  }, [open, sessionId]);
  useEffect(() => {
    if (!open || !sessionId) return;
    let active = true;
    const poll = async () => {
      try {
        const response = await fetch(
          `/api/concierge/messages?sessionId=${encodeURIComponent(sessionId)}`,
        );
        if (!response.ok) {
          if (response.status === 403 && active) {
            setMessages([greeting]);
            setSessionId("");
            setFeedback(null);
          }
          return;
        }
        const data = await response.json();
        if (active)
          setMessages((current) => [
            ...current,
            ...data.messages
              .filter(
                (item: { id: string }) =>
                  !current.some((existing) => existing.id === item.id),
              )
              .map((item: { id: string; body: string }) => ({
                id: item.id,
                role: "assistant" as const,
                content: `TLC team: ${item.body}`,
              })),
          ]);
      } catch {
        /* Retry on the next poll. */
      }
    };
    void poll();
    const timer = setInterval(poll, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [open, sessionId]);
  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, busy, handover]);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) =>
      event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  if (
    pathname === "/plan-my-trip" ||
    pathname.startsWith("/admin") ||
    (pathname.startsWith("/client") && !embedded) ||
    pathname.startsWith("/i/") ||
    pathname === "/login"
  )
    return null;

  async function send(value: string, refreshInventory = false) {
    const message = value.trim();
    if (!message || busy || !sessionId) return;
    const prior = messages;
    setMessages((current) => [
      ...current,
      { id: crypto.randomUUID(), role: "user", content: message },
    ]);
    setDraft("");
    setSuggestions([]);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/concierge/chat", {
        method: "POST",
        headers: await publicRequestHeaders(),
        body: JSON.stringify({
          sessionId,
          customerId,
          refreshInventory,
          message,
          page: pathname,
          history: prior
            .filter((item) => item.id !== "welcome")
            .slice(-12)
            .map(({ role, content }) => ({ role, content })),
        }),
      });
      const payload = (await response.json()) as ConciergeResponse & {
        error?: string;
      };
      if (!response.ok)
        throw new Error(payload.error || "Tara could not reply.");
      const responseId = crypto.randomUUID();
      setMessages((current) => [
        ...current,
        {
          id: responseId,
          role: "assistant",
          content: payload.message,
          cards: payload.cards,
          preferenceUpdates: payload.preferenceUpdates,
        },
      ]);
      setSuggestions(payload.followUpQuestions);
      setHandover(payload.handover.required);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmPreferences(message: DisplayMessage) {
    if (!message.preferenceUpdates?.length || !sessionId) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/concierge/preferences", {
        method: "POST",
        headers: await publicRequestHeaders(),
        body: JSON.stringify({
          sessionId,
          customerId,
          rememberProfile: embedded,
          updates: message.preferenceUpdates.map(
            ({ path, value, confidence, evidenceMessageId }) => ({
              path,
              value,
              confidence,
              evidenceMessageId,
            }),
          ),
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok)
        throw new Error(payload.error || "Preferences could not be saved.");
      setConfirmedMessages((current) => [...current, message.id]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function rate(rating: number) {
    if (!sessionId || feedback) return;
    setFeedback(rating);
    await fetch("/api/concierge/feedback", {
      method: "POST",
      headers: await publicRequestHeaders(),
      body: JSON.stringify({ sessionId, rating }),
    }).catch(() => undefined);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void send(draft);
  }

  const destinationIds = [
    ...new Set(
      messages.flatMap((message) =>
        (message.cards ?? [])
          .filter((card) => card.kind === "destination")
          .map((card) => card.entityId),
      ),
    ),
  ].slice(0, 10);

  return (
    <div
      className={`concierge-widget ${embedded ? "is-embedded" : ""} ${open ? "is-open" : ""}`}
    >
      {!open && (
        <button
          className="concierge-launcher"
          onClick={() => setOpen(true)}
          aria-label="Open TLC AI travel assistant"
        >
          <span>
            <Sparkles />
          </span>
          <b>Ask Tara</b>
          <small>AI travel assistant</small>
        </button>
      )}
      {open && (
        <section
          className="concierge-panel"
          role="dialog"
          aria-modal="false"
          aria-label="TLC AI travel assistant"
        >
          <header className="concierge-panel-head">
            <span className="concierge-avatar">
              <Image
                src="/images/logo.png"
                alt="TLC Holidays"
                fill
                sizes="44px"
              />
            </span>
            <div>
              <b>Tara</b>
              <span>
                <i /> TLC AI travel assistant
              </span>
            </div>
            <button
              onClick={() => setOpen(false)}
              disabled={embedded}
              aria-label="Close travel assistant"
            >
              <X />
            </button>
          </header>
          <div className="concierge-disclosure">
            <Sparkles /> AI guidance grounded in TLC’s published travel
            collection.
          </div>
          <div className="concierge-thread" ref={scrollRef} aria-live="polite">
            {messages.map((message) => (
              <article
                className={`concierge-message ${message.role}`}
                key={message.id}
              >
                <span>
                  {message.role === "assistant" ? <Sparkles /> : <UserRound />}
                </span>
                <div>
                  <p>{message.content}</p>
                  {message.cards && <ConciergeCards cards={message.cards} />}
                  {message.preferenceUpdates?.length ? (
                    <div className="concierge-preferences">
                      <b>
                        <CheckCircle2 /> Did I understand this correctly?
                      </b>
                      <p>
                        {message.preferenceUpdates
                          .map(
                            (item) =>
                              `${item.path.split(".").at(-1)?.replaceAll("_", " ")}: ${Array.isArray(item.value) ? item.value.join(", ") : String(item.value)}`,
                          )
                          .join(" · ")}
                      </p>
                      {confirmedMessages.includes(message.id) ? (
                        <span>Confirmed for this conversation</span>
                      ) : (
                        <button
                          onClick={() => void confirmPreferences(message)}
                        >
                          {embedded
                            ? "Confirm and save shared preferences"
                            : "Confirm for this conversation"}
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              </article>
            ))}
            {busy && (
              <div className="concierge-thinking">
                <LoaderCircle className="spin" /> Tara is exploring TLC’s
                collection…
              </div>
            )}
            {error && (
              <div className="concierge-error" role="alert">
                {error}
              </div>
            )}
            {suggestions.length > 0 && !busy && (
              <div className="concierge-suggestions">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    onClick={() => void send(suggestion)}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
            {handover && sessionId && (
              <ConciergeHandover
                sessionId={sessionId}
                messages={messages}
                destinationIds={destinationIds}
              />
            )}
          </div>
          <form className="concierge-composer" onSubmit={submit}>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value.slice(0, 2000))}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send(draft);
                }
              }}
              rows={1}
              placeholder="Describe your ideal holiday…"
              aria-label="Message Tara"
            />
            <button
              disabled={!draft.trim() || busy || !sessionId}
              aria-label="Send message"
            >
              <ArrowUp />
            </button>
          </form>
          <footer>
            {messages.some((message) => message.role === "user") && (
              <button
                className="concierge-plan-handoff"
                onClick={() => {
                  const prompt = messages
                    .filter((message) => message.role === "user")
                    .map((message) => message.content)
                    .join("\n")
                    .slice(-2000);
                  try {
                    sessionStorage.setItem("tlc-planner-prompt", prompt);
                    router.push("/plan-my-trip");
                    setOpen(false);
                  } catch {
                    setError(
                      "Your browser could not carry this conversation over. Open Plan my trip and paste your travel requirements.",
                    );
                  }
                }}
              >
                <Sparkles /> Build my day-by-day itinerary
              </button>
            )}
            {embedded && (
              <button
                disabled={busy || !sessionId}
                onClick={() =>
                  void send(
                    "Please refresh availability for my confirmed trip.",
                    true,
                  )
                }
              >
                Refresh my confirmed trip
              </button>
            )}
            <button onClick={() => setHandover(true)}>
              <MessageCircle /> Talk to a TLC expert
            </button>
            {messages.length > 1 && (
              <div className="concierge-feedback">
                <small>{feedback ? "Thank you" : "Helpful?"}</small>
                {!feedback && (
                  <>
                    <button aria-label="Helpful" onClick={() => void rate(5)}>
                      <ThumbsUp />
                    </button>
                    <button
                      aria-label="Not helpful"
                      onClick={() => void rate(2)}
                    >
                      <ThumbsDown />
                    </button>
                  </>
                )}
              </div>
            )}
            <span>
              AI can make mistakes. TLC verifies every booking detail.
            </span>
          </footer>
        </section>
      )}
    </div>
  );
}
