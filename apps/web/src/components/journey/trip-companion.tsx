"use client";
import {
  useRef,
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import {
  tripExpense,
  holidayBalance,
  checklist,
  type CompanionCommand,
  type CompanionView,
  type ActivityChoice,
  type HolidayDiscovery,
  type TripExpense,
} from "@tlc/shared";

const money = (n: number | null | undefined) =>
  n == null
    ? "To confirm"
    : "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
type Result = CompanionView & { total: number };
export function TripCompanion({
  run,
  discovery,
  signedIn,
  disabled,
  initiallyOpen,
}: {
  run: (
    command: CompanionCommand,
    revision: number,
    offset: number,
  ) => Promise<Result>;
  discovery?: HolidayDiscovery;
  signedIn: boolean;
  disabled: boolean;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [data, setData] = useState<Result>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [offset, setOffset] = useState(0),
    [editing, setEditing] = useState<TripExpense>();
  const lock = useRef(false),
    started = useRef(false);
  const submit = useCallback(
    async (command: CompanionCommand, page = 0) => {
      if (lock.current) return false;
      lock.current = true;
      setBusy(true);
      setError("");
      try {
        const next = await run(command, data?.state.revision ?? 0, page);
        setData(next);
        setOffset(page);
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not update the trip.");
        return false;
      } finally {
        lock.current = false;
        setBusy(false);
      }
    },
    [run, data?.state.revision],
  );
  useEffect(() => {
    if (initiallyOpen && !disabled && !started.current) {
      started.current = true;
      setOpen(true);
      void submit({ op: "view" });
    }
  }, [initiallyOpen, disabled, submit]);
  function form(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    return new FormData(e.currentTarget);
  }
  function session(c: ActivityChoice) {
    return (
      <>
        <strong>{c.title}</strong>
        <div>
          {c.date} · {c.time} {c.zone} · {c.duration} min · {c.locality}
        </div>
        <div>
          {money(c.amount)} for your party
          {c.pickup > 0 ? " · Allow " + c.pickup + " min for pickup" : ""}
        </div>
      </>
    );
  }
  const settings = data?.state.settings;
  return (
    <section className="journey-companion">
      <button
        type="button"
        aria-expanded={open}
        disabled={disabled || busy}
        onClick={() => {
          setOpen(!open);
          if (!open) void submit({ op: "view" });
        }}
      >
        Trip Companion {open ? "−" : "+"}
      </button>
      {open && (
        <div aria-busy={busy}>
          {error && <p role="alert">{error}</p>}
          <button
            disabled={busy || disabled}
            onClick={() => void submit({ op: "view" }, offset)}
          >
            Refresh sessions and budget
          </button>
          {data && settings && (
            <fieldset disabled={busy || disabled}>
              <legend>Holiday budget and activities</legend>
              <dl>
                {[
                  [
                    discovery?.scope === "experiences-only"
                      ? "Experience budget"
                      : "Trip budget",
                    discovery?.total,
                  ],
                  ...(discovery?.scope === "whole-trip"
                    ? [
                        [
                          "Reported booking payments",
                          holidayBalance(discovery).paid,
                        ],
                        ["Outstanding booking balance", discovery.outstanding],
                        ["Protected reserve", discovery.reserve],
                      ]
                    : []),
                  ["Activity allowance", data.available],
                  ["Additional expenses", data.additional],
                  ["Planned activities", data.selectedTotal],
                  ["Remaining for experiences", data.remaining],
                ].map(([label, v]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{money(typeof v === "number" ? v : null)}</dd>
                  </div>
                ))}
              </dl>
              <p>
                Flights {discovery?.flight ?? "to confirm"} · Accommodation{" "}
                {discovery?.hotel ?? "to confirm"} · Insurance allowance{" "}
                {money(discovery?.insurance)}
              </p>
              {data.notice && <p role="status">{data.notice}</p>}
              <details>
                <summary>Activity preferences and scheduling</summary>
                <form
                  key={data.state.revision}
                  onSubmit={(e) => {
                    const f = form(e);
                    void submit({
                      op: "settings",
                      settings: {
                        value: f.get("value") as typeof settings.value,
                        dailyLimit: Number(f.get("limit")),
                        focusDate:
                          String(f.get("focusDate") || "") || undefined,
                        stepFree: f.has("stepFree"),
                        locality: String(f.get("locality")).trim(),
                        exclusions: String(f.get("exclude"))
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      },
                    });
                  }}
                >
                  <label>
                    Value preference
                    <select name="value" defaultValue={settings.value}>
                      <option value="best">Best value</option>
                      <option value="balanced">Balanced value</option>
                      <option value="premium">Premium within budget</option>
                    </select>
                  </label>
                  <label>
                    Focus on a local date
                    <input
                      type="date"
                      name="focusDate"
                      min={discovery?.departure}
                      max={discovery?.returnDate}
                      defaultValue={settings.focusDate}
                    />
                  </label>
                  <label>
                    Maximum activities per day
                    <input
                      type="number"
                      name="limit"
                      min="1"
                      max="6"
                      defaultValue={settings.dailyLimit}
                      required
                    />
                  </label>
                  <label>
                    Limit to a locality
                    <input
                      name="locality"
                      maxLength={120}
                      defaultValue={settings.locality}
                    />
                  </label>
                  <label>
                    Exclude activities or categories (comma-separated)
                    <input
                      name="exclude"
                      maxLength={250}
                      defaultValue={settings.exclusions.join(", ")}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      name="stepFree"
                      defaultChecked={settings.stepFree}
                    />{" "}
                    Require verified step-free access
                  </label>
                  <button>Save preferences</button>
                </form>
              </details>
              <h3>Planned sessions</h3>
              {data.state.selected.length === 0 && (
                <p>Your selected activities will appear here.</p>
              )}
              {[...data.state.selected]
                .sort((a, b) =>
                  (a.date + a.time).localeCompare(b.date + b.time),
                )
                .map((c) => (
                  <article key={c.id}>
                    {session(c)}
                    {(data.needsReview.includes(c.id) ||
                      Date.parse(c.expiresAt) <= Date.now()) && (
                      <p role="status">
                        Needs review. This amount is the saved planning
                        estimate.
                      </p>
                    )}
                    <button
                      onClick={() => void submit({ op: "remove", id: c.id })}
                    >
                      Remove {c.title}
                    </button>
                  </article>
                ))}
              <h3>Recommended sessions</h3>
              <p>
                Amounts cover your party. Adding a session sets aside its
                estimated cost. TLC confirms availability again when you request
                a quote.
              </p>
              {data.suggestedPlans.map((bundle) => (
                <article key={bundle.signature}>
                  <strong>
                    {bundle.label} · {money(bundle.amount)} for your party
                  </strong>
                  <ul>
                    {bundle.activities.map((c) => (
                      <li key={c.id}>
                        {c.date} · {c.time} {c.zone} · {c.title}
                      </li>
                    ))}
                  </ul>
                  <button
                    onClick={() =>
                      void submit({
                        op: "addPlan",
                        signature: bundle.signature,
                      })
                    }
                  >
                    Add these {bundle.activities.length} sessions
                  </button>
                </article>
              ))}
              {data.choices.map((c) => (
                <article key={c.id}>
                  {session(c)}
                  <p>{c.reasons.join(" ")}</p>
                  <button
                    onClick={() =>
                      void submit({
                        op: "add",
                        id: c.id,
                        revision: c.revision,
                        amount: c.amount,
                      })
                    }
                  >
                    Add {c.title}
                  </button>{" "}
                  <button
                    onClick={() => void submit({ op: "dismiss", id: c.id })}
                  >
                    Dismiss
                  </button>
                </article>
              ))}
              {offset > 0 && (
                <button
                  onClick={() =>
                    void submit({ op: "view" }, Math.max(0, offset - 8))
                  }
                >
                  Previous sessions
                </button>
              )}
              {offset + 8 < data.total && (
                <button onClick={() => void submit({ op: "view" }, offset + 8)}>
                  More sessions
                </button>
              )}
              {!!data.state.dismissed.length && (
                <button onClick={() => void submit({ op: "resetDismissed" })}>
                  Show dismissed sessions again
                </button>
              )}
              {data.replacements.map(({ remove, choice: c }) => {
                const old = data.state.selected.find((x) => x.id === remove)!;
                return (
                  <article key={remove}>
                    <strong>
                      {c.environment === "indoor" &&
                      old.environment === "outdoor"
                        ? "Indoor alternative"
                        : c.amount < old.amount
                          ? "Lower-cost alternative"
                          : "Available alternative"}{" "}
                      to {old.title}
                    </strong>
                    {session(c)}
                    <button
                      onClick={() =>
                        void submit({
                          op: "add",
                          id: c.id,
                          revision: c.revision,
                          amount: c.amount,
                          replace: old.id,
                        })
                      }
                    >
                      {c.amount < old.amount
                        ? "Replace and save " + money(old.amount - c.amount)
                        : "Replace for " + money(c.amount)}
                    </button>
                  </article>
                );
              })}
              <details>
                <summary>Additional trip expenses</summary>
                <p>
                  Enter only amounts you have not already included in Tara’s
                  holiday summary or selected sessions. Edit the same entry when
                  its payment status changes.
                </p>
                {data.state.expenses.map((x) => (
                  <p key={x.id}>
                    {x.title} · {money(x.amount)} · {x.status}{" "}
                    <button onClick={() => setEditing(x)}>
                      Edit {x.title}
                    </button>
                  </p>
                ))}
                <form
                  key={editing?.id ?? "new"}
                  onSubmit={async (e) => {
                    const target = e.currentTarget,
                      f = form(e);
                    if (
                      await submit({
                        op: "expense",
                        expense: {
                          id: editing?.id ?? crypto.randomUUID(),
                          title: String(f.get("title")),
                          category: f.get(
                            "category",
                          ) as TripExpense["category"],
                          amount: Number(f.get("amount")),
                          status: f.get("status") as TripExpense["status"],
                        },
                      })
                    ) {
                      target.reset();
                      setEditing(undefined);
                    }
                  }}
                >
                  <label>
                    Expense name
                    <input
                      name="title"
                      maxLength={100}
                      defaultValue={editing?.title}
                      required
                    />
                  </label>
                  <label>
                    Category
                    <select
                      name="category"
                      defaultValue={editing?.category ?? "other"}
                    >
                      {tripExpense.shape.category.options.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Amount in INR
                    <input
                      required
                      type="number"
                      name="amount"
                      min="0"
                      max="100000000"
                      step="0.01"
                      defaultValue={editing?.amount}
                    />
                  </label>
                  <label>
                    Payment status
                    <select
                      name="status"
                      defaultValue={editing?.status ?? "estimated"}
                    >
                      {tripExpense.shape.status.options.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <button>Save expense</button>
                  {editing && (
                    <button type="button" onClick={() => setEditing(undefined)}>
                      Cancel edit
                    </button>
                  )}
                </form>
              </details>
              <details>
                <summary>Protected times and external bookings</summary>
                <p>
                  Protect flights, transfers, hotel check-in, booked activities
                  or rest breaks using local dates and times.
                </p>
                {data.state.windows.map((w) => (
                  <p key={w.id}>
                    {w.date} · {w.start}–{w.end} · {w.title}{" "}
                    <button
                      onClick={() =>
                        void submit({ op: "removeWindow", id: w.id })
                      }
                    >
                      Remove protected time
                    </button>
                  </p>
                ))}
                <form
                  onSubmit={async (e) => {
                    const target = e.currentTarget,
                      f = form(e);
                    if (
                      await submit({
                        op: "window",
                        window: {
                          kind: f.get(
                            "kind",
                          ) as import("@tlc/shared").FixedWindow["kind"],
                          id: crypto.randomUUID(),
                          title: String(f.get("title")),
                          date: String(f.get("date")),
                          start: String(f.get("start")),
                          end: String(f.get("end")),
                          locality: String(f.get("locality")),
                        },
                      })
                    )
                      target.reset();
                  }}
                >
                  <label>
                    Protected time type
                    <select name="kind" defaultValue="flight">
                      {[
                        "flight",
                        "hotel",
                        "transfer",
                        "activity",
                        "rest",
                        "other",
                      ].map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Booking or break
                    <input name="title" maxLength={100} required />
                  </label>
                  <label>
                    Local date
                    <input
                      name="date"
                      type="date"
                      min={discovery?.departure}
                      max={discovery?.returnDate}
                      required
                    />
                  </label>
                  <label>
                    Start
                    <input name="start" type="time" required />
                  </label>
                  <label>
                    End
                    <input name="end" type="time" required />
                  </label>
                  <label>
                    Locality
                    <input name="locality" maxLength={120} />
                  </label>
                  <button>Protect this time</button>
                </form>
              </details>
              {(discovery?.flight === "booked" ||
                discovery?.hotel === "booked") && (
                <details>
                  <summary>
                    Departure checklist for your recorded bookings
                  </summary>
                  {(Object.keys(checklist) as (keyof typeof checklist)[]).map(
                    (key) => (
                      <label key={key}>
                        <input
                          type="checkbox"
                          checked={!!data.state.checks?.[key]}
                          onChange={(e) =>
                            void submit({
                              op: "check",
                              key,
                              complete: e.target.checked,
                            })
                          }
                        />
                        {checklist[key]}
                      </label>
                    ),
                  )}
                </details>
              )}
              {signedIn && (
                <p>
                  <Link href="/client">
                    My confirmed bookings and document checklist
                  </Link>
                </p>
              )}
              <Link href={signedIn ? "/client/messages" : "/contact"}>
                Ask TLC about insurance, weather or destination advisories
              </Link>
            </fieldset>
          )}
        </div>
      )}
    </section>
  );
}
