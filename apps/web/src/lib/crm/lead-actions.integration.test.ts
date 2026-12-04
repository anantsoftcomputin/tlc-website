import { randomUUID, createHash } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { applyLeadAction, readLeadWorkspace } from "./lead-actions";
import { notifyLeadClient } from "../notifications/web-push";
import type { AdminUser } from "@/lib/auth/session";

describe.skipIf(process.env.CRM_VERIFY_EMULATOR !== "1")(
  "integrated lead workspace",
  () => {
    beforeAll(() => {
      if (
        process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080" ||
        !String(process.env.GCLOUD_PROJECT).startsWith("demo-")
      )
        throw new Error("Demo emulator required");
      if (!getApps().length) initializeApp({ projectId: "demo-tlc-holidays" });
    });
    async function fixture() {
      const db = getFirestore();
      const orgId = `crm-test-${randomUUID()}`;
      const leadId = randomUUID();
      const customerId = randomUUID();
      const owner: AdminUser = { uid: `${orgId}-owner`, role: "owner", orgId };
      const consultant: AdminUser = {
        uid: `${orgId}-sales`,
        role: "sales",
        orgId,
      };
      await db
        .collection("users")
        .doc(consultant.uid)
        .set({ orgId, role: "sales", active: true });
      await db
        .collection("customers")
        .doc(customerId)
        .set({
          orgId,
          name: "Demo traveller",
          emails: ["traveller@example.test"],
          phones: ["+919999999999"],
        });
      await db
        .collection("leads")
        .doc(leadId)
        .set({
          orgId,
          customerId,
          title: "A personal holiday",
          status: "new",
          priority: "normal",
          assignedUid: consultant.uid,
          sla: {},
        });
      return { db, orgId, leadId, customerId, owner, consultant };
    }
    it("persists private notes once and rejects changed payloads reusing the request ID", async () => {
      const f = await fixture();
      const action = {
        action: "activity" as const,
        requestId: randomUUID(),
        type: "note" as const,
        body: "PRIVATE team context",
      };
      await applyLeadAction(f.db, f.consultant, f.leadId, action);
      expect(
        (await applyLeadAction(f.db, f.consultant, f.leadId, action)).replayed,
      ).toBe(true);
      expect(
        (await f.db.collection(`leads/${f.leadId}/activities`).get()).size,
      ).toBe(1);
      expect(
        (await readLeadWorkspace(f.db, f.consultant, f.leadId)).conversations,
      ).toEqual([]);
      await expect(
        applyLeadAction(f.db, f.consultant, f.leadId, {
          ...action,
          body: "Changed",
        }),
      ).rejects.toThrow(/already used/);
    });
    it("prevents cross-tenant, unassigned and read-only edits", async () => {
      const f = await fixture();
      const action = {
        action: "activity" as const,
        requestId: randomUUID(),
        type: "note" as const,
        body: "Should fail",
      };
      for (const user of [
        { ...f.consultant, orgId: "other-org" },
        { ...f.consultant, uid: "different-consultant" },
        { ...f.consultant, role: "readonly" as const },
      ])
        await expect(
          applyLeadAction(f.db, user, f.leadId, action),
        ).rejects.toThrow();
      expect(
        (await f.db.collection(`leads/${f.leadId}/activities`).get()).empty,
      ).toBe(true);
    });
    it("keeps the earliest reminder in dashboard follow-ups and advances it when completed", async () => {
      const f = await fixture();
      const soon = new Date(Date.now() + 3600000).toISOString();
      const later = new Date(Date.now() + 7200000).toISOString();
      const make = (dueAt: string) => ({
        action: "reminder" as const,
        requestId: randomUUID(),
        title: "Review the proposal",
        description: "Prepare options",
        dueAt,
      });
      await applyLeadAction(f.db, f.consultant, f.leadId, make(later));
      const first = await applyLeadAction(
        f.db,
        f.consultant,
        f.leadId,
        make(soon),
      );
      expect(
        (await f.db.doc(`leads/${f.leadId}`).get()).data()?.sla.nextFollowUpAt,
      ).toBe(soon);
      await applyLeadAction(f.db, f.consultant, f.leadId, {
        action: "reminder_status",
        requestId: randomUUID(),
        taskId: first.taskId!,
        status: "completed",
      });
      expect(
        (await f.db.doc(`leads/${f.leadId}`).get()).data()?.sla.nextFollowUpAt,
      ).toBe(later);
      await expect(
        applyLeadAction(
          f.db,
          f.consultant,
          f.leadId,
          make(new Date(Date.now() - 1000).toISOString()),
        ),
      ).rejects.toThrow(/future/);
    });
    it("preserves a legacy follow-up and moves open reminders with ownership", async () => {
      const f = await fixture();
      const legacy = new Date(Date.now() + 3600000).toISOString();
      await f.db
        .doc(`leads/${f.leadId}`)
        .update({ "sla.nextFollowUpAt": legacy });
      await applyLeadAction(f.db, f.consultant, f.leadId, {
        action: "reminder",
        requestId: randomUUID(),
        title: "Second follow-up",
        description: "",
        dueAt: new Date(Date.now() + 7200000).toISOString(),
      });
      expect(
        (await readLeadWorkspace(f.db, f.owner, f.leadId)).reminders,
      ).toHaveLength(2);
      const next = `${f.orgId}-next`;
      await f.db
        .doc(`users/${next}`)
        .set({ orgId: f.orgId, role: "sales", active: true });
      const update = {
        action: "update" as const,
        requestId: randomUUID(),
        status: "contacted" as const,
        priority: "high" as const,
        assignedUid: next,
      };
      await expect(
        applyLeadAction(f.db, f.consultant, f.leadId, update),
      ).rejects.toThrow(/manager/);
      await applyLeadAction(f.db, f.owner, f.leadId, update);
      expect(
        (await readLeadWorkspace(f.db, f.owner, f.leadId)).reminders.every(
          (task) => task.assignedUid === next,
        ),
      ).toBe(true);
      await expect(
        readLeadWorkspace(f.db, f.consultant, f.leadId),
      ).rejects.toThrow(/not assigned/);
    });
    it("posts a client message in a separate conversation and reports no subscribed devices honestly", async () => {
      const f = await fixture();
      const action = {
        action: "message" as const,
        requestId: randomUUID(),
        channel: "web" as const,
        body: "Your holiday options are ready to discuss.",
        notify: true,
      };
      const result = await applyLeadAction(
        f.db,
        f.consultant,
        f.leadId,
        action,
      );
      expect(
        (await applyLeadAction(f.db, f.consultant, f.leadId, action))
          .conversationId,
      ).toBe(result.conversationId);
      const state = await readLeadWorkspace(f.db, f.consultant, f.leadId);
      expect(state.conversations[0].messages).toHaveLength(1);
      expect(state.conversations[0].messages[0].body).toBe(action.body);
      expect(
        await notifyLeadClient(f.db, {
          orgId: f.orgId,
          customerId: f.customerId,
          conversationId: result.conversationId!,
          messageId: result.messageId!,
        }),
      ).toBe("no_devices");
    });
    it("queues email with the fields required by the existing delivery worker and blocks WhatsApp outside its service window", async () => {
      const f = await fixture();
      const result = await applyLeadAction(f.db, f.owner, f.leadId, {
        action: "message",
        requestId: randomUUID(),
        channel: "email",
        body: "A personal update",
        notify: false,
      });
      const thread = (
        await f.db.doc(`conversations/${result.conversationId}`).get()
      ).data();
      expect(thread?.emailAddress).toBe("traveller@example.test");
      expect(
        (
          await f.db
            .doc(
              `conversations/${result.conversationId}/messages/${result.messageId}`,
            )
            .get()
        ).data()?.deliveryStatus,
      ).toBe("queued");
      await expect(
        applyLeadAction(f.db, f.owner, f.leadId, {
          action: "message",
          requestId: randomUUID(),
          channel: "whatsapp",
          body: "A personal update",
          notify: false,
        }),
      ).rejects.toThrow(/active client conversation/);
    });
    it("sends one discreet push through the provider adapter and removes expired devices", async () => {
      const f = await fixture();
      const action = {
        action: "message" as const,
        requestId: randomUUID(),
        channel: "web" as const,
        body: "PRIVATE MESSAGE CONTENT",
        notify: true,
      };
      const result = await applyLeadAction(
        f.db,
        f.consultant,
        f.leadId,
        action,
      );
      const scope = JSON.stringify([f.orgId, f.customerId]);
      await f.db
        .doc(`pushSubscriptions/${randomUUID()}`)
        .set({
          orgId: f.orgId,
          customerScopes: [scope],
          subscription: {
            endpoint: "https://fcm.googleapis.com/fcm/send/fixture-device",
            keys: {},
          },
        });
      const expiredRef = f.db.doc(`pushSubscriptions/${randomUUID()}`);
      await expiredRef.set({
        orgId: f.orgId,
        customerScopes: [scope],
        subscription: {
          endpoint: "https://fcm.googleapis.com/fcm/send/expired-device",
          keys: {},
        },
      });
      const sender = vi.fn(async (subscription: { endpoint: string }) => {
        if (subscription.endpoint.endsWith("expired-device"))
          throw { statusCode: 410 };
        return { statusCode: 201, body: "", headers: {} };
      });
      const input = {
        orgId: f.orgId,
        customerId: f.customerId,
        conversationId: result.conversationId!,
        messageId: result.messageId!,
      };
      expect(await notifyLeadClient(f.db, input, sender)).toBe("partial");
      expect(sender).toHaveBeenCalledTimes(2);
      expect(
        sender.mock.calls.every(
          (call) => !JSON.stringify(call).includes(action.body),
        ),
      ).toBe(true);
      expect((await expiredRef.get()).exists).toBe(false);
      await notifyLeadClient(f.db, input, sender);
      expect(sender).toHaveBeenCalledTimes(2);
    });
    it("keeps an existing email conversation bound to its correct current address", async () => {
      const f = await fixture();
      await f.db
        .doc(`customers/${f.customerId}`)
        .update({ emails: ["primary@example.test", "secondary@example.test"] });
      const conversationId = randomUUID();
      await f.db
        .doc(`conversations/${conversationId}`)
        .set({
          orgId: f.orgId,
          customerId: f.customerId,
          channel: "email",
          emailAddress: "secondary@example.test",
          assignedUid: f.consultant.uid,
        });
      const action = {
        action: "message" as const,
        requestId: randomUUID(),
        channel: "email" as const,
        conversationId,
        body: "Reply to the selected address",
        notify: false,
      };
      await applyLeadAction(f.db, f.consultant, f.leadId, action);
      expect(
        (await f.db.doc(`conversations/${conversationId}`).get()).data()
          ?.emailAddress,
      ).toBe("secondary@example.test");
      await f.db
        .doc(`customers/${f.customerId}`)
        .update({ emails: ["primary@example.test"] });
      await expect(
        applyLeadAction(f.db, f.consultant, f.leadId, {
          ...action,
          requestId: randomUUID(),
        }),
      ).rejects.toThrow(/no longer linked/);
    });
    it("accepts an active existing WhatsApp thread without fabricating a messaging window", async () => {
      const f = await fixture();
      const address = "919999999999";
      const threadId = `whatsapp-${createHash("sha256").update(`${f.orgId}:${address}`).digest("hex").slice(0, 40)}`;
      await f.db
        .doc(`conversations/${threadId}`)
        .set({
          orgId: f.orgId,
          customerId: f.customerId,
          channel: "whatsapp",
          assignedUid: f.consultant.uid,
          whatsappWindowExpiresAt: new Date(Date.now() + 3600000).toISOString(),
          whatsappAddress: address,
        });
      const result = await applyLeadAction(f.db, f.consultant, f.leadId, {
        action: "message",
        requestId: randomUUID(),
        channel: "whatsapp",
        body: "Hello again",
        notify: false,
      });
      expect(result.conversationId).toBe(threadId);
      expect(
        (await f.db.doc(`conversations/${threadId}`).get()).data()
          ?.whatsappAddress,
      ).toBe(address);
    });
  },
);
