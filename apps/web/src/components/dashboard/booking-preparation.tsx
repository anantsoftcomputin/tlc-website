"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { discoveryInterests } from "@tlc/shared";
import { publicRequestHeaders } from "@/lib/firebase/client";
import {
  checklist,
  coverageTopics,
  type PreparationCommand,
} from "@/lib/portal/booking-preparation";
type View = Awaited<
  ReturnType<
    typeof import("@/repositories/firebase/booking-preparation").bookingPreparation
  >
>;
export function BookingPreparation({ initial }: { initial: View }) {
  const [view, setView] = useState(initial),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState(initial.notice),
    lock = useRef(false);
  async function submit(command: PreparationCommand) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/client/booking-preparation", {
        method: "POST",
        headers: {
          ...(await publicRequestHeaders()),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: view.booking.id,
          revision: view.revision,
          requestId: crypto.randomUUID(),
          command,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Please try again.");
      setView(result);
      setStatus(
        result.notice ||
          (command.op === "recommend"
            ? "Available sessions updated."
            : "Saved."),
      );
    } catch (e) {
      setStatus(
        e instanceof Error
          ? e.message
          : "Connection interrupted. Refresh to check the latest booking.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const [search, setSearch] = useState<
    Extract<PreparationCommand, { op: "recommend" }> | undefined
  >(
    initial.suggestedAllowance === null
      ? undefined
      : {
          op: "recommend",
          allowance: Math.max(0, initial.suggestedAllowance),
          interests: initial.interests,
        },
  );
  const b = view.booking,
    p = view.policy;
  return (
    <div className="workspace-panel booking-preparation">
      <Link href="/client">Back to your bookings</Link>
      <h1>{b.number}</h1>
      <p>
        Booking status · {b.status}. Payment · {b.paymentStatus}
      </p>
      {view.cancellation && (
        <p>
          Cancellation requested {view.cancellation.requestedAt.slice(0, 10)}
          {view.cancellation.completedAt &&
            " · Completed " + view.cancellation.completedAt.slice(0, 10)}
        </p>
      )}
      <ul>
        {b.items.map((item, i) => (
          <li key={i}>
            {item.description} · {item.start} to {item.end} · {item.status}
          </li>
        ))}
      </ul>
      {b.documents.length > 0 && (
        <section>
          <h2>Travel documents</h2>
          <ul>
            {b.documents.map((doc, i) => (
              <li key={i}>
                {doc.label} · {doc.status}
              </li>
            ))}
          </ul>
        </section>
      )}
      {view.vouchers.map((v) => (
        <p key={v.index}>
          <a href={"/api/client/bookings/" + b.id + "/voucher/" + v.index}>
            Download {v.label}
          </a>
        </p>
      ))}
      <section>
        <h2>Departure checklist</h2>
        {view.keys.map((key) => (
          <div key={key}>
            <label>
              <input
                type="checkbox"
                disabled={busy}
                checked={!!view.checks?.[key]}
                onChange={(e) =>
                  void submit({ op: "check", key, complete: e.target.checked })
                }
              />{" "}
              {checklist[key]}
            </label>
          </div>
        ))}
      </section>
      <section>
        <h2>Your travel insurance</h2>
        <p>
          Record an existing policy. Check the policy wording with your insurer
          for exclusions and age limits.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void submit({
              op: "insurance",
              policy: {
                insurer: String(f.get("insurer")),
                from: String(f.get("from")),
                until: String(f.get("until")),
                travellers: Number(f.get("travellers")),
                destination: String(f.get("destination") || ""),
                ...Object.fromEntries(
                  ["minimumAge", "maximumAge"]
                    .filter((k) => f.get(k))
                    .map((k) => [k, Number(f.get(k))]),
                ),
              },
            });
          }}
        >
          <fieldset disabled={busy}>
            <legend>Policy details supplied by you</legend>
            <label>
              Insurer{" "}
              <input
                name="insurer"
                required
                maxLength={120}
                defaultValue={p?.insurer}
              />
            </label>{" "}
            <label>
              Cover starts{" "}
              <input name="from" required type="date" defaultValue={p?.from} />
            </label>{" "}
            <label>
              Cover ends{" "}
              <input
                name="until"
                required
                type="date"
                defaultValue={p?.until}
              />
            </label>{" "}
            <label>
              People covered{" "}
              <input
                name="travellers"
                type="number"
                min="1"
                max="80"
                required
                defaultValue={p?.travellers}
              />
            </label>{" "}
            <label>
              Covered destination{" "}
              <input
                name="destination"
                maxLength={100}
                defaultValue={p?.destination}
              />
            </label>{" "}
            <label>
              Minimum covered age{" "}
              <input
                name="minimumAge"
                type="number"
                min="0"
                max="120"
                defaultValue={p?.minimumAge}
              />
            </label>{" "}
            <label>
              Maximum covered age{" "}
              <input
                name="maximumAge"
                type="number"
                min="0"
                max="120"
                defaultValue={p?.maximumAge}
              />
            </label>{" "}
            <button>Save policy details</button>
          </fieldset>
        </form>
        {view.warnings.map((w) => (
          <p key={w}>{w}</p>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void submit({
              op: "assistance",
              topics: [f.get("topic") as (typeof coverageTopics)[number]],
            });
          }}
        >
          <label>
            Ask TLC about{" "}
            <select name="topic">
              {coverageTopics.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>{" "}
          <button disabled={busy}>Request insurance assistance</button>
        </form>
        {view.assistanceRequested && (
          <p>
            Assistance requested. Follow replies in{" "}
            <Link href="/client#support">your support requests</Link>.
          </p>
        )}
      </section>
      <section>
        <h2>Booking updates</h2>
        <label>
          <input
            type="checkbox"
            checked={view.opted}
            disabled={busy || (!view.canSubscribe && !view.opted)}
            onChange={(e) =>
              void submit({ op: "utility", enabled: e.target.checked })
            }
          />{" "}
          Receive booking updates on my verified WhatsApp number
        </label>
        {!view.canSubscribe && (
          <p>
            To subscribe, sign in with the phone number on your customer record.
          </p>
        )}
      </section>
      {view.confirmed && (
        <section>
          <h2>Explore experiences for your trip</h2>
          {initial.suggestedAllowance !== null && (
            <p>
              These estimates use the balance from your saved plan. Check the
              available amount after this booking.
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const criteria = {
                op: "recommend" as const,
                allowance: Number(f.get("allowance")),
                interests: discoveryInterests.filter((i) => f.has(i)),
              };
              setSearch(criteria);
              void submit(criteria);
            }}
          >
            <fieldset disabled={busy}>
              <legend>
                Find sessions for your booked dates and travelling party
              </legend>
              <label>
                Available for experiences after bookings, essentials and reserve
                (INR){" "}
                <input
                  type="number"
                  name="allowance"
                  min="0"
                  step="0.01"
                  defaultValue={
                    initial.suggestedAllowance === null
                      ? ""
                      : Math.max(0, initial.suggestedAllowance)
                  }
                  required
                />
              </label>
              <fieldset>
                <legend>Interests</legend>
                {discoveryInterests.map((i) => (
                  <label key={i}>
                    <input
                      type="checkbox"
                      name={i}
                      defaultChecked={initial.interests.includes(i)}
                    />{" "}
                    {i}{" "}
                  </label>
                ))}
              </fieldset>
              <button>Find experiences</button>
            </fieldset>
          </form>
          {view.choices.map((c) => (
            <article key={c.id}>
              <h3>{c.title}</h3>
              <p>
                {c.date} · {c.time} {c.zone} · {c.locality}
              </p>
              <p>
                Party estimate ₹{c.amount.toLocaleString("en-IN")} ·{" "}
                {c.reasons.join(". ")}
              </p>
              {search && (
                <button
                  disabled={busy}
                  onClick={() =>
                    void submit({
                      ...search,
                      op: "enquire",
                      sessionId: c.id,
                      sessionRevision: c.revision,
                      amount: c.amount,
                    })
                  }
                >
                  Ask TLC about {c.title}
                </button>
              )}
            </article>
          ))}
        </section>
      )}
      <p role="status" aria-live="polite">
        {busy ? "Working…" : status}
      </p>
      <Link href="/client#support">Contact TLC about this booking</Link>
    </div>
  );
}
