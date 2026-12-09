"use client";
import {
  holidayBalance,
  discoveryInterests,
  type HolidayDiscovery,
} from "@tlc/shared";
import type { FormEvent } from "react";
const money = (v: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(v);
const amounts = {
  flightPlanned: "Unbooked flight allowance",
  hotelPlanned: "Unbooked hotel allowance",
  outstanding: "Booked balance still due",
  total: "Budget",
  combinedPaid: "Flights and hotels paid together",
  flightPaid: "Flights paid separately",
  hotelPaid: "Hotels paid separately",
  meals: "Meals",
  transport: "Local transport",
  insurance: "Insurance allowance",
  reserve: "Emergency reserve",
};
export function HolidaySummary({
  value,
  save,
  busy,
}: {
  value: HolidayDiscovery;
  save: (value: HolidayDiscovery) => void;
  busy: boolean;
}) {
  const b = holidayBalance(value);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      updated: Record<string, unknown> = {};
    for (const [k, v] of f) {
      if (!v || ["interests", "skipped"].includes(k)) continue;
      updated[k] =
        k in amounts || k === "childCount" || k === "adults"
          ? Number(v)
          : k === "ages"
            ? String(v)
                .split(",")
                .map((a) => Number(a.trim()))
            : ["strict", "preferQuiet", "restBreaks", "insuranceHelp"].includes(
                  k,
                )
              ? v === "yes"
              : v;
    }
    updated.interests = f.getAll("interests");
    updated.skipped = f.getAll("skipped");
    save(updated as HolidayDiscovery);
  }
  const field = (
    label: string,
    k: keyof HolidayDiscovery,
    type: string,
    initial?: string | number,
  ) => (
    <label key={k}>
      {label}
      <input
        name={k}
        type={type}
        min={type === "number" ? 0 : undefined}
        step={type === "number" ? "any" : undefined}
        defaultValue={initial}
      />
    </label>
  );
  const select = (
    label: string,
    k: keyof HolidayDiscovery,
    opts: string[],
    val?: string,
  ) => (
    <label key={k}>
      {label}
      <select name={k} defaultValue={val ?? ""}>
        <option value="">Unknown</option>
        {opts.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );
  const segments = [
    b.paid,
    (value.meals ?? 0) +
      (value.transport ?? 0) +
      (value.insurance ?? 0) +
      (value.flight === "unbooked" ? (value.flightPlanned ?? 0) : 0) +
      (value.hotel === "unbooked" ? (value.hotelPlanned ?? 0) : 0) +
      (value.outstanding ?? 0),
    value.reserve,
    b.available,
  ];
  return (
    <section className="tara-trip-summary">
      <strong>Your holiday budget</strong>
      {value.scope === "whole-trip" &&
        b.available !== null &&
        b.available >= 0 &&
        !!value.total && (
          <div className="tara-budget-bar" aria-hidden="true">
            {segments.map((v, i) => (
              <span key={i} style={{ flexGrow: v ?? 0 }} />
            ))}
          </div>
        )}
      <dl>
        {(
          [
            ["Budget", value.total],
            ["Reported bookings", b.paid],
            ["Meals", value.meals],
            ["Local transport", value.transport],
            ["Insurance", value.insurance],
            ["Protected reserve", value.reserve],
            ["Available for experiences", b.available],
          ] as const
        )
          .filter(([, v]) => v != null)
          .map(([label, v]) => (
            <div
              key={label}
              className={
                label === "Available for experiences"
                  ? "tara-available"
                  : undefined
              }
            >
              <dt>{label}</dt>
              <dd>{v == null ? "To confirm" : money(v)}</dd>
            </div>
          ))}
      </dl>
      <details>
        <summary>Edit trip details and interests</summary>
        <form onSubmit={submit}>
          <fieldset disabled={busy}>
            <fieldset>
              <legend>Trip and travellers</legend>
              {field("Destination", "destination", "text", value.destination)}
              {field("Departure", "departure", "date", value.departure)}
              {field("Return", "returnDate", "date", value.returnDate)}
              {field("Adults", "adults", "number", value.adults)}
              {field("Children", "childCount", "number", value.childCount)}
              {field(
                "Child ages, separated by commas",
                "ages",
                "text",
                value.ages?.join(", "),
              )}
            </fieldset>
            <fieldset>
              <legend>Bookings and budget</legend>
              {select(
                "Budget covers",
                "scope",
                ["whole-trip", "experiences-only"],
                value.scope,
              )}
              {select(
                "Flights",
                "flight",
                ["booked", "unbooked"],
                value.flight,
              )}
              {select(
                "Accommodation",
                "hotel",
                ["booked", "unbooked"],
                value.hotel,
              )}
              {Object.entries(amounts).map(([k, label]) =>
                field(
                  label + " (INR)",
                  k as keyof HolidayDiscovery,
                  "number",
                  value[k as keyof typeof amounts],
                ),
              )}
            </fieldset>
            <fieldset>
              <legend>Planning preferences</legend>
              {(
                [
                  ["strict", "Hard budget limit"],
                  ["preferQuiet", "Avoid busy locations"],
                  ["restBreaks", "Include rest breaks"],
                  ["insuranceHelp", "Insurance assistance"],
                ] as const
              ).map(([k, label]) =>
                select(
                  label,
                  k,
                  ["yes", "no"],
                  value[k] === undefined ? undefined : value[k] ? "yes" : "no",
                ),
              )}
            </fieldset>
            <fieldset>
              <legend>Interests</legend>
              {discoveryInterests.map((s) => (
                <label key={s}>
                  <input
                    name="interests"
                    type="checkbox"
                    value={s}
                    defaultChecked={value.interests?.includes(s)}
                  />
                  {s}
                </label>
              ))}
            </fieldset>
            {(["allocations", "interests"] as const).map((s) => (
              <label key={s}>
                <input
                  type="checkbox"
                  name="skipped"
                  value={s}
                  defaultChecked={value.skipped?.includes(s)}
                />
                Skip optional {s} question
              </label>
            ))}
            <button type="submit">Save trip choices</button>
          </fieldset>
        </form>
      </details>
    </section>
  );
}
