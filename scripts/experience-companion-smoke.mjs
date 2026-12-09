// Called by experience-discovery-smoke.mjs --companion after a real chat-to-planner handoff.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createHash, randomUUID } from "node:crypto";
const require = createRequire(
  new URL("../apps/web/package.json", import.meta.url),
);
export async function verifyCompanion(page, saved, sessionId) {
  assert.equal(process.env.GCLOUD_PROJECT, "demo-tlc-holidays");
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8080");
  const { initializeApp, deleteApp } = require("firebase-admin/app"),
    app = initializeApp({ projectId: "demo-tlc-holidays" }, "companion-test"),
    db = require("firebase-admin/firestore").getFirestore(app);
  const orgId = process.env.TLC_LOCAL_ORG_ID || "tlc-vacations",
    root = db.collection("orgs").doc(orgId),
    id = "local-" + randomUUID(),
    now = new Date().toISOString(),
    expires = "2026-12-26T01:59:00Z",
    day = "2026-12-26";
  const ref = root.collection("travelExperiences").doc(id),
    product = ref.collection("experienceProducts").doc("walk"),
    session = root.collection("experienceSessions").doc(id);
  try {
    await seedGarden({
      db,
      orgId,
      id,
      now,
      expires,
      day,
      ref,
      product,
      session,
    });
    const panel = page.locator(".journey-companion");
    await page
      .locator(".journey-mobile-switch")
      .getByRole("button", { name: "My itinerary" })
      .click();
    const toggle = panel.getByRole("button", { name: /Trip Companion/ });
    if ((await toggle.getAttribute("aria-expanded")) === "true")
      await panel
        .getByRole("button", { name: "Refresh sessions and budget" })
        .click();
    else await toggle.click();
    await panel
      .getByRole("button", { name: "Add Synthetic family garden" })
      .click();
    await panel.getByText("₹24,000", { exact: true }).waitFor();
    const api = async (command, revision, extra = {}) =>
      page.evaluate(
        async (body) => {
          const r = await fetch("/api/concierge/plan", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          return { status: r.status, body: await r.json() };
        },
        {
          action: "companion",
          sessionId,
          planId: saved.id,
          revision: saved.revision,
          requestId: randomUUID(),
          companionRevision: revision,
          command,
          ...extra,
        },
      );
    const stale = await api({ op: "remove", id }, 0);
    assert.equal(stale.status, 409);
    const scope = await api({ op: "view" }, 1, { planId: randomUUID() });
    assert.equal(scope.status, 404);
    const response = await api({ op: "view" }, 1);
    assert.equal(response.status, 200);
    assert.doesNotMatch(
      JSON.stringify(response.body),
      /private-reference|private-supplier|costPrice|permissionReference/,
    );
    assert.equal((await session.get()).get("reserved"), 0);
    const shared = await api({ op: "view" }, 1, { action: "share" });
    assert.equal(shared.status, 200);
    const view = (
      await db
        .doc(
          "journeyShares/" +
            createHash("sha256").update(shared.body.token).digest("hex"),
        )
        .get()
    ).get("view");
    assert.doesNotMatch(
      JSON.stringify(view),
      /Synthetic family garden|combinedPaid|privateTripCompanions|companionSchedule|holidayDiscovery/,
    );
    await api({ op: "view" }, 1, { action: "unshare" });
    await page.reload();
    await panel.getByRole("button", { name: /Trip Companion/ }).click();
    await panel.getByText("₹24,000", { exact: true }).waitFor();
    const entry = page
      .locator(".journey-day")
      .filter({ hasText: "Synthetic family garden" });
    assert.equal(await entry.count(), 1);
    await session.update({ "rate.status": "closed" });
    await panel
      .getByRole("button", { name: "Refresh sessions and budget" })
      .click();
    await panel.getByText(/Needs review/).waitFor();
    await panel
      .getByRole("button", { name: "Remove Synthetic family garden" })
      .click();
    await panel
      .getByText("Remaining for experiences", { exact: true })
      .locator("..")
      .getByText("₹30,000", { exact: true })
      .waitFor();
    assert.equal(
      (
        await db
          .collection("planningExposures")
          .where("sessionId", "==", sessionId)
          .get()
      ).size,
      0,
    );
    const ledger = (
      await db
        .doc("journeyPlans/" + saved.id + "/privateTripCompanions/current")
        .get()
    ).get("state");
    assert.equal(ledger.selected.length, 0);
    console.log(
      "Verified private mobile Trip Companion, party price, day itinerary, stale revisions/inventory, removal, zero guest exposures and unchanged capacity.",
    );
  } finally {
    await Promise.all([session.delete(), product.delete(), ref.delete()]);
    await deleteApp(app);
  }
}

export async function seedGarden({
  db,
  orgId,
  id,
  now,
  expires,
  day,
  ref,
  product,
  session,
}) {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8080");
  const evidence = {
    provider: "Synthetic",
    sourceUrl: "https://example.invalid/test",
    rights: "tlc-original",
    permissionReference: "test",
    method: "test",
    retrievedAt: now,
    verifiedAt: now,
    reviewAt: expires,
    fields: ["description", "restrictions", "product"],
  };
  const meta = {
    orgId,
    createdAt: now,
    updatedAt: now,
    createdBy: "demo-editor",
    updatedBy: "demo-editor",
    status: "published",
    revision: 1,
    everPublished: true,
    evidence: [evidence],
  };
  await db.runTransaction(async (tx) => {
    tx.set(ref, {
      ...meta,
      id,
      name: "Synthetic family garden",
      destinationSlug: "thailand",
      country: "Thailand",
      locality: "Bangkok",
      description: "Synthetic demo only",
      category: "Nature",
      restrictions: {
        minimumAge: 8,
        operatorGuidance: "Operator admission guidance",
      },
      durationMinutes: 75,
    });
    tx.set(product, {
      ...meta,
      id: "walk",
      name: "Morning visit",
      supplierId: "private-supplier",
      supplierReference: "private-reference",
      bookingConditions: "Synthetic",
      restrictions: {},
    });
    tx.set(session, {
      orgId,
      revision: 1,
      reserved: 0,
      rate: {
        experienceId: id,
        productId: "walk",
        date: day,
        localTime: "09:00",
        timeZone: "Asia/Bangkok",
        startsAt: day + "T02:00:00Z",
        capacity: 4,
        status: "supplier-confirmed",
        currency: "INR",
        scheduleSource: "fixture",
        priceSource: "fixture",
        verifiedAt: now,
        priceExpiresAt: expires,
        availabilityExpiresAt: expires,
        adult: { net: 1200, retail: 2000 },
        children: [{ min: 0, max: 17, net: 500, retail: 1000 }],
        mandatoryPerPerson: { net: 0, retail: 0 },
        mandatoryPerGroup: { net: 0, retail: 0 },
      },
    });
  });
}
