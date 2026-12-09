import {
  approvedUtility,
  permittedRecipient,
  utilityStillCurrent,
} from "./booking-utility.js";
import { trustedWhatsAppThread, whatsappActor } from "./whatsapp-identity.js";
import { verifiedChannelContext } from "./channel-personalization.js";
import { renderEmail, type EmailTemplateData } from "@tlc/integrations";
import { createHash } from "node:crypto";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { deliveryStatusCanAdvance } from "./communication-policy.js";

export type ChannelCredentials = {
  whatsappToken?: string;
  whatsappPhoneId?: string;
  emailKey?: string;
  emailFrom?: string;
  emailReplyTo?: string;
  siteUrl?: string;
};
export async function queueCommunication(
  db: Firestore,
  conversationId: string,
  messageId: string,
) {
  const thread = db.collection("conversations").doc(conversationId);
  const messageRef = thread.collection("messages").doc(messageId);
  const ref = db
    .collection("communicationOutbox")
    .doc(createHash("sha256").update(messageRef.path).digest("hex"));
  await db.runTransaction(async (tx) => {
    const [message, conversation, existing] = await Promise.all([
      tx.get(messageRef),
      tx.get(thread),
      tx.get(ref),
    ]);
    const data = message.data(),
      parent = conversation.data();
    if (
      existing.exists ||
      data?.direction !== "outbound" ||
      data.deliveryStatus !== "queued" ||
      !["whatsapp", "email"].includes(parent?.channel) ||
      data.orgId !== parent?.orgId
    )
      return;
    tx.create(ref, {
      orgId: data.orgId,
      conversationId,
      messageId,
      status: "queued",
      nextAttemptAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
  });
  return ref.id;
}

export async function deliverCommunication(
  db: Firestore,
  id: string,
  credentials: ChannelCredentials,
  sender: typeof fetch = fetch,
) {
  const ref = db.collection("communicationOutbox").doc(id);
  const pending = (await ref.get()).data();
  const pendingMessage = pending
    ? (
        await db
          .collection("conversations")
          .doc(pending.conversationId)
          .collection("messages")
          .doc(pending.messageId)
          .get()
      ).data()
    : null;
  const verified =
    pendingMessage?.personalized && pending
      ? await verifiedChannelContext(db, pending.orgId, pending.conversationId)
      : null;
  const claim = await db.runTransaction(async (tx) => {
    const job = (await tx.get(ref)).data();
    if (
      !job ||
      (job.attempts > 0 && Date.parse(job.nextAttemptAt) > Date.now()) ||
      !["queued", "pending_configuration"].includes(job.status)
    )
      return null;
    const thread = db.collection("conversations").doc(job.conversationId);
    const messageRef = thread.collection("messages").doc(job.messageId);
    const [conversation, message] = await Promise.all([
      tx.get(thread),
      tx.get(messageRef),
    ]);
    const data = conversation.data(),
      row = message.data();
    if (
      !data ||
      !row ||
      data.orgId !== job.orgId ||
      row.orgId !== job.orgId ||
      row.direction !== "outbound"
    ) {
      tx.update(ref, { status: "rejected" });
      return null;
    }
    if (row.personalized) {
      const customer = row.personalizationCustomerId
        ? (
            await tx.get(
              db.collection("customers").doc(row.personalizationCustomerId),
            )
          ).data()
        : null;
      if (
        !verified ||
        verified.customerId !== row.personalizationCustomerId ||
        verified.verifiedUid !== row.personalizationVerifiedUid ||
        (data.channel === "whatsapp" && data.whatsappVerifiedMessageId
          ? !trustedWhatsAppThread(data, job.orgId) ||
            whatsappActor(job.orgId, data.customerId) !==
              row.personalizationVerifiedUid ||
            !customer?.phones?.some(
              (phone: string) =>
                phone.replace(/\D/g, "") === data.whatsappAddress,
            )
          : data.verifiedClientUid !== row.personalizationVerifiedUid) ||
        !(
          Date.parse(row.personalizationEvidenceExpiresAt || "") > Date.now()
        ) ||
        customer?.orgId !== job.orgId ||
        customer?.communicationPreferences?.personalization !== true
      ) {
        tx.update(ref, { status: "cancelled" });
        tx.update(messageRef, {
          deliveryStatus: "cancelled",
          deliveryError:
            "Personalisation permission, verified connection or price evidence expired. Request a new secure connection or refresh the trip.",
        });
        return null;
      }
    }
    let template;
    if (row.utility) {
      const u = row.utility;
      const [customer, source] = await tx.getAll(
        db.collection("customers").doc(u.customerId),
        db.collection(u.source).doc(u.sourceId),
      );
      const booking =
        u.source === "payments" && source.get("bookingId") === u.bookingId
          ? (await tx.get(db.collection("bookings").doc(u.bookingId))).data()
          : source.data();
      template = approvedUtility(job.orgId, u.kind);
      if (
        !booking ||
        booking.customerId !== u.customerId ||
        booking.orgId !== job.orgId ||
        !template ||
        data.channel !== "whatsapp" ||
        data.customerId !== u.customerId ||
        data.whatsappIdentityAmbiguous ||
        !permittedRecipient(customer.data(), job.orgId, data.whatsappAddress) ||
        !utilityStillCurrent(u.source, source.data(), u, job.orgId)
      ) {
        tx.update(ref, { status: "cancelled" });
        tx.update(messageRef, {
          deliveryStatus: "cancelled",
          deliveryError: "Booking, template or recipient permission changed.",
        });
        return null;
      }
      if (u.source !== "inquiries")
        row.utility.values[5] = String(booking.paymentStatus || "See portal");
    }
    const ready =
      data.channel === "whatsapp"
        ? credentials.whatsappToken && credentials.whatsappPhoneId
        : data.channel === "email" &&
          credentials.emailKey &&
          credentials.emailFrom;
    if (!ready) {
      tx.update(ref, {
        status: "pending_configuration",
        nextAttemptAt: new Date(Date.now() + 300000).toISOString(),
      });
      tx.update(messageRef, { deliveryStatus: "pending_configuration" });
      return null;
    }
    if (
      data.channel === "whatsapp" &&
      !template &&
      !(Date.parse(data.whatsappWindowExpiresAt) > Date.now())
    ) {
      tx.update(ref, { status: "failed" });
      tx.update(messageRef, {
        deliveryStatus: "failed",
        deliveryError:
          "Service window expired. Use an approved WhatsApp template.",
      });
      return null;
    }
    if (
      row.from?.type === "bot" &&
      row.aiGenerated &&
      ((data.status === "human" && !row.handover) || data.status === "closed")
    ) {
      tx.update(ref, { status: "cancelled" });
      tx.update(messageRef, { deliveryStatus: "cancelled" });
      return null;
    }
    tx.update(ref, {
      status: "sending",
      startedAt: new Date().toISOString(),
      nextAttemptAt: new Date(Date.now() + 300000).toISOString(),
    });
    tx.update(messageRef, { deliveryStatus: "sending" });
    return {
      data,
      row,
      messageRef,
      template,
      attempts: Number(job.attempts ?? 0),
    };
  });
  if (!claim) return;
  const { data, row, messageRef, template } = claim;
  const whatsapp = data.channel === "whatsapp";
  let email;
  if (!whatsapp) {
    try {
      email = renderEmail(
        String(row.emailTemplateId || "support-reply"),
        {
          ...((row.emailData as EmailTemplateData) || {}),
          ...(!row.emailTemplateId
            ? {
                subject: `Re: ${data.emailSubject || "Your TLC holiday"}`,
                message: String(row.body || ""),
              }
            : {}),
        },
        { siteUrl: credentials.siteUrl },
      );
    } catch {
      const batch = db.batch();
      batch.update(ref, {
        status: "failed",
        finishedAt: new Date().toISOString(),
      });
      batch.update(messageRef, {
        deliveryStatus: "failed",
        deliveryError:
          "Email template data is invalid. Correct the message before resending.",
      });
      await batch.commit();
      return;
    }
  }
  try {
    const response = await sender(
      whatsapp
        ? `https://graph.facebook.com/v23.0/${credentials.whatsappPhoneId}/messages`
        : "https://api.resend.com/emails",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(20000),
        headers: {
          authorization: `Bearer ${whatsapp ? credentials.whatsappToken : credentials.emailKey}`,
          "content-type": "application/json",
          ...(!whatsapp ? { "Idempotency-Key": `conversation-${id}` } : {}),
        },
        body: JSON.stringify(
          whatsapp
            ? {
                messaging_product: "whatsapp",
                to: data.whatsappAddress,
                ...(template
                  ? {
                      type: "template",
                      template: {
                        name: template.name,
                        language: { code: template.language },
                        components: [
                          {
                            type: "body",
                            parameters: row.utility.values.map(
                              (text: string) => ({ type: "text", text }),
                            ),
                          },
                        ],
                      },
                    }
                  : { type: "text", text: { body: row.body.slice(0, 4096) } }),
              }
            : {
                from: credentials.emailFrom,
                to: [data.emailAddress],
                subject: email!.subject,
                text: email!.text,
                html: email!.html,
                ...(credentials.emailReplyTo
                  ? { reply_to: credentials.emailReplyTo }
                  : {}),
              },
        ),
      },
    );
    if (template && response.status === 429 && claim.attempts < 3) {
      const batch = db.batch();
      batch.update(ref, {
        status: "queued",
        attempts: claim.attempts + 1,
        nextAttemptAt: new Date(
          Date.now() + 60000 * 2 ** claim.attempts,
        ).toISOString(),
      });
      batch.update(messageRef, { deliveryStatus: "queued" });
      await batch.commit();
      return;
    }
    const payload = (await response.json()) as {
      messages?: { id: string }[];
      id?: string;
    };
    const externalId = whatsapp ? payload.messages?.[0]?.id : payload.id;
    const status =
      response.ok && externalId
        ? "sent"
        : response.status >= 500 || response.ok
          ? "unknown"
          : "failed";
    const batch = db.batch();
    batch.update(ref, { status, finishedAt: new Date().toISOString() });
    batch.update(messageRef, {
      deliveryStatus: status,
      ...(externalId
        ? { externalId }
        : {
            deliveryError:
              status === "unknown"
                ? "Provider outcome uncertain. Check delivery before retrying."
                : `Provider rejected message (${response.status}).`,
          }),
      updatedAt: new Date().toISOString(),
    });
    if (externalId)
      batch.set(
        db
          .collection("communicationReceipts")
          .doc(
            createHash("sha256")
              .update(`${data.channel}:${externalId}`)
              .digest("hex"),
          ),
        {
          orgId: data.orgId,
          channel: data.channel,
          externalId,
          messagePath: messageRef.path,
          outboxId: id,
          status,
        },
      );
    await batch.commit();
    if (externalId)
      await recordCommunicationStatus(
        db,
        data.channel,
        externalId,
        status,
        data.orgId,
      );
  } catch {
    // Meta has no delivery idempotency guarantee: retrying an uncertain send can duplicate it.
    await db.runTransaction(async (tx) => {
      const job = await tx.get(ref);
      if (job.data()?.status !== "sending") return;
      tx.update(ref, { status: "unknown" });
      tx.update(messageRef, {
        deliveryStatus: "unknown",
        deliveryError:
          "Delivery could not be confirmed. Check provider status before resending.",
      });
    });
  }
}

export async function recordCommunicationStatus(
  db: Firestore,
  channel: "email" | "whatsapp",
  externalId: string,
  status: string,
  orgId: string,
) {
  const id = createHash("sha256")
    .update(`${channel}:${externalId}`)
    .digest("hex");
  const ref = db.collection("communicationReceipts").doc(id);
  const pending = db.collection("communicationStatusEvents").doc(id);
  await db.runTransaction(async (tx) => {
    const [receiptDoc, waiting] = await Promise.all([
      tx.get(ref),
      tx.get(pending),
    ]);
    const receipt = receiptDoc.data();
    const next =
      waiting.exists && deliveryStatusCanAdvance(status, waiting.data()!.status)
        ? waiting.data()!.status
        : status;
    if (!receipt) {
      tx.set(pending, {
        orgId,
        channel,
        externalId,
        status: next,
        receivedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 7 * 86400000),
      });
      return;
    }
    if (receipt.orgId !== orgId) return;
    if (!deliveryStatusCanAdvance(receipt.status, next)) {
      if (waiting.exists) tx.delete(pending);
      return;
    }
    tx.update(ref, { status: next });
    if (receipt.outboxId)
      tx.update(db.collection("communicationOutbox").doc(receipt.outboxId), {
        status: next,
      });
    tx.update(db.doc(receipt.messagePath), {
      ...(receipt.campaignId ? { status: next } : { deliveryStatus: next }),
      updatedAt: new Date().toISOString(),
    });
    if (
      receipt.campaignId &&
      ["delivered", "read"].includes(next) &&
      !["delivered", "read"].includes(receipt.status)
    )
      tx.update(db.collection("campaigns").doc(receipt.campaignId), {
        "stats.delivered": FieldValue.increment(1),
      });
    if (waiting.exists) tx.delete(pending);
  });
}
