"use client";
import { TripCompanion } from "./trip-companion";
import { HolidaySummary } from "../concierge/holiday-summary";
import { holidayDiscoverySchema, type HolidayDiscovery } from "@tlc/shared";
import { flushTravelNotes } from "@/components/notes/travel-notebook";
import Image from "next/image";
import { TravelImage } from "@/components/ui/travel-image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUp,
  Bookmark,
  CalendarDays,
  ChevronDown,
  Route,
  BedDouble,
  ClipboardList,
  ClipboardCopy,
  LockKeyhole,
  Check,
  Download,
  Globe2,
  LoaderCircle,
  MapPin,
  MessageCircle,
  Plus,
  Settings2,
  Share2,
  Sparkles,
  Users,
  X,
  ThumbsUp,
  ThumbsDown,
  RotateCcw,
} from "lucide-react";
import {
  journeyDate,
  journeyStops,
  type JourneyBrief,
  type JourneyPlan,
  type JourneyRecord as BaseJourneyRecord,
} from "@tlc/shared";
import { dayArtwork } from "@/lib/travel/day-artwork";
import { journeyText } from "@/lib/travel/journey-export";
import { publicRequestHeaders } from "@/lib/firebase/client";
import {
  isOnRequest,
  onRequestDestinations,
  type PlanningDestination,
} from "@/lib/travel/journey-planner";
import { VacationDesigner } from "@/components/vacation-designer";
import { InquiryForm } from "@/components/inquiry-form";
import { ItineraryDays } from "./itinerary-days";
import {
  JourneyRouteAdvice,
  JourneyProposalDetails,
} from "./journey-proposal-details";
import { TripBrief } from "./trip-brief";
import { JourneyDetails } from "./journey-details";
import { JourneyExportDialog } from "./journey-export-dialog";
import { PlanningLoader } from "./planning-loader";
import { TravelComposer } from "./travel-composer";
import {
  readPlanningHandoff,
  readHandoffTripContext,
} from "@/lib/travel/travel-conversation";

type JourneyRecord = BaseJourneyRecord & {
  dayImages?: Record<string, import("@/lib/travel/day-artwork").DayArtwork>;
};
type Message = { role: "user" | "assistant"; content: string };
/** "2026-12-02" reads as "2 Dec 2026"; a range in one month reads as "2 – 7 Dec 2026". */
function friendlyDates(start: string, end: string) {
  const day = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
      timeZone: "UTC",
      ...options,
    });
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return `${day(start, sameMonth ? { day: "numeric" } : { day: "numeric", month: "short", ...(start.slice(0, 4) === end.slice(0, 4) ? {} : { year: "numeric" }) })} – ${day(end, { day: "numeric", month: "short", year: "numeric" })}`;
}
const greeting: Message = {
  role: "assistant",
  content:
    "Hi, I’m Tara. Tell me where you’d love to go, who’s coming and the kind of holiday you have in mind. We’ll build it together, one good idea at a time.",
};
export function JourneyWorkspace({
  destinations: published,
  initialPrompt = "",
  initialPlanId = "",
  initialView = "itinerary",
  signedIn = false,
  companionEnabled = false,
  openCompanion = false,
  guestName,
}: {
  destinations: PlanningDestination[];
  initialPrompt?: string;
  initialPlanId?: string;
  initialView?: "itinerary" | "quote";
  signedIn?: boolean;
  companionEnabled?: boolean;
  openCompanion?: boolean;
  guestName?: string;
}) {
  const [sessionId, setSessionId] = useState("");
  const [record, setRecord] = useState<JourneyRecord>();
  const [plan, setPlan] = useState<JourneyPlan>();
  const [messages, setMessages] = useState<Message[]>([greeting]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [planningQuery, setPlanningQuery] = useState("");
  const sending = useRef(false);
  const mounted = useRef(true);
  const loginHandoff = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [booting, setBooting] = useState(true);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [failedMessage, setFailedMessage] = useState("");
  const handoffTripContext = useRef<Partial<JourneyBrief> | undefined>(
    undefined,
  );
  const handoffDiscovery = useRef<HolidayDiscovery | undefined>(undefined);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<string>(initialView);
  const [mobilePane, setMobilePane] = useState(
    initialPlanId || initialView === "quote" ? "plan" : "chat",
  );
  const [details, setDetails] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [saved, setSaved] = useState<JourneyRecord[]>([]);
  const [shareUrl, setShareUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 3000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const [question, setQuestion] = useState("");
  const [suggestions, setSuggestions] = useState<
    { slug: string; name: string; reason: string; query?: string }[]
  >([]);
  const [journeys, setJourneys] = useState<
    { slug: string; title: string; days: number }[]
  >([]);
  const [inventoryStop, setInventoryStop] = useState("");
  const [changes, setChanges] = useState<string[]>([]);
  const [recommendation, setRecommendation] = useState<{
    method: string;
    model?: string;
  }>();
  const thread = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const canvas = useRef<HTMLElement>(null);
  useEffect(() => {
    canvas.current?.querySelector(".journey-tabs")?.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }, [tab]);
  // A trip may include a place outside TLC's published collection.
  const destinations = [
    ...published,
    ...onRequestDestinations(plan?.brief, published, { includeArchived: true }),
  ];
  const names = Object.fromEntries(
    destinations.map((destination) => [destination.slug, destination.name]),
  );
  const dirty = Boolean(
    plan && record && JSON.stringify(plan) !== JSON.stringify(record.plan),
  );
  function accept(next: JourneyRecord) {
    setQuestion("");
    setSuggestions([]);
    setJourneys([]);
    setRecommendation(undefined);
    setRecord(next);
    setPlan(next.plan);
    setMessages(next.messages.length ? next.messages : [greeting]);
    setSaved((current) => [
      next,
      ...current.filter((item) => item.id !== next.id),
    ]);
    setShareUrl(
      next.shareToken
        ? `${window.location.origin}/journey/${next.shareToken}`
        : "",
    );
    try {
      localStorage.setItem("tlc-last-journey", next.id);
    } catch {}
    window.history.replaceState(
      null,
      "",
      `/plan-my-trip?plan=${next.id}${window.location.hash}`,
    );
  }
  async function action(data: Record<string, unknown>, sid = sessionId) {
    const response = await fetch("/api/concierge/plan", {
      method: "POST",
      headers: await publicRequestHeaders(),
      body: JSON.stringify({
        sessionId: sid,
        requestId: crypto.randomUUID(),
        ...data,
      }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Please try again.");
    return payload;
  }
  async function send(
    value: string,
    sid = sessionId,
    current = record,
    context = messages.filter((item) => item !== greeting),
  ) {
    if (!value.trim() || sending.current || busy || !sid) return;
    sending.current = true;
    setBusy(true);
    setPlanningQuery(value);
    setError("");
    setFailedMessage("");
    setText("");
    setMessages((items) =>
      items.at(-1)?.role === "user" && items.at(-1)?.content === value
        ? items
        : [...items, { role: "user", content: value }],
    );
    try {
      await flushTravelNotes();
      const result = await action(
        {
          action: "generate",
          message: value,
          ...(!current
            ? {
                conversation: (context.at(-1)?.role === "user" &&
                context.at(-1)?.content === value
                  ? context.slice(0, -1)
                  : context
                ).slice(-12),
              }
            : {}),
          ...(!current && handoffDiscovery.current
            ? { holidayDiscovery: handoffDiscovery.current }
            : {}),
          ...(!current && handoffTripContext.current
            ? { tripContext: handoffTripContext.current }
            : {}),
          ...(current
            ? { planId: current.id, revision: current.revision }
            : {}),
        },
        sid,
      );
      if (!mounted.current || loginHandoff.current) return;
      if (result.record) {
        accept(result.record);
        setTab("itinerary");
        setChanges(result.changes || []);
        if (!current) setMobilePane("plan");
      } else {
        setMobilePane("chat");
        setMessages((items) => [
          ...items,
          { role: "assistant", content: result.message },
        ]);
      }
      setRecommendation(result.recommendation);
      setQuestion(result.question || "");
      setSuggestions(result.suggestions || []);
      setJourneys(result.journeys || []);
      try {
        sessionStorage.removeItem("tlc-planner-prompt");
        if (result.record) {
          sessionStorage.removeItem("tlc-planner-handoff");
          handoffTripContext.current = undefined;
          handoffDiscovery.current = undefined;
        }
      } catch {}
      if (!result.record && window.location.hash.startsWith("#idea="))
        window.history.replaceState(
          null,
          "",
          window.location.pathname + window.location.search,
        );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Tara could not finish that change.",
      );
      setText(value);
      setFailedMessage(value);
    } finally {
      setPlanningQuery("");
      setBusy(false);
      sending.current = false;
    }
  }
  useEffect(() => {
    const ended = () => {
      try {
        localStorage.removeItem("tlc-last-journey");
      } catch {}
      window.location.replace("/plan-my-trip");
    };
    window.addEventListener("tlc-session-ended", ended);
    return () => window.removeEventListener("tlc-session-ended", ended);
  }, []);
  useEffect(() => {
    let active = true;
    setBooting(true);
    setError("");
    let handoff: Message[] = [];
    let prompt =
      new URLSearchParams(window.location.hash.slice(1)).get("idea") || "";
    try {
      handoff = readPlanningHandoff(
        sessionStorage.getItem("tlc-planner-handoff"),
      );
      try {
        const payload = JSON.parse(
          sessionStorage.getItem("tlc-planner-handoff") || "{}",
        );
        const parsed = holidayDiscoverySchema.safeParse(
          payload.holidayDiscovery,
        );
        handoffDiscovery.current = parsed.success ? parsed.data : undefined;
      } catch {
        handoffDiscovery.current = undefined;
      }
      handoffTripContext.current = readHandoffTripContext(
        sessionStorage.getItem("tlc-planner-handoff"),
      );
      prompt ||= sessionStorage.getItem("tlc-planner-prompt") || "";
    } catch {}
    prompt ||= initialPrompt;
    if (!prompt && !initialPlanId && handoff.length) {
      prompt =
        "Build my itinerary using the trip details and choices we have discussed.";
      setMessages(handoff);
    }
    if (prompt) {
      setText(prompt);
      setPlanningQuery(prompt);
    }
    (async () => {
      try {
        const response = await fetch("/api/concierge/session", {
          method: "POST",
          headers: await publicRequestHeaders(),
        });
        if (!response.ok)
          throw new Error("Unable to start your planning session.");
        const session = await response.json();
        if (!active) return;
        setSessionId(session.sessionId);
        // A new request should not wait for the saved-trip index to load.
        const listing = fetch(
          `/api/concierge/plan?sessionId=${session.sessionId}`,
        )
          .then(async (listed) => (listed.ok ? listed.json() : { records: [] }))
          .catch(() => ({ records: [] }));
        if (prompt && !initialPlanId) {
          setBooting(false);
          await send(prompt, session.sessionId, undefined, handoff);
          const data = await listing;
          if (active)
            setSaved((current) => [
              ...current,
              ...(data.records || []).filter(
                (item: JourneyRecord) =>
                  !current.some((saved) => saved.id === item.id),
              ),
            ]);
          return;
        }
        const data = await listing;
        if (!active) return;
        setSaved(data.records || []);
        if (prompt) {
          const previous = initialPlanId
            ? data.records?.find(
                (item: JourneyRecord) => item.id === initialPlanId,
              )
            : undefined;
          await send(prompt, session.sessionId, previous, handoff);
        } else {
          let id = initialPlanId;
          try {
            id ||= localStorage.getItem("tlc-last-journey") || "";
          } catch {}
          const previous = data.records?.find(
            (item: JourneyRecord) => item.id === id,
          );
          if (previous) {
            const opened = await fetch(
              `/api/concierge/plan?sessionId=${session.sessionId}&id=${previous.id}`,
              { cache: "no-store" },
            );
            if (opened.ok) accept((await opened.json()).record);
            else accept(previous);
            setMobilePane("plan");
          } else if (initialPlanId)
            setError(
              "This trip is not available in this browser session. Choose a saved trip or start a new one.",
            );
        }
      } catch (reason) {
        if (active) setPlanningQuery("");
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : "Planning is unavailable. Try again shortly.",
          );
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
    // Start one private session per workspace visit; navigation within it uses saved state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionAttempt]);
  useEffect(() => {
    thread.current?.scrollTo({
      top: thread.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, busy]);
  async function save(next = plan, replanBrief?: JourneyBrief) {
    if (!next || !record) return;
    if (replanBrief) {
      setPlanningQuery(
        `Refining ${next.title} around your updated trip details`,
      );
      setMobilePane("plan");
    }
    setBusy(true);
    setError("");
    try {
      const result = await action({
        planId: record.id,
        revision: record.revision,
        ...(replanBrief
          ? { action: "replan", brief: replanBrief }
          : { action: "save", plan: next }),
      });
      accept(result.record);
      setChanges(result.changes || []);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not save changes.",
      );
    } finally {
      setPlanningQuery("");
      setBusy(false);
    }
  }
  async function updateTrip(data: Record<string, unknown>) {
    if (!record || busy)
      throw new Error("Please wait for the current change to finish.");
    setBusy(true);
    setError("");
    try {
      const result = await action({
        planId: record.id,
        revision: record.revision,
        ...data,
      });
      accept(result.record);
      setChanges(result.changes || []);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not save this change.",
      );
      throw reason;
    } finally {
      setBusy(false);
    }
  }
  function changeTrip(data: Record<string, unknown>) {
    void updateTrip(data).catch(() => undefined);
  }
  async function openSaved(id: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/concierge/plan?sessionId=${sessionId}&id=${id}`,
        { cache: "no-store" },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Could not open this trip.");
      accept(result.record);
      setSavedOpen(false);
      setTab("itinerary");
      setMobilePane("plan");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not open this trip.",
      );
      setSavedOpen(false);
    } finally {
      setBusy(false);
    }
  }
  async function share(remove = false) {
    if (!record) return;
    setBusy(true);
    setError("");
    try {
      const result = await action({
        action: remove ? "unshare" : "share",
        planId: record.id,
        revision: record.revision,
      });
      const url = result.token
        ? `${window.location.origin}/journey/${result.token}`
        : "";
      setShareUrl(url);
      setRecord((current) =>
        current
          ? { ...current, shareToken: result.token || undefined }
          : current,
      );
      if (url) await navigator.clipboard.writeText(url).catch(() => undefined);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not share this trip.",
      );
    } finally {
      setBusy(false);
    }
  }
  function newTrip() {
    setChanges([]);
    setSuggestions([]);
    setJourneys([]);
    setRecommendation(undefined);
    setMobilePane("chat");
    setRecord(undefined);
    setPlan(undefined);
    setMessages([greeting]);
    setText("");
    setQuestion("");
    setShareUrl("");
    setSavedOpen(false);
    setError("");
    try {
      localStorage.removeItem("tlc-last-journey");
      sessionStorage.removeItem("tlc-planner-handoff");
      handoffTripContext.current = undefined;
    } catch {}
    window.history.replaceState(null, "", "/plan-my-trip");
  }
  const quoteReturnTo = `/plan-my-trip?${new URLSearchParams({ ...(record ? { plan: record.id } : {}), view: "quote" })}`;
  const loginHref = `/login?${new URLSearchParams({ next: quoteReturnTo })}`;
  const selectedDestination = destinations.find(
    (destination) => destination.slug === plan?.brief.destinationSlugs[0],
  );
  const stop = plan?.brief.destinationSlugs.includes(inventoryStop)
    ? inventoryStop
    : plan?.brief.destinationSlugs[0];
  const stops = plan ? journeyStops(plan.brief) : [];
  const selectedStop = stops.find((item) => item.destinationSlug === stop);
  return (
    <div className="journey-workspace">
      <header className="journey-topbar">
        <Link href="/" aria-label="TLC Holidays home">
          <Image
            src="/images/logo.png"
            width={117}
            height={36}
            alt="TLC Holidays"
            priority
          />
        </Link>
        <span className="journey-brand-note">
          A little inspiration. A trip that’s yours.
        </span>
        <nav>
          <button disabled={busy || dirty} onClick={() => setSavedOpen(true)}>
            <Bookmark size={16} /> My trips
          </button>
          <button disabled={busy || dirty} onClick={newTrip}>
            <Plus size={16} /> New trip
          </button>
          <Link href="/trips">
            Explore holidays <ArrowRight size={15} />
          </Link>
        </nav>
      </header>
      <div className="journey-mobile-switch">
        <button
          aria-pressed={mobilePane === "chat"}
          className={mobilePane === "chat" ? "active" : ""}
          onClick={() => setMobilePane("chat")}
        >
          <MessageCircle size={16} /> Talk to Tara
        </button>
        <button
          aria-pressed={mobilePane === "plan"}
          className={mobilePane === "plan" ? "active" : ""}
          onClick={() => setMobilePane("plan")}
        >
          <MapPin size={16} /> My itinerary
        </button>
      </div>
      {error && (
        <div className="journey-error" role="alert">
          <p>{error}</p>
          {failedMessage ? (
            <button disabled={busy} onClick={() => void send(failedMessage)}>
              Try this change again
            </button>
          ) : !sessionId ? (
            <button onClick={() => setSessionAttempt((value) => value + 1)}>
              Reconnect
            </button>
          ) : (
            <button onClick={() => setError("")}>Dismiss</button>
          )}
          <Link href="/contact">Contact TLC</Link>
        </div>
      )}
      <div
        className={`journey-layout mobile-${mobilePane}${planningQuery && !plan ? " is-generating" : ""}`}
        aria-busy={busy || booting}
      >
        {planningQuery && !plan && (
          <div className="journey-generation-screen">
            <PlanningLoader
              query={planningQuery}
              phase={booting && !busy ? "starting" : "planning"}
              signedIn={signedIn}
              guestName={guestName}
              loginHref={`/login?${new URLSearchParams({ next: "/plan-my-trip" })}`}
              onLogin={() => {
                loginHandoff.current = true;
                try {
                  sessionStorage.setItem("tlc-planner-prompt", planningQuery);
                } catch {}
              }}
            />
          </div>
        )}
        <aside className="journey-chat">
          <header>
            <span className="journey-tara">
              <Sparkles size={21} />
            </span>
            <div>
              <h2>Plan with Tara</h2>
              <small>Your TLC AI travel assistant</small>
            </div>
            <span className="journey-online" />
          </header>
          <div className="journey-chat-thread" ref={thread} aria-live="polite">
            {messages.map((message, index) => (
              <article
                className={`journey-chat-message ${message.role}`}
                key={index}
              >
                {message.role === "assistant" && (
                  <small>
                    <Sparkles size={12} /> TARA
                  </small>
                )}
                <p>{message.content}</p>
              </article>
            ))}
            {busy && (
              <div className="journey-thinking" role="status">
                <LoaderCircle className="spin" size={16} />{" "}
                {planningQuery
                  ? "Tara is working on your request…"
                  : "Saving your changes…"}
              </div>
            )}
            {!plan && messages.length === 1 && !busy && (
              <div className="journey-chat-options">
                <p>Start with a place, or let’s find your fit.</p>
                {[
                  "Help me choose a destination",
                  "A relaxed family trip to Dubai for 6 days",
                  "A romantic week in Bali",
                ].map((prompt) => (
                  <button
                    key={prompt}
                    disabled={!sessionId}
                    onClick={() => void send(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
            {recommendation?.method === "neural" && !plan && (
              <p className="journey-next-question">
                These destination suggestions also reflect your saved travel
                preferences.
              </p>
            )}
            {suggestions.length > 0 && !busy && !plan && (
              <div className="journey-chat-options">
                {suggestions.map((item) => (
                  <button
                    key={item.slug}
                    disabled={busy}
                    onClick={() =>
                      void send(`Plan a trip to ${item.query || item.name}`)
                    }
                  >
                    <b>{item.name}</b>
                    {item.reason && <small>{item.reason}</small>}
                  </button>
                ))}
              </div>
            )}
            {journeys.length > 0 && !busy && plan && (
              <p className="journey-next-question">
                Ready-made TLC journeys to compare:{" "}
                {journeys.map((item, index) => (
                  <span key={item.slug}>
                    {index > 0 && ", "}
                    <Link href={`/trips/${item.slug}`} target="_blank">
                      {item.title} ({item.days} days)
                    </Link>
                  </span>
                ))}
              </p>
            )}
            {record && (record.holidayDiscovery || companionEnabled) && (
              <HolidaySummary
                key={record.id + record.revision}
                value={record.holidayDiscovery ?? {}}
                busy={busy || dirty}
                save={async (value) => {
                  setBusy(true);
                  try {
                    const result = await action({
                      action: "discovery",
                      planId: record.id,
                      revision: record.revision,
                      holidayDiscovery: value,
                    });
                    accept(result.record);
                    setQuestion(result.question);
                  } catch (e) {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Could not save trip choices.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            )}
            {question && !busy && (
              <p className="journey-next-question">{question}</p>
            )}
            {plan && !busy && (
              <button
                className="journey-plan-ready"
                onClick={() => setMobilePane("plan")}
              >
                <span>
                  <small>Your itinerary</small>
                  <b>{plan.title}</b>
                </span>
                <ArrowRight size={18} />
              </button>
            )}
          </div>
          <div className="journey-chat-compose">
            {booting && !busy && (
              <div className="journey-session-status" role="status">
                <LoaderCircle className="spin" size={15} /> Connecting with
                Tara…
              </div>
            )}
            {plan && (
              <div className="journey-chat-suggestions">
                {[
                  "Make the pace more relaxed",
                  "Switch to a 4-star hotel",
                  "Include flights in my quote",
                ].map((prompt) => (
                  <button
                    key={prompt}
                    disabled={busy || dirty}
                    onClick={() => void send(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
            <TravelComposer
              value={text}
              onChange={setText}
              onSend={(value) => void send(value)}
              busy={busy}
              disabled={booting || dirty || !sessionId}
              textareaRef={composer}
              active={mobilePane === "chat"}
              placeholder={
                plan
                  ? "Ask about your trip or make a change…"
                  : "Tell me about your dream trip…"
              }
              sendLabel="Send message to Tara"
            />
            <small>
              {dirty
                ? "Save your itinerary edits before asking Tara for changes."
                : "AI helps shape ideas. Your TLC expert confirms the details."}
            </small>
            <details className="journey-chat-more">
              <summary>Preferences & other options</summary>
              <Link href="/client/preferences">
                Saved preferences & privacy
              </Link>
              <Link href="/plan-my-trip?mode=search">
                Browse stays and flights
              </Link>
              <Link href="/contact">Talk to a TLC expert</Link>
            </details>
          </div>
        </aside>
        <main className="journey-canvas" ref={canvas}>
          {companionEnabled && record && (
            <TripCompanion
              initiallyOpen={openCompanion}
              key={record.id + ":" + record.revision}
              disabled={busy || dirty || !sessionId}
              signedIn={signedIn}
              discovery={record.holidayDiscovery}
              run={async (command, companionRevision, offset) => {
                const result = await action({
                  action: "companion",
                  planId: record.id,
                  revision: record.revision,
                  command,
                  companionRevision,
                  offset,
                });
                setRecord((current) =>
                  current?.id === record.id &&
                  current.revision === record.revision
                    ? {
                        ...current,
                        companionSchedule: {
                          selected: result.state.selected,
                          windows: result.state.windows,
                        },
                      }
                    : current,
                );
                return result;
              }}
            />
          )}
          {!booting && (
            <button
              className="journey-ask-tara"
              onClick={() => setMobilePane("chat")}
            >
              <Sparkles size={17} />{" "}
              {plan ? "Ask Tara to change it" : "Tell Tara your idea"}
            </button>
          )}
          {planningQuery && plan && (
            <div className="journey-update-status" role="status">
              <LoaderCircle className="spin" size={18} />
              <span>
                Tara is working on your request. Your current itinerary is shown
                below.
              </span>
            </div>
          )}
          {booting && !plan ? (
            <div className="journey-loading">
              <LoaderCircle className="spin" />
              <p>Getting your planning space ready…</p>
            </div>
          ) : !plan ? (
            <section className="journey-empty">
              <span className="journey-eyebrow">
                <Sparkles size={14} /> YOUR NEXT CHAPTER
              </span>
              <h1>
                Start with a feeling.
                <br />
                <em>We’ll find the journey.</em>
              </h1>
              <p>
                A quiet beach. A family adventure. A few places you’ve always
                wanted to see. Tell Tara what’s on your mind.
              </p>
              <div className="journey-inspiration">
                {destinations.slice(0, 6).map((destination) => (
                  <button
                    disabled={busy || !sessionId}
                    key={destination.slug}
                    onClick={() =>
                      void send(
                        `Plan a relaxed 6-day trip to ${destination.name}`,
                      )
                    }
                  >
                    <TravelImage
                      fallbackSrc="/images/destination-panorama.png"
                      src={destination.image}
                      alt={destination.name}
                      fill
                      sizes="(max-width: 700px) 75vw, (max-width: 1100px) 30vw, 22vw"
                    />
                    <span>
                      <small>MAKE IT YOURS</small>
                      <b>{destination.name}</b>
                      <ArrowRight size={18} />
                    </span>
                  </button>
                ))}
              </div>
              <p className="journey-fineprint">
                Start with a destination, then edit dates, rooms and budget
                together. Your saved plans stay private to this browser unless
                you create a share link.
              </p>
            </section>
          ) : (
            <>
              <div className="journey-cover journal-cover">
                <TravelImage
                  src={
                    selectedDestination?.image || dayArtwork(plan.days[0]).src
                  }
                  fallbackSrc="/images/destination-panorama.png"
                  alt={selectedDestination?.name || "Your holiday"}
                  fill
                  sizes="(max-width: 900px) 100vw, 70vw"
                  priority
                />
                <div>
                  <span className="journey-eyebrow">
                    {plan.days.length} days · {plan.brief.nights} nights ·
                    Planning draft
                  </span>
                  <h1>{plan.title}</h1>
                  <p>
                    {plan.brief.destinationSlugs
                      .map((slug) => names[slug])
                      .join(" → ")}
                  </p>
                </div>
                <button
                  type="button"
                  className="trip-tools-shortcut"
                  aria-label="Trip settings, sharing and export"
                  onClick={() => {
                    const tools = document.getElementById("trip-management");
                    tools?.focus({ preventScroll: true });
                    tools?.scrollIntoView({ block: "center" });
                  }}
                >
                  <Settings2 size={19} />
                </button>
              </div>
              <div className="journey-summary">
                <div className="journey-summary-facts">
                  <span>
                    <CalendarDays size={16} />
                    {plan.brief.startDate
                      ? friendlyDates(
                          plan.brief.startDate,
                          journeyDate(plan.brief.startDate, plan.brief.nights)!,
                        )
                      : `${plan.brief.nights} nights · flexible dates`}
                  </span>
                  <span>
                    <Users size={16} />
                    {plan.brief.rooms.reduce(
                      (n, room) => n + room.adults + room.childrenAges.length,
                      0,
                    )}{" "}
                    travellers ·{" "}
                    {record?.provenance?.confirmedFields?.includes("rooms")
                      ? `${plan.brief.rooms.length} ${plan.brief.rooms.length === 1 ? "room" : "rooms"}`
                      : "guests to confirm"}
                  </span>
                </div>
              </div>
              {record?.provenance?.needsChildAges && (
                <button
                  className="journey-missing-details"
                  onClick={() => setDetails(true)}
                >
                  Add the children’s ages before searching stays{" "}
                  <ArrowRight size={15} />
                </button>
              )}
              {changes.length > 0 && (
                <div className="journey-change-summary" role="status">
                  <span>
                    <Check size={16} />
                    {changes.join(" · ")}
                  </span>
                  {record && record.revision > 1 && (
                    <button
                      disabled={busy || dirty}
                      onClick={() => changeTrip({ action: "undo" })}
                    >
                      <RotateCcw size={14} /> Undo last change
                    </button>
                  )}
                </div>
              )}
              <div
                className="journey-tabs"
                role="tablist"
                aria-label="Trip views"
              >
                {[
                  ["itinerary", "Day by day"],
                  ["route", "Your route"],
                  ["inventory", "Stays & flights"],
                  ["quote", "TLC quote"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    role="tab"
                    aria-label={label}
                    disabled={busy}
                    aria-controls={`journey-panel-${value}`}
                    id={`journey-tab-${value}`}
                    aria-selected={tab === value}
                    tabIndex={tab === value ? 0 : -1}
                    onKeyDown={(event) => {
                      const tabs = Array.from(
                        event.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>(
                          '[role="tab"]',
                        ),
                      );
                      const index = tabs.indexOf(event.currentTarget);
                      const next =
                        event.key === "ArrowRight"
                          ? (index + 1) % tabs.length
                          : event.key === "ArrowLeft"
                            ? (index - 1 + tabs.length) % tabs.length
                            : event.key === "Home"
                              ? 0
                              : event.key === "End"
                                ? tabs.length - 1
                                : -1;
                      if (next >= 0) {
                        event.preventDefault();
                        tabs[next].focus();
                        tabs[next].click();
                      }
                    }}
                    onClick={() => setTab(value)}
                  >
                    {value === "itinerary" ? (
                      <CalendarDays size={18} />
                    ) : value === "route" ? (
                      <Route size={18} />
                    ) : value === "inventory" ? (
                      <BedDouble size={18} />
                    ) : (
                      <ClipboardList size={18} />
                    )}
                    <span className="journey-tab-full">{label}</span>
                    <span className="journey-tab-short">
                      {
                        (
                          {
                            itinerary: "Days",
                            route: "Route",
                            inventory: "Stays",
                            quote: "Quote",
                          } as Record<string, string>
                        )[value]
                      }
                    </span>
                  </button>
                ))}
              </div>
              {dirty && (
                <div className="journey-save-bar">
                  <span>You have unsaved itinerary edits.</span>
                  <button disabled={busy} onClick={() => setPlan(record?.plan)}>
                    Undo edits
                  </button>
                  <button
                    className="journey-primary"
                    disabled={busy}
                    onClick={() => void save()}
                  >
                    Save changes
                  </button>
                </div>
              )}
              <div
                hidden={tab !== "itinerary"}
                className="journey-tab-panel"
                role="tabpanel"
                id="journey-panel-itinerary"
                aria-labelledby="journey-tab-itinerary"
              >
                <header className="journey-itinerary-heading">
                  <div>
                    <h2>Your itinerary</h2>
                  </div>
                  <span>
                    {plan.days.length} days ·{" "}
                    {plan.brief.destinationSlugs.length}{" "}
                    {plan.brief.destinationSlugs.length === 1
                      ? "destination"
                      : "destinations"}
                  </span>
                </header>
                <fieldset className="journey-editable" disabled={busy}>
                  <ItineraryDays
                    days={plan.days}
                    startDate={plan.brief.startDate}
                    names={names}
                    destinationImages={Object.fromEntries(
                      destinations.map((d) => [d.slug, d.image]),
                    )}
                    dayImages={record?.dayImages}
                    companionSchedule={record?.companionSchedule}
                    noteKey={record?.id || "draft"}
                    onDates={() => setDetails(true)}
                    stops={stops}
                    onChange={(days) => setPlan({ ...plan, days })}
                    onReplace={
                      dirty
                        ? undefined
                        : (activityId) =>
                            changeTrip({ action: "replace", activityId })
                    }
                    onAsk={(day) => {
                      setText(`For day ${day.day} (${day.title}), `);
                      setMobilePane("chat");
                      composer.current?.focus();
                    }}
                    onSave={() => void save()}
                    dirty={dirty}
                  />
                </fieldset>
                {Boolean(record?.alternatives?.length) && (
                  <details className="journey-style-picker">
                    <summary>
                      <span>
                        <Sparkles size={18} /> Your travel style:{" "}
                        <b>{plan.brief.pace}</b>
                      </span>
                      <span>
                        Compare styles <ChevronDown size={18} />
                      </span>
                    </summary>
                    <section
                      className="journey-alternatives"
                      aria-label="Compare itinerary styles"
                    >
                      <header>
                        <div>
                          <small>THREE WAYS TO MAKE IT YOURS</small>
                          <h2>Choose your kind of holiday</h2>
                        </div>
                        <p>
                          Same dates, people and budget. A different rhythm to
                          your days.
                        </p>
                      </header>
                      <div>
                        {record!.alternatives!.map((option) => (
                          <button
                            key={option.id}
                            disabled={busy || dirty}
                            aria-pressed={plan.brief.pace === option.id}
                            onClick={() =>
                              changeTrip({
                                action: "choose",
                                alternativeId: option.id,
                              })
                            }
                          >
                            <small>
                              {plan.brief.pace === option.id
                                ? "YOUR CURRENT STYLE"
                                : "EXPLORE THIS STYLE"}
                            </small>
                            <b>{option.label}</b>
                            <p>{option.description}</p>
                            <span>
                              {
                                option.plan.days
                                  .flatMap((day) => day.activities)
                                  .filter(
                                    (activity) =>
                                      activity.kind === "experience",
                                  ).length
                              }{" "}
                              sightseeing suggestions ·{" "}
                              {option.plan.brief.nights} nights
                            </span>
                          </button>
                        ))}
                      </div>
                      <small>
                        Planning alternatives · stays and full prices are
                        confirmed in your TLC quote.
                      </small>
                    </section>
                  </details>
                )}
                <details className="journey-story">
                  <summary>
                    About this journey <ChevronDown size={15} />
                  </summary>
                  <p className="journey-plan-intro">{plan.summary}</p>
                  <JourneyRouteAdvice design={plan.design} />
                  {plan.brief.originCity && (
                    <p className="journey-origin">
                      <MapPin size={15} /> Starting from {plan.brief.originCity}
                    </p>
                  )}
                </details>
                <JourneyProposalDetails design={plan.design} names={names} />
                {destinations.some(
                  (destination) =>
                    plan.brief.destinationSlugs.includes(destination.slug) &&
                    destination.sources?.length,
                ) && (
                  <details className="journey-guide-sources">
                    <summary>Sightseeing guide sources</summary>
                    {destinations
                      .filter(
                        (destination) =>
                          plan.brief.destinationSlugs.includes(
                            destination.slug,
                          ) && destination.sources?.length,
                      )
                      .map((destination) => (
                        <p key={destination.slug}>
                          <small>
                            {destination.name}:{" "}
                            {destination.sources!.map((source, index) => (
                              <span key={source.url}>
                                {index > 0 && " · "}
                                <a
                                  href={source.url}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {source.title}
                                </a>
                              </span>
                            ))}
                          </small>
                        </p>
                      ))}
                  </details>
                )}
                {record && (
                  <div className="journey-feedback">
                    <span>How does this plan feel?</span>
                    <button
                      disabled={busy || dirty}
                      aria-pressed={record.feedback === "helpful"}
                      onClick={() =>
                        changeTrip({ action: "feedback", feedback: "helpful" })
                      }
                    >
                      <ThumbsUp size={15} /> It fits my trip
                    </button>
                    <button
                      disabled={busy || dirty}
                      aria-pressed={record.feedback === "needs_work"}
                      onClick={() =>
                        changeTrip({
                          action: "feedback",
                          feedback: "needs_work",
                        })
                      }
                    >
                      <ThumbsDown size={15} /> Needs a rethink
                    </button>
                    {record.feedback && (
                      <small>
                        Feedback saved. Tell Tara what you’d change.
                      </small>
                    )}
                  </div>
                )}
                <div className="journey-quote-nudge">
                  <Sparkles />
                  <div>
                    <h3>Love where this is going?</h3>
                    <p>
                      Let a TLC expert bring the stays, transfers and
                      experiences together.
                    </p>
                  </div>
                  <button
                    disabled={dirty || busy}
                    onClick={() => setTab("quote")}
                  >
                    Request my quote <ArrowRight size={15} />
                  </button>
                </div>
              </div>
              {tab === "route" && (
                <section
                  className="journey-tab-panel journey-route"
                  role="tabpanel"
                  id="journey-panel-route"
                  aria-labelledby="journey-tab-route"
                >
                  <span className="journey-eyebrow">THE JOURNEY BETWEEN</span>
                  <h2>Your route, at a glance</h2>
                  <p>
                    Explore each stop on a map. TLC will check connections,
                    travel times and the best way to move between them.
                  </p>
                  <div className="journey-route-actions">
                    <button
                      className="journey-route-edit"
                      disabled={busy || dirty}
                      onClick={() => setDetails(true)}
                    >
                      <Settings2 size={17} /> Edit route and nights
                    </button>
                    {stops.length > 1 && (
                      <a
                        className="journey-route-map"
                        target="_blank"
                        rel="noreferrer"
                        href={`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(names[stops[0].destinationSlug])}&destination=${encodeURIComponent(names[stops.at(-1)!.destinationSlug])}${
                          stops.length > 2
                            ? `&waypoints=${encodeURIComponent(
                                stops
                                  .slice(1, -1)
                                  .map((item) => names[item.destinationSlug])
                                  .join("|"),
                              )}`
                            : ""
                        }`}
                      >
                        Explore the full route <ArrowUp size={16} />
                      </a>
                    )}
                  </div>
                  <div className="journey-route-stops">
                    {stops.map(
                      (
                        { destinationSlug: slug, nights, checkIn, checkOut },
                        index,
                      ) => {
                        const destination = destinations.find(
                          (item) => item.slug === slug,
                        )!;
                        return (
                          <article key={slug}>
                            <b>{index + 1}</b>
                            <TravelImage
                              fallbackSrc="/images/destination-panorama.png"
                              src={
                                destination.image ||
                                "/images/destination-panorama.png"
                              }
                              alt={destination.name}
                              width={100}
                              height={80}
                            />
                            <div>
                              <h3>{destination.name}</h3>
                              <p>
                                {nights} {nights === 1 ? "night" : "nights"}
                                {destination.country &&
                                  ` · ${destination.country}`}
                              </p>
                              {checkIn && (
                                <p>
                                  {checkIn} – {checkOut}
                                </p>
                              )}
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${destination.name}, ${destination.country}`)}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Explore destination map <Globe2 size={13} />
                              </a>
                            </div>
                            <button
                              onClick={() => {
                                setInventoryStop(slug);
                                setTab("inventory");
                              }}
                            >
                              <BedDouble size={16} /> Find stays{" "}
                              <ArrowRight size={15} />
                            </button>
                          </article>
                        );
                      },
                    )}
                  </div>
                </section>
              )}
              {tab === "inventory" && (
                <section
                  className="journey-tab-panel journey-inventory"
                  role="tabpanel"
                  id="journey-panel-inventory"
                  aria-labelledby="journey-tab-inventory"
                >
                  <h2>Find the stays that feel right.</h2>
                  <p>
                    Check rooms for each stop and shortlist alternatives for
                    your TLC quote. For a multi-stop journey, TLC will
                    coordinate flights and transfers across the full route.
                  </p>
                  <label>
                    Choose a stop
                    <select
                      value={stop}
                      onChange={(event) => setInventoryStop(event.target.value)}
                    >
                      {plan.brief.destinationSlugs.map((slug) => (
                        <option key={slug} value={slug}>
                          {names[slug]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!plan.brief.startDate && (
                    <p className="journey-notice">
                      Your plan has flexible dates. Choose dates below to
                      explore availability; they remain a proposal until
                      confirmed with TLC.
                    </p>
                  )}
                  {record?.provenance?.needsChildAges ? (
                    <p className="journey-notice">
                      Please add the children’s ages in Trip details so the room
                      search uses the correct guests.
                    </p>
                  ) : dirty ? (
                    <p>Save your itinerary before searching.</p>
                  ) : (
                    <VacationDesigner
                      key={`${record?.id}-${stop}`}
                      destinations={destinations.filter(
                        (destination) => destination.slug === stop,
                      )}
                      journeyBrief={plan.brief}
                      savedShortlist={record?.shortlists?.find(
                        (item) => item.brief.destinationSlug === stop,
                      )}
                      onReview={() => setTab("quote")}
                      onSaveShortlist={(selection) =>
                        updateTrip({
                          action: "shortlist",
                          ...(selection
                            ? { vacationSelection: selection }
                            : { clearStop: stop }),
                        })
                      }
                      initialBrief={{
                        destinationSlug: stop,
                        rooms: plan.brief.rooms,
                        nationality: plan.brief.nationality,
                        interests: plan.brief.interests,
                        amenities: plan.brief.amenities,
                        minStars: plan.brief.minStars,
                        ...(plan.brief.budget
                          ? { budget: plan.brief.budget }
                          : {}),
                        ...(plan.brief.startDate
                          ? {
                              checkIn: selectedStop!.checkIn!,
                              checkOut: selectedStop!.checkOut!,
                            }
                          : {}),
                      }}
                      journeySelection={{
                        sessionId,
                        planId: record!.id,
                        revision: record!.revision,
                      }}
                    />
                  )}
                </section>
              )}
              <section
                hidden={tab !== "quote"}
                role="tabpanel"
                id="journey-panel-quote"
                aria-labelledby="journey-tab-quote"
                className={`journey-tab-panel journey-quote${signedIn ? "" : " requires-login"}`}
              >
                <div>
                  <span className="journey-eyebrow">
                    FROM IDEAS TO A REAL HOLIDAY
                  </span>
                  <h2>A person who gets your trip.</h2>
                  <p>
                    Your TLC consultant receives this exact itinerary, room
                    details, preferences and private notes. They’ll confirm
                    availability and prepare a complete quote.
                  </p>
                  <ul>
                    <li>Hotels and flights checked for your dates</li>
                    <li>Transfers and experiences brought together</li>
                    <li>A clear proposal to review before booking</li>
                  </ul>
                  <div className="journey-quote-shortlists">
                    <h3>Your selected alternatives</h3>
                    {plan.brief.destinationSlugs.map((slug) => {
                      const shortlist = record?.shortlists?.find(
                        (item) => item.brief.destinationSlug === slug,
                      );
                      return (
                        <article key={slug}>
                          <header>
                            <b>{names[slug]}</b>
                            <button
                              disabled={busy}
                              onClick={() => {
                                setInventoryStop(slug);
                                setTab("inventory");
                              }}
                            >
                              {shortlist ? "Change choices" : "Find stays"}
                            </button>
                          </header>
                          {shortlist ? (
                            <>
                              <ul>
                                {shortlist.options.map((option) => (
                                  <li key={option.id}>
                                    <b>{option.title}</b>
                                    <span>
                                      {option.roomName ||
                                        option.mealPlan ||
                                        option.description.slice(0, 100)}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                              <button
                                disabled={busy}
                                onClick={() =>
                                  changeTrip({
                                    action: "shortlist",
                                    clearStop: slug,
                                  })
                                }
                              >
                                Remove this shortlist
                              </button>
                            </>
                          ) : (
                            <p>
                              Your consultant will source stays for this stop.
                            </p>
                          )}
                        </article>
                      );
                    })}
                    <p>
                      {plan.brief.includeFlights
                        ? "Flights requested · TLC will confirm routing and fares."
                        : "Flights are not requested. You can add them in Trip details."}
                    </p>
                    <p>
                      Selected stays are alternatives. TLC will confirm which
                      options fit your complete holiday budget.
                    </p>
                  </div>
                  <p className="journey-fineprint">
                    This itinerary is a planning draft. Nothing is reserved and
                    no payment is taken here.
                  </p>
                </div>
                <fieldset
                  className="journey-quote-form"
                  disabled={dirty || busy}
                >
                  {dirty && <p>Save your changes before requesting a quote.</p>}
                  {!signedIn ? (
                    <div className="journey-quote-login">
                      <span className="journey-quote-login-icon">
                        <LockKeyhole size={24} />
                      </span>
                      <h3>Your holiday starts with a hello.</h3>
                      <p>
                        Log in or create an account to request your personal TLC
                        quote. We’ll bring you back to this trip to finish your
                        request.
                      </p>
                      {dirty ? (
                        <p role="status">
                          Save your itinerary changes before continuing to your
                          account.
                        </p>
                      ) : (
                        <div>
                          <Link className="journey-primary" href={loginHref}>
                            Log in to get a quote
                          </Link>
                          <Link
                            className="journey-register-link"
                            href={`${loginHref}&mode=register`}
                          >
                            Create an account
                          </Link>
                        </div>
                      )}
                      <small>
                        Your itinerary stays in this browser while you sign in.
                      </small>
                    </div>
                  ) : (
                    <InquiryForm
                      key={record?.id}
                      source="plan_my_trip"
                      title="Make this my holiday."
                      description="Tell us how to reach you. Your itinerary is already included."
                      compact
                      shortlistMode
                      defaults={{
                        journeySelection: {
                          sessionId,
                          planId: record!.id,
                          revision: record!.revision,
                        },
                        destinationIds: plan.brief.destinationSlugs.map(
                          (slug) => (isOnRequest(slug) ? names[slug] : slug),
                        ),
                        requirements: plan.brief.notes,
                      }}
                    />
                  )}
                </fieldset>
              </section>
              <section
                id="trip-management"
                tabIndex={-1}
                className="trip-management"
                aria-label="Manage your trip"
              >
                <div className="journey-actions">
                  <button
                    disabled={busy || dirty}
                    onClick={() => setDetails(true)}
                  >
                    <Settings2 size={15} /> Trip details
                  </button>
                  <details className="journey-share-menu">
                    <summary>
                      <Share2 size={15} /> Share & export{" "}
                      <ChevronDown size={15} />
                    </summary>
                    <div>
                      <button
                        disabled={busy || dirty}
                        onClick={() => void share()}
                      >
                        <Share2 size={15} /> Share itinerary
                      </button>
                      <button
                        disabled={dirty}
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(
                              journeyText(plan, names),
                            );
                            setCopied(true);
                          } catch {
                            setError(
                              "Copy is unavailable in this browser. Use Share itinerary or Print / PDF instead.",
                            );
                          }
                        }}
                      >
                        <ClipboardCopy size={15} />
                        {copied ? "Copied" : "Copy itinerary"}
                      </button>
                      <button
                        disabled={dirty || busy}
                        onClick={() => setExportOpen(true)}
                      >
                        <Download size={15} /> Export PDF
                      </button>
                    </div>
                  </details>
                  <span>
                    <Check size={14} />
                    {dirty ? "Unsaved edits" : "Saved privately"}
                  </span>
                </div>
                {shareUrl && (
                  <div className="journey-share">
                    <p>
                      Share snapshot created. It includes your schedule; private
                      notes, room details and budget are excluded. The link
                      expires in 30 days.
                    </p>
                    <input
                      aria-label="Shared itinerary link"
                      value={shareUrl}
                      readOnly
                      onFocus={(event) => event.target.select()}
                    />
                    <button disabled={busy} onClick={() => void share(true)}>
                      Turn off link
                    </button>
                  </div>
                )}
                {record && (
                  <details className="journey-requirements">
                    <summary>
                      <ClipboardList size={16} /> Trip preferences{" "}
                      <span>
                        {record.provenance?.needsChildAges
                          ? "Children’s ages needed"
                          : "Dates, rooms & budget"}
                      </span>
                      <ChevronDown size={16} />
                    </summary>
                    <TripBrief
                      record={record}
                      names={names}
                      disabled={busy || dirty}
                      onEdit={() => setDetails(true)}
                    />
                  </details>
                )}
              </section>
            </>
          )}
        </main>
      </div>
      {plan && mobilePane === "plan" && (
        <div className="journey-mobile-actions">
          <button onClick={() => setMobilePane("chat")}>
            <MessageCircle size={17} /> Ask Tara
          </button>
          <button
            className="journey-primary"
            disabled={dirty || busy}
            onClick={() => setTab(tab === "quote" ? "itinerary" : "quote")}
          >
            {tab === "quote" ? "Back to itinerary" : "Get a TLC quote"}
            <ArrowRight size={17} />
          </button>
        </div>
      )}
      {exportOpen && plan && (
        <JourneyExportDialog
          plan={plan}
          names={names}
          coverImage={selectedDestination?.image}
          onClose={() => setExportOpen(false)}
        />
      )}
      {details && plan && (
        <JourneyDetails
          brief={plan.brief}
          destinations={destinations}
          onClose={() => setDetails(false)}
          onSave={(brief: JourneyBrief) => {
            try {
              const rebuild =
                brief.nights !== plan.brief.nights ||
                brief.stopNights?.join() !== plan.brief.stopNights?.join() ||
                brief.pace !== plan.brief.pace ||
                brief.startDate !== plan.brief.startDate ||
                brief.language !== plan.brief.language ||
                JSON.stringify(brief.themes) !==
                  JSON.stringify(plan.brief.themes) ||
                JSON.stringify(brief.avoid) !==
                  JSON.stringify(plan.brief.avoid) ||
                JSON.stringify(brief.mustVisit) !==
                  JSON.stringify(plan.brief.mustVisit) ||
                JSON.stringify(brief.interests) !==
                  JSON.stringify(plan.brief.interests) ||
                JSON.stringify(brief.rooms) !==
                  JSON.stringify(plan.brief.rooms) ||
                brief.destinationSlugs.join() !==
                  plan.brief.destinationSlugs.join();
              setDetails(false);
              // The server rebuilds the days so places and TLC journeys are used again.
              if (rebuild) void save(plan, brief);
              else {
                const next = { ...plan, brief };
                setPlan(next);
                void save(next);
              }
            } catch (reason) {
              setDetails(false);
              setError(
                reason instanceof Error
                  ? reason.message
                  : "Could not update trip details.",
              );
            }
          }}
        />
      )}
      {savedOpen && (
        <div
          className="journey-modal"
          role="dialog"
          aria-modal="true"
          aria-label="My saved trips"
        >
          <section className="journey-saved">
            <header>
              <h2>Your next adventures</h2>
              <button
                onClick={() => setSavedOpen(false)}
                aria-label="Close saved trips"
              >
                <X />
              </button>
            </header>
            <p>Private plans saved in this browser session.</p>
            {saved.length ? (
              saved.map((item) => (
                <button
                  className="journey-saved-item"
                  key={item.id}
                  disabled={busy}
                  onClick={() => void openSaved(item.id)}
                >
                  <Bookmark size={20} />
                  <span>
                    <b>{item.plan.title}</b>
                    <small>
                      {item.plan.brief.startDate || "Flexible dates"} · updated{" "}
                      {item.updatedAt.slice(0, 10)}
                    </small>
                  </span>
                  <ArrowRight size={16} />
                </button>
              ))
            ) : (
              <p>No trips yet. Start a conversation with Tara to create one.</p>
            )}
            <button className="journey-primary" onClick={newTrip}>
              <Plus size={16} /> Start a new trip
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
