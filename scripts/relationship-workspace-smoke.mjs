// End-to-end CRM verification against the demo emulators. No real client delivery.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { chromium } from "@playwright/test";
const require = createRequire(
  new URL("../apps/web/package.json", import.meta.url),
);
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");
if (
  process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080" ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099"
)
  throw new Error("Only demo emulators are allowed");
initializeApp({ projectId: "demo-tlc-holidays" });
const db = getFirestore(),
  auth = getAuth();
const orgId = "relationship-smoke";
const origin = process.env.TLC_PREVIEW_URL || "http://localhost:3107";
const out = "/tmp/tlc-relationship-smoke";
await mkdir(out, { recursive: true });
const password = "EmulatorOnly123!";
const now = new Date().toISOString();
const leadId = "relationship-lead";
const customerId = "relationship-customer";
const users = {};
for (const role of ["owner", "sales", "readonly", "customer", "outsider"]) {
  const uid = `relationship-${role}`;
  const email = `${role}@relationship.example.test`;
  await auth.deleteUser(uid).catch(() => {});
  await auth.createUser({
    uid,
    email,
    password,
    emailVerified: true,
    displayName: role === "customer" ? "Aanya Mehta" : `${role} · TLC demo`,
  });
  await auth.setCustomUserClaims(uid, {
    role: role === "outsider" ? "owner" : role,
    orgId: role === "outsider" ? "different-organisation" : orgId,
  });
  if (role !== "customer")
    await db.doc(`users/${uid}`).set({
      uid,
      orgId: role === "outsider" ? "different-organisation" : orgId,
      role: role === "outsider" ? "owner" : role,
      displayName: role === "sales" ? "Priya Sharma" : "TLC demo",
      active: true,
    });
  const response = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  const signed = await response.json();
  users[role] = {
    uid,
    email,
    cookie: await auth.createSessionCookie(signed.idToken, {
      expiresIn: 86400000,
    }),
  };
}
await db.doc(`orgs/${orgId}`).set({ name: "TLC relationship preview" });
await db.doc(`customers/${customerId}`).set({
  orgId,
  name: "Aanya Mehta · demo traveller",
  ownerUid: users.sales.uid,
  emails: [users.customer.email],
  phones: ["+919000000001"],
  city: "Kanpur",
});
const lead = {
  id: leadId,
  orgId,
  customerId,
  title: "Japan, unhurried — a personal anniversary journey",
  source: "website",
  status: "new",
  priority: "high",
  assignedUid: users.sales.uid,
  assignedTo: users.sales.uid,
  requirement: {
    destinations: ["Tokyo", "Kyoto"],
    flexible: true,
    pax: { adults: 2, children: 0, infants: 0 },
    budgetMax: 260000,
    preferences: ["gardens", "vegetarian dining", "relaxed pace"],
    notes:
      "A thoughtful anniversary escape with time for gardens, neighbourhood walks and memorable meals.",
  },
  valueEstimate: 260000,
  expectedMargin: 12,
  sla: { firstResponseDueAt: new Date(Date.now() + 3600000).toISOString() },
  createdAt: now,
  updatedAt: now,
  createdBy: users.sales.uid,
  updatedBy: users.sales.uid,
};
for (const collection of ["tasks", "conversations", "alerts"]) {
  const previous = await db
    .collection(collection)
    .where("orgId", "==", orgId)
    .get();
  for (const doc of previous.docs) await db.recursiveDelete(doc.ref);
}
await db.recursiveDelete(db.doc(`leads/${leadId}`));
await db.doc(`leads/${leadId}`).set(lead);
await db.doc("leads/relationship-readonly").set({
  ...lead,
  id: "relationship-readonly",
  assignedUid: users.readonly.uid,
  assignedTo: users.readonly.uid,
});
const browser = await chromium.launch();
const errors = [];
const checks = [];
async function session(role, width = 1440) {
  const context = await browser.newContext({
    viewport: { width, height: 1000 },
    reducedMotion: "reduce",
    timezoneId: "UTC",
  });
  await context.addCookies([
    {
      name: "__session",
      value: users[role].cookie,
      url: origin,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await context.addInitScript(() => {
    window.__pushPermissionRequests = 0;
    if ("Notification" in window) {
      const request = Notification.requestPermission.bind(Notification);
      Notification.requestPermission = (...args) => {
        window.__pushPermissionRequests += 1;
        return request(...args);
      };
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  page.on("pageerror", (error) => errors.push(`${role}: ${error.message}`));
  return { context, page };
}
async function go(page, path) {
  await page.goto(`${origin}${path}`, {
    waitUntil: "domcontentloaded",
    timeout: 90000,
  });
  await page.locator("h1").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
}
async function bounds(page, label) {
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    `${label}: viewport overflow`,
  );
}
try {
  const employee = await session("sales");
  const { page, context } = employee;
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await go(page, `/admin/crm/${leadId}`);
    await page
      .getByRole("heading", { name: "Keep the conversation moving." })
      .waitFor();
    await bounds(page, `Employee lead ${width}`);
    await page.screenshot({ path: `${out}/employee-lead-${width}.png` });
    for (const name of [
      /Reminders/,
      "Client messages",
      "Lead settings",
      "Notes & activity",
    ]) {
      await page
        .getByRole("button", { name, exact: typeof name === "string" })
        .click();
      await bounds(page, `Lead action ${String(name)} ${width}`);
    }
  }
  const marker = `PRIVATE-CRM-NOTE-${randomUUID()}`;
  await page.getByLabel("Your private note", { exact: true }).fill(marker);
  await page.getByRole("button", { name: "Save to timeline" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Private note saved" })
    .waitFor();
  assert.ok(
    (
      await db
        .doc(`leads/${leadId}`)
        .collection("activities")
        .where("body", "==", marker)
        .get()
    ).size === 1,
  );
  checks.push("Private note persists in the lead timeline");
  await page.getByRole("button", { name: /Reminders/ }).click();
  const dates = [2, 4].map((hours) =>
    new Date(Date.now() + hours * 3600000).toISOString().slice(0, 16),
  );
  for (let i = 0; i < 2; i++) {
    await page
      .getByLabel("Reminder title", { exact: true })
      .fill(`Review proposal ${i + 1}`);
    await page
      .getByLabel("Date & time (your local time)", { exact: true })
      .fill(dates[i]);
    await page
      .getByRole("button", { name: "Create reminder", exact: true })
      .click();
    await page
      .getByRole("heading", { name: `Review proposal ${i + 1}` })
      .waitFor();
  }
  const taskList = await context.request.get(
    `${origin}/api/admin/leads/${leadId}/workspace`,
  );
  assert.equal((await taskList.json()).reminders.length, 2);
  await page
    .getByRole("button", {
      name: "Complete reminder: Review proposal 1",
      exact: true,
    })
    .click();
  await page
    .getByRole("status")
    .filter({ hasText: "Reminder completed" })
    .waitFor();
  assert.equal(
    (await db.doc(`leads/${leadId}`).get()).data().sla.nextFollowUpAt,
    new Date(`${dates[1]}:00.000Z`).toISOString(),
  );
  checks.push(
    "Multiple reminders advance the dashboard follow-up when completed",
  );
  await page
    .getByRole("button", { name: "Client messages", exact: true })
    .click();
  const clientMessage = `Your Japan proposal is ready to discuss. Preview ${randomUUID()}`;
  await page.getByLabel(/Message to Aanya/).fill(clientMessage);
  await page.getByRole("checkbox", { name: /Also notify/ }).check();
  await page
    .getByRole("button", { name: "Post client message", exact: true })
    .click();
  await page
    .getByRole("status")
    .filter({ hasText: "No opted-in devices" })
    .waitFor();
  const client = await session("customer");
  await go(client.page, "/client/messages");
  await client.page.getByText(clientMessage, { exact: true }).waitFor();
  assert.ok(!(await client.page.locator("main").innerText()).includes(marker));
  assert.equal(
    await client.page.evaluate(() => window.__pushPermissionRequests),
    0,
  );
  await client.page
    .getByRole("button", { name: "Enable notifications", exact: true })
    .waitFor();
  const thread = client.page
    .locator(".workspace-panel")
    .filter({ hasText: clientMessage });
  await thread
    .getByLabel("Continue this conversation", { exact: true })
    .fill("I would love a little more time in Kyoto.");
  const replyResponse = client.page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/client/messages") &&
      response.request().method() === "POST",
  );
  await thread
    .getByRole("button", { name: "Send to TLC", exact: true })
    .click();
  const replyResult = await replyResponse;
  assert.equal(
    replyResult.status(),
    200,
    JSON.stringify(await replyResult.json()),
  );
  await thread
    .getByText("I would love a little more time in Kyoto.", { exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Refresh lead workspace", exact: true })
    .click();
  await page
    .getByText("I would love a little more time in Kyoto.", { exact: true })
    .waitFor();
  checks.push("Staff and client exchange messages without exposing team notes");
  await page.setViewportSize({ width: 390, height: 1000 });
  await page.locator(".lead-action-workspace").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/lead-messaging-mobile.png` });
  await page
    .getByRole("button", { name: "Lead settings", exact: true })
    .click();
  await page.getByLabel("Status", { exact: true }).selectOption("contacted");
  await page.getByLabel("Priority", { exact: true }).selectOption("urgent");
  await page
    .getByRole("button", { name: "Save lead settings", exact: true })
    .click();
  await page
    .getByRole("status")
    .filter({ hasText: "Lead details saved" })
    .waitFor();
  assert.equal(
    (await db.doc(`leads/${leadId}`).get()).data().priority,
    "urgent",
  );
  await go(page, "/admin/employee");
  await page
    .getByRole("link")
    .filter({ hasText: lead.title })
    .first()
    .waitFor();
  checks.push("Lead status and reminders connect to the employee dashboard");
  const owner = await session("owner");
  await go(owner.page, `/admin/crm/${leadId}`);
  await owner.page.screenshot({ path: `${out}/owner-lead-desktop.png` });
  await owner.page
    .getByRole("button", { name: "Lead settings", exact: true })
    .click();
  assert.ok(
    await owner.page.getByLabel("Lead owner", { exact: true }).isEnabled(),
  );
  const readonly = await session("readonly");
  await go(readonly.page, "/admin/crm/relationship-readonly");
  assert.ok(
    await readonly.page
      .getByLabel("Your private note", { exact: true })
      .isDisabled(),
  );
  const write = {
    action: "activity",
    requestId: randomUUID(),
    type: "note",
    body: "Forbidden",
  };
  assert.equal(
    (
      await readonly.context.request.post(
        `${origin}/api/admin/leads/relationship-readonly/workspace`,
        { headers: { Origin: origin }, data: write },
      )
    ).status(),
    403,
  );
  const outsider = await session("outsider");
  assert.equal(
    (
      await outsider.context.request.get(
        `${origin}/api/admin/leads/${leadId}/workspace`,
      )
    ).status(),
    404,
  );
  assert.equal(
    (
      await context.request.post(
        `${origin}/api/admin/leads/${leadId}/workspace`,
        { headers: { Origin: "https://other.example.test" }, data: write },
      )
    ).status(),
    403,
  );
  const keys = await client.context.request.get(
    `${origin}/api/notifications/push`,
  );
  assert.equal(keys.status(), 200);
  assert.deepEqual(Object.keys(await keys.json()), ["publicKey"]);
  assert.equal(
    (
      await client.context.request.post(`${origin}/api/notifications/push`, {
        headers: { Origin: origin },
        data: { endpoint: "http://127.0.0.1/secret", keys: {} },
      })
    ).status(),
    400,
  );
  checks.push("Role, tenant, CSRF and notification endpoint boundaries hold");

  // Delayed model requests use intercepted responses; no OpenAI calls or real customer writes.
  const guest = await browser.newPage({
    viewport: { width: 390, height: 1000 },
    reducedMotion: "reduce",
    timezoneId: "UTC",
  });
  await guest.route("**/api/concierge/session", (route) =>
    route.fulfill({ json: { sessionId: "loader-preview" } }),
  );
  await guest.route("**/api/concierge/plan?*", (route) =>
    route.fulfill({ json: { records: [] } }),
  );
  let finish;
  const pending = new Promise((resolve) => {
    finish = resolve;
  });
  await guest.route("**/api/concierge/plan", async (route) => {
    await pending;
    await route
      .fulfill({
        json: {
          message: "Which dates do you have in mind?",
          question: "Choose your dates.",
        },
      })
      .catch(() => {});
  });
  const query =
    "A relaxed anniversary trip to Japan with gardens and vegetarian food";
  await guest.goto(`${origin}/plan-my-trip#idea=${encodeURIComponent(query)}`);
  await guest
    .getByRole("heading", { name: "A great journey starts with you." })
    .waitFor();
  await bounds(guest, "Mobile planning loader");
  await guest.screenshot({ path: `${out}/planning-loader-mobile.png` });
  await guest.clock.install();
  await guest.clock.fastForward(46000);
  await guest.getByText(/This request is taking a little longer/).waitFor();
  await guest
    .getByRole("link", { name: "Sign in for a more personal trip" })
    .click();
  await guest.waitForURL(/\/login\?/);
  finish();
  await guest.waitForTimeout(200);
  assert.equal(
    await guest.evaluate(() => sessionStorage.getItem("tlc-planner-prompt")),
    query,
  );
  checks.push(
    "Loader rotates content, explains long waits and preserves the query across sign-in",
  );
  const member = await client.context.newPage();
  await member.route("**/api/concierge/session", (route) =>
    route.fulfill({ json: { sessionId: "member-preview" } }),
  );
  await member.route("**/api/concierge/plan?*", (route) =>
    route.fulfill({ json: { records: [] } }),
  );
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await member.route("**/api/concierge/plan", async (route) => {
    await gate;
    await route
      .fulfill({ json: { message: "Please choose dates." } })
      .catch(() => {});
  });
  await member.goto(`${origin}/plan-my-trip#idea=${encodeURIComponent(query)}`);
  await member
    .getByRole("heading", { name: "Lovely to see you, Aanya." })
    .waitFor();
  await member.screenshot({ path: `${out}/planning-loader-desktop.png` });
  release();
  assert.deepEqual(errors, [], "No browser runtime errors");
  await writeFile(
    `${out}/checks.json`,
    JSON.stringify({ status: "passed", checks }, null, 2),
  );
  console.log(JSON.stringify({ status: "passed", checks, artifacts: out }));
} catch (error) {
  console.error(
    JSON.stringify({
      runtimeErrors: errors,
      pages: browser.contexts().flatMap((context) =>
        context.pages().map((page) => ({
          path: new URL(page.url()).pathname,
          queryKeys: [...new URL(page.url()).searchParams.keys()],
        })),
      ),
    }),
  );
  for (const context of browser.contexts())
    for (const [i, page] of context.pages().entries()) {
      await page
        .screenshot({
          path: `${out}/failure-${context === browser.contexts()[0] ? "main" : "other"}-${i}.png`,
        })
        .catch(() => {});
    }
  throw error;
} finally {
  await browser.close();
}
