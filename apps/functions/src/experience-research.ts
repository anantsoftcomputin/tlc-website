import { experienceAlert } from "./experience-alert.js";
import { createHash, randomUUID } from "node:crypto";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onCall } from "./secure-call.js";
import { HttpsError } from "firebase-functions/v2/https";
import {
  partnerBatch,
  type PartnerBatch,
  experienceKey,
  hasPermission,
  orgIdSchema,
  userRoleSchema,
} from "@tlc/shared";
import { AuthorizedExportProvider } from "@tlc/integrations";
import { z } from "zod";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const feedPolicy = z.object({
  action: z.literal("configureFeed"),
  provider: experienceKey,
  destination: experienceKey,
  authorization: z.string().trim().min(1).max(180),
  permissionExpiresAt: z.iso.datetime(),
  dailyPages: z.number().int().min(1).max(500),
  intervalHours: z.number().int().min(1).max(720),
  enabled: z.boolean(),
});
const jobs = "experienceResearchJobs";
const leaseMs = 60000;
const commands = z.discriminatedUnion("action", [
  feedPolicy,
  z.object({
    action: z.literal("submit"),
    batch: partnerBatch,
    pageBudget: z.number().int().min(1).max(100).default(20),
  }),
  z.object({
    action: z.literal("resume"),
    jobId: z.string().regex(/^[a-f0-9]{64}$/),
    extraPages: z.number().int().min(1).max(100),
  }),
  z.object({
    action: z.literal("step"),
    jobId: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  z.object({
    action: z.literal("cancel"),
    jobId: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  z.object({
    action: z.literal("review"),
    reviewId: z.string().regex(/^[a-f0-9]{64}$/),
    decision: z.enum(["accept", "reject"]),
    fields: z.array(z.string().max(50)).max(22).default([]),
    reason: z.string().trim().min(1).max(500),
  }),
]);
const stamp = (uid: string, now: number) => ({
  updatedBy: uid,
  updatedAt: new Date(now).toISOString(),
});
const created = (uid: string, now: number) => ({
  ...stamp(uid, now),
  createdBy: uid,
  createdAt: new Date(now).toISOString(),
});
export async function researchCommand(
  db: Firestore,
  org: string,
  uid: string,
  input: unknown,
) {
  orgIdSchema.parse(org);
  const c = commands.parse(input),
    now = Date.now();
  const root = db.collection("orgs").doc(org);
  if (c.action === "configureFeed") {
    const id = hash(org + "|" + c.provider + "|" + c.destination),
      ref = db.collection("experienceSourcePolicies").doc(id);
    await db.runTransaction(async (tx) => {
      const previous = (await tx.get(ref)).data();
      tx.set(ref, {
        ...c,
        id,
        orgId: org,
        due: c.enabled ? now : null,
        failures: 0,
        ...created(uid, now),
        createdAt: previous?.createdAt ?? new Date(now).toISOString(),
        createdBy: previous?.createdBy ?? uid,
      });
      tx.create(db.collection("auditLogs").doc(), {
        orgId: org,
        action: "experience.source.configure",
        docId: id,
        actorUid: uid,
        ts: new Date(now).toISOString(),
        ...created(uid, now),
      });
    });
    return { id };
  }
  if (c.action === "submit") {
    if (
      (c.batch.provider.startsWith("synthetic-") ||
        c.batch.records.some((r) =>
          r.experience.evidence.some((e) =>
            new URL(e.sourceUrl).hostname.endsWith(".invalid"),
          ),
        )) &&
      process.env.FUNCTIONS_EMULATOR !== "true"
    )
      throw new Error("Synthetic exports are for the demo emulator only.");
    const body = JSON.stringify(c.batch);
    if (Buffer.byteLength(body) > 450000)
      throw new Error("Split this export into smaller batches.");
    const id = hash(org + "|" + body),
      ref = db.collection(jobs).doc(id);
    await db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return;
      tx.create(ref, {
        id,
        orgId: org,
        provider: c.batch.provider,
        authorization: c.batch.authorization,
        destination: c.batch.destination,
        status: "queued",
        cursor: 0,
        attempts: 0,
        pages: 0,
        pageBudget: c.pageBudget,
        due: now,
        processed: 0,
        ...created(uid, now),
      });
      tx.create(ref.collection("input").doc("export"), c.batch);
      tx.create(ref.collection("events").doc(), {
        type: "submitted",
        ...created(uid, now),
      });
    });
    return { id };
  }
  if (c.action === "step") {
    if ((await db.collection(jobs).doc(c.jobId).get()).get("orgId") !== org)
      throw new Error("Job unavailable.");
    await processResearchPage(db, c.jobId);
    return { id: c.jobId };
  }
  if (c.action === "resume") {
    const ref = db.collection(jobs).doc(c.jobId);
    await db.runTransaction(async (tx) => {
      const j = (await tx.get(ref)).data();
      if (j?.orgId !== org || !["dead", "cancelled"].includes(j.status))
        throw new Error("Choose a stopped job in your organization.");
      tx.update(ref, {
        pageBudget: j.pages + c.extraPages,
        attempts: 0,
        due: now,
        status: "queued",
        lease: null,
        ...stamp(uid, now),
      });
      tx.create(ref.collection("events").doc(), {
        type: "resumed",
        extraPages: c.extraPages,
        ...created(uid, now),
      });
    });
    return { id: c.jobId };
  }
  if (c.action === "cancel") {
    const ref = db.collection(jobs).doc(c.jobId);
    await db.runTransaction(async (tx) => {
      const job = (await tx.get(ref)).data();
      if (job?.orgId !== org) throw new Error("Job unavailable.");
      if (["complete", "cancelled", "dead"].includes(job.status)) return;
      tx.update(ref, {
        status: "cancelled",
        due: null,
        lease: null,
        ...stamp(uid, now),
      });
      tx.create(ref.collection("events").doc(), {
        type: "cancelled",
        ...created(uid, now),
      });
    });
    return { id: c.jobId };
  }
  const ref = root.collection("experienceReviewQueue").doc(c.reviewId);
  await db.runTransaction(async (tx) => {
    const review = (await tx.get(ref)).data();
    if (!review || review.orgId !== org) throw new Error("Review unavailable.");
    if (review.status !== "pending") return;
    const exp = root
      .collection("travelExperiences")
      .doc(experienceKey.parse(review.experienceId));
    const old = (await tx.get(exp)).data();
    if (c.decision === "accept") {
      if ((old?.revision ?? 0) !== review.baseRevision)
        throw new Error(
          "Catalogue changed. Reject this review and submit updated evidence.",
        );
      const candidate =
        review.candidate as PartnerBatch["records"][number]["experience"];
      if (old && !c.fields.length)
        throw new Error("Choose the fields to replace.");
      const policy = (
        await tx.get(
          db
            .collection("experienceSourcePolicies")
            .doc(
              hash(
                org + "|" + review.provider + "|" + candidate.destinationSlug,
              ),
            ),
        )
      ).data();
      if (
        policy &&
        (!policy.enabled ||
          policy.authorization !== review.authorization ||
          Date.parse(policy.permissionExpiresAt) <= now)
      )
        throw new Error("Source permission has expired or was withdrawn.");
      if (candidate.media) {
        const asset = (
          await tx.get(db.collection("media").doc(candidate.media.mediaId))
        ).data();
        if (
          asset?.orgId !== org ||
          asset.visibility !== "public" ||
          !String(asset.path).startsWith("media/public/" + org + "/")
        )
          throw new Error("Reference an authorized organization media record.");
      }
      const changes = Object.fromEntries(
        Object.entries(candidate).filter(
          ([key]) => !old || c.fields.includes(key),
        ),
      );
      const merged = { ...old, ...changes };
      const groupKeys = {
        description: [
          "name",
          "destinationSlug",
          "locality",
          "country",
          "description",
          "category",
          "interests",
          "durationMinutes",
          "environment",
          "attractionRefs",
        ],
        guidance: ["visitorGuidance"],
        restrictions: ["restrictions"],
        product: [],
      };
      const evidence = candidate.evidence
        .map((source) => ({
          ...source,
          fields: source.fields.filter((field) =>
            groupKeys[field].every(
              (key) =>
                JSON.stringify(merged[key]) ===
                JSON.stringify(candidate[key as keyof typeof candidate]),
            ),
          ),
        }))
        .filter((source) => source.fields.length);
      // Any accepted change must be reverified before returning to public discovery.
      tx.set(exp, {
        ...(old ?? created(uid, now)),
        ...changes,
        evidence: old && !c.fields.includes("evidence") ? [] : evidence,
        id: exp.id,
        orgId: org,
        status: "draft",
        everPublished: old?.everPublished ?? false,
        revision: (old?.revision ?? 0) + 1,
        ...stamp(uid, now),
      });
    }
    tx.update(ref, {
      status: c.decision,
      fields: c.fields,
      reason: c.reason,
      ...stamp(uid, now),
    });
    tx.create(db.collection("auditLogs").doc(), {
      orgId: org,
      actorUid: uid,
      action: "experience.research." + c.decision,
      collection: "travelExperiences",
      docId: exp.id,
      reviewId: ref.id,
      reason: c.reason,
      fields: c.fields,
      ts: new Date(now).toISOString(),
      ...created(uid, now),
    });
  });
  return { id: c.reviewId };
}

export async function processResearchPage(
  db: Firestore,
  id: string,
  clock = Date.now,
) {
  const ref = db.collection(jobs).doc(id),
    lease = randomUUID();
  const job = await db.runTransaction(async (tx) => {
    const j = (await tx.get(ref)).data(),
      now = clock();
    if (!j || !["queued", "running", "retry"].includes(j.status) || j.due > now)
      return;
    if (j.pages >= j.pageBudget) {
      tx.update(ref, {
        status: "dead",
        reason: "Page budget exhausted",
        due: null,
      });
      return;
    }
    const policy = (
      await tx.get(
        db
          .collection("experienceSourcePolicies")
          .doc(hash(j.orgId + "|" + j.provider + "|" + j.destination)),
      )
    ).data();
    const counter = db
      .collection("researchUsage")
      .doc(
        hash(
          j.orgId +
            "|" +
            j.provider +
            "|" +
            j.destination +
            "|" +
            new Date(now).toISOString().slice(0, 10),
        ),
      );
    const usage = (await tx.get(counter)).data();
    if (
      policy &&
      (!policy.enabled ||
        policy.authorization !== j.authorization ||
        Date.parse(policy.permissionExpiresAt) <= now)
    ) {
      tx.update(ref, {
        status: "cancelled",
        due: null,
        lease: null,
        reason: "Source permission withdrawn or expired",
      });
      return;
    }
    if ((usage?.pages ?? 0) >= (policy?.dailyPages ?? 100)) {
      tx.update(ref, {
        due:
          Date.parse(new Date(now).toISOString().slice(0, 10) + "T00:00:00Z") +
          86400000,
      });
      return;
    }
    tx.set(counter, {
      orgId: j.orgId,
      provider: j.provider,
      destination: j.destination,
      pages: (usage?.pages ?? 0) + 1,
      externalApiCost: 0,
      ...stamp("research-worker", now),
    });
    tx.update(ref, {
      status: "running",
      lease,
      due: now + leaseMs,
      pages: j.pages + 1,
      ...stamp("research-worker", now),
    });
    return j;
  });
  if (!job) return;
  try {
    const batch = partnerBatch.parse(
      (await ref.collection("input").doc("export").get()).data(),
    );
    const page = await new AuthorizedExportProvider(batch).page(job.cursor, 8);
    await db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).get("lease") !== lease) return;
      const root = db.collection("orgs").doc(job.orgId);
      const policy = (
        await tx.get(
          db
            .collection("experienceSourcePolicies")
            .doc(
              hash(job.orgId + "|" + batch.provider + "|" + batch.destination),
            ),
        )
      ).data();
      if (
        policy &&
        (!policy.enabled ||
          policy.authorization !== batch.authorization ||
          Date.parse(policy.permissionExpiresAt) <= clock())
      ) {
        tx.update(ref, {
          status: "cancelled",
          due: null,
          lease: null,
          reason: "Source permission withdrawn or expired",
        });
        return;
      }
      const distinct = new Map(
        page.records.map((r) => [
          hash(batch.provider + "|" + r.sourceId + "|" + JSON.stringify(r)),
          r,
        ]),
      );
      const entries = await Promise.all(
        [...distinct].map(async ([key, r]) => {
          const review = root.collection("experienceReviewQueue").doc(key);
          const identity = root
            .collection("experienceSourceIdentities")
            .doc(hash(batch.provider + "|" + r.sourceId));
          const mapping = await tx.get(identity);
          const experienceId = String(
            mapping.get("experienceId") ?? r.experienceId,
          );
          const [existing, record] = await Promise.all([
            tx.get(review),
            tx.get(root.collection("travelExperiences").doc(experienceId)),
          ]);
          return {
            review,
            existing,
            r: { ...r, experienceId },
            record,
            identity,
            mapped: mapping.exists,
          };
        }),
      );
      for (const { review, existing, r, record, identity, mapped } of entries) {
        if (!mapped)
          tx.set(identity, {
            orgId: job.orgId,
            provider: batch.provider,
            sourceId: r.sourceId,
            experienceId: r.experienceId,
          });
        if (existing.exists) continue;
        const before = record.data(),
          conflicts = before
            ? Object.keys(r.experience).filter(
                (k) =>
                  JSON.stringify(before[k]) !==
                  JSON.stringify(r.experience[k as keyof typeof r.experience]),
              )
            : [];
        tx.create(review, {
          orgId: job.orgId,
          jobId: id,
          sourceId: r.sourceId,
          experienceId: r.experienceId,
          provider: batch.provider,
          authorization: batch.authorization,
          candidate: r.experience,
          baseRevision: before?.revision ?? 0,
          conflicts,
          manualValues: Object.fromEntries(
            conflicts
              .filter((k) => before?.[k] !== undefined)
              .map((k) => [k, before?.[k]]),
          ),
          status: "pending",
          ...created("research-worker", clock()),
        });
        if (conflicts.includes("restrictions"))
          experienceAlert(
            tx,
            db,
            job.orgId,
            r.experienceId,
            "EXPERIENCE_SAFETY_CONFLICT",
            "Review changed operator restrictions before recommending this experience.",
            "HIGH",
            { reviewId: review.id, sourceId: r.sourceId },
            "research-worker",
            new Date(clock()).toISOString(),
          );
      }
      tx.update(ref, {
        cursor: page.next ?? batch.records.length,
        processed: job.cursor + page.records.length,
        attempts: 0,
        status: page.next === null ? "complete" : "queued",
        due: page.next === null ? null : clock(),
        lease: null,
        ...stamp("research-worker", clock()),
      });
      tx.create(ref.collection("events").doc(), {
        type: "checkpoint",
        cursor: job.cursor,
        count: page.records.length,
        provider: batch.provider,
        cost: 0,
        ...created("research-worker", clock()),
      });
    });
  } catch {
    await db.runTransaction(async (tx) => {
      const j = (await tx.get(ref)).data();
      if (j?.lease !== lease) return;
      const attempts = j.attempts + 1;
      tx.update(ref, {
        attempts,
        status: attempts >= 4 ? "dead" : "retry",
        due: attempts >= 4 ? null : clock() + 30000 * 2 ** attempts,
        lease: null,
        reason: "Source page unavailable or invalid",
        ...stamp("research-worker", clock()),
      });
      tx.create(ref.collection("events").doc(), {
        type: "failed",
        attempts,
        ...created("research-worker", clock()),
      });
    });
  }
}

export const manageExperienceResearch = onCall(
  { region: "asia-south1" },
  async (request) => {
    const role = userRoleSchema.safeParse(request.auth?.token.role);
    if (
      process.env.TLC_EXPERIENCE_CATALOGUE !== "true" ||
      !request.auth ||
      !role.success ||
      !hasPermission(role.data, "content:write")
    )
      throw new HttpsError("permission-denied", "Catalogue editor required.");
    if (
      request.data?.action === "configureFeed" &&
      !hasPermission(role.data, "settings:manage")
    )
      throw new HttpsError(
        "permission-denied",
        "Source policy management required.",
      );
    try {
      return await researchCommand(
        getFirestore(),
        orgIdSchema.parse(request.auth.token.orgId),
        request.auth.uid,
        request.data,
      );
    } catch (e) {
      throw new HttpsError(
        "failed-precondition",
        e instanceof Error ? e.message : "Research operation failed.",
      );
    }
  },
);
// Partners deliver structured exports to a private bucket prefix under their contract.
// Source URLs inside records are never followed. Storage rules deny browser access.
export async function refreshPartnerFeed(db: Firestore, id: string) {
  const ref = db.collection("experienceSourcePolicies").doc(id),
    token = randomUUID(),
    now = Date.now();
  const policy = await db.runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data();
    if (!p?.enabled || p.due > now) return;
    if (Date.parse(p.permissionExpiresAt) <= now) {
      tx.update(ref, { enabled: false, due: null });
      return;
    }
    tx.update(ref, { lease: token, due: now + 600000 });
    return p;
  });
  if (!policy) return;
  try {
    const path = [
      "experienceImports",
      orgIdSchema.parse(policy.orgId),
      experienceKey.parse(policy.provider),
      experienceKey.parse(policy.destination) + ".json",
    ].join("/");
    const bucket = getStorage().bucket(
        process.env.TLC_EXPERIENCE_IMPORT_BUCKET || undefined,
      ),
      file = bucket.file(path),
      [metadata] = await file.getMetadata();
    if (
      (metadata.contentEncoding && metadata.contentEncoding !== "identity") ||
      Number(metadata.size) > 450000
    )
      throw new Error("Export too large.");
    if (metadata.generation !== policy.generation) {
      const [bytes] = await bucket
        .file(path, { generation: metadata.generation })
        .download({ decompress: false });
      if (bytes.length > 450000) throw new Error("Export too large.");
      const batch = partnerBatch.parse(JSON.parse(bytes.toString("utf8")));
      if (
        batch.provider !== policy.provider ||
        batch.destination !== policy.destination ||
        batch.authorization !== policy.authorization
      )
        throw new Error("Source scope mismatch.");
      await researchCommand(db, policy.orgId, "research-worker", {
        action: "submit",
        batch,
      });
    }
    await db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).get("lease") === token)
        tx.update(ref, {
          failures: 0,
          lease: null,
          generation: metadata.generation,
          due: now + policy.intervalHours * 3600000,
          lastCheckedAt: new Date(now).toISOString(),
        });
    });
  } catch {
    await db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).get("lease") !== token) return;
      const failures = Number(policy.failures ?? 0) + 1;
      tx.update(ref, {
        failures,
        lease: null,
        due: now + Math.min(86400000, 60000 * 2 ** Math.min(failures, 10)),
        lastError: "Authorized export unavailable or invalid",
      });
      if (failures === 4)
        experienceAlert(
          tx,
          db,
          policy.orgId,
          id,
          "EXPERIENCE_SOURCE_FAILURE",
          "The authorized export could not be refreshed.",
          "MEDIUM",
          { provider: policy.provider, failures },
          "research-worker",
          new Date(now).toISOString(),
        );
    });
  }
}
// Only register a billable schedule when explicitly configured during deployment.
export const runExperienceResearch =
  process.env.TLC_RESEARCH_SCHEDULE_ENABLED === "true"
    ? onSchedule(
        { region: "asia-south1", schedule: "every 5 minutes", maxInstances: 1 },
        async () => {
          const db = getFirestore();
          const policies = await db
            .collection("experienceSourcePolicies")
            .where("due", ">=", 0)
            .where("due", "<=", Date.now())
            .orderBy("due")
            .limit(5)
            .get();
          for (const p of policies.docs) await refreshPartnerFeed(db, p.id);
          const due = await db
            .collection(jobs)
            .where("due", ">=", 0)
            .where("due", "<=", Date.now())
            .orderBy("due")
            .limit(10)
            .get();
          for (const doc of due.docs) await processResearchPage(db, doc.id);
        },
      )
    : undefined;
