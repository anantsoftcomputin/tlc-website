import "server-only";
import { createHash } from "node:crypto";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import {
  hasPermission,
  isManagerRole,
  leadPriorities,
  leadStatuses,
} from "@tlc/shared";
import { z } from "zod";
import type { AdminUser } from "@/lib/auth/session";

const id = z.string().regex(/^[\w-]{1,160}$/);
export const leadActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update"),
    requestId: z.string().uuid(),
    status: z.enum(leadStatuses),
    priority: z.enum(leadPriorities),
    assignedUid: id.optional(),
    lostReason: z.string().trim().max(2000).optional(),
  }),
  z.object({
    action: z.literal("activity"),
    requestId: z.string().uuid(),
    type: z.enum(["note", "call", "email", "whatsapp"]),
    body: z.string().trim().min(1).max(10000),
  }),
  z.object({
    action: z.literal("reminder"),
    requestId: z.string().uuid(),
    title: z.string().trim().min(2).max(300),
    description: z.string().trim().max(3000).default(""),
    dueAt: z.string().datetime(),
  }),
  z.object({
    action: z.literal("reminder_status"),
    requestId: z.string().uuid(),
    taskId: id,
    status: z.enum(["completed", "cancelled"]),
  }),
  z.object({
    action: z.literal("message"),
    requestId: z.string().uuid(),
    channel: z.enum(["web", "email", "whatsapp"]),
    conversationId: id.optional(),
    body: z.string().trim().min(1).max(4000),
    notify: z.boolean().default(false),
  }),
]);
export type LeadAction = z.infer<typeof leadActionSchema>;
export class LeadActionError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
export function mayAccessLead(
  user: AdminUser,
  lead?: FirebaseFirestore.DocumentData,
) {
  return Boolean(
    lead &&
    lead.orgId === user.orgId &&
    (isManagerRole(user.role) ||
      lead.assignedUid === user.uid ||
      lead.assignedTo === user.uid),
  );
}
export type LeadReminder = {
  id: string;
  title: string;
  description: string;
  dueAt: string;
  status: "open" | "completed" | "cancelled";
  assignedUid: string;
};
export type LeadThread = {
  id: string;
  channel: string;
  summary: string;
  messages: {
    id: string;
    body: string;
    direction: string;
    sentAt: string;
    deliveryStatus: string;
    pushStatus?: string;
  }[];
};
export async function readLeadWorkspace(
  db: Firestore,
  user: AdminUser,
  leadId: string,
) {
  const lead = (await db.collection("leads").doc(leadId).get()).data();
  if (!mayAccessLead(user, lead))
    throw new LeadActionError("Lead not found or not assigned to you.", 404);
  const tasks = await db
    .collection("tasks")
    .where("orgId", "==", user.orgId)
    .where("leadId", "==", leadId)
    .limit(100)
    .get();
  const reminders: LeadReminder[] = tasks.docs
    .map((doc) => ({
      id: doc.id,
      title: String(doc.data().title),
      description: String(doc.data().description || ""),
      dueAt: String(doc.data().dueAt),
      status: doc.data().status,
      assignedUid: String(doc.data().assignedUid),
    }))
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const threads = lead?.customerId
    ? await db
        .collection("conversations")
        .where("orgId", "==", user.orgId)
        .where("customerId", "==", lead.customerId)
        .limit(50)
        .get()
    : null;
  const conversations: LeadThread[] = await Promise.all(
    (threads?.docs || [])
      .filter(
        (doc) =>
          isManagerRole(user.role) || doc.data().assignedUid === user.uid,
      )
      .sort((a, b) =>
        String(b.data().lastMessageAt || "").localeCompare(
          String(a.data().lastMessageAt || ""),
        ),
      )
      .slice(0, 8)
      .map(async (doc) => {
        const messages = await doc.ref
          .collection("messages")
          .orderBy("sentAt", "desc")
          .limit(40)
          .get();
        return {
          id: doc.id,
          channel: String(doc.data().channel),
          summary: String(doc.data().summary || "Client conversation"),
          messages: messages.docs
            .reverse()
            .filter(
              (message) =>
                message.data().orgId === user.orgId &&
                message.data().internal !== true,
            )
            .map((message) => ({
              id: message.id,
              body: String(message.data().body || ""),
              direction: String(message.data().direction),
              sentAt: String(message.data().sentAt),
              deliveryStatus: String(message.data().deliveryStatus || ""),
              ...(message.data().pushStatus
                ? { pushStatus: String(message.data().pushStatus) }
                : {}),
            })),
        };
      }),
  );
  return { reminders, conversations };
}

/** All lead mutations share one ownership check, audit entry and deterministic retry identity. */
export async function applyLeadAction(
  db: Firestore,
  user: AdminUser,
  leadId: string,
  action: LeadAction,
  now = new Date().toISOString(),
) {
  if (!hasPermission(user.role, "leads:write"))
    throw new LeadActionError("CRM write access required.", 403);
  const leadRef = db.collection("leads").doc(leadId);
  const activityRef = leadRef.collection("activities").doc(action.requestId);
  return db.runTransaction(async (tx) => {
    const [leadSnapshot, replay] = await Promise.all([
      tx.get(leadRef),
      tx.get(activityRef),
    ]);
    const lead = leadSnapshot.data();
    if (!mayAccessLead(user, lead))
      throw new LeadActionError("Lead not found or not assigned to you.", 404);
    const actionHash = createHash("sha256")
      .update(JSON.stringify(action))
      .digest("hex");
    if (replay.exists) {
      if (
        replay.data()?.createdBy !== user.uid ||
        replay.data()?.requestHash !== actionHash
      )
        throw new LeadActionError(
          "This request reference was already used for another action.",
          409,
        );
      return { ok: true, ...replay.data()?.result, replayed: true };
    }
    const updates: Record<string, unknown> = {
      updatedAt: now,
      updatedBy: user.uid,
    };
    let body = "";
    let type = "note";
    let result: {
      conversationId?: string;
      messageId?: string;
      taskId?: string;
      channel?: string;
      notify?: boolean;
      customerId?: string;
    } = {};
    if (action.action === "activity") {
      body = action.body;
      type = action.type;
      if (action.type !== "note" && !lead!.sla?.firstResponseAt)
        updates["sla.firstResponseAt"] = now;
    }
    if (action.action === "update") {
      if (action.status === "lost" && !action.lostReason)
        throw new LeadActionError("Please explain why this lead was lost.");
      if (action.assignedUid && action.assignedUid !== lead!.assignedUid) {
        if (!isManagerRole(user.role))
          throw new LeadActionError("Only a manager can reassign a lead.", 403);
        const owner = (
          await tx.get(db.collection("users").doc(action.assignedUid))
        ).data();
        if (
          !owner ||
          owner.orgId !== user.orgId ||
          owner.active === false ||
          owner.disabled === true ||
          ![
            "super_admin",
            "owner",
            "admin",
            "manager",
            "sales",
            "travel_consultant",
          ].includes(owner.role)
        )
          throw new LeadActionError(
            "Choose an active consultant in your organisation.",
          );
        const tasks = await tx.get(
          db
            .collection("tasks")
            .where("orgId", "==", user.orgId)
            .where("leadId", "==", leadId)
            .limit(100),
        );
        for (const task of tasks.docs)
          if (task.data().status === "open")
            tx.update(task.ref, {
              assignedUid: action.assignedUid,
              updatedAt: now,
              updatedBy: user.uid,
            });
        updates.assignedUid = action.assignedUid;
        updates.assignedTo = action.assignedUid;
      }
      Object.assign(updates, {
        status: action.status,
        priority: action.priority,
        lostReason:
          action.status === "lost" ? action.lostReason : FieldValue.delete(),
      });
      if (
        lead!.status === "new" &&
        action.status !== "new" &&
        !lead!.sla?.firstResponseAt
      )
        updates["sla.firstResponseAt"] = now;
      body = `Lead set to ${action.status}; ${action.priority} priority${action.assignedUid && action.assignedUid !== lead!.assignedUid ? "; ownership updated" : ""}.`;
      type = "statusChange";
    }
    if (action.action === "reminder" || action.action === "reminder_status") {
      const tasks = await tx.get(
        db
          .collection("tasks")
          .where("orgId", "==", user.orgId)
          .where("leadId", "==", leadId)
          .limit(100),
      );
      let open = tasks.docs
        .filter((doc) => doc.data().status === "open")
        .map((doc) => ({ id: doc.id, dueAt: String(doc.data().dueAt) }));
      if (action.action === "reminder") {
        if (Date.parse(action.dueAt) <= Date.parse(now))
          throw new LeadActionError(
            "Choose a future date and time for the reminder.",
          );
        if (tasks.size >= 100)
          throw new LeadActionError(
            "This lead has reached its reminder limit. Contact your administrator.",
          );
        const taskRef = db.collection("tasks").doc(`lead-${action.requestId}`);
        // Preserve an earlier follow-up created by the legacy lead editor.
        const legacyDue = lead!.sla?.nextFollowUpAt || lead!.nextFollowUpAt;
        if (
          tasks.empty &&
          typeof legacyDue === "string" &&
          Number.isFinite(Date.parse(legacyDue))
        ) {
          const legacy = db.collection("tasks").doc(`legacy-${leadId}`);
          tx.set(legacy, {
            id: legacy.id,
            orgId: user.orgId,
            leadId,
            title: "Previously scheduled follow-up",
            description: "Carried over from the lead record.",
            dueAt: legacyDue,
            status: "open",
            priority: lead!.priority || "normal",
            assignedUid: lead!.assignedUid || user.uid,
            entity: { type: "lead", id: leadId },
            createdAt: now,
            updatedAt: now,
            createdBy: user.uid,
            updatedBy: user.uid,
          });
          open.push({ id: legacy.id, dueAt: legacyDue });
        }
        tx.create(taskRef, {
          id: taskRef.id,
          orgId: user.orgId,
          leadId,
          title: action.title,
          description: action.description,
          dueAt: action.dueAt,
          assignedUid: lead!.assignedUid || user.uid,
          status: "open",
          priority: lead!.priority || "normal",
          entity: { type: "lead", id: leadId },
          createdAt: now,
          updatedAt: now,
          createdBy: user.uid,
          updatedBy: user.uid,
        });
        open.push({ id: taskRef.id, dueAt: action.dueAt });
        result = { taskId: taskRef.id };
        body = `Reminder scheduled: ${action.title}. Due ${action.dueAt}.`;
      } else {
        const task = tasks.docs.find((doc) => doc.id === action.taskId);
        if (!task)
          throw new LeadActionError("Reminder not found for this lead.", 404);
        if (task.data().status !== "open")
          throw new LeadActionError(
            "This reminder is already closed. Refresh the lead.",
            409,
          );
        tx.update(task.ref, {
          status: action.status,
          ...(action.status === "completed" ? { completedAt: now } : {}),
          updatedAt: now,
          updatedBy: user.uid,
        });
        open = open.filter((item) => item.id !== task.id);
        body = `Reminder ${action.status}: ${task.data().title}.`;
      }
      open.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
      updates["sla.nextFollowUpAt"] = open[0]?.dueAt || FieldValue.delete();
      updates.nextFollowUpAt = open[0]?.dueAt || FieldValue.delete();
      type = "followUp";
    }
    if (action.action === "message") {
      if (!lead!.customerId)
        throw new LeadActionError(
          "Link a customer record before sending a message.",
        );
      const customer = (
        await tx.get(db.collection("customers").doc(lead!.customerId))
      ).data();
      if (!customer || customer.orgId !== user.orgId)
        throw new LeadActionError("The linked customer is unavailable.", 404);
      let email = "";
      let phone = "";
      if (action.channel === "email") {
        email = String(customer.emails?.[0] || "")
          .trim()
          .toLowerCase();
        if (!z.email().safeParse(email).success)
          throw new LeadActionError(
            "Add a valid customer email address first.",
          );
      }
      if (action.channel === "whatsapp") {
        phone = String(customer.phones?.[0] || "").replace(/[^\d+]/g, "");
        if (!/^\+?[1-9]\d{7,14}$/.test(phone))
          throw new LeadActionError(
            "Add a valid international WhatsApp number first.",
          );
        phone = phone.replace(/^\+/, "");
      }
      const threadId =
        action.conversationId ||
        (action.channel === "web"
          ? `lead-${createHash("sha256").update(`${user.orgId}:${leadId}`).digest("hex").slice(0, 40)}`
          : `${action.channel}-${createHash("sha256")
              .update(`${user.orgId}:${email || phone}`)
              .digest("hex")
              .slice(0, 40)}`);
      const threadRef = db.collection("conversations").doc(threadId);
      const thread = await tx.get(threadRef);
      const parent = thread.data();
      if (
        parent &&
        (parent.orgId !== user.orgId ||
          parent.customerId !== lead!.customerId ||
          parent.channel !== action.channel ||
          (!isManagerRole(user.role) && parent.assignedUid !== user.uid))
      )
        throw new LeadActionError(
          "This conversation is not available for this lead.",
          403,
        );
      if (parent && action.channel === "email") {
        const address = String(parent.emailAddress || "")
          .toLowerCase()
          .trim();
        if (
          !(customer.emails || []).some(
            (value: unknown) => String(value).toLowerCase().trim() === address,
          )
        )
          throw new LeadActionError(
            "This conversation’s email is no longer linked to the customer. Start a new conversation using their current contact details.",
            409,
          );
        email = address;
      }
      if (parent && action.channel === "whatsapp") {
        const address = String(parent.whatsappAddress || "").replace(/\D/g, "");
        if (
          !address ||
          !(customer.phones || []).some(
            (value: unknown) => String(value).replace(/\D/g, "") === address,
          )
        )
          throw new LeadActionError(
            "This WhatsApp conversation is no longer linked to the customer’s current number.",
            409,
          );
        phone = address;
      }
      if (action.conversationId && !thread.exists)
        throw new LeadActionError("Conversation not found.", 404);
      if (
        action.channel === "whatsapp" &&
        !(
          Date.parse(String(parent?.whatsappWindowExpiresAt || "")) >
          Date.parse(now)
        )
      )
        throw new LeadActionError(
          "WhatsApp needs an active client conversation. Ask the client to message TLC first, use an approved template from Communications, or send this update to the secure TLC inbox.",
        );
      if (action.notify && action.channel !== "web")
        throw new LeadActionError(
          "Browser notifications accompany messages sent to the secure TLC inbox.",
        );
      const messageRef = threadRef.collection("messages").doc(action.requestId);
      const message = await tx.get(messageRef);
      if (message.exists)
        throw new LeadActionError("Message reference already exists.", 409);
      tx.set(
        threadRef,
        {
          ...(!thread.exists
            ? {
                id: threadId,
                orgId: user.orgId,
                customerId: lead!.customerId,
                leadId,
                channel: action.channel,
                mode: "text",
                participants: [
                  {
                    id: lead!.customerId,
                    type: "customer",
                    displayName: String(customer.name || "Traveller"),
                  },
                ],
                createdAt: now,
                createdBy: user.uid,
              }
            : {}),
          status: "human",
          assignedUid: parent?.assignedUid || lead!.assignedUid || user.uid,
          ...(email
            ? {
                emailAddress: email,
                emailSubject: "An update on your TLC holiday",
              }
            : {}),
          ...(phone ? { whatsappAddress: phone } : {}),
          summary: action.body.slice(0, 200),
          lastMessageAt: now,
          updatedAt: now,
          updatedBy: user.uid,
        },
        { merge: true },
      );
      tx.create(messageRef, {
        id: messageRef.id,
        orgId: user.orgId,
        conversationId: threadId,
        leadId,
        direction: "outbound",
        from: { id: user.uid, type: "staff" },
        body: action.body,
        inputMode: "text",
        media: [],
        deliveryStatus: action.channel === "web" ? "sent" : "queued",
        ...(action.notify ? { pushStatus: "pending" } : {}),
        aiGenerated: false,
        toolCalls: [],
        sentAt: now,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
        updatedBy: user.uid,
      });
      if (!lead!.sla?.firstResponseAt) updates["sla.firstResponseAt"] = now;
      body = `Client message ${action.channel === "web" ? "posted to the secure TLC inbox" : `queued for ${action.channel}`}${action.notify ? "; browser notification requested" : ""}.`;
      type = action.channel === "web" ? "note" : action.channel;
      result = {
        conversationId: threadId,
        messageId: messageRef.id,
        customerId: lead!.customerId,
        channel: action.channel,
        notify: action.notify,
      };
    }
    tx.update(leadRef, updates);
    tx.create(activityRef, {
      id: action.requestId,
      orgId: user.orgId,
      leadId,
      type,
      body,
      by: user.uid,
      ts: now,
      attachments: [],
      requestHash: actionHash,
      result,
      createdAt: now,
      updatedAt: now,
      createdBy: user.uid,
      updatedBy: user.uid,
    });
    tx.create(db.collection("auditLogs").doc(), {
      orgId: user.orgId,
      actorUid: user.uid,
      actorRole: user.role,
      action: `lead.${action.action}`,
      collection: "leads",
      docId: leadId,
      after: { ...result, activityId: action.requestId },
      ts: now,
      createdAt: now,
      updatedAt: now,
      createdBy: user.uid,
      updatedBy: user.uid,
    });
    return { ok: true, ...result, replayed: false };
  });
}
