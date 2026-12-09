"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { adminCallable } from "@/lib/firebase/client";
import type { CartItem, SessionRate } from "@tlc/shared";
type Row = {
  id: string;
  status?: string;
  destination?: string;
  provider?: string;
  processed?: number;
  pages?: number;
  pageBudget?: number;
  experienceId?: string;
  conflicts?: string[];
  candidate?: Record<string, unknown>;
  manualValues?: Record<string, unknown>;
  revision?: number;
  rate?: SessionRate;
  reserved?: number;
  result?: {
    difference: number | null;
    mismatches: string[];
    currency: string;
  };
  source?: string;
};
const sessionTemplate = {
  experienceId: "",
  productId: "",
  date: "",
  localTime: "",
  timeZone: "Asia/Bangkok",
  startsAt: "",
  status: "supplier-confirmed",
  capacity: null,
  currency: "THB",
  verifiedAt: "",
  priceExpiresAt: "",
  availabilityExpiresAt: "",
  scheduleSource: "",
  priceSource: "",
  planning: {},
  adult: { net: null, retail: null },
  children: [],
  mandatoryPerPerson: { net: null, retail: null },
  mandatoryPerGroup: { net: null, retail: null },
};
const hotelTemplate = {
  propertyId: "",
  checkIn: "",
  checkOut: "",
  roomType: "",
  rooms: 1,
  occupancy: [{ adults: 2, ages: [] }],
  mealPlan: "",
  cancellation: "",
  refundable: false,
  paymentTerms: "",
  allTaxesAndSupplementsIncluded: false,
  currency: "INR",
  total: null,
  source: "",
  verifiedAt: "",
  expiresAt: "",
};
export function ExperienceOperations({
  rows,
  tab,
  edit,
  quote,
  manager = false,
  submissions = [],
}: {
  rows: Row[];
  tab: string;
  edit: boolean;
  quote: boolean;
  manager?: boolean;
  submissions?: { id: string; external: typeof hotelTemplate }[];
}) {
  const router = useRouter(),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(
    e: FormEvent<HTMLFormElement>,
    task: (f: FormData) => Promise<void>,
  ) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      await task(f);
      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not complete operation.",
      );
    } finally {
      setBusy(false);
    }
  }
  const research = (data: unknown) =>
      adminCallable<unknown, { id: string }>("manageExperienceResearch")(data),
    session = (data: unknown) =>
      adminCallable<
        unknown,
        {
          item?: CartItem;
          difference?: number | null;
          mismatches?: string[];
          currency?: string;
        }
      >("manageExperienceSessions")(data);
  const [external, setExternal] = useState<string>("");
  function rateForm(row?: Row) {
    return (
      <form
        onSubmit={(e) =>
          submit(e, async (f) => {
            await session({
              action: "save",
              id: f.get("id"),
              revision: row?.revision ?? 0,
              rate: JSON.parse(String(f.get("rate"))),
            });
            setMessage("Session terms saved.");
          })
        }
      >
        <label>
          Session ID
          <input name="id" required defaultValue={row?.id} readOnly={!!row} />
        </label>
        <label>
          Session, evidence and tax-inclusive rates (JSON)
          <textarea
            name="rate"
            rows={16}
            defaultValue={JSON.stringify(row?.rate ?? sessionTemplate, null, 2)}
            required
          />
        </label>
        <details>
          <summary>Optional scheduling evidence</summary>
          <p>
            In the planning object, record verified crowd (quiet, moderate or
            busy), stepFree, pickupMinutes, closedMonths, closesAtLocal, bookBy
            or weatherStatus (operating, suspended or reconfirm). Only enter
            terms covered by this session’s dated source. Use linkedOfferId for
            an existing commercial experience offer.
          </p>
        </details>
        <button disabled={busy}>Save session terms</button>
      </form>
    );
  }
  return (
    <section className="experience-form">
      <p role="status">{message}</p>
      {tab === "research" && manager && (
        <details>
          <summary>Configure a partner feed</summary>
          <form
            onSubmit={(e) =>
              submit(e, async (f) => {
                await research({
                  action: "configureFeed",
                  provider: f.get("provider"),
                  destination: f.get("destination"),
                  authorization: f.get("authorization"),
                  permissionExpiresAt: new Date(
                    String(f.get("expires")),
                  ).toISOString(),
                  intervalHours: Number(f.get("interval")),
                  dailyPages: Number(f.get("pages")),
                  enabled: f.has("enabled"),
                });
                setMessage("Feed policy saved.");
              })
            }
          >
            <fieldset>
              <legend>Private Storage export policy</legend>
              {["provider", "destination", "authorization"].map((k) => (
                <label key={k}>
                  {k}
                  <input name={k} required />
                </label>
              ))}
              <label>
                Permission expires
                <input name="expires" type="date" required />
              </label>
              <label>
                Refresh interval in hours
                <input
                  type="number"
                  name="interval"
                  defaultValue="24"
                  min="1"
                  max="720"
                />
              </label>
              <label>
                Daily page budget
                <input
                  type="number"
                  name="pages"
                  defaultValue="20"
                  min="1"
                  max="500"
                />
              </label>
              <label>
                <input type="checkbox" name="enabled" />
                Enable feed refresh when the scheduler is active
              </label>
              <button disabled={busy}>Save feed policy</button>
            </fieldset>
          </form>
        </details>
      )}
      {tab === "research" && edit && (
        <form
          onSubmit={(e) =>
            submit(e, async (f) => {
              const file = f.get("file") as File;
              if (file.size > 450000)
                throw new Error("Split exports larger than 450 KB.");
              const { data } = await research({
                action: "submit",
                batch: JSON.parse(await file.text()),
                pageBudget: Number(f.get("budget")),
              });
              setMessage("Queued job " + data.id);
            })
          }
        >
          <fieldset>
            <legend>Authorized partner export</legend>
            <label>
              JSON export
              <input
                required
                type="file"
                accept="application/json,.json"
                name="file"
              />
            </label>
            <label>
              Maximum pages
              <input
                required
                name="budget"
                type="number"
                min="1"
                max="100"
                defaultValue="20"
              />
            </label>
            <button disabled={busy}>Queue research</button>
          </fieldset>
        </form>
      )}
      {tab === "sessions" && edit && (
        <details>
          <summary>Add dated session</summary>
          {rateForm()}
        </details>
      )}
      {tab === "hotels" && quote && (
        <form
          onSubmit={(e) =>
            submit(e, async (f) => {
              const { data } = await session({
                action: "compare",
                tlc: JSON.parse(String(f.get("tlc"))),
                external: JSON.parse(String(f.get("external"))),
                submissionId: external || undefined,
              });
              setMessage(
                data.difference === null
                  ? "Different terms: " + data.mismatches?.join(", ")
                  : "TLC minus competing payable total: " +
                      data.currency +
                      " " +
                      data.difference,
              );
            })
          }
        >
          <fieldset>
            <legend>Compare verified hotel offers</legend>
            <label>
              Customer submission
              <select
                value={external}
                onChange={(e) => setExternal(e.target.value)}
              >
                <option value="">Manual competing offer</option>
                {submissions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.external.propertyId} · {s.external.checkIn}
                  </option>
                ))}
              </select>
            </label>
            {["tlc", "external"].map((key) => (
              <label key={key}>
                {key === "tlc" ? "TLC terms" : "Competing offer terms"}
                <textarea
                  key={key === "external" ? external : key}
                  name={key}
                  rows={9}
                  defaultValue={JSON.stringify(
                    key === "external"
                      ? (submissions.find((s) => s.id === external)?.external ??
                          hotelTemplate)
                      : hotelTemplate,
                    null,
                    2,
                  )}
                  required
                />
              </label>
            ))}
            <button disabled={busy}>Compare offers</button>
          </fieldset>
        </form>
      )}
      {rows.map((row) => (
        <article key={row.id}>
          <h3>
            {row.experienceId ||
              row.rate?.productId ||
              row.destination ||
              row.id}
          </h3>
          {tab === "research" && (
            <>
              <p>
                {row.provider} · {row.status} · {row.processed} records ·{" "}
                {row.pages}/{row.pageBudget} pages
              </p>
              {["queued", "running", "retry"].includes(row.status ?? "") && (
                <form
                  onSubmit={(e) => {
                    const action = (
                      e.nativeEvent as SubmitEvent
                    ).submitter?.getAttribute("value");
                    return submit(e, async () => {
                      await research({ action, jobId: row.id });
                      setMessage("Job updated.");
                    });
                  }}
                >
                  <button disabled={busy} value="step">
                    Process next page
                  </button>{" "}
                  <button disabled={busy} value="cancel">
                    Cancel
                  </button>
                </form>
              )}
            </>
          )}
          {tab === "research" &&
            ["dead", "cancelled"].includes(row.status ?? "") && (
              <form
                onSubmit={(e) =>
                  submit(e, async (f) => {
                    await research({
                      action: "resume",
                      jobId: row.id,
                      extraPages: Number(f.get("pages")),
                    });
                    setMessage("Job resumed at its saved checkpoint.");
                  })
                }
              >
                <label>
                  Additional page budget
                  <input
                    name="pages"
                    type="number"
                    min="1"
                    max="100"
                    defaultValue="10"
                  />
                </label>
                <button disabled={busy}>Resume job</button>
              </form>
            )}
          {tab === "reviews" && (
            <details>
              <summary>Review source record</summary>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                {JSON.stringify(
                  {
                    source: row.candidate,
                    existingStaffValues: row.manualValues,
                  },
                  null,
                  2,
                )}
              </pre>
              <form
                onSubmit={(e) => {
                  const decision = (
                    e.nativeEvent as SubmitEvent
                  ).submitter?.getAttribute("value");
                  return submit(e, async (f) => {
                    await research({
                      action: "review",
                      reviewId: row.id,
                      decision,
                      fields: f.getAll("fields"),
                      reason: f.get("reason"),
                    });
                    setMessage("Review recorded.");
                  });
                }}
              >
                <fieldset>
                  <legend>Proposed changes</legend>
                  {row.conflicts?.map((k) => (
                    <label key={k}>
                      <input type="checkbox" name="fields" value={k} />
                      {k}
                    </label>
                  ))}
                  <label>
                    Review reason
                    <input name="reason" required />
                  </label>
                  <button disabled={busy} value="accept">
                    Accept into draft
                  </button>
                  <button disabled={busy} value="reject">
                    Reject
                  </button>
                </fieldset>
              </form>
            </details>
          )}
          {tab === "sessions" && (
            <>
              <p>
                {row.rate?.date} · {row.rate?.localTime} {row.rate?.timeZone} ·{" "}
                {row.rate?.status}
              </p>
              {edit && (
                <details>
                  <summary>Edit terms</summary>
                  {rateForm(row)}
                </details>
              )}
              {quote && (
                <form
                  onSubmit={(e) =>
                    submit(e, async (f) => {
                      const ages = String(f.get("ages")).trim();
                      const { data } = await session({
                        action: "quote",
                        selection: {
                          sessionId: row.id,
                          revision: row.revision,
                          party: {
                            adults: Number(f.get("adults")),
                            ages: ages
                              ? ages.split(",").map((x) => Number(x.trim()))
                              : [],
                          },
                          addOns: f.getAll("addons"),
                          conditionsConfirmed: f.has("confirmed"),
                        },
                        currency: f.get("currency"),
                      });
                      if (!data.item)
                        throw new Error("No priced activity returned.");
                      const existing = JSON.parse(
                        localStorage.getItem("tlc-quote-cart") || "[]",
                      );
                      localStorage.setItem(
                        "tlc-quote-cart",
                        JSON.stringify([...existing, data.item]),
                      );
                      router.push("/admin/quotes/new");
                    })
                  }
                >
                  <fieldset>
                    <legend>Price this party</legend>
                    <label>
                      Adults
                      <input
                        name="adults"
                        type="number"
                        min="1"
                        max="40"
                        required
                        defaultValue="2"
                      />
                    </label>
                    <label>
                      Child ages, separated by commas
                      <input name="ages" />
                    </label>
                    <label>
                      Quote currency
                      <input name="currency" required defaultValue="INR" />
                    </label>
                    {row.rate?.addOns?.map((a) => (
                      <label key={a.id}>
                        <input type="checkbox" name="addons" value={a.id} />
                        {a.name}
                      </label>
                    ))}
                    <label>
                      <input name="confirmed" type="checkbox" />I verified the
                      applicable operator conditions for these travellers.
                    </label>
                    <button disabled={busy}>Add to quote</button>
                  </fieldset>
                </form>
              )}
            </>
          )}
          {tab === "hotels" && row.result && (
            <p>
              {row.result.difference === null
                ? "Review differences: " + row.result.mismatches.join(", ")
                : "Payable difference: " +
                  row.result.currency +
                  " " +
                  row.result.difference}
            </p>
          )}
        </article>
      ))}
      {!rows.length && <p>No records in this view.</p>}
    </section>
  );
}
