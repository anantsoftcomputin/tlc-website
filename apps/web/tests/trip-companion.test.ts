import { afterAll, expect, it, vi } from "vitest";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { d, plan, fixture } from "./fixtures/companion";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase/admin", () => ({ getAdminFirestore: () => db }));
vi.mock("@/lib/personalization/client-context", () => ({
  personalClientContext: async () => ({ customerId, user: { orgId: org } }),
}));
vi.mock("@/repositories/firebase/journey-repository", () => ({
  JourneyConflict: class extends Error {},
  JourneyAccessError: class extends Error {},
}));
import { runCompanion } from "@/repositories/firebase/trip-companion";
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? ""))
  throw new Error("Demo emulator required.");
const org = "test-" + randomUUID(),
  customerId = randomUUID(),
  planId = randomUUID(),
  sessionId = randomUUID(),
  app = initializeApp({ projectId: "demo-tlc-rules" }, "companion-" + org),
  db = getFirestore(app);
afterAll(() => deleteApp(app));
it("ranks eligible inventory with a current linked score and records just consented displays and deliberate feedback", async () => {
  const now = Date.now(),
    iso = (delta: number) => new Date(now + delta * 86400000).toISOString(),
    day = (delta: number) => iso(delta).slice(0, 10);
  const trip = db.doc("journeyPlans/" + planId),
    customer = db.doc("customers/" + customerId),
    offerId = randomUUID(),
    model = db.collection("models").doc();
  const row = fixture("walk"),
    root = db.collection("orgs").doc(org),
    exp = root.collection("travelExperiences").doc("walk");
  const evidence = row.experience.evidence.map((e) => ({
    ...e,
    retrievedAt: iso(-2),
    verifiedAt: iso(-1),
    reviewAt: iso(8),
  }));
  await Promise.all([
    trip.set({
      orgId: org,
      sessionId,
      revision: 1,
      expiresAt: iso(30),
      plan: { ...plan, brief: { ...plan.brief, startDate: day(2) } },
      holidayDiscovery: { ...d, departure: day(2), returnDate: day(9) },
    }),
    customer.set({
      orgId: org,
      communicationPreferences: { personalization: true },
      modelTrainingAllowed: true,
    }),
    exp.set({ ...row.experience, orgId: org, evidence }),
    exp
      .collection("experienceProducts")
      .doc("guided")
      .set({ ...row.product, orgId: org, evidence }),
    root
      .collection("experienceSessions")
      .doc("walk")
      .set({
        orgId: org,
        revision: 1,
        reserved: 0,
        rate: {
          ...row.rate,
          date: day(3),
          startsAt: day(3) + "T02:00:00Z",
          verifiedAt: iso(-1),
          priceExpiresAt: iso(2),
          availabilityExpiresAt: iso(2),
          planning: { linkedOfferId: offerId },
        },
      }),
    model.set({
      orgId: org,
      status: "active",
      activationEligible: true,
      kind: "two-tower-multitask",
      datasetVersion: "event-time-v2",
      storagePath: "models/" + org + "/model",
      version: "v1",
    }),
    db.doc("offers/" + offerId).set({
      orgId: org,
      status: "active",
      type: "experience",
      validity: { start: day(-1), end: day(9) },
      inventory: {
        mode: "allocation",
        available: 3,
        fetchedAt: iso(0),
        source: "supplier",
      },
      destinations: ["thailand"],
    }),
    db
      .collection("propensity")
      .doc()
      .set({
        orgId: org,
        customerId,
        offerId,
        modelVersion: "v1",
        score: 90,
        computedAt: iso(0),
      }),
  ]);
  const base = {
    org,
    sessionId,
    planId,
    revision: 1,
    requestId: randomUUID(),
    companionRevision: 0,
  };
  const view = () =>
    runCompanion({ ...base, requestId: randomUUID(), command: { op: "view" } });
  expect((await view()).method).toBe("hybrid");
  await view();
  const exposures = db
      .collection("planningExposures")
      .where("orgId", "==", org),
    docs = await exposures.get();
  expect(docs.size).toBe(1);
  expect(docs.docs[0].get("offerFeatures")).toHaveLength(48);
  expect(JSON.stringify(docs.docs[0].data())).not.toMatch(
    /childrenAges|restrictions|permissionReference|combinedPaid/,
  );
  const add = {
    ...base,
    command: { op: "add" as const, id: "walk", revision: 1, amount: 6000 },
  };
  const saved = await runCompanion(add);
  expect(saved.remaining).toBe(29000);
  expect((await runCompanion(add)).state.revision).toBe(1);
  expect((await docs.docs[0].ref.collection("events").get()).size).toBe(1);
  await customer.update({
    modelTrainingAllowed: false,
    "communicationPreferences.personalization": false,
  });
  const removed = await runCompanion({
    ...base,
    requestId: randomUUID(),
    companionRevision: 1,
    command: { op: "remove", id: "walk" },
  });
  expect(removed.method).toBe("rules");
  expect(removed.remaining).toBe(35000);
  expect((await docs.docs[0].ref.collection("events").get()).size).toBe(1);
  await expect(
    runCompanion({ ...base, sessionId: randomUUID(), command: { op: "view" } }),
  ).rejects.toThrow("unavailable");
});

it("isolates a saved booking policy after a traveller record is reassigned", async () => {
  const { bookingPreparation } =
    await import("@/repositories/firebase/booking-preparation");
  vi.stubEnv("TLC_EXPERIENCE_CATALOGUE", "true");
  const first = randomUUID(),
    next = randomUUID(),
    id = randomUUID(),
    email = "booking@example.test";
  try {
    for (const uid of [first, next])
      await db
        .doc("customers/" + uid)
        .set({ orgId: org, verifiedClientUid: uid, emails: [email] });
    const booking = db.doc("bookings/" + id);
    await booking.set({
      orgId: org,
      customerId: first,
      items: [],
      status: "pendingApproval",
    });
    const user = {
      uid: first,
      email,
      emailVerified: true,
      role: "customer" as const,
      orgId: org,
    };
    const policy = {
      insurer: "Private insurer",
      from: "2026-12-25",
      until: "2027-01-01",
      travellers: 4,
    };
    const result = await bookingPreparation(
      user,
      id,
      { op: "insurance", policy },
      0,
      randomUUID(),
    );
    expect(result.policy).toEqual(policy);
    await booking.update({ customerId: next });
    await expect(
      bookingPreparation(user, id, { op: "view" }),
    ).rejects.toMatchObject({ status: 404 });
    const transferred = await bookingPreparation({ ...user, uid: next }, id, {
      op: "view",
    });
    expect(transferred.policy).toBeNull();
    expect(transferred.revision).toBe(0);
  } finally {
    vi.unstubAllEnvs();
  }
});
