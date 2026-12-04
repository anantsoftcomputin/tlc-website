import "server-only";
import { createHash } from "node:crypto";
import * as webpush from "web-push";
import { z } from "zod";
import type { Firestore } from "firebase-admin/firestore";

export function allowedPushEndpoint(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (!url.port || url.port === "443") &&
      !url.hash &&
      (url.hostname === "fcm.googleapis.com" ||
        url.hostname === "web.push.apple.com" ||
        url.hostname.endsWith(".push.services.mozilla.com") ||
        url.hostname.endsWith(".notify.windows.com"))
    );
  } catch {
    return false;
  }
}
export const pushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .max(2000)
    .refine(allowedPushEndpoint, "Unsupported notification service."),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{20,30}$/),
  }),
});
export const subscriptionId = (endpoint: string) =>
  createHash("sha256").update(endpoint).digest("hex");

/** VAPID signing keys stay in a server-only, encrypted-at-rest Firestore collection. */
export async function orgPushKeys(db: Firestore, orgId: string) {
  const ref = db.collection("orgPushKeys").doc(orgId);
  return db.runTransaction(async (tx) => {
    const existing = (await tx.get(ref)).data();
    if (existing?.publicKey && existing?.privateKey)
      return {
        publicKey: String(existing.publicKey),
        privateKey: String(existing.privateKey),
      };
    const keys = webpush.generateVAPIDKeys();
    tx.create(ref, { orgId, ...keys, createdAt: new Date().toISOString() });
    return keys;
  });
}

/** Message persistence succeeds even if a device is unavailable; delivery is separately reported. */
export async function notifyLeadClient(
  db: Firestore,
  input: {
    orgId: string;
    customerId: string;
    conversationId: string;
    messageId: string;
  },
  send = webpush.sendNotification,
) {
  const messageRef = db
    .collection("conversations")
    .doc(input.conversationId)
    .collection("messages")
    .doc(input.messageId);
  const claimed = await db.runTransaction(async (tx) => {
    const message = (await tx.get(messageRef)).data();
    if (
      !message ||
      message.orgId !== input.orgId ||
      message.pushStatus !== "pending"
    )
      return {
        claimed: false,
        status: String(message?.pushStatus || "not_requested"),
      };
    tx.update(messageRef, {
      pushStatus: "sending",
      pushAttemptedAt: new Date().toISOString(),
    });
    return { claimed: true, status: "sending" };
  });
  if (!claimed.claimed) return claimed.status;
  try {
    const devices = await db
      .collection("pushSubscriptions")
      .where(
        "customerScopes",
        "array-contains",
        JSON.stringify([input.orgId, input.customerId]),
      )
      .limit(20)
      .get();
    if (devices.empty) {
      await messageRef.update({ pushStatus: "no_devices" });
      return "no_devices";
    }
    const keys = await orgPushKeys(db, input.orgId);
    const payload = JSON.stringify({
      title: "An update from TLC Holidays",
      body: "Your travel expert has sent you a message. Open your secure inbox to read it.",
      url: "/client/messages",
      tag: `tlc-${input.messageId}`,
    });
    const outcomes = await Promise.all(
      devices.docs.map(async (device) => {
        const data = device.data();
        if (data.orgId !== input.orgId) return false;
        if (!allowedPushEndpoint(String(data.subscription?.endpoint || "")))
          return false;
        try {
          await send(data.subscription, payload, {
            vapidDetails: { subject: "mailto:info@tlcholidays.in", ...keys },
            TTL: 3600,
            urgency: "normal",
            timeout: 8000,
          });
          return true;
        } catch (error) {
          if (
            [404, 410].includes(
              Number((error as { statusCode?: number }).statusCode),
            )
          )
            await device.ref.delete();
          return false;
        }
      }),
    );
    const delivered = outcomes.filter(Boolean).length;
    const status = delivered
      ? delivered === outcomes.length
        ? "accepted"
        : "partial"
      : "failed";
    await messageRef.update({
      pushStatus: status,
      pushAcceptedDevices: delivered,
      pushUpdatedAt: new Date().toISOString(),
    });
    return status;
  } catch {
    await messageRef.update({ pushStatus: "failed" }).catch(() => {});
    return "failed";
  }
}
