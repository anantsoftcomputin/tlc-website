import { alertSchema } from "@tlc/shared";
import type { Firestore, Transaction } from "firebase-admin/firestore";
export function experienceAlert(
  tx: Transaction,
  db: Firestore,
  orgId: string,
  entityId: string,
  ruleKey: string,
  reasoning: string,
  severity: "HIGH" | "MEDIUM",
  details: Record<string, string | number>,
  uid: string,
  ts: string,
) {
  const ref = db.collection("alerts").doc();
  tx.create(
    ref,
    alertSchema.parse({
      id: ref.id,
      orgId,
      severity,
      ruleKey,
      reasoning,
      entity: { type: "experience", id: entityId },
      status: "open",
      dedupeKey: ruleKey + ":" + entityId,
      evidence: Object.entries(details).map(([label, value]) => ({
        label,
        value,
        observedAt: ts,
      })),
      createdAt: ts,
      updatedAt: ts,
      createdBy: uid,
      updatedBy: uid,
    }),
  );
}
