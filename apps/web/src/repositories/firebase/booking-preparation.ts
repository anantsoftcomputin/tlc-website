import "server-only";
import type { z } from "zod";
import type { AdminUser } from "@/lib/auth/session";
import {
  customerContactMatches,
  isVerifiedClient,
  verifiedPhone,
} from "@/lib/auth/verified-identity";
import { getAdminFirestore } from "@/lib/firebase/admin";
import { clientBooking } from "@/lib/portal/projections";
import {
  bookingPlan,
  bookingParty,
  checklist,
  type PreparationCommand,
  policySchema,
} from "@/lib/portal/booking-preparation";
import { activeScores, sourceRows } from "./trip-companion";
import {
  emptyCompanion,
  companionView,
  rulesOnly,
} from "@/lib/travel/trip-companion";
import { buildPersonalBudgets } from "@tlc/integrations";
import type {
  ActivityChoice,
  HolidayDiscovery,
  CompanionState,
} from "@tlc/shared";
export class PreparationError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
async function ownedBooking(
  tx: FirebaseFirestore.Transaction,
  user: AdminUser,
  bookingRef: FirebaseFirestore.DocumentReference,
) {
  const db = bookingRef.firestore;
  const b = (await tx.get(bookingRef)).data();
  if (!b || b.orgId !== user.orgId || !b.customerId)
    throw new PreparationError(404, "Booking unavailable.");
  const customerRef = db.collection("customers").doc(b.customerId),
    customer = (await tx.get(customerRef)).data();
  if (
    !customer ||
    customer.orgId !== user.orgId ||
    !customerContactMatches(user, customer)
  )
    throw new PreparationError(404, "Booking unavailable.");
  return { b, customerRef, customer };
}
function verifiedVouchers(
  b: FirebaseFirestore.DocumentData,
  user: AdminUser,
  id: string,
): { index: number; label: string; path: string }[] {
  return (Array.isArray(b.documents) ? b.documents : []).flatMap(
    (
      doc: { kind: string; status: string; storageRef?: string; label: string },
      index: number,
    ) =>
      doc.kind === "hotelVoucher" &&
      doc.status === "verified" &&
      doc.storageRef?.startsWith(
        "bookings/" + user.orgId + "/" + id + "/vouchers/",
      ) &&
      /^[\w.-]+$/.test(doc.storageRef.split("/").at(-1) ?? "") &&
      doc.storageRef.split("/").length === 5
        ? [{ index, label: doc.label, path: doc.storageRef }]
        : [],
  );
}
export async function voucherPath(user: AdminUser, id: string, index: number) {
  if (
    !isVerifiedClient(user) ||
    !/^[-\w]{1,128}$/.test(id) ||
    process.env.TLC_EXPERIENCE_CATALOGUE !== "true"
  )
    throw new PreparationError(404, "Voucher unavailable.");
  const db = getAdminFirestore();
  return db.runTransaction(async (tx) => {
    const { b } = await ownedBooking(
      tx,
      user,
      db.collection("bookings").doc(id),
    );
    return verifiedVouchers(b, user, id).find((v) => v.index === index)?.path;
  });
}
export async function bookingPreparation(
  user: AdminUser,
  id: string,
  command: PreparationCommand,
  revision = 0,
  requestId = "",
) {
  if (
    !isVerifiedClient(user) ||
    !/^[-\w]{1,128}$/.test(id) ||
    process.env.TLC_EXPERIENCE_CATALOGUE !== "true"
  )
    throw new PreparationError(404, "Booking unavailable.");
  const db = getAdminFirestore(),
    bookingRef = db.collection("bookings").doc(id),
    stateRef = bookingRef.collection("privatePreparation").doc("current");
  return db.runTransaction(async (tx) => {
    const { b, customerRef, customer } = await ownedBooking(
      tx,
      user,
      bookingRef,
    );
    const stored = await tx.get(stateRef);
    const confirmed =
      b.status === "confirmed" &&
      !!b.approvedAt &&
      b.items?.length > 0 &&
      b.items.every(
        (i: { itemStatus: string }) => i.itemStatus === "confirmed",
      );
    const saved = stored.data();
    const state =
        saved?.customerId === b.customerId &&
        saved?.clientUid === user.uid &&
        saved?.orgId === user.orgId
          ? saved
          : {
              orgId: user.orgId,
              customerId: b.customerId,
              clientUid: user.uid,
              revision: 0,
              checks: {},
              policy: null,
            },
      now = new Date().toISOString(),
      write =
        command.op !== "view" &&
        command.op !== "recommend" &&
        state.lastRequestId !== requestId;
    if (write && state.revision !== revision)
      throw new PreparationError(
        409,
        "Your booking preparation changed. Refresh and try again.",
      );
    const phone = verifiedPhone(user)?.slice(1),
      canSubscribe =
        !!phone &&
        customer.phones?.some((p: string) => p.replace(/\D/g, "") === phone);
    let opted = customer.bookingWhatsApp?.enabled === true,
      notice = "",
      choices: ActivityChoice[] = [];
    const booking = clientBooking(id, b),
      dates = booking.items.flatMap((i) => [i.start, i.end]).sort();
    const vouchers = verifiedVouchers(b, user, id);
    const keys = (Object.keys(checklist) as (keyof typeof checklist)[]).filter(
      (k) =>
        k !== "flight" ||
        (b.items ?? []).some((i: { kind: string }) => i.kind === "flight"),
    );
    const lead =
      confirmed && b.leadId
        ? (await tx.get(db.collection("leads").doc(b.leadId))).data()
        : null;
    const requirement =
      lead?.orgId === user.orgId && lead?.customerId === b.customerId
        ? lead.requirement
        : null;
    const plan = bookingPlan(
      b.items ?? [],
      requirement?.destinations,
      requirement?.journey?.plan,
    );
    let previous: HolidayDiscovery = {},
      companion: CompanionState = emptyCompanion(),
      suggestedAllowance: number | null = null;
    if (
      plan &&
      requirement?.journey?.planId &&
      (command.op === "view" ||
        command.op === "recommend" ||
        command.op === "enquire")
    ) {
      const ref = db.collection("journeyPlans").doc(requirement.journey.planId),
        trip = (await tx.get(ref)).data();
      if (
        trip?.orgId === user.orgId &&
        trip.revision === requirement.journey.revision &&
        trip.sessionId &&
        Date.parse(trip.expiresAt) > Date.now()
      ) {
        const session = (
          await tx.get(db.collection("conversations").doc(trip.sessionId))
        ).data();
        if (
          session?.orgId === user.orgId &&
          session.clientUid === user.uid &&
          Date.parse(session.expiresAt) > Date.now() &&
          trip.holidayDiscovery?.departure === dates[0] &&
          trip.holidayDiscovery?.returnDate === dates.at(-1)
        ) {
          previous = trip.holidayDiscovery;
          companion =
            (
              await tx.get(
                ref.collection("privateTripCompanions").doc("current"),
              )
            ).get("state") ?? emptyCompanion();
          suggestedAllowance = buildPersonalBudgets({
            scope: "experiences",
            discovery: previous,
            expenses: companion.expenses,
            selected: companion.selected,
          }).remaining;
        }
      }
    }
    const criteria =
      command.op === "recommend" || command.op === "enquire"
        ? command
        : command.op === "view" && suggestedAllowance !== null
          ? {
              allowance: Math.max(0, suggestedAllowance),
              interests: previous.interests ?? [],
            }
          : null;
    if (criteria) {
      if (!confirmed)
        throw new PreparationError(409, "Supplier confirmation is required.");
      const party = bookingParty(b.travellers, dates[0]);
      if (!plan || !party)
        notice =
          "Ask TLC to confirm the destination, dates and travelling party before suggesting sessions.";
      else {
        const d: HolidayDiscovery = {
          ...previous,
          ...party,
          departure: dates[0],
          returnDate: dates.at(-1),
          total: criteria.allowance,
          scope: "experiences-only",
          interests: criteria.interests,
          flight: b.items.some((i: { kind: string }) => i.kind === "flight")
            ? "booked"
            : previous.flight,
        };
        const state = {
            ...emptyCompanion(),
            windows: companion.windows,
            settings: companion.settings,
            dismissed: companion.dismissed,
          },
          { rows, limited } = await sourceRows(tx, db, user.orgId, plan, d, []);
        const bookedIds = b.items
          .filter((i: { source: string }) => i.source === "tlc-experience")
          .map((i: { supplierRef: string }) => i.supplierRef);
        const bookedDocs = bookedIds.length
          ? await tx.getAll(
              ...[...new Set<string>(bookedIds)].map((k) =>
                db
                  .collection("orgs")
                  .doc(user.orgId)
                  .collection("experienceSessions")
                  .doc(k),
              ),
            )
          : [];
        const bookedExperiences = new Set(
          bookedDocs.map((doc) => doc.get("rate.experienceId")),
        );
        const scores =
          customer.verifiedClientUid === user.uid &&
          customer.communicationPreferences?.personalization === true
            ? await activeScores(db, user.orgId, b.customerId)
            : rulesOnly();
        // Recompute the party on each session date. A birthday can change a child's admission or rate band.
        const byDate = Map.groupBy(rows, (r) =>
          String((r.rate as { date: string }).date),
        );
        for (const [date, sessions] of byDate) {
          if (
            companion.selected.some((s) => s.date === date) ||
            b.items.some(
              (i: { kind: string; dates: { start: string; end: string } }) =>
                ["activity", "transfer", "flight"].includes(i.kind) &&
                date >= i.dates.start &&
                date <= i.dates.end,
            )
          )
            continue;
          const eligible = sessions.filter(
            (s) =>
              !bookedExperiences.has(
                (s.rate as { experienceId: string }).experienceId,
              ),
          );
          choices.push(
            ...companionView(
              eligible,
              user.orgId,
              plan,
              { ...d, ...bookingParty(b.travellers, date) },
              state,
              Date.now(),
              scores,
            ).choices,
          );
        }
        choices.sort((a, b) => b.score - a.score || a.amount - b.amount);
        choices = choices.slice(0, 8);
        if (!choices.length)
          notice =
            "No verified sessions fit this party, allowance and available days. TLC can help with alternatives.";
        if (limited) notice += " The available inventory window is limited.";
      }
    }
    if (write) {
      if (command.op === "check") {
        if (!keys.includes(command.key))
          throw new PreparationError(400, "Unknown checklist item.");
        state.checks = { ...state.checks, [command.key]: command.complete };
      }
      if (command.op === "insurance") state.policy = command.policy;
      if (command.op === "assistance" || command.op === "enquire") {
        const choice =
          command.op === "enquire"
            ? choices.find(
                (c) =>
                  c.id === command.sessionId &&
                  c.amount === command.amount &&
                  c.revision === command.sessionRevision,
              )
            : undefined;
        if (command.op === "enquire" && !choice)
          throw new PreparationError(
            409,
            "This session or price changed. Refresh the available experiences.",
          );
        const subject = choice
          ? "Experience enquiry"
          : "Travel insurance assistance";
        const body =
          command.op === "assistance"
            ? "Please review " +
              command.topics.join(", ") +
              " for booking " +
              booking.number +
              "."
            : "Please confirm " +
              choice!.title +
              " on " +
              choice!.date +
              " at " +
              choice!.time +
              " for " +
              booking.number +
              ". Party estimate INR " +
              choice!.amount +
              ".";
        const ref = db
          .collection("supportRequests")
          .doc(user.uid + "-" + requestId);
        const prior = await tx.get(ref);
        if (!prior.exists)
          tx.create(ref, {
            id: ref.id,
            orgId: user.orgId,
            clientUid: user.uid,
            customerId: b.customerId,
            assignedUid: customer.ownerUid || "unassigned",
            bookingId: id,
            subject,
            body,
            ...(choice ? { experienceSessionId: choice.id } : {}),
            status: "open",
            reply: "",
            createdAt: now,
            updatedAt: now,
            createdBy: user.uid,
            updatedBy: user.uid,
          });
        if (choice)
          notice =
            "Experience enquiry sent. Follow replies in your support requests.";
        else state.assistanceRequested = true;
      }
      if (command.op === "utility") {
        if (command.enabled && !canSubscribe)
          throw new PreparationError(
            400,
            "Sign in using the verified phone number on your traveller record.",
          );
        opted = command.enabled;
        tx.update(customerRef, {
          bookingWhatsApp: {
            enabled: opted,
            address: opted ? phone : null,
            uid: user.uid,
            updatedAt: now,
          },
        });
      }
      state.revision++;
      state.lastRequestId = requestId;
      tx.set(stateRef, state);
      tx.create(db.collection("auditLogs").doc(), {
        orgId: user.orgId,
        actorUid: user.uid,
        action: "booking.preparation." + command.op,
        collection: "bookings",
        docId: id,
        ts: now,
      });
    }
    const warnings: string[] = [];
    if (state.policy) {
      if (state.policy.from > dates[0] || state.policy.until < dates.at(-1)!)
        warnings.push(
          "The recorded policy dates do not span the booked travel dates.",
        );
      if (state.policy.travellers !== b.travellers?.length)
        warnings.push(
          "The recorded policy traveller count differs from the booking.",
        );
      if (
        state.policy.destination &&
        plan &&
        !plan.brief.destinationSlugs.every(
          (k) =>
            k.replace(/-/g, " ").toLowerCase() ===
            state.policy.destination.trim().toLowerCase(),
        )
      )
        warnings.push(
          "Confirm that the policy destination includes every stop on this trip.",
        );
      if (
        state.policy.minimumAge !== undefined ||
        state.policy.maximumAge !== undefined
      ) {
        const outside = (b.travellers ?? []).some(
          (t: { dob: string }) =>
            !bookingParty([t], dates[0]) ||
            [dates[0], dates.at(-1)!].some((date) => {
              const age =
                Number(date.slice(0, 4)) -
                Number(t.dob.slice(0, 4)) -
                Number(date.slice(5) < t.dob.slice(5));
              return (
                age < (state.policy.minimumAge ?? 0) ||
                age > (state.policy.maximumAge ?? 120)
              );
            }),
        );
        if (outside)
          warnings.push(
            "Review the recorded age limits with your insurer for the travelling party.",
          );
      }
    }
    return {
      booking,
      cancellation: b.cancellation?.requestedAt
        ? {
            requestedAt: String(b.cancellation.requestedAt),
            completedAt: b.cancellation.completedAt
              ? String(b.cancellation.completedAt)
              : null,
          }
        : null,
      vouchers: vouchers.map(
        ({ index, label }: { index: number; label: string }) => ({
          index,
          label,
        }),
      ),
      confirmed,
      suggestedAllowance,
      interests: previous.interests ?? [],
      keys,
      revision: state.revision,
      checks: state.checks as Record<string, boolean>,
      policy: state.policy as z.infer<typeof policySchema> | null,
      warnings,
      assistanceRequested: !!state.assistanceRequested,
      canSubscribe: !!canSubscribe,
      opted,
      choices,
      notice,
    };
  });
}
