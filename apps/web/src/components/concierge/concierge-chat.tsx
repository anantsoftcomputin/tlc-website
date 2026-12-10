"use client";
import { flushTravelNotes } from "@/components/notes/travel-notebook";
import { publicRequestHeaders } from "@/lib/firebase/client";

import { MobileBottomNav } from "../mobile-bottom-nav";
import Image from "next/image";
import { useRouter, usePathname } from "next/navigation";
import {
  ArrowUp,
  ArrowUpRight,
  CheckCircle2,
  LoaderCircle,
  MessageCircle,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ConciergeCards } from "./concierge-cards";
import { ConciergeHandover } from "./concierge-handover";
import type { ConciergeResponse, DisplayMessage } from "./concierge-types";
import { useVoiceTurn } from "../journey/voice-turn";
import { QuestionAnswers } from "../journey/question-answers";
import { TravelComposer } from "../journey/travel-composer";
import { HolidaySummary } from "./holiday-summary";
import type { HolidayDiscovery, JourneyBrief } from "@tlc/shared";

const greeting: DisplayMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "Tell me your dates, budget or the kind of holiday you have in mind.",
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
  const launcher = useRef<HTMLButtonElement>(null);
  const restoreLauncherFocus = useRef(false);
  const [open, setOpen] = useState(embedded);
  const voiceTurn = useVoiceTurn(open);
  const replyField = useRef<HTMLTextAreaElement>(null);
  const [sessionId, setSessionId] = useState("");
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [tripContext, setTripContext] = useState<Partial<JourneyBrief>>();
  const [discovery, setDiscovery] = useState<HolidayDiscovery>();
  const [discoveryRevision, setDiscoveryRevision] = useState(0);
  const [mobile, setMobile] = useState<boolean | null>(null);
  const [messages, setMessages] = useState<DisplayMessage[]>([greeting]);
  const [suggestions, setSuggestions] = useState(starterPrompts);
  const [handover, setHandover] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState(
    "Tara is working on your request…",
  );
  const sending = useRef(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [confirmedMessages, setConfirmedMessages] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 700px)");
    const update = () => setMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (embedded) return;
    if (open) {
      restoreLauncherFocus.current = true;
      panelRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    } else if (restoreLauncherFocus.current) {
      restoreLauncherFocus.current = false;
      const frame = requestAnimationFrame(() => {
        const trigger =
          launcher.current ?? document.getElementById("mobile-tara-trigger");
        trigger?.focus({ preventScroll: true });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [open, embedded]);
  useEffect(() => {
    if (!open || embedded || !mobile) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const viewport = window.visualViewport;
    const panel = panelRef.current;
    const resize = () => {
      if (!viewport || !panel) return;
      panel.style.setProperty("--tara-height", viewport.height + "px");
      panel.style.setProperty("--tara-top", viewport.offsetTop + "px");
    };
    resize();
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    return () => {
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
      panel?.style.removeProperty("--tara-top");
      panel?.style.removeProperty("--tara-height");
      document.body.style.overflow = previous;
    };
  }, [open, embedded, mobile]);

  useEffect(() => {
    const reset = () => {
      setMessages([greeting]);
      setSessionId("");
      setFeedback(null);
      setConfirmedMessages([]);
      setTripContext(undefined);
      setDiscovery(undefined);
      setDiscoveryRevision(0);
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
        if (active) {
          setSessionId(data.sessionId);
          setDiscovery(data.holidayDiscovery);
          setDiscoveryRevision(data.discoveryRevision ?? 0);
        }
      })
      .catch(() => {
        if (active) setError("Unable to start chat. Please try again.");
      });
    return () => {
      active = false;
    };
  }, [open, sessionId, sessionAttempt]);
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
            setTripContext(undefined);
            setDiscovery(undefined);
            setDiscoveryRevision(0);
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
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }, [messages, busy, handover]);
  useEffect(() => {
    if (!open || embedded) return;
    const close = (event: KeyboardEvent) =>
      event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open, embedded]);

  if (
    pathname === "/plan-my-trip" ||
    pathname.startsWith("/admin") ||
    (pathname.startsWith("/client") && !embedded) ||
    pathname.startsWith("/i/") ||
    pathname === "/login"
  )
    return null;

  async function send(
    value: string,
    refreshInventory = false,
    discoveryEdit?: HolidayDiscovery,
  ) {
    let message = value.trim();
    const ordinal =
      /\b(first|second|third|1st|2nd|3rd)\s+(?:option|one|trip)\b/i
        .exec(message)?.[1]
        ?.toLowerCase();
    if (ordinal) {
      const index = (
        {
          first: 0,
          second: 1,
          third: 2,
          "1st": 0,
          "2nd": 1,
          "3rd": 2,
        } as Record<string, number>
      )[ordinal];
      const choices = messages.findLast(
        (item) => item.role === "assistant" && item.cards?.length,
      )?.cards;
      if (choices?.[index]?.planningPrompt)
        message += `. ${choices[index].planningPrompt}`;
    }
    if (!message || busy || sending.current || !sessionId) return;
    sending.current = true;
    const prior =
      messages.at(-1)?.role === "user" && messages.at(-1)?.content === message
        ? messages.slice(0, -1)
        : messages;
    setMessages((current) =>
      current.at(-1)?.role === "user" && current.at(-1)?.content === message
        ? current
        : [
            ...current,
            { id: crypto.randomUUID(), role: "user", content: message },
          ],
    );
    setDraft("");
    setSuggestions([]);
    setBusyLabel("Tara is working on your request…");
    setBusy(true);
    setError("");
    try {
      await flushTravelNotes();
      const response = await fetch("/api/concierge/chat", {
        method: "POST",
        headers: await publicRequestHeaders(),
        body: JSON.stringify({
          sessionId,
          customerId,
          refreshInventory,
          discoveryEdit,
          discoveryRevision,
          message,
          page: pathname,
          tripContext,
          history: prior
            .filter((item) => item.id !== "welcome")
            .slice(-12)
            .map(({ role, content, question }) => ({
              role,
              content:
                question && !content.includes(question)
                  ? content + " " + question
                  : content,
            })),
        }),
      });
      const payload = (await response.json()) as ConciergeResponse & {
        error?: string;
        holidayDiscovery?: HolidayDiscovery;
        discoveryRevision?: number;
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
          question: payload.followUpQuestions.find((item) =>
            item.endsWith("?"),
          ),
          cards: payload.cards,
          preferenceUpdates: payload.preferenceUpdates,
        },
      ]);
      setSuggestions(payload.followUpQuestions);
      setTripContext(payload.tripContext);
      if (payload.holidayDiscovery) {
        setDiscovery(payload.holidayDiscovery);
        setDiscoveryRevision(payload.discoveryRevision ?? 0);
      }
      setHandover(payload.handover.required);
      return [
        payload.message,
        payload.followUpQuestions.find((item) => item.endsWith("?")),
      ]
        .filter(Boolean)
        .join(" ");
    } catch (reason) {
      setDraft(message);
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  async function confirmPreferences(message: DisplayMessage) {
    if (!message.preferenceUpdates?.length || !sessionId) return;
    setBusyLabel("Saving your preferences…");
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

  function buildItinerary(prompt?: string, experiences = false) {
    const transcript = messages
      .filter((message) => message.id !== "welcome")
      .map(({ role, content, question }) => ({
        role,
        content:
          question && !content.includes(question)
            ? content + " " + question
            : content,
      }));
    for (const item of messages.filter((message) =>
      confirmedMessages.includes(message.id),
    )) {
      transcript.push({
        role: "user",
        content: `Confirmed for this trip: ${item.preferenceUpdates?.map((update) => `${update.path}: ${Array.isArray(update.value) ? update.value.join(", ") : String(update.value)}`).join("; ")}`,
      });
    }
    if (prompt) transcript.push({ role: "user", content: prompt });
    try {
      sessionStorage.setItem(
        "tlc-planner-handoff",
        JSON.stringify({
          version: 1,
          holidayDiscovery: discovery,
          messages: transcript.slice(-12),
          tripContext,
        }),
      );
      sessionStorage.removeItem("tlc-planner-prompt");
      router.push(
        experiences ? "/plan-my-trip?view=experiences" : "/plan-my-trip",
      );
      setOpen(false);
    } catch {
      setError(
        "Your browser could not carry this conversation over. Open Plan my trip and paste your travel requirements.",
      );
    }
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

  const widget = (
    <div
      className={`concierge-widget tara-design ${embedded ? "is-embedded" : ""} ${open ? "is-open" : ""}`}
    >
      {!open && mobile === false && (
        <button
          ref={launcher}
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
          ref={panelRef}
          role={embedded ? "region" : "dialog"}
          aria-modal={embedded ? undefined : Boolean(mobile)}
          aria-label="TLC AI travel assistant"
          onKeyDown={(event) => {
            if (!mobile || embedded || event.key !== "Tab") return;
            const controls = Array.from(
              panelRef.current?.querySelectorAll<HTMLElement>(
                "button:not(:disabled), a[href], input, textarea, select",
              ) || [],
            ).filter((element) => element.getClientRects().length);
            const first = controls[0],
              last = controls.at(-1);
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }}
        >
          <header className="concierge-panel-head">
            <span className="concierge-avatar">
              <Sparkles size={23} aria-hidden="true" />
            </span>
            <div>
              <b>Tara</b>
              <span>
                <i /> TLC AI travel assistant
              </span>
            </div>
            {!embedded && (
              <button
                onClick={() => setOpen(false)}
                disabled={embedded}
                aria-label="Close travel assistant"
              >
                <X />
              </button>
            )}
          </header>
          <div
            className="concierge-thread"
            ref={scrollRef}
            role="log"
            aria-label="Conversation with Tara"
            aria-live="polite"
          >
            {messages.length === 1 && messages[0].id === greeting.id && (
              <div className="tara-chat-welcome">
                <Image
                  src="/images/destinations/thailand.jpg"
                  alt=""
                  width={420}
                  height={120}
                  sizes="(max-width: 700px) 100vw, 420px"
                />
                <h2>Where to next?</h2>
                <p>{greeting.content}</p>
              </div>
            )}
            {messages
              .filter((m) => messages.length > 1 || m.id !== greeting.id)
              .map((message) => (
                <article
                  className={`concierge-message ${message.role}`}
                  key={message.id}
                >
                  <span>
                    {message.role === "assistant" ? (
                      <Sparkles />
                    ) : (
                      <UserRound />
                    )}
                  </span>
                  <div>
                    <p>{message.content}</p>
                    {message.cards && (
                      <ConciergeCards
                        cards={message.cards}
                        onPlan={buildItinerary}
                      />
                    )}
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
            {discovery &&
              !handover &&
              (!discovery.flight || !discovery.hotel) && (
                <div className="concierge-preferences">
                  {[
                    "Both booked",
                    "Neither booked",
                    "Flights booked",
                    "Hotels booked",
                  ].map((choice) => (
                    <button
                      key={choice}
                      disabled={busy}
                      onClick={() => void send(choice)}
                    >
                      {choice}
                    </button>
                  ))}
                </div>
              )}
            {discovery && !handover && (
              <HolidaySummary
                key={discoveryRevision}
                value={discovery}
                busy={busy}
                save={(value) =>
                  void send("Update my holiday planning choices", false, value)
                }
              />
            )}
            {!sessionId && !error && (
              <div className="concierge-thinking" role="status">
                <LoaderCircle className="spin" /> Connecting with Tara…
              </div>
            )}
            {busy && (
              <div className="concierge-thinking" role="status">
                <LoaderCircle className="spin" /> {busyLabel}
              </div>
            )}
            {error && (
              <div className="concierge-error" role="alert">
                {error}
                <button
                  disabled={busy}
                  onClick={() => {
                    setError("");
                    if (!sessionId) setSessionAttempt((value) => value + 1);
                    else void send(draft);
                  }}
                >
                  Try again
                </button>
              </div>
            )}
            {suggestions.length > 0 && !busy && (
              <div
                className={`concierge-suggestions ${messages.length === 1 ? "tara-starters" : ""}`}
              >
                {suggestions.map((suggestion) =>
                  suggestion.trim().endsWith("?") ? (
                    <QuestionAnswers
                      key={suggestion}
                      question={suggestion}
                      disabled={!sessionId || busy}
                      answer={(value) => void send(value)}
                      write={() => replyField.current?.focus()}
                    />
                  ) : (
                    <button
                      key={suggestion}
                      disabled={!sessionId || busy}
                      onClick={() => void send(suggestion)}
                    >
                      {suggestion}{" "}
                      {messages.length === 1 && <ArrowUpRight size={16} />}
                    </button>
                  ),
                )}
              </div>
            )}
            {handover && sessionId && (
              <ConciergeHandover
                sessionId={sessionId}
                messages={messages}
                destinationIds={destinationIds}
              />
            )}
            {discovery?.scope &&
              discovery.adults &&
              discovery.childCount !== undefined &&
              !busy &&
              !handover && (
                <button
                  className="concierge-plan-handoff"
                  onClick={() =>
                    buildItinerary(
                      "Find verified sessions for this itinerary.",
                      true,
                    )
                  }
                >
                  Explore experiences for my trip <ArrowUp size={16} />
                </button>
              )}
            {messages.some((message) => message.role === "user") && !busy && (
              <button
                className="concierge-plan-handoff"
                onClick={() => buildItinerary()}
              >
                <Sparkles size={17} /> Build my day-by-day itinerary{" "}
                <ArrowUp size={16} />
              </button>
            )}
          </div>
          <TravelComposer
            className="concierge-composer"
            textareaRef={replyField}
            onVoiceSend={(value) => void voiceTurn(() => send(value))}
            value={draft}
            onChange={setDraft}
            onSend={(value) => void send(value)}
            busy={busy}
            disabled={!sessionId}
            placeholder="Describe your ideal holiday…"
            sendLabel="Send message"
          />
          <footer>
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
  return (
    <>
      {widget}
      {!embedded && (
        <MobileBottomNav
          taraReady={mobile !== null}
          taraOpen={open && mobile === true}
          onOpenTara={() => setOpen(true)}
        />
      )}
    </>
  );
}
