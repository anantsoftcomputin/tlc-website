"use client";
import { useRef, useState } from "react";
import { adminCallable } from "@/lib/firebase/client";
export function ExternalHotelOffer() {
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    retry = useRef({ body: "", id: "" });
  return (
    <details className="tara-trip-summary">
      <summary>Ask TLC to compare a hotel quote</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setBusy(true);
          try {
            const rooms = String(f.get("occupancy"))
              .split("\n")
              .map((line) => {
                const [adults, ...ages] = line
                  .split(",")
                  .map((s) =>
                    /^\d+$/.test(s.trim()) ? Number(s.trim()) : NaN,
                  );
                return { adults, ages };
              });
            const external = {
              propertyId: f.get("propertyId"),
              checkIn: f.get("checkIn"),
              checkOut: f.get("checkOut"),
              roomType: f.get("roomType"),
              rooms: rooms.length,
              occupancy: rooms,
              mealPlan: f.get("mealPlan"),
              cancellation: f.get("cancellation"),
              refundable: f.has("refundable"),
              paymentTerms: f.get("paymentTerms"),
              allTaxesAndSupplementsIncluded: f.has("inclusive"),
              currency: f.get("currency"),
              total: Number(f.get("total")),
              source: f.get("source"),
              verifiedAt: new Date(String(f.get("received"))).toISOString(),
              expiresAt: new Date(String(f.get("expires"))).toISOString(),
            };
            const body = JSON.stringify(external);
            if (retry.current.body !== body)
              retry.current = { body, id: crypto.randomUUID() };
            await adminCallable("manageExperienceSessions")({
              action: "submitExternal",
              requestId: retry.current.id,
              external,
            });
            setMessage("Sent to your TLC team for verification.");
          } catch (err) {
            setMessage(
              err instanceof Error
                ? err.message
                : "Could not submit this quote.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          <legend>Competing hotel offer</legend>
          {(
            [
              ["propertyId", "Property name or reference"],
              ["roomType", "Room type"],
              ["mealPlan", "Meal plan"],
              ["cancellation", "Cancellation terms"],
              ["paymentTerms", "When payment is due"],
              ["source", "Where you received the quote"],
            ] as const
          ).map(([k, label]) => (
            <label key={k}>
              {label}
              <input required name={k} />
            </label>
          ))}
          {(
            [
              ["checkIn", "Check-in"],
              ["checkOut", "Check-out"],
              ["received", "Quote received"],
              ["expires", "Quote expires"],
            ] as const
          ).map(([k, label]) => (
            <label key={k}>
              {label}
              <input required type="date" name={k} />
            </label>
          ))}
          <label>
            Occupancy per room, one line per room. Enter adult count followed by
            each child’s age.
            <textarea name="occupancy" placeholder="2, 10, 12" required />
          </label>
          <label>
            Total payable
            <input name="total" required type="number" min="0" step=".01" />
          </label>
          <label>
            Currency
            <select name="currency">
              {["INR", "THB", "USD", "EUR", "GBP", "AED", "SGD"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            <input type="checkbox" name="refundable" />
            Refundable
          </label>
          <label>
            <input type="checkbox" name="inclusive" />
            Includes all taxes and mandatory supplements
          </label>
          <button>Submit for comparison</button>
        </fieldset>
      </form>
      <p role="status">{message}</p>
    </details>
  );
}
