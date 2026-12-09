"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { publicRequestHeaders } from "@/lib/firebase/client";
import {
  familyEligibility,
  type ExperienceInput,
  type ExperienceProductInput,
} from "@tlc/shared";

type Row = (ExperienceInput | ExperienceProductInput) & {
  id: string;
  revision: number;
  everPublished: boolean;
};
const groups = ["description", "guidance", "restrictions", "product"] as const;
const base = "/admin/inventory/experiences";

export function ExperienceEditor({
  record,
  parentId,
}: {
  record?: Row;
  parentId?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [sources, setSources] = useState<
    (Partial<ExperienceInput["evidence"][number]> & { key: string })[]
  >(() => (record?.evidence ?? []).map((e, i) => ({ ...e, key: String(i) })));
  const [attach, setAttach] = useState(
    Boolean(record && "media" in record && record.media),
  );
  const experience = record && "destinationSlug" in record ? record : undefined;
  const product = record && "supplierId" in record ? record : undefined;
  const media = experience?.media;
  const [mediaId, setMediaId] = useState(media?.mediaId ?? "");

  async function uploadImage(file: File, form: HTMLFormElement) {
    const rights = new FormData(form);
    if (
      !rights.has("commercial") ||
      !rights.has("storage") ||
      !rights.get("license") ||
      !rights.get("creator") ||
      !rights.get("sourceUrl")
    ) {
      setMessage(
        "Record the image source, creator and license and confirm storage and commercial rights before uploading.",
      );
      return;
    }
    setBusy(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/admin/media", {
        method: "POST",
        body,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Upload failed.");
      setMediaId(result.id);
      setMessage("Image registered. Save the experience to attach it.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const str = (key: string) => String(form.get(key) ?? "").trim();
    const optional = (key: string) => str(key) || undefined;
    const num = (key: string) => (str(key) ? Number(str(key)) : undefined);
    const split = (key: string) =>
      str(key)
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
    const flag = (key: string) => (str(key) ? str(key) === "yes" : undefined);
    const id = str("id");
    const deleting =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "delete";
    if (deleting && !window.confirm("Permanently delete this unused draft?"))
      return;
    setBusy(true);
    setMessage("");
    try {
      const evidence = (deleting ? [] : sources).map(({ key }) => {
        const field = (name: string) => str(key + "." + name);
        return {
          provider: field("provider"),
          sourceUrl: field("url"),
          rights: field("rights"),
          permissionReference: field("permission"),
          method: field("method"),
          retrievedAt: new Date(field("retrieved")).toISOString(),
          verifiedAt: new Date(field("verified")).toISOString(),
          reviewAt: new Date(field("review")).toISOString(),
          fields: form.getAll(key + ".fields"),
          reference: optional(key + ".reference"),
        };
      });
      const common = {
        name: str("name"),
        status: str("status"),
        evidence,
        restrictions: {
          minimumAge: num("minimumAge"),
          maximumAge: num("maximumAge"),
          minimumHeightCm: num("height"),
          adultSupervision: flag("adult"),
          swimmingRequired: flag("swim"),
          wildlife: optional("wildlife"),
          operatorGuidance: optional("operator"),
          accessibility: optional("accessibility"),
        },
      };
      const data = parentId
        ? {
            ...common,
            supplierId: str("supplier"),
            supplierReference: str("reference"),
            bookingConditions: str("terms"),
          }
        : {
            ...common,
            country: str("country"),
            locality: str("locality"),
            destinationSlug: str("destination"),
            description: str("description"),
            category: str("category"),
            interests: split("interests"),
            attractionRefs: split("attractions"),
            googlePlaceId: optional("place"),
            durationMinutes: num("duration"),
            environment: optional("environment"),
            visitorGuidance: optional("guidance"),
            media:
              attach && !deleting
                ? {
                    mediaId: str("mediaId"),
                    creator: str("creator"),
                    sourceUrl: str("sourceUrl"),
                    license: str("license"),
                    attribution: str("attribution"),
                    storagePermitted: form.has("storage"),
                    commercialUse: form.has("commercial"),
                    modificationPermitted: form.has("modify"),
                    retrievedAt: new Date(str("retrievedAt")).toISOString(),
                    expiresAt: str("expiresAt")
                      ? new Date(str("expiresAt")).toISOString()
                      : undefined,
                  }
                : undefined,
          };
      const response = await fetch("/api/admin/experiences", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(await publicRequestHeaders()),
        },
        body: JSON.stringify({
          action: deleting ? "deleteDraft" : parentId ? "saveProduct" : "save",
          id: parentId || id,
          productId: parentId ? id : undefined,
          revision: record?.revision ?? 0,
          data: deleting ? undefined : data,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save.");
      router.replace(
        parentId
          ? base + "?id=" + parentId
          : deleting
            ? base
            : base + "?id=" + id,
      );
      router.refresh();
      setMessage(deleting ? "Draft deleted." : "Saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }
  const field = (
    label: string,
    name: string,
    value?: string | number,
    type = "text",
    required = false,
  ) => (
    <label>
      {label}
      <input name={name} type={type} defaultValue={value} required={required} />
    </label>
  );
  const select = (
    label: string,
    name: string,
    options: string[],
    value?: string,
  ) => (
    <label>
      {label}
      <select name={name} defaultValue={value || ""}>
        <option value="">Unknown</option>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );
  const bool = (value?: boolean) =>
    value === undefined ? undefined : value ? "yes" : "no";
  const r = record?.restrictions;
  return (
    <form className="experience-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <legend>{parentId ? "Supplier product" : "Experience"}</legend>
        <label>
          Stable ID
          <input
            required
            name="id"
            readOnly={!!record}
            pattern="[a-z0-9][a-z0-9-]{0,95}"
            defaultValue={record?.id}
          />
        </label>
        {field("Name", "name", record?.name, "text", true)}
        <label>
          Status
          <select name="status" defaultValue={record?.status || "draft"}>
            {["draft", "published", "archived"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {parentId ? (
          <>
            {field(
              "Supplier ID",
              "supplier",
              product?.supplierId,
              "text",
              true,
            )}
            {field(
              "Supplier product reference",
              "reference",
              product?.supplierReference,
              "text",
              true,
            )}
            <label>
              Booking conditions
              <textarea
                required
                name="terms"
                defaultValue={product?.bookingConditions}
              />
            </label>
          </>
        ) : (
          <>
            {field(
              "Destination slug",
              "destination",
              experience?.destinationSlug,
              "text",
              true,
            )}
            {field("Country", "country", experience?.country, "text", true)}
            {field(
              "City or region",
              "locality",
              experience?.locality,
              "text",
              true,
            )}
            {field("Category", "category", experience?.category, "text", true)}
            <label>
              Description
              <textarea
                name="description"
                required
                defaultValue={experience?.description}
              />
            </label>
            {field(
              "Interests, comma separated",
              "interests",
              experience?.interests.join(", "),
            )}
            {field(
              "Attraction references, comma separated",
              "attractions",
              experience?.attractionRefs.join(", "),
            )}
            {field("Google Place ID", "place", experience?.googlePlaceId)}
            {field(
              "Duration in minutes",
              "duration",
              experience?.durationMinutes,
              "number",
            )}
            {select(
              "Setting",
              "environment",
              ["indoor", "outdoor", "mixed"],
              experience?.environment,
            )}
            <label>
              Visitor guidance
              <textarea
                name="guidance"
                defaultValue={experience?.visitorGuidance}
              />
            </label>
          </>
        )}
        <details>
          <summary>Family suitability and operator restrictions</summary>
          {field(
            "Minimum age (0 if verified for all ages)",
            "minimumAge",
            r?.minimumAge,
            "number",
          )}
          {field("Maximum age", "maximumAge", r?.maximumAge, "number")}
          {field("Minimum height (cm)", "height", r?.minimumHeightCm, "number")}
          {select(
            "Adult supervision required",
            "adult",
            ["yes", "no"],
            bool(r?.adultSupervision),
          )}
          {select(
            "Swimming required",
            "swim",
            ["yes", "no"],
            bool(r?.swimmingRequired),
          )}
          {select(
            "Wildlife interaction",
            "wildlife",
            [
              "none",
              "observation",
              "direct-contact",
              "riding",
              "performance",
              "unknown",
            ],
            r?.wildlife,
          )}
          {field("Operator guidance", "operator", r?.operatorGuidance)}
          {field("Accessibility", "accessibility", r?.accessibility)}
        </details>
        <section>
          <h3>Source evidence</h3>
          {sources.map((e) => (
            <fieldset key={e.key}>
              <legend>{e.provider || "New source"}</legend>
              {field("Provider", e.key + ".provider", e.provider, "text", true)}
              {field("Source URL", e.key + ".url", e.sourceUrl, "url", true)}
              {field(
                "Provider record reference",
                e.key + ".reference",
                e.reference,
              )}
              <label>
                Rights
                <select name={e.key + ".rights"} defaultValue={e.rights}>
                  {["tlc-original", "supplier-authorized", "licensed"].map(
                    (v) => (
                      <option key={v}>{v}</option>
                    ),
                  )}
                </select>
              </label>
              {field(
                "Permission or agreement reference",
                e.key + ".permission",
                e.permissionReference,
                "text",
                true,
              )}
              {field(
                "Verification method",
                e.key + ".method",
                e.method,
                "text",
                true,
              )}
              {field(
                "Retrieved (UTC date)",
                e.key + ".retrieved",
                e.retrievedAt?.slice(0, 10),
                "date",
                true,
              )}
              {field(
                "Verified (UTC date)",
                e.key + ".verified",
                e.verifiedAt?.slice(0, 10),
                "date",
                true,
              )}
              {field(
                "Review due (UTC date)",
                e.key + ".review",
                e.reviewAt?.slice(0, 10),
                "date",
                true,
              )}
              {groups.map((g) => (
                <label key={g}>
                  <input
                    type="checkbox"
                    name={e.key + ".fields"}
                    value={g}
                    defaultChecked={e.fields?.includes(g)}
                  />
                  {g}
                </label>
              ))}
              <button
                type="button"
                onClick={() =>
                  setSources((s) => s.filter((x) => x.key !== e.key))
                }
              >
                Remove source
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            disabled={sources.length >= 12}
            onClick={() =>
              setSources((s) => [...s, { key: crypto.randomUUID() }])
            }
          >
            Add source
          </button>
        </section>
        {!parentId && (
          <section>
            <label>
              <input
                type="checkbox"
                checked={attach}
                onChange={(e) => setAttach(e.target.checked)}
              />
              Attach licensed catalogue image
            </label>
            {attach && (
              <fieldset>
                <legend>Image permission</legend>
                <label>
                  CMS media ID
                  <input
                    name="mediaId"
                    value={mediaId}
                    onChange={(e) => setMediaId(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Upload an authorized image
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      const form = e.target.form;
                      e.target.value = "";
                      if (file && form) void uploadImage(file, form);
                    }}
                  />
                </label>
                {field("Creator", "creator", media?.creator, "text", true)}
                {field(
                  "Original source",
                  "sourceUrl",
                  media?.sourceUrl,
                  "url",
                  true,
                )}
                {field("License", "license", media?.license, "text", true)}
                {field(
                  "Attribution",
                  "attribution",
                  media?.attribution,
                  "text",
                  true,
                )}
                {field(
                  "Retrieved (UTC date)",
                  "retrievedAt",
                  media?.retrievedAt.slice(0, 10),
                  "date",
                  true,
                )}
                {field(
                  "Permission expires (UTC date)",
                  "expiresAt",
                  media?.expiresAt?.slice(0, 10),
                  "date",
                )}
                <label>
                  <input
                    type="checkbox"
                    required
                    name="commercial"
                    defaultChecked={media?.commercialUse}
                  />
                  Commercial use permitted
                </label>
                <label>
                  <input
                    type="checkbox"
                    required
                    name="storage"
                    defaultChecked={media?.storagePermitted}
                  />
                  Permanent storage permitted
                </label>
                <label>
                  <input
                    type="checkbox"
                    name="modify"
                    defaultChecked={media?.modificationPermitted}
                  />
                  Modification permitted
                </label>
              </fieldset>
            )}
          </section>
        )}
        <button type="submit">
          Save {parentId ? "product" : "experience"}
        </button>
        {record?.status === "draft" && !record.everPublished && (
          <button type="submit" value="delete" formNoValidate>
            Delete unused draft
          </button>
        )}
      </fieldset>
      <p role="status">{message}</p>
    </form>
  );
}

export function FamilyReview({
  record,
}: {
  record: ExperienceInput | ExperienceProductInput;
}) {
  const [ages, setAges] = useState("");
  const [adults, setAdults] = useState("2");
  const childAges = ages.trim()
    ? ages.split(",").map((a) => (/^\s*\d{1,2}\s*$/.test(a) ? Number(a) : NaN))
    : [];
  const valid =
    childAges.length > 0 &&
    childAges.every((a) => Number.isInteger(a) && a <= 17) &&
    /^\d{1,2}$/.test(adults);
  const now = Date.now();
  const verified = record.evidence.some(
    (e) =>
      e.fields.includes("restrictions") &&
      Date.parse(e.verifiedAt) <= now &&
      now < Date.parse(e.reviewAt),
  );
  const review = valid
    ? familyEligibility(
        record.restrictions,
        childAges,
        Number(adults),
        verified,
      )
    : undefined;
  return (
    <details className="experience-form">
      <summary>Check published operator requirements for a family</summary>
      <fieldset>
        <legend>Family ages</legend>
        <label>
          Adults
          <input
            type="number"
            min="0"
            max="99"
            value={adults}
            onChange={(e) => setAdults(e.target.value)}
          />
        </label>
        <label>
          Children’s ages, comma separated
          <input
            value={ages}
            placeholder="10, 12"
            onChange={(e) => setAges(e.target.value)}
          />
        </label>
        {review ? (
          <div role="status">
            <b>
              {
                {
                  "insufficient-information":
                    "More operator information needed",
                  ineligible: "Outside operator requirements",
                  conditional: "Additional checks required",
                  "meets-known-requirements": "Meets the recorded requirements",
                }[review.status]
              }
            </b>
            {review.reasons.map((reason) => (
              <p key={reason}>{reason}</p>
            ))}
          </div>
        ) : (
          ages && (
            <p role="status">
              Use whole child ages from 0 to 17 and a valid adult count.
            </p>
          )
        )}
      </fieldset>
    </details>
  );
}
