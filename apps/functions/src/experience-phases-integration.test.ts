import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { initializeApp, getApps } from "firebase-admin/app";
import { getStorage } from "firebase-admin/storage";
import { getFirestore } from "firebase-admin/firestore";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import {
  experienceInputSchema,
  productInputSchema,
  type CartItem,
} from "@tlc/shared";
import {
  researchCommand,
  processResearchPage,
  manageExperienceResearch,
  refreshPartnerFeed,
} from "./experience-research.js";
import {
  manageExperienceSessions,
  activityItem,
} from "./experience-commerce.js";
import { createQuote, sendQuote } from "./quote-workflow.js";
import { respondToQuote, customerPayload } from "./quote-sharing.js";
import {
  createBooking,
  approveBooking,
  updateBookingItem,
} from "./booking-workflow.js";
import { activitySelection } from "@tlc/shared";
const enabled =
  process.env.FUNCTIONS_EMULATOR === "true" &&
  !!process.env.FIRESTORE_EMULATOR_HOST;
describe.skipIf(!enabled)("experience pilot using local Firestore", () => {
  const original = process.env.TLC_EXPERIENCE_CATALOGUE;
  beforeAll(() => {
    const project = process.env.GCLOUD_PROJECT ?? "";
    if (!project.startsWith("demo-"))
      throw new Error("Demo emulator required.");
    if (!getApps().length) initializeApp({ projectId: project });
    process.env.TLC_EXPERIENCE_CATALOGUE = "true";
  });
  afterAll(() => {
    if (original === undefined) delete process.env.TLC_EXPERIENCE_CATALOGUE;
    else process.env.TLC_EXPERIENCE_CATALOGUE = original;
  });
  const fixture = JSON.parse(
    readFileSync(
      new URL(
        "../../../docs/experience-intelligence/fixtures/thailand-export.synthetic.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  it("deduplicates, resumes after a lost lease and sends conflicting safety evidence for review", async () => {
    const db = getFirestore(),
      org = "test-" + randomUUID(),
      root = db.collection("orgs").doc(org);
    const batch = {
      ...fixture,
      records: Array.from({ length: 10 }, () => fixture.records[0]),
    };
    const submit = { action: "submit", batch };
    const [a, b] = await Promise.all([
      researchCommand(db, org, "editor", submit),
      researchCommand(db, org, "editor", submit),
    ]);
    expect(a.id).toBe(b.id);
    await expect(
      researchCommand(db, "other-tenant", "editor", {
        action: "step",
        jobId: a.id,
      }),
    ).rejects.toThrow();
    const ref = db.doc("experienceResearchJobs/" + a.id);
    await ref.update({
      lease: "lost",
      due: Date.now() + 60000,
      status: "running",
    });
    await processResearchPage(db, a.id);
    expect((await ref.get()).get("processed")).toBe(0);
    await ref.update({ due: 0 });
    await Promise.all([
      processResearchPage(db, a.id),
      processResearchPage(db, a.id),
    ]);
    await processResearchPage(db, a.id);
    expect((await ref.get()).data()).toMatchObject({
      processed: 10,
      status: "complete",
    });
    const queue = await root.collection("experienceReviewQueue").get();
    expect(queue.size).toBe(1);
    await researchCommand(db, org, "editor", {
      action: "review",
      decision: "accept",
      reason: "Fixture checked",
      reviewId: queue.docs[0].id,
    });
    const exp = root
      .collection("travelExperiences")
      .doc(fixture.records[0].experienceId);
    await exp.update({ name: "Staff override" });
    const changed = structuredClone(fixture);
    changed.records[0].experienceId = "new-partner-slug";
    changed.records[0].experience.restrictions.minimumAge = 14;
    const second = await researchCommand(db, org, "editor", {
      action: "submit",
      batch: changed,
    });
    await processResearchPage(db, second.id);
    expect((await exp.get()).get("name")).toBe("Staff override");
    expect(
      (await db.collection("alerts").where("orgId", "==", org).get()).size,
    ).toBe(1);
    const review = (
      await root
        .collection("experienceReviewQueue")
        .where("status", "==", "pending")
        .get()
    ).docs[0];
    await researchCommand(db, org, "editor", {
      action: "review",
      decision: "accept",
      fields: ["restrictions", "evidence"],
      reason: "Reviewed new restrictions",
      reviewId: review.id,
    });
    expect((await exp.get()).data()).toMatchObject({
      name: "Staff override",
      status: "draft",
      restrictions: { minimumAge: 14 },
    });
    await expect(
      manageExperienceResearch.run({
        auth: { uid: "client", token: { role: "customer", orgId: org } },
        data: submit,
      } as never),
    ).rejects.toThrow(/editor/);
  });
  it("stops on cancellation, page budget exhaustion and repeated source failure", async () => {
    const db = getFirestore(),
      org = "test-" + randomUUID(),
      batch = { ...fixture, records: Array(9).fill(fixture.records[0]) };
    const { id } = await researchCommand(db, org, "editor", {
      action: "submit",
      batch,
      pageBudget: 1,
    });
    await processResearchPage(db, id);
    await processResearchPage(db, id);
    expect(
      (await db.doc("experienceResearchJobs/" + id).get()).get("status"),
    ).toBe("dead");
    const bad = await researchCommand(db, org, "editor", {
      action: "submit",
      batch: fixture,
    });
    const ref = db.doc("experienceResearchJobs/" + bad.id);
    await ref.collection("input").doc("export").delete();
    let clock = Date.now() + 1;
    for (let i = 0; i < 4; i++) {
      await processResearchPage(db, bad.id, () => clock);
      clock += 3600000;
    }
    expect((await ref.get()).data()).toMatchObject({
      status: "dead",
      attempts: 4,
    });
    const stopped = await researchCommand(db, org, "editor", {
      action: "submit",
      batch: { ...batch, records: batch.records.slice(0, 5) },
    });
    await researchCommand(db, org, "editor", {
      action: "cancel",
      jobId: stopped.id,
    });
    await processResearchPage(db, stopped.id);
    expect(
      (await db.doc("experienceResearchJobs/" + stopped.id).get()).get(
        "processed",
      ),
    ).toBe(0);
  });
  it.skipIf(!process.env.FIREBASE_STORAGE_EMULATOR_HOST)(
    "ingests an authorized private feed once and stops on revoked permission",
    async () => {
      const db = getFirestore(),
        org = "test-" + randomUUID(),
        bucketName = process.env.GCLOUD_PROJECT + ".appspot.com";
      const previous = process.env.TLC_EXPERIENCE_IMPORT_BUCKET;
      process.env.TLC_EXPERIENCE_IMPORT_BUCKET = bucketName;
      try {
        const policy = {
          action: "configureFeed",
          provider: fixture.provider,
          destination: fixture.destination,
          authorization: fixture.authorization,
          permissionExpiresAt: new Date(Date.now() + 86400000).toISOString(),
          dailyPages: 10,
          intervalHours: 12,
          enabled: true,
        };
        const { id } = await researchCommand(db, org, "owner", policy),
          ref = db.doc("experienceSourcePolicies/" + id);
        await getStorage()
          .bucket(bucketName)
          .file(
            "experienceImports/" +
              org +
              "/" +
              fixture.provider +
              "/thailand.json",
          )
          .save(Buffer.from(JSON.stringify(fixture)));
        await refreshPartnerFeed(db, id);
        expect((await ref.get()).get("failures")).toBe(0);
        const queued = await db
          .collection("experienceResearchJobs")
          .where("orgId", "==", org)
          .get();
        expect(queued.size).toBe(1);
        await ref.update({ due: 0 });
        await refreshPartnerFeed(db, id);
        expect(
          (
            await db
              .collection("experienceResearchJobs")
              .where("orgId", "==", org)
              .get()
          ).size,
        ).toBe(1);
        await researchCommand(db, org, "owner", { ...policy, enabled: false });
        await processResearchPage(db, queued.docs[0].id);
        expect((await queued.docs[0].ref.get()).get("status")).toBe(
          "cancelled",
        );
      } finally {
        if (previous === undefined)
          delete process.env.TLC_EXPERIENCE_IMPORT_BUCKET;
        else process.env.TLC_EXPERIENCE_IMPORT_BUCKET = previous;
      }
    },
  );
  it("creates a family activity quote, verifies acceptance, allocates once and releases a cancellation", async () => {
    const db = getFirestore(),
      org = "test-" + randomUUID(),
      root = db.collection("orgs").doc(org),
      uid = "owner-" + org,
      lead = "lead-" + org;
    const req = (data: unknown) =>
      ({ auth: { uid, token: { role: "owner", orgId: org } }, data }) as never;
    const now = Date.now(),
      iso = (ms: number) => new Date(ms).toISOString(),
      date = iso(now + 30 * 86400000).slice(0, 10);
    const meta = {
      orgId: org,
      revision: 1,
      everPublished: true,
      createdAt: iso(now),
      updatedAt: iso(now),
      createdBy: uid,
      updatedBy: uid,
    };
    const evidence = {
      ...fixture.records[0].experience.evidence[0],
      verifiedAt: iso(now - 60000),
      retrievedAt: iso(now - 120000),
      reviewAt: iso(now + 86400000),
      fields: ["description", "product", "restrictions"],
    };
    const exp = root.collection("travelExperiences").doc("walk");
    await Promise.all([
      root.set({ settings: {} }),
      db.doc("customers/" + uid).set({ orgId: org, name: "Demo traveller" }),
      db
        .doc("leads/" + lead)
        .set({ orgId: org, assignedUid: uid, customerId: uid, status: "new" }),
      exp.set({
        ...experienceInputSchema.parse({
          ...fixture.records[0].experience,
          status: "published",
          evidence: [evidence],
        }),
        ...meta,
        id: "walk",
      }),
      exp
        .collection("experienceProducts")
        .doc("guided")
        .set({
          ...productInputSchema.parse({
            name: "Guided walk",
            supplierId: "synthetic",
            supplierReference: "private-example",
            bookingConditions: "Synthetic",
            status: "published",
            evidence: [evidence],
          }),
          ...meta,
          id: "guided",
        }),
    ]);
    const rate = {
      experienceId: "walk",
      productId: "guided",
      date,
      localTime: "09:00",
      timeZone: "Asia/Bangkok",
      startsAt: date + "T02:00:00Z",
      capacity: 4,
      status: "supplier-confirmed",
      currency: "INR",
      verifiedAt: iso(now - 60000),
      priceExpiresAt: iso(now + 86400000),
      availabilityExpiresAt: iso(now + 86400000),
      priceSource: "test",
      scheduleSource: "test",
      adult: { net: 100, retail: 150 },
      children: [{ min: 0, max: 17, net: 50, retail: 80 }],
      mandatoryPerPerson: { net: 0, retail: 0 },
      mandatoryPerGroup: { net: 0, retail: 0 },
    };
    await manageExperienceSessions.run(
      req({ action: "save", id: "morning", revision: 0, rate }),
    );
    const selection = activitySelection.parse({
      sessionId: "morning",
      revision: 1,
      party: { adults: 2, ages: [10, 12] },
    });
    const priced = (await manageExperienceSessions.run(
      req({ action: "quote", selection, currency: "INR" }),
    )) as { item: CartItem };
    expect(priced.item.sellPrice).toBe(460);
    await expect(
      createQuote.run(
        req({
          leadId: lead,
          validUntil: iso(now + 86400000),
          items: [{ ...priced.item, sellPrice: 1 }],
        }),
      ),
    ).rejects.toThrow();
    const q = await createQuote.run(
      req({
        leadId: lead,
        validUntil: iso(now + 86400000),
        items: [priced.item],
      }),
    );
    await sendQuote.run(req({ quoteId: q.quoteId }));
    const quote = (await db.doc("quotes/" + q.quoteId).get()).data()!;
    expect(JSON.stringify(customerPayload(quote, "Guest", {}))).not.toMatch(
      /private-example|costPrice|sourceCurrency/,
    );
    await respondToQuote.run({
      data: { token: quote.shareToken, decision: "accepted" },
    } as never);
    const travellers = [35, 36, 10, 12].map((age, i) => ({
      id: "p" + i,
      title: "Mr",
      firstName: "Test",
      lastName: "Guest",
      dob: Number(date.slice(0, 4)) - age + date.slice(4),
      nationality: "IN",
    }));
    const booking = await createBooking.run(
      req({ quoteId: q.quoteId, travellers }),
    );
    await approveBooking.run(req(booking));
    const sess = root.collection("experienceSessions").doc("morning");
    expect((await sess.get()).get("reserved")).toBe(4);
    await expect(
      db.runTransaction((tx) =>
        activityItem(db, tx, org, selection, "INR", "another"),
      ),
    ).rejects.toThrow(/unavailable/);
    await updateBookingItem.run(
      req({ ...booking, itemId: priced.item.id, status: "cancelled" }),
    );
    expect((await sess.get()).get("reserved")).toBe(0);
  });
});
