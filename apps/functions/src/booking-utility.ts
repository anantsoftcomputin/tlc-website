import { createHash } from "node:crypto";
import {
  getFirestore,
  type Firestore,
  type DocumentData,
} from "firebase-admin/firestore";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { z } from "zod";

export type UtilitySource = "bookings" | "inquiries" | "payments";
const hash = (x: string) => createHash("sha256").update(x).digest("hex");
export function bookingUtilityKind(source: UtilitySource, d: DocumentData) {
  if (source === "inquiries")
    return d.customerId && d.leadId ? "enquiry-received" : null;
  if (source === "payments")
    return d.bookingId &&
      d.type === "refund" &&
      d.status === "refunded" &&
      d.paidAt
      ? "refund-processed"
      : null;
  if (
    !d.customerId ||
    !d.bookingNumber ||
    !Array.isArray(d.items) ||
    !d.items.length
  )
    return null;
  if (d.status === "cancelled") return "booking-cancelled";
  if (d.status === "pendingApproval") return "booking-requested";
  if (!d.approvedAt) return null;
  if (
    d.status === "confirmed" &&
    d.items.every((i: DocumentData) => i.itemStatus === "confirmed")
  )
    return "booking-confirmed";
  if (d.status === "processing") return "supplier-pending";
  if (d.status === "partiallyConfirmed") return "booking-changed";
  return null;
}
function bookingTerms(d: DocumentData) {
  return JSON.stringify(
    d.items?.map((i: DocumentData) => [
      i.id,
      i.itemStatus,
      i.description,
      i.dates,
      i.bookingRef,
      i.pnr,
    ]) ?? [],
  );
}
export function utilityEvent(
  source: UtilitySource,
  after: DocumentData,
  before?: DocumentData,
) {
  const kind = bookingUtilityKind(source, after);
  if (!kind) return null;
  if (!before || bookingUtilityKind(source, before) !== kind) return kind;
  return source === "bookings" &&
    ["booking-confirmed", "booking-changed"].includes(kind) &&
    bookingTerms(before) !== bookingTerms(after)
    ? "booking-changed"
    : null;
}
const templateSchema = z.object({
  category: z.literal("UTILITY"),
  approved: z.literal(true),
  name: z.string().regex(/^[a-z0-9_]{1,100}$/),
  language: z.string().regex(/^[a-z]{2,3}(?:_[A-Z]{2})?$/),
});
export function approvedUtility(org: string, kind: string) {
  if (
    process.env.TLC_BOOKING_WHATSAPP_ENABLED !== "true" ||
    org !== process.env.TLC_ORG_ID
  )
    return null;
  try {
    const config = templateSchema.safeParse(
      JSON.parse(process.env.TLC_WHATSAPP_UTILITY_TEMPLATES || "{}")[kind],
    );
    return config.success ? config.data : null;
  } catch {
    return null;
  }
}
export function permittedRecipient(
  customer: DocumentData | undefined,
  org: string,
  address: string,
) {
  const grant = customer?.bookingWhatsApp;
  return (
    customer?.orgId === org &&
    grant?.enabled === true &&
    grant.address === address &&
    /^\d{8,15}$/.test(address) &&
    (!customer.verifiedClientUid || customer.verifiedClientUid === grant.uid) &&
    customer.phones?.some((p: string) => p.replace(/\D/g, "") === address)
  );
}
function utilityStillMatchesKind(requested: string, current: string | null) {
  return (
    current !== null &&
    (requested === current ||
      (requested === "booking-changed" && current === "booking-confirmed"))
  );
}
export async function queueBookingUtility(
  db: Firestore,
  source: UtilitySource,
  id: string,
  kind: string,
  expected: DocumentData,
) {
  return db.runTransaction(async (tx) => {
    const d = (await tx.get(db.collection(source).doc(id))).data();
    if (
      !d ||
      d.orgId !== expected.orgId ||
      !approvedUtility(d.orgId, kind) ||
      !utilityStillMatchesKind(kind, bookingUtilityKind(source, d)) ||
      bookingUtilityKind(source, d) !== bookingUtilityKind(source, expected) ||
      (source === "bookings" && bookingTerms(d) !== bookingTerms(expected))
    )
      return false;
    const booking =
      source === "payments"
        ? (await tx.get(db.collection("bookings").doc(d.bookingId))).data()
        : d;
    if (!booking?.customerId || booking.orgId !== d.orgId) return false;
    const customer = (
        await tx.get(db.collection("customers").doc(booking.customerId))
      ).data(),
      address = customer?.bookingWhatsApp?.address;
    if (!permittedRecipient(customer, d.orgId, address)) return false;
    const site = URL.parse(process.env.TLC_SITE_URL ?? "");
    if (!site || site.protocol !== "https:" || site.username || site.password)
      return false;
    const thread = db
        .collection("conversations")
        .doc("whatsapp-" + hash(d.orgId + ":" + address).slice(0, 40)),
      ref = thread
        .collection("messages")
        .doc(
          "utility-" +
            hash(
              [
                source,
                id,
                kind,
                kind === "booking-changed" ? bookingTerms(d) : "",
              ].join("|"),
            ),
        );
    const [existing, msg] = await tx.getAll(thread, ref);
    if (msg.exists) return true;
    if (
      existing.exists &&
      (existing.get("customerId") !== booking.customerId ||
        existing.get("orgId") !== d.orgId ||
        existing.get("whatsappIdentityAmbiguous"))
    )
      return false;
    const date = new Date().toISOString(),
      items = booking.items ?? [],
      starts = items
        .map((i: DocumentData) => i.dates?.start)
        .filter(Boolean)
        .sort(),
      ends = items
        .map((i: DocumentData) => i.dates?.end)
        .filter(Boolean)
        .sort();
    const bookingId = source === "payments" ? d.bookingId : id;
    const portal =
      site.origin +
      (source === "inquiries"
        ? "/client"
        : "/client/bookings/" + encodeURIComponent(bookingId));
    // The voucher link always authenticates the recipient and validates the document again.
    const prefix = "bookings/" + d.orgId + "/" + bookingId + "/vouchers/";
    const voucher = (booking.documents ?? []).findIndex(
      (doc: DocumentData) =>
        doc.kind === "hotelVoucher" &&
        doc.status === "verified" &&
        typeof doc.storageRef === "string" &&
        doc.storageRef.startsWith(prefix) &&
        /^[\w.-]+$/.test(doc.storageRef.slice(prefix.length)),
    );

    const values = [
      String(customer?.name || "Traveller").split(/\s+/)[0],
      booking.bookingNumber || d.reference || id,
      starts.length ? starts[0] + " – " + ends.at(-1) : "See your enquiry",
      items
        .map((i: DocumentData) => i.description || i.kind)
        .filter((v: string, i: number, a: string[]) => a.indexOf(v) === i)
        .join(", ") || "Holiday enquiry",
      String(booking.travellers?.length ?? "See portal"),
      booking.paymentStatus || "See portal",
      voucher >= 0
        ? site.origin +
          "/api/client/bookings/" +
          encodeURIComponent(bookingId) +
          "/voucher/" +
          voucher
        : "See document status in your portal",
      site.origin + "/client#support",
      booking.cancellation?.completedAt
        ? "Cancellation completed " +
          String(booking.cancellation.completedAt).slice(0, 10)
        : booking.cancellation?.requestedAt
          ? "Cancellation requested " +
            String(booking.cancellation.requestedAt).slice(0, 10)
          : "See booking details",
      portal,
    ].map((x) => String(x).replace(/\s+/g, " ").slice(0, 256));
    if (!existing.exists)
      tx.create(thread, {
        id: thread.id,
        orgId: d.orgId,
        channel: "whatsapp",
        mode: "text",
        customerId: booking.customerId,
        whatsappAddress: address,
        status: "human",
        assignedUid: customer?.ownerUid || "unassigned",
        createdAt: date,
        updatedAt: date,
        lastMessageAt: date,
        participants: [
          { id: booking.customerId, type: "customer", displayName: values[0] },
        ],
      });
    tx.create(ref, {
      id: ref.id,
      orgId: d.orgId,
      conversationId: thread.id,
      direction: "outbound",
      from: { id: "tlc", type: "staff" },
      body: kind + " · " + values[1],
      purpose: kind,
      utility: {
        kind,
        source,
        sourceId: id,
        customerId: booking.customerId,
        terms: hash(bookingTerms(d)),
        bookingId: source === "payments" ? d.bookingId : id,
        values,
      },
      inputMode: "text",
      media: [],
      toolCalls: [],
      aiGenerated: false,
      deliveryStatus: "queued",
      sentAt: date,
      createdAt: date,
      updatedAt: date,
      createdBy: "booking-utility",
      updatedBy: "booking-utility",
    });
    return true;
  });
}
export function utilityStillCurrent(
  source: UtilitySource,
  d: DocumentData | undefined,
  u: DocumentData,
  org: string,
) {
  if (!d || d.orgId !== org) return false;
  const kind = bookingUtilityKind(source, d);
  return (
    (source === "payments" || d.customerId === u.customerId) &&
    (kind === u.kind ||
      (u.kind === "booking-changed" && kind === "booking-confirmed")) &&
    (source !== "bookings" || hash(bookingTerms(d)) === u.terms)
  );
}
const trigger = (source: UtilitySource) =>
  onDocumentWritten(
    { document: source + "/{id}", region: "asia-south1", retry: true },
    async (e) => {
      if (process.env.TLC_BOOKING_WHATSAPP_ENABLED !== "true") return;
      const after = e.data?.after.data();
      if (!after) return;
      const kind = utilityEvent(source, after, e.data?.before.data());
      if (kind)
        await queueBookingUtility(
          getFirestore(),
          source,
          e.params.id,
          kind,
          after,
        );
    },
  );
export const bookingUtilityChanged = trigger("bookings"),
  enquiryUtilityCreated = trigger("inquiries"),
  refundUtilityProcessed = trigger("payments");
