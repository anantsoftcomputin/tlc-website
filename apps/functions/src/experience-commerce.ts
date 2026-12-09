import { experienceAlert } from "./experience-alert.js";
import { randomUUID } from "node:crypto";
import {
  getFirestore,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { z } from "zod";
import {
  activitySelection,
  cartItemSchema,
  compareHotelOffers,
  currencySchema,
  experienceKey,
  experienceProductSchema,
  experienceRecordSchema,
  familyEligibility,
  familyPrice,
  hasPermission,
  hotelComparisonOffer,
  orgIdSchema,
  publicationIssue,
  sessionRateSchema,
  userRoleSchema,
  type CartItem,
} from "@tlc/shared";
import { onCall } from "./secure-call.js";
const commands = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: experienceKey,
    revision: z.number().int().nonnegative(),
    rate: sessionRateSchema,
  }),
  z.object({
    action: z.literal("quote"),
    selection: activitySelection,
    currency: currencySchema,
  }),
  z.object({
    action: z.literal("submitExternal"),
    requestId: z.uuid(),
    external: hotelComparisonOffer,
  }),
  z.object({
    action: z.literal("compare"),
    submissionId: z.uuid().optional(),
    tlc: hotelComparisonOffer,
    external: hotelComparisonOffer,
  }),
]);
export async function activityItem(
  db: Firestore,
  tx: Transaction,
  org: string,
  selection: z.infer<typeof activitySelection>,
  currency: z.infer<typeof currencySchema>,
  id: string,
  now = Date.now(),
) {
  const root = db.collection("orgs").doc(org),
    ref = root.collection("experienceSessions").doc(selection.sessionId);
  const session = (await tx.get(ref)).data();
  if (
    !session ||
    session.orgId !== org ||
    session.revision !== selection.revision
  )
    throw new Error("Refresh the selected session.");
  const rate = sessionRateSchema.parse(session.rate);
  const exp = root.collection("travelExperiences").doc(rate.experienceId);
  const [a, b] = await Promise.all([
    tx.get(exp),
    tx.get(exp.collection("experienceProducts").doc(rate.productId)),
  ]);
  const experience = experienceRecordSchema.parse(a.data()),
    product = experienceProductSchema.parse(b.data());
  for (const r of [experience, product]) {
    if (r.orgId !== org || r.status !== "published" || publicationIssue(r, now))
      throw new Error("Current published product and experience required.");
    if (r === product && !Object.keys(r.restrictions).length) continue;
    const verified = r.evidence.some(
      (e) =>
        e.fields.includes("restrictions") &&
        Date.parse(e.verifiedAt) <= now &&
        now < Date.parse(e.reviewAt),
    );
    const evaluation = familyEligibility(
      r.restrictions,
      selection.party.ages,
      selection.party.adults,
      verified,
    );
    if (
      evaluation.status === "ineligible" ||
      (evaluation.status === "insufficient-information" &&
        selection.party.ages.length) ||
      (evaluation.status === "conditional" && !selection.conditionsConfirmed)
    )
      throw new Error(evaluation.reasons.join(" "));
    if (
      (r.restrictions.maximumAge !== undefined ||
        (r.restrictions.minimumAge ?? 0) > 18) &&
      !selection.conditionsConfirmed
    )
      throw new Error(
        "Verify each adult's age against the operator restrictions.",
      );
  }
  const price = familyPrice(
    rate,
    selection.party,
    currency,
    session.reserved ?? 0,
    now,
    selection.addOns,
  );
  const item = cartItemSchema.parse({
    id,
    kind: "activity",
    source: "tlc-experience",
    supplierId: product.supplierId,
    supplierRef: selection.sessionId,
    description:
      experience.name +
      " · " +
      product.name +
      " · " +
      rate.localTime +
      " " +
      rate.timeZone,
    dates: { start: rate.date, end: rate.date },
    pax: {
      adults: selection.party.adults,
      children: selection.party.ages.length,
      infants: 0,
    },
    ...price,
    fetchedAt: rate.verifiedAt,
    raw: {
      selection,
      minimumAdultAge: Math.max(
        18,
        experience.restrictions.minimumAge ?? 0,
        product.restrictions.minimumAge ?? 0,
      ),
      maximumAdultAge: Math.min(
        150,
        experience.restrictions.maximumAge ?? 150,
        product.restrictions.maximumAge ?? 150,
      ),
      productRef: product.supplierReference,
      sourceCurrency: rate.currency,
      experienceRevision: experience.revision,
      productRevision: product.revision,
    },
  });
  return {
    item,
    ref,
    available: rate.capacity - (session.reserved ?? 0),
    reserved: session.reserved ?? 0,
  };
}
export async function verifyActivity(
  db: Firestore,
  tx: Transaction,
  org: string,
  item: CartItem,
) {
  const raw = z
    .object({
      selection: activitySelection,
      experienceRevision: z.number(),
      productRevision: z.number(),
    })
    .parse(item.raw);
  const fresh = await activityItem(
    db,
    tx,
    org,
    raw.selection,
    item.currency,
    item.id,
  );
  const checked = z
    .object({ experienceRevision: z.number(), productRevision: z.number() })
    .parse(fresh.item.raw);
  if (
    raw.experienceRevision !== checked.experienceRevision ||
    raw.productRevision !== checked.productRevision
  )
    throw new Error(
      "Experience or operator terms changed. Review the current product.",
    );
  if (
    item.supplierRef !== fresh.item.supplierRef ||
    item.sellPrice !== fresh.item.sellPrice ||
    item.costPrice !== fresh.item.costPrice
  )
    throw new Error("Activity price changed. Select the current session.");
  return fresh;
}
export async function checkQuotedActivities(
  db: Firestore,
  tx: Transaction,
  org: string,
  items: CartItem[],
  reserve: boolean,
) {
  const checks = await Promise.all(
    items
      .filter((i) => i.source === "tlc-experience")
      .map((i) => verifyActivity(db, tx, org, i)),
  );
  const groups = new Map<
    string,
    { check: (typeof checks)[number]; count: number }
  >();
  for (const c of checks) {
    const count =
      (groups.get(c.ref.path)?.count ?? 0) +
      c.item.pax.adults +
      c.item.pax.children;
    if (count > c.available)
      throw new Error("Insufficient remaining activity capacity.");
    groups.set(c.ref.path, { check: c, count });
  }
  if (reserve)
    for (const { check, count } of groups.values())
      tx.update(check.ref, { reserved: check.reserved + count });
}
export const manageExperienceSessions = onCall(
  { region: "asia-south1" },
  async (req) => {
    const role = userRoleSchema.safeParse(req.auth?.token.role),
      org = orgIdSchema.safeParse(req.auth?.token.orgId);
    if (
      process.env.TLC_EXPERIENCE_CATALOGUE !== "true" ||
      !req.auth ||
      !role.success ||
      !org.success
    )
      throw new HttpsError("permission-denied", "Staff access required.");
    const c = commands.parse(req.data),
      db = getFirestore(),
      root = db.collection("orgs").doc(org.data),
      uid = req.auth.uid;
    if (
      c.action === "submitExternal"
        ? role.data !== "customer" ||
          !(req.auth.token.email_verified || req.auth.token.phone_number)
        : !hasPermission(
            role.data,
            c.action === "save" ? "content:write" : "quotes:write",
          )
    )
      throw new HttpsError("permission-denied", "Permission required.");
    try {
      return await db.runTransaction(async (tx) => {
        const now = new Date().toISOString(),
          audit = {
            orgId: org.data,
            createdAt: now,
            createdBy: uid,
            updatedAt: now,
            updatedBy: uid,
          };
        if (c.action === "quote")
          return {
            item: (
              await activityItem(
                db,
                tx,
                org.data,
                c.selection,
                c.currency,
                randomUUID(),
              )
            ).item,
          };
        if (c.action === "submitExternal") {
          const id = c.requestId,
            ref = root.collection("customerHotelOffers").doc(id),
            old = (await tx.get(ref)).data();
          if (old && old.createdBy !== uid)
            throw new Error("Submission unavailable.");
          if (!old)
            tx.create(ref, {
              ...audit,
              status: "awaiting-verification",
              external: c.external,
            });
          return { id };
        }
        if (c.action === "compare") {
          const submission = c.submissionId
            ? root.collection("customerHotelOffers").doc(c.submissionId)
            : undefined;
          if (submission && !(await tx.get(submission)).exists)
            throw new Error("Unknown hotel submission.");
          const result = compareHotelOffers(c.tlc, c.external, Date.now()),
            ref = root.collection("hotelComparisons").doc();
          tx.create(ref, { ...audit, ...c, result });
          if (submission)
            tx.update(submission, {
              status: "reviewed",
              comparisonId: ref.id,
              updatedBy: uid,
              updatedAt: now,
            });
          if (
            result.difference !== null &&
            result.difference > c.external.total * 0.05
          )
            experienceAlert(
              tx,
              db,
              org.data,
              ref.id,
              "HOTEL_RATE_COMPARISON",
              "TLC’s like-for-like payable total exceeds the verified competing offer by more than 5%.",
              "MEDIUM",
              { difference: result.difference, currency: result.currency },
              uid,
              now,
            );
          return result;
        }
        const ref = root.collection("experienceSessions").doc(c.id),
          previous = (await tx.get(ref)).data();
        const p = root
          .collection("travelExperiences")
          .doc(c.rate.experienceId)
          .collection("experienceProducts")
          .doc(c.rate.productId);
        if (c.rate.status === "live-bookable")
          throw new Error(
            "Live booking requires an authorized activity provider. Manual sessions can be supplier-confirmed.",
          );
        if (!(await tx.get(p)).exists)
          throw new Error("Unknown supplier product.");
        if (
          (previous?.revision ?? 0) !== c.revision ||
          c.rate.capacity < (previous?.reserved ?? 0)
        )
          throw new Error("Revision or capacity conflict.");
        if (
          previous &&
          ["experienceId", "productId", "startsAt"].some(
            (k) => previous.rate[k] !== c.rate[k as keyof typeof c.rate],
          )
        )
          throw new Error(
            "Create a separate session for another product or start time.",
          );
        tx.set(ref, {
          ...audit,
          createdAt: previous?.createdAt ?? now,
          createdBy: previous?.createdBy ?? uid,
          revision: c.revision + 1,
          rate: c.rate,
          reserved: previous?.reserved ?? 0,
        });
        tx.create(ref.collection("revisions").doc(String(c.revision + 1)), {
          ...audit,
          rate: c.rate,
        });
        return { id: c.id, revision: c.revision + 1 };
      });
    } catch (e) {
      throw new HttpsError(
        "failed-precondition",
        e instanceof Error ? e.message : "Activity unavailable.",
      );
    }
  },
);

export function validateActivityTravellers(
  items: CartItem[],
  travellers: { dob: string }[],
) {
  for (const item of items.filter((i) => i.source === "tlc-experience")) {
    const { party } = activitySelection.parse(
      z.object({ selection: z.unknown() }).parse(item.raw).selection,
    );
    const ages = travellers.map(
      (t) =>
        Number(item.dates.start.slice(0, 4)) -
        Number(t.dob.slice(0, 4)) -
        (item.dates.start.slice(5) < t.dob.slice(5) ? 1 : 0),
    );
    const bounds = z
      .object({
        minimumAdultAge: z.number().default(18),
        maximumAdultAge: z.number().default(150),
      })
      .parse(item.raw);
    if (
      ages.filter(
        (n) => n >= bounds.minimumAdultAge && n <= bounds.maximumAdultAge,
      ).length < party.adults
    )
      throw new Error("Confirm adult travellers for this activity.");
    for (const age of party.ages) {
      const i = ages.indexOf(age);
      if (i < 0)
        throw new Error(
          "Traveller ages on the session date differ from the quoted party.",
        );
      ages.splice(i, 1);
    }
  }
}
export async function releaseActivityCapacity(
  db: Firestore,
  tx: Transaction,
  org: string,
  items: CartItem[],
) {
  const counts = new Map<string, number>();
  for (const i of items.filter((i) => i.source === "tlc-experience"))
    counts.set(
      i.supplierRef,
      (counts.get(i.supplierRef) ?? 0) + i.pax.adults + i.pax.children,
    );
  const entries = await Promise.all(
    [...counts].map(async ([id, count]) => ({
      snapshot: await tx.get(
        db
          .collection("orgs")
          .doc(org)
          .collection("experienceSessions")
          .doc(experienceKey.parse(id)),
      ),
      count,
    })),
  );
  for (const { snapshot, count } of entries) {
    if (!snapshot.exists || snapshot.get("reserved") < count)
      throw new Error(
        "Reconcile the activity reservation before cancellation.",
      );
    tx.update(snapshot.ref, { reserved: snapshot.get("reserved") - count });
  }
}
