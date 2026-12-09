// Run with local Auth/Firestore emulators and the flag-enabled demo web server.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { chromium } from "@playwright/test";
const require = createRequire(
  new URL("../apps/web/package.json", import.meta.url),
);
const project = "demo-tlc-holidays";
const origin = "http://127.0.0.1:3182";
assert.equal(process.env.GCLOUD_PROJECT, project);
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8080");
require("firebase-admin/app").initializeApp({ projectId: project });
const auth = require("firebase-admin/auth").getAuth();
const uid = randomUUID(),
  email = uid + "@example.test",
  password = randomUUID();
await auth.createUser({ uid, email, password, emailVerified: true });
await auth.setCustomUserClaims(uid, {
  role: "customer",
  orgId: "pilot-" + uid,
});
const login = await fetch(
  "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo",
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  },
);
assert.equal(login.status, 200);
const { idToken } = await login.json();
const session = await auth.createSessionCookie(idToken, { expiresIn: 3600000 });
const orgId = "pilot-" + uid,
  db = require("firebase-admin/firestore").getFirestore(),
  customer = db.collection("customers").doc(uid),
  booking = db.collection("bookings").doc(uid),
  lead = db.collection("leads").doc(uid);
const now = new Date().toISOString(),
  dayAfter = (n) =>
    new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const id = "local-" + uid,
  root = db.collection("orgs").doc(orgId),
  ref = root.collection("travelExperiences").doc(id),
  product = ref.collection("experienceProducts").doc("walk"),
  inventory = root.collection("experienceSessions").doc(id);
const { seedGarden } = await import("./experience-companion-smoke.mjs");
await seedGarden({
  db,
  orgId,
  id,
  now,
  expires: dayAfter(2) + "T01:59:00Z",
  day: dayAfter(3),
  ref,
  product,
  session: inventory,
});
await Promise.all([
  customer.set({ orgId, emails: [email], verifiedClientUid: uid }),
  lead.set({
    orgId,
    customerId: uid,
    requirement: { destinations: ["thailand"] },
  }),
  booking.set({
    orgId,
    customerId: uid,
    leadId: uid,
    status: "processing",
    approvedAt: now,
    bookingNumber: "DEMO-FAMILY",
    paymentStatus: "paid",
    travellers: [40, 38, 12, 10].map((age) => ({
      dob: Number(dayAfter(0).slice(0, 4)) - age + "-01-01",
    })),
    items: [
      {
        kind: "hotel",
        description: "Synthetic Bangkok stay",
        itemStatus: "pending",
        dates: { start: dayAfter(2), end: dayAfter(8) },
      },
    ],
  }),
]);
assert.equal(process.env.FIREBASE_STORAGE_EMULATOR_HOST, "127.0.0.1:9199");
const file = require("firebase-admin/storage")
  .getStorage()
  .bucket(project + ".appspot.com")
  .file("bookings/" + orgId + "/" + uid + "/vouchers/demo.pdf");
await file.save("fixture voucher");
await booking.update({
  documents: [
    {
      kind: "hotelVoucher",
      label: "Stay voucher",
      status: "verified",
      storageRef: file.name,
    },
    {
      kind: "hotelVoucher",
      label: "Other record",
      status: "verified",
      storageRef: "bookings/other/customer/vouchers/demo.pdf",
    },
  ],
});
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
    url = origin + "/client/bookings/" + uid;
  await page
    .context()
    .addCookies([{ name: "__session", value: session, url: origin }]);
  await page.goto(url);
  await page.getByRole("heading", { name: "DEMO-FAMILY" }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Find experiences" }).count(),
    0,
  );
  const items = (await booking.get()).get("items");
  items[0].itemStatus = "confirmed";
  const { journeyBriefSchema } =
    await import("../packages/shared/dist/index.js");
  const plan = {
    title: "Thailand family holiday",
    summary: "Verified demo plan",
    brief: journeyBriefSchema.parse({
      destinationSlugs: ["thailand"],
      startDate: dayAfter(2),
      nights: 6,
    }),
    days: Array.from({ length: 7 }, (_, i) => ({
      id: "day-" + i,
      day: i + 1,
      title: "Day " + (i + 1),
      destinationSlug: "thailand",
      activities: [],
    })),
  };
  const expiresAt = dayAfter(10) + "T00:00:00Z";
  await Promise.all([
    lead.update({ "requirement.journey": { planId: uid, revision: 1, plan } }),
    db
      .doc("journeyPlans/" + uid)
      .set({
        orgId,
        sessionId: uid,
        expiresAt,
        revision: 1,
        plan,
        holidayDiscovery: {
          departure: dayAfter(2),
          returnDate: dayAfter(8),
          flight: "booked",
          hotel: "booked",
          scope: "whole-trip",
          total: 200000,
          combinedPaid: 125000,
          meals: 15000,
          transport: 10000,
          insurance: 5000,
          reserve: 10000,
          interests: ["Nature"],
        },
      }),
    db.doc("conversations/" + uid).set({ orgId, clientUid: uid, expiresAt }),
  ]);
  await booking.update({ status: "confirmed", items });
  await page.reload();
  await page
    .getByRole("heading", { name: "Synthetic family garden" })
    .waitFor();
  assert.equal(
    await page.getByLabel(/Available for experiences/).inputValue(),
    "35000",
  );
  await page.getByLabel(/Available for experiences/).fill("35000");
  await page.getByLabel("Nature", { exact: true }).check();
  await page.getByRole("button", { name: "Find experiences" }).click();
  await page
    .getByRole("heading", { name: "Synthetic family garden" })
    .waitFor();
  await page.getByText(/Party estimate ₹6,000/).waitFor();
  await page
    .getByRole("button", { name: "Ask TLC about Synthetic family garden" })
    .click();
  await page
    .getByRole("status")
    .filter({ hasText: "Experience enquiry sent" })
    .waitFor();
  const voucher = await page
    .getByRole("link", { name: "Download Stay voucher" })
    .getAttribute("href");
  const download = await page.request.get(origin + voucher);
  assert.equal(download.status(), 200);
  assert.equal(await download.text(), "fixture voucher");
  assert.equal(
    (await page.request.get(origin + voucher.replace(/0$/, "1"))).status(),
    404,
  );
  const check = page.getByLabel(/Check passport validity/);
  await check.focus();
  await page.keyboard.press("Space");
  await page.getByRole("status").filter({ hasText: "Saved." }).waitFor();
  await page.reload();
  assert.ok(await check.isChecked());
  await page.getByLabel("Insurer", { exact: true }).fill("Fixture insurer");
  await page.getByLabel("Cover starts").fill(dayAfter(3));
  await page.getByLabel("Cover ends").fill(dayAfter(7));
  await page.getByLabel("People covered").fill("3");
  await page.getByRole("button", { name: "Save policy details" }).click();
  await page.getByText(/policy traveller count differs/).waitFor();
  await page
    .getByRole("button", { name: "Request insurance assistance" })
    .click();
  await page.getByText(/Assistance requested/).waitFor();
  async function command(op, revision = 0) {
    return page.request.post(origin + "/api/client/booking-preparation", {
      headers: { origin },
      data: { id: uid, requestId: randomUUID(), revision, command: op },
    });
  }
  const current = await (await command({ op: "view" })).json();
  assert.equal(
    (await command({ op: "check", key: "visa", complete: true })).status(),
    409,
  );
  assert.equal(
    (
      await command({ op: "utility", enabled: true }, current.revision)
    ).status(),
    400,
  );
  const samples = [];
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
  }
  for (let i = 0; i < 10; i++) {
    const t = performance.now();
    const r = await page.request.post(
      origin + "/api/client/booking-preparation",
      {
        headers: { origin },
        data: {
          id: uid,
          requestId: randomUUID(),
          revision: 0,
          command: { op: "recommend", allowance: 35000, interests: ["Nature"] },
        },
      },
    );
    assert.equal(r.status(), 200);
    const body = await r.json();
    assert.equal(body.choices[0].amount, 6000);
    assert.doesNotMatch(
      JSON.stringify(body),
      /private-reference|private-supplier|permissionReference/,
    );
    samples.push(performance.now() - t);
  }
  samples.sort((a, b) => a - b);
  await root
    .collection("experienceReviewQueue")
    .doc("test")
    .set({
      orgId,
      experienceId: id,
      status: "pending",
      conflicts: ["restrictions"],
      candidate: { destinationSlug: "thailand" },
    });
  const pending = await (
    await command({ op: "recommend", allowance: 35000, interests: [] })
  ).json();
  assert.equal(pending.choices.length, 0);
  await customer.update({ verifiedClientUid: randomUUID() });
  assert.equal((await page.goto(url)).status(), 404);
  assert.equal((await page.request.get(origin + voucher)).status(), 404);
  const { execFileSync } = await import("node:child_process");
  const review = JSON.parse(
    execFileSync(
      process.execPath,
      ["scripts/experience-pilot-review.mjs", project, orgId, "thailand"],
      { encoding: "utf8" },
    ),
  );
  assert.equal(review.published, 1);
  assert.equal(review.synthetic, 1);
  assert.equal(review.verifiedWithRestrictions, 0);
  console.log(
    "Verified supplier transition, family price, keyboard checklist, insurance assistance, ownership and mobile/desktop width. Local recommendation API, 10 warm requests, p50/p95 (ms):",
    Math.round(samples[4]),
    Math.round(samples[9]),
  );
} finally {
  await browser.close();
  await auth.deleteUser(uid);
}
