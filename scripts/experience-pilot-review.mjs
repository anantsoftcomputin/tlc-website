// Read-only inventory and source review. One organization and destination per run.
import { createRequire } from "node:module";
const require = createRequire(
  new URL("../apps/web/package.json", import.meta.url),
);
const {
  experienceRecordSchema,
  publicExperience,
  experienceKey,
  experienceProductSchema,
  publicationIssue,
  sessionRateSchema,
  familyPrice,
} = await import("../packages/shared/dist/index.js");
const [project, org, destination] = process.argv.slice(2);
if (
  !project ||
  !org ||
  org.includes("/") ||
  !experienceKey.safeParse(destination).success
)
  throw new Error("Supply project, organization and destination slug.");
const local = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
if (
  local !== project.startsWith("demo-") ||
  (!local && process.env.GCLOUD_PROJECT !== project)
)
  throw new Error(
    "Choose the matching demo emulator or an explicitly configured project.",
  );
const { initializeApp, deleteApp } = require("firebase-admin/app"),
  app = initializeApp({ projectId: project }),
  db = require("firebase-admin/firestore").getFirestore(app);
async function* records(query) {
  let cursor;
  for (;;) {
    const page = await (cursor ? query.startAfter(cursor) : query)
      .limit(100)
      .get();
    for (const doc of page.docs) yield doc;
    if (page.size < 100) return;
    cursor = page.docs.at(-1);
  }
}
const root = db.collection("orgs").doc(org),
  now = Date.now(),
  report = {
    project,
    org,
    destination,
    environment: local ? "emulator" : "live",
    checkedAt: new Date(now).toISOString(),
    examined: 0,
    published: 0,
    currentEvidence: 0,
    experiencesWithFamilyPrice: 0,
    synthetic: 0,
    verifiedWithRestrictions: 0,
    missingRestrictions: 0,
    invalidOrExpired: 0,
    unavailableMedia: 0,
    mediaAwaitingStorageCheck: 0,
    activeSourcePolicies: 0,
    withdrawnOrExpiredPolicies: 0,
    openReviews: 0,
    researchPagesUsed: 0,
    researchPageBudget: 0,
    stoppedJobs: 0,
  };
try {
  const withdrawn = new Set();
  for await (const doc of records(
    db.collection("experienceSourcePolicies").where("orgId", "==", org),
  )) {
    const p = doc.data();
    if (p.destination !== destination) continue;
    if (p.enabled && Date.parse(p.permissionExpiresAt) > now)
      report.activeSourcePolicies++;
    else {
      report.withdrawnOrExpiredPolicies++;
      withdrawn.add(p.provider);
    }
  }
  for await (const doc of records(
    root
      .collection("travelExperiences")
      .where("destinationSlug", "==", destination),
  )) {
    report.examined++;
    if (doc.get("status") !== "published") continue;
    report.published++;
    const parsed = experienceRecordSchema.safeParse(doc.data());
    if (
      !parsed.success ||
      parsed.data.orgId !== org ||
      doc.id !== parsed.data.id ||
      !publicExperience(parsed.data, now) ||
      parsed.data.evidence.some((e) => withdrawn.has(e.provider))
    ) {
      report.invalidOrExpired++;
      continue;
    }
    const r = parsed.data;
    if (r.media) {
      const m = (await db.doc("media/" + r.media.mediaId).get()).data();
      if (
        m?.orgId !== org ||
        m.visibility !== "public" ||
        !m.path?.startsWith("media/public/" + org + "/")
      ) {
        report.unavailableMedia++;
        continue;
      }
      const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
      if (!bucket || (local && !process.env.FIREBASE_STORAGE_EMULATOR_HOST)) {
        report.mediaAwaitingStorageCheck++;
        continue;
      }
      const file = require("firebase-admin/storage")
        .getStorage(app)
        .bucket(bucket)
        .file(m.path);
      if (!(await file.exists())[0]) {
        report.unavailableMedia++;
        continue;
      }
    }
    if (
      local ||
      r.evidence.some(
        (e) =>
          new URL(e.sourceUrl).hostname.endsWith(".invalid") ||
          /synthetic/i.test(e.provider),
      )
    ) {
      report.synthetic++;
      continue;
    }
    report.currentEvidence++;
    const products = new Set();
    for await (const product of records(
      doc.ref
        .collection("experienceProducts")
        .where("status", "==", "published"),
    )) {
      const result = experienceProductSchema.safeParse(product.data());
      if (
        result.success &&
        result.data.orgId === org &&
        result.data.id === product.id &&
        !publicationIssue(result.data, now) &&
        !result.data.evidence.some((e) => withdrawn.has(e.provider))
      )
        products.add(product.id);
    }
    if (products.size) {
      for await (const slot of records(
        root
          .collection("experienceSessions")
          .where("rate.experienceId", "==", r.id),
      )) {
        const rate = sessionRateSchema.safeParse(slot.get("rate")),
          reserved = slot.get("reserved");
        if (
          !rate.success ||
          slot.get("orgId") !== org ||
          !products.has(rate.data.productId) ||
          !Number.isInteger(reserved) ||
          reserved < 0
        )
          continue;
        try {
          familyPrice(
            rate.data,
            { adults: 2, ages: [10, 12] },
            "INR",
            reserved,
            now,
          );
        } catch {
          continue;
        }
        report.experiencesWithFamilyPrice++;
        break;
      }
    }
    if (
      r.evidence.some(
        (e) =>
          e.fields.includes("restrictions") &&
          Date.parse(e.verifiedAt) <= now &&
          Date.parse(e.reviewAt) > now,
      ) &&
      Object.keys(r.restrictions).length
    )
      report.verifiedWithRestrictions++;
    else report.missingRestrictions++;
  }
  for await (const doc of records(
    root.collection("experienceReviewQueue").where("status", "==", "pending"),
  ))
    if (doc.get("candidate.destinationSlug") === destination)
      report.openReviews++;
  for await (const doc of records(
    db.collection("experienceResearchJobs").where("orgId", "==", org),
  )) {
    if (doc.get("destination") !== destination) continue;
    report.researchPagesUsed += doc.get("pages") || 0;
    report.researchPageBudget += doc.get("pageBudget") || 0;
    if (["dead", "cancelled"].includes(doc.get("status"))) report.stoppedJobs++;
  }
  console.log(JSON.stringify(report, null, 2));
} finally {
  await deleteApp(app);
}
