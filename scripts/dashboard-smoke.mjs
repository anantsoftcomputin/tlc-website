import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { openSync, closeSync } from "node:fs";
import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";
const require = createRequire(
  new URL("../apps/web/package.json", import.meta.url),
);
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");
if (
  !process.env.FIRESTORE_EMULATOR_HOST ||
  !process.env.FIREBASE_AUTH_EMULATOR_HOST
)
  throw new Error("Auth and Firestore emulators are required");
if (
  process.env.GCLOUD_PROJECT &&
  process.env.GCLOUD_PROJECT !== "demo-tlc-holidays"
)
  throw new Error("Only the demo project is permitted");
initializeApp({ projectId: "demo-tlc-holidays" });
const db = getFirestore();
const auth = getAuth();
const orgId = "tlc-vacations";
const password = "Emulator-only-123!";
const now = new Date().toISOString();
for (const role of [
  "super_admin",
  "owner",
  "admin",
  "manager",
  "sales",
  "travel_consultant",
  "accounts",
  "marketing",
  "content_editor",
  "readonly",
  "customer",
  "other",
  "unverified",
]) {
  const uid = `smoke-${role}`;
  try {
    await auth.deleteUser(uid);
  } catch {
    /* first run */
  }
  await auth.createUser({
    uid,
    email: `${role}@example.test`,
    password,
    displayName: `Test ${role}`,
    emailVerified: role !== "unverified",
  });
  if (!["customer", "other", "unverified"].includes(role)) {
    await auth.setCustomUserClaims(uid, { role, orgId });
    await db.doc(`users/${uid}`).set({
      uid,
      orgId,
      role,
      email: `${role}@example.test`,
      displayName: `Test ${role}`,
      active: true,
    });
  }
}
await db.doc(`orgs/${orgId}`).set({
  name: "TLC local demo",
  settings: { leadAssignment: { defaultUid: "smoke-sales" } },
});
await db.doc("customers/smoke-customer").set({
  orgId,
  name: "Demo Traveller",
  emails: ["customer@example.test"],
  phones: ["+919999999999"],
  ownerUid: "smoke-sales",
});
await db.doc("customers/smoke-other").set({
  orgId,
  name: "Private Traveller",
  emails: ["other@example.test"],
  ownerUid: "smoke-owner",
});
await db.doc("leads/smoke-lead").set({
  id: "smoke-lead",
  orgId,
  customerId: "smoke-customer",
  title: "A week in Bali",
  assignedUid: "smoke-sales",
  status: "contacted",
  priority: "high",
  createdAt: now,
  updatedAt: now,
  sla: { firstResponseDueAt: now },
});
await db.doc("leads/smoke-private").set({
  id: "smoke-private",
  orgId,
  customerId: "smoke-other",
  title: "Private Antarctica trip",
  assignedUid: "smoke-owner",
  status: "contacted",
  createdAt: now,
  updatedAt: now,
});
for (const [id, customerId, leadId, number] of [
  ["smoke-booking", "smoke-customer", "smoke-lead", "TLC-DEMO-BALI"],
  [
    "smoke-private-booking",
    "smoke-other",
    "smoke-private",
    "PRIVATE-ANTARCTICA",
  ],
]) {
  await db.doc(`bookings/${id}`).set({
    id,
    orgId,
    customerId,
    leadId,
    bookingNumber: number,
    status: "confirmed",
    paymentStatus: "partial",
    approvedAt: now,
    totals: { sell: 50000, cost: 35000, currency: "INR" },
    items: [
      {
        id: "stay",
        kind: "hotel",
        description: "Bali beach stay",
        dates: { start: "2027-01-01", end: "2027-01-07" },
        itemStatus: "confirmed",
        costPrice: 35000,
        raw: { secret: "SUPPLIER-SECRET" },
      },
    ],
    documents: [],
    createdAt: now,
    updatedAt: now,
  });
}
await db
  .doc("financeDocuments/smoke-private")
  .set({ orgId, customer: { id: "smoke-other" }, type: "invoice" });

const audit = {
  createdAt: now,
  updatedAt: now,
  createdBy: "audit",
  updatedBy: "audit",
};
const item = {
  id: "stay",
  kind: "hotel",
  supplierId: "hotel-supplier",
  supplierRef: "reference",
  description: "Bali beach stay",
  dates: { start: "2027-01-01", end: "2027-01-07" },
  pax: { adults: 2, children: 0, infants: 0 },
  costPrice: 35000,
  sellPrice: 50000,
  taxes: [],
  serviceFee: 0,
  discount: 0,
  commission: 0,
  currency: "INR",
  source: "manual",
  fetchedAt: now,
};
const totals = {
  cost: 35000,
  sell: 50000,
  tax: 0,
  fees: 0,
  discount: 0,
  commission: 0,
  gp: 15000,
  marginPct: 30,
  currency: "INR",
};
await db.doc("bookings/smoke-booking").update({
  quoteId: "audit-sent",
  items: [{ ...item, itemStatus: "confirmed" }],
  travellers: [
    {
      id: "traveller",
      type: "adult",
      title: "Ms",
      firstName: "Demo",
      lastName: "Traveller",
      dob: "1990-01-01",
      nationality: "IN",
    },
  ],
  timeline: [],
  profitability: { revenue: 50000, cost: 35000, gp: 15000, marginPct: 30 },
  totals,
  ...audit,
});
await db.doc("bookings/audit-completed").set({
  ...(await db.doc("bookings/smoke-booking").get()).data(),
  id: "audit-completed",
  bookingNumber: "AUDIT-COMPLETED",
  status: "completed",
  completedAt: now,
  items: [
    {
      ...item,
      itemStatus: "confirmed",
      dates: { start: "2025-01-01", end: "2025-01-07" },
    },
  ],
});
for (const [id, version, status] of [
  ["audit-sent", 1, "sent"],
  ["audit-draft", 2, "draft"],
])
  await db.doc(`quotes/${id}`).set({
    id,
    orgId,
    leadId: "smoke-lead",
    customerId: "smoke-customer",
    quoteNumber: `AUDIT-QUOTE-V${version}`,
    version,
    status,
    items: [item],
    totals,
    validUntil: "2027-01-01T00:00:00.000Z",
    shareToken: `audit-share-token-${id}-long-enough`,
    approvals: [],
    ...audit,
  });
await db.doc("leads/audit-marketing-lead").set({
  id: "audit-marketing-lead",
  orgId,
  customerId: "smoke-customer",
  title: "Restricted quote for role audit",
  assignedUid: "smoke-marketing",
  status: "contacted",
  ...audit,
});
await db.doc("quotes/audit-marketing-quote").set({
  ...(await db.doc("quotes/audit-sent").get()).data(),
  id: "audit-marketing-quote",
  leadId: "audit-marketing-lead",
  quoteNumber: "AUDIT-RESTRICTED-MARKETING",
  shareToken: "audit-restricted-token-long-enough",
});
await db.doc("conversations/audit-readonly-thread").set({
  id: "audit-readonly-thread",
  orgId,
  channel: "web",
  mode: "text",
  customerId: "smoke-customer",
  assignedUid: "smoke-readonly",
  summary: "Read-only audit thread",
  status: "bot",
  lastMessageAt: now,
  turnCount: 1,
  personaSnapshot: { name: "Tara", version: 1 },
  ...audit,
});
await db.doc("conversations/audit-sales-transfer").set({
  ...(await db.doc("conversations/audit-readonly-thread").get()).data(),
  id: "audit-sales-transfer",
  assignedUid: "smoke-sales",
  summary: "Confirm the airport transfer in Bangkok",
  status: "human",
});
await db.doc("conversations/audit-whatsapp-unassigned").set({
  id: "audit-whatsapp-unassigned",
  orgId,
  channel: "whatsapp",
  mode: "text",
  customerId: "smoke-customer",
  assignedUid: "unassigned",
  summary: "New WhatsApp unassigned case",
  status: "human",
  lastMessageAt: now,
  turnCount: 1,
  ...audit,
});

await db.doc("bookings/audit-usd").set({
  ...(await db.doc("bookings/smoke-booking").get()).data(),
  id: "audit-usd",
  bookingNumber: "AUDIT-USD-BOOKING",
  customerId: "smoke-other",
  leadId: "smoke-private",
  totals: { ...totals, currency: "USD", cost: 700, sell: 1000, gp: 300 },
  items: [
    {
      ...item,
      currency: "USD",
      costPrice: 700,
      sellPrice: 1000,
      itemStatus: "confirmed",
    },
  ],
  profitability: { revenue: 1000, cost: 700, gp: 300, marginPct: 30 },
});
for (const [id, currency, amount, bookingId] of [
  ["audit-inr", "INR", 10000, "smoke-booking"],
  ["audit-usd", "USD", 1000, "audit-usd"],
])
  await db.doc(`ledger/${id}`).set({
    id,
    orgId,
    type: "receivable",
    currency,
    amount,
    settledAmount: 0,
    status: "open",
    bookingId,
    dueAt: "2027-01-01T00:00:00Z",
    ...audit,
  });

const shared = await import(require.resolve("@tlc/shared"));
await db.doc("financeDocuments/smoke-private").set(
  shared.financeDocumentSchema.parse({
    id: "smoke-private",
    orgId,
    bookingId: "smoke-private-booking",
    type: "invoice",
    number: "AUDIT-PRIVATE-INVOICE",
    issueDate: "2026-11-01",
    currency: "INR",
    customer: { id: "smoke-other", name: "Private Traveller" },
    seller: shared.defaultTaxProfile(),
    taxableValue: 1000,
    gstRatePct: 0,
    cgst: 0,
    sgst: 0,
    igst: 0,
    total: 1000,
    sac: "998551",
    placeOfSupply: "Maharashtra",
    status: "issued",
    issuedAt: now,
    issuedBy: "smoke-owner",
    ...audit,
  }),
);
for (const [id, currency, amount, bookingId] of [
  ["audit-inr", "INR", 10000, "smoke-booking"],
  ["audit-usd", "USD", 1000, "audit-usd"],
])
  await db.doc(`ledger/${id}`).set(
    shared.ledgerEntrySchema.parse({
      id,
      orgId,
      type: "receivable",
      currency,
      amount,
      settledAmount: 0,
      status: "open",
      bookingId,
      dueDate: "2027-01-01",
      party: {
        id: currency === "INR" ? "smoke-customer" : "smoke-other",
        type: "customer",
        name: "Audit traveller",
      },
      gst: { ratePct: 0, amount: 0 },
      ...audit,
    }),
  );
for (const name of ["smoke-booking", "audit-completed", "audit-usd"])
  shared.bookingSchema.parse((await db.doc(`bookings/${name}`).get()).data());
for (const name of ["audit-sent", "audit-draft", "audit-marketing-quote"])
  shared.quoteSchema.parse((await db.doc(`quotes/${name}`).get()).data());

// Assignment migrations must preserve the employee pipeline and its detail links.
await db.doc("leads/audit-legacy-assignment").set({
  id: "audit-legacy-assignment",
  orgId,
  customerId: "smoke-customer",
  title: "LEGACY-ASSIGNED-LEAD",
  assignedTo: "smoke-sales",
  stage: "requirement_received",
  priority: "normal",
  createdAt: now,
  updatedAt: now,
});
await db.doc("leads/audit-legacy-private").set({
  id: "audit-legacy-private",
  orgId,
  customerId: "smoke-other",
  title: "PRIVATE-LEGACY-LEAD",
  assignedTo: "smoke-owner",
  stage: "requirement_received",
  createdAt: now,
  updatedAt: now,
});
await db.doc("leads/smoke-lead").update({ assignedTo: "smoke-sales" });
await db.doc("trips/audit-catalogue-trip").set({
  orgId,
  id: "audit-catalogue-trip",
  title: "AUDIT-CATALOGUE-TRIP",
  slug: "audit-catalogue-trip",
  status: "draft",
  image: "/images/hero-braies.jpg",
  destination: "Bali",
  destinationSlug: "bali",
  summary: "Demo catalogue record",
  days: 7,
  nights: 6,
  route: [],
  styles: [],
  idealFor: [],
  itinerary: [],
  inclusions: [],
  updatedAt: now,
});
try {
  await auth.deleteUser("smoke-reenable");
} catch {}
await auth.createUser({
  uid: "smoke-reenable",
  email: "reenable@example.test",
  password,
  emailVerified: true,
  disabled: true,
});
await auth.setCustomUserClaims("smoke-reenable", { role: "sales", orgId });
await db.doc("users/smoke-reenable").set({
  uid: "smoke-reenable",
  orgId,
  role: "sales",
  email: "reenable@example.test",
  displayName: "Legacy disabled employee",
  active: false,
  disabled: true,
});

const base = process.env.PORTAL_TEST_BASE_URL || "http://127.0.0.1:3145";
await mkdir("/tmp/tlc-dashboard-smoke", { recursive: true });
const serverLog = openSync("/tmp/tlc-dashboard-smoke/server.log", "w");
const server = process.env.PORTAL_TEST_BASE_URL
  ? null
  : spawn(
      process.execPath,
      [
        "scripts/local-web.mjs",
        process.env.DASHBOARD_SMOKE_MODE === "production" ? "start" : "dev",
        "--hostname",
        "127.0.0.1",
        "--port",
        "3145",
      ],
      {
        stdio: ["ignore", serverLog, serverLog],
        detached: true,
        env: {
          ...process.env,
          TLC_NEXT_DIST_DIR:
            process.env.TLC_NEXT_DIST_DIR || ".next/dashboard-smoke",
        },
      },
    );
closeSync(serverLog);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let browser;
try {
  for (let i = 0; i < 90; i++) {
    try {
      if ((await fetch(`${base}/login`)).ok) break;
    } catch {}
    if (i === 89) throw new Error("Web server did not start");
    await delay(1000);
  }
  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
    headless: true,
  });
  const output = "/tmp/tlc-dashboard-smoke";
  await mkdir(output, { recursive: true });
  const errors = [];
  const observations = [];
  const navigation = [];
  async function login(role) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    if (process.env.DASHBOARD_SMOKE_MODE === "production") {
      // Chromium accepts secure cookies on loopback; Playwright's API client does not.
      // Mirror the browser's demo session for API checks against the same local server.
      for (const method of ["get", "post", "put", "patch", "delete"]) {
        const original = context.request[method].bind(context.request);
        context.request[method] = async (url, options = {}) =>
          original(url, {
            ...options,
            headers: {
              cookie: (await context.cookies())
                .map((cookie) => `${cookie.name}=${cookie.value}`)
                .join("; "),
              ...(options.headers || {}),
            },
          });
      }
    }
    context.setDefaultNavigationTimeout(90000);
    context.setDefaultTimeout(60000);
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(`${role}: ${error.message}`));
    await page.goto(`${base}/login`);
    await page.getByLabel("Email address").fill(`${role}@example.test`);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    if (role === "unverified") {
      await page.getByRole("status").waitFor();
      assert.match(await page.getByRole("status").innerText(), /verification/);
      return { page, context };
    }
    await page.waitForURL(/\/(admin\/(owner|employee)|client)$/, {
      timeout: 45000,
    });
    await page.locator("main h1").first().waitFor();
    return { page, context };
  }
  async function mainText(page) {
    const snapshot = await page.waitForFunction(
      () => document.querySelector("main")?.innerText.trim() || false,
    );
    return snapshot.jsonValue();
  }
  for (const role of [
    "super_admin",
    "owner",
    "admin",
    "manager",
    "sales",
    "travel_consultant",
    "accounts",
    "marketing",
    "content_editor",
    "readonly",
  ]) {
    const { page, context } = await login(role);
    assert.match(
      page.url(),
      new RegExp(
        ["super_admin", "owner", "admin", "manager"].includes(role)
          ? "/admin/owner$"
          : "/admin/employee$",
      ),
    );
    await page.screenshot({ path: `${output}/${role}.png`, fullPage: true });
    const text = await mainText(page);
    if (role === "sales") {
      assert.match(text, /TLC-DEMO-BALI/);
      assert.doesNotMatch(text, /PRIVATE-ANTARCTICA/);
    }
    if (["marketing", "content_editor"].includes(role))
      assert.doesNotMatch(text, /Upcoming departures|Client support/);
    if (role === "owner") {
      await page.goto(`${base}/admin/team`);
      assert.match(await mainText(page), /Team/);
    }

    const navLinks = await page
      .locator('nav[aria-label="Admin navigation"] a')
      .evaluateAll((links) =>
        links.map((link) => ({
          label: link.textContent,
          href: link.getAttribute("href"),
        })),
      );
    for (const link of navLinks) {
      const response = await context.request.get(`${base}${link.href}`, {
        maxRedirects: 0,
      });
      assert.equal(
        response.status(),
        200,
        `${role} navigation ${link.href} returned ${response.status()}`,
      );
      const html = await response.text();
      assert(
        !html.includes("An error occurred in the Server Components render"),
        `${role} navigation ${link.href} failed to render`,
      );
      navigation.push({
        role,
        ...link,
        status: response.status(),
        redirect: response.headers().location || null,
      });
    }

    if (role === "owner") {
      await page.goto(`${base}/admin/finance`);
      assert.match(
        await page.locator(".finance-kpi-grid:visible").innerText(),
        /INR 10,000/,
      );
      assert.doesNotMatch(
        await page.locator(".finance-kpi-grid:visible").innerText(),
        /11,000/,
      );
      await page.getByRole("combobox", { name: /Reporting currency/ }).selectOption("USD");
      await page
        .getByRole("button", { name: "Show currency", exact: true })
        .click();
      assert.match(
        await page.locator(".finance-kpi-grid:visible").innerText(),
        /USD 1,000/,
      );
      const csv = await context.request.get(
        `${base}/admin/finance/export?report=ledger&currency=USD`,
      );
      assert.equal(csv.status(), 200);
      assert.match(await csv.text(), /USD/);
      assert.doesNotMatch(await csv.text(), /audit-inr/);
    }
    if (role === "sales") {
      assert.match(
        await page
          .locator(".workspace-stat-grid article")
          .filter({ hasText: "Active bookings" })
          .innerText(),
        /Active bookings\n1\n/,
      );
      assert.match(
        await page
          .locator(".workspace-stat-grid article")
          .filter({ hasText: "Quotes in progress" })
          .innerText(),
        /Quotes in progress\n1\n/,
      );
      const shell = await page.locator(".admin-shell:visible").elementHandle();
      const communications = page.getByRole("navigation", {name: "Admin navigation"}).getByRole("link", {name: "Communications", exact: true});
      await communications.click();
      await page.getByRole("heading", {name: "Recent conversations"}).waitFor();
      assert(await shell.evaluate(node => node.isConnected), "Admin navigation should retain the shell");
      assert.equal(await communications.getAttribute("aria-current"), "page");
      await page.getByRole("link", { name: /Confirm the airport transfer in Bangkok/ }).waitFor();
      assert.doesNotMatch(await mainText(page), /Read-only audit thread|New WhatsApp unassigned case/);
      for (const width of [1440,390]) {
        await page.setViewportSize({width, height:900});
        const title = page.getByRole("heading", {level:1, name:"Communications"});
        assert(await title.evaluate(el => parseFloat(getComputedStyle(el).fontSize) <= 40));
        if (width === 390) {
          await page.waitForFunction(() => document.querySelector(".admin-sidebar").getBoundingClientRect().right <= 0);
        }
        await page.screenshot({path:`${output}/communications-sales-${width}.png`, animations: "disabled"});
      }
      await page.getByRole("link", {name:"Open inbox",exact:true}).click();
      await page.getByRole("heading",{name:"Conversation inbox"}).waitFor();
      await page.setViewportSize({width:1440,height:1000});
      assert.doesNotMatch(await mainText(page), /New WhatsApp unassigned case/);
    }
    if (role === "readonly" || role === "accounts") {
      await page.goto(`${base}/admin/bookings/smoke-booking`);
      assert.equal(
        await page.getByRole("button", { name: "Mark trip completed" }).count(),
        0,
      );
      assert.equal(
        await page.getByRole("button", { name: "Update", exact: true }).count(),
        0,
      );
      assert.equal(
        await page.getByRole("button", { name: "Add document" }).count(),
        0,
      );
    }
    if (role === "readonly") {
      await page.goto(`${base}/admin/conversations/audit-readonly-thread`);
      assert.equal(
        await page
          .getByRole("button", { name: "Take over", exact: true })
          .count(),
        0,
      );
      const denied = await context.request.patch(
        `${base}/api/admin/conversations`,
        {
          headers: { origin: base },
          data: { id: "audit-readonly-thread", action: "takeover" },
        },
      );
      assert.equal(denied.status(), 403);
    }
    if (role === "marketing") {
      await page.goto(`${base}/admin/quotes/audit-marketing-quote`);
      await page.waitForURL(/\/admin\/employee/);
      assert.doesNotMatch(await mainText(page), /Supplier cost/);
      await page.goto(`${base}/admin/crm/audit-marketing-lead`);
      await page.waitForURL(/\/admin\/employee/);
    }
    if (role === "manager") {
      await page.goto(`${base}/admin/settings/personalization`);
      await page
        .getByRole("heading", { name: "Personal travel pricing", exact: true })
        .waitFor();
      await page.goto(`${base}/admin/settings/persona`);
      await page.waitForURL(/\/admin\/owner/);
    }
    if (role === "content_editor")
      assert.equal(
        await page
          .getByRole("link", { name: "Open alerts", exact: true })
          .count(),
        0,
      );
    if (["sales", "travel_consultant", "readonly", "accounts"].includes(role)) {
      await page.goto(`${base}/admin/content/trips`);
      assert.equal(
        await page
          .getByRole("link", { name: "New package", exact: true })
          .count(),
        0,
      );
      await page
        .getByRole("link")
        .filter({ hasText: "AUDIT-CATALOGUE-TRIP" })
        .click();
      await page
        .getByText("View-only catalogue access.", { exact: false })
        .waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: "Save content", exact: true })
          .count(),
        0,
      );
      assert.equal(
        await page.locator('input[name="title"]').isDisabled(),
        true,
      );
      const denied = await context.request.post(`${base}/api/admin/content`, {
        headers: { origin: base },
        data: { collection: "trips", data: { id: "audit-catalogue-trip" } },
      });
      assert.equal(denied.status(), 403);
    }
    if (role === "sales") {
      await page.goto(`${base}/admin/crm`);
      assert.match(await mainText(page), /LEGACY-ASSIGNED-LEAD/);
      assert.doesNotMatch(await mainText(page), /PRIVATE-LEGACY-LEAD/);
      assert.equal(
        await page
          .locator(".lead-card")
          .filter({ hasText: "A week in Bali" })
          .count(),
        1,
      );
      await page
        .getByRole("link")
        .filter({ hasText: "LEGACY-ASSIGNED-LEAD" })
        .click();
      await page
        .getByRole("heading", { name: "LEGACY-ASSIGNED-LEAD", exact: true })
        .waitFor();
    }
    if (role === "readonly") {
      await page.goto(`${base}/admin/crm`);
      assert.equal(
        await page.getByRole("link", { name: "New lead", exact: true }).count(),
        0,
      );
    }
    if (role === "owner") {
      await page.goto(`${base}/admin/team`);
      const enabled = page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/admin/team") &&
          response.request().method() === "POST",
      );
      await page
        .locator(".client-record")
        .filter({ hasText: "reenable@example.test" })
        .getByRole("button", { name: "Enable", exact: true })
        .click();
      assert.equal((await enabled).status(), 200);
      assert.equal(
        (await db.doc("users/smoke-reenable").get()).data().disabled,
        false,
      );
      assert.equal((await auth.getUser("smoke-reenable")).disabled, false);
      await page.goto(`${base}/admin/content/trips/audit-catalogue-trip`);
      await page
        .getByRole("button", { name: "Save content", exact: true })
        .waitFor();
      await page.route("**/api/admin/content", (route) =>
        route.request().method() === "DELETE"
          ? route.abort("failed")
          : route.continue(),
      );
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", { name: "Archive tour package", exact: true })
        .click();
      await page.locator(".lead-form-error").waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: "Archive tour package", exact: true })
          .isEnabled(),
        true,
      );
      await page.unroute("**/api/admin/content");
      const restored = await login("reenable");
      await restored.context.close();
      const disabled = await context.request.post(`${base}/api/admin/team`, {
        headers: { origin: base },
        data: {
          email: "reenable@example.test",
          name: "Legacy disabled employee",
          role: "sales",
          active: false,
        },
      });
      assert.equal(disabled.status(), 200);
      assert.equal(
        (await db.doc("users/smoke-reenable").get()).data().disabled,
        true,
      );
      assert.equal((await auth.getUser("smoke-reenable")).disabled, true);
    }
    console.log("Role checks passed:", role);
    await context.close();
  }
  const client = await login("customer");
  const content = await mainText(client.page);
  assert.match(content, /Your revised itinerary is being prepared/);
  assert.doesNotMatch(content, /AUDIT-QUOTE-V2/);
  assert.match(content, /TLC-DEMO-BALI/);
  assert.doesNotMatch(content, /PRIVATE-ANTARCTICA|SUPPLIER-SECRET/);
  const privateDoc = await client.context.request.get(
    `${base}/client/documents/smoke-private`,
  );
  assert.equal(privateDoc.status(), 404);
  const forbidden = await client.context.request.patch(
    `${base}/api/admin/support`,
    { headers: { origin: base }, data: {} },
  );
  assert.equal(forbidden.status(), 403);
  await client.page
    .getByLabel("What can we help with?")
    .fill("Airport transfer question");
  await client.page
    .getByLabel("Your message")
    .fill("Can you arrange our airport transfer?");
  await client.page.getByRole("button", { name: "Send to TLC" }).click();
  await client.page.getByRole("status").waitFor();
  assert.match(
    await client.page.getByRole("status").innerText(),
    /request is with/,
  );
  const requestDocs = await db
    .collection("supportRequests")
    .where("clientUid", "==", "smoke-customer")
    .get();
  const requestId = requestDocs.docs.at(-1).id;
  const employee = await login("sales");
  await employee.page.goto(`${base}/admin/support/${requestId}`);
  await employee.page
    .getByLabel("Reply to client")
    .fill("Yes, your airport transfer is arranged.");
  await employee.page.getByRole("combobox").selectOption("answered");
  await employee.page.getByRole("button", { name: "Save reply" }).click();
  await employee.page.getByRole("status").waitFor();
  await client.page.reload();
  await client.page
    .getByText("Yes, your airport transfer is arranged.")
    .waitFor();
  await client.page.screenshot({
    path: `${output}/client.png`,
    fullPage: true,
  });
  await client.page.setViewportSize({ width: 390, height: 844 });
  await client.page.screenshot({
    path: `${output}/client-mobile.png`,
    fullPage: true,
  });
  assert.equal(
    await client.page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
    false,
    "Mobile layout overflows",
  );
  const other = await login("other");
  assert.doesNotMatch(
    await mainText(other.page),
    /Airport transfer question|TLC-DEMO-BALI/,
  );
  const unverified = await login("unverified");
  assert.match(unverified.page.url(), /login/);

  const filler = (await db.doc("bookings/smoke-booking").get()).data();
  const batch = db.batch();
  for (let i = 0; i < 105; i++) {
    const id = `aaa-pagination-${String(i).padStart(3, "0")}`;
    batch.set(db.doc(`bookings/${id}`), {
      ...filler,
      id,
      customerId: "smoke-other",
      leadId: "smoke-private",
      bookingNumber: `AUDIT-OTHER-${i}`,
    });
  }
  for (let i = 0; i < 55; i++) {
    const id = `zz-own-page-${String(i).padStart(3, "0")}`;
    batch.set(db.doc(`bookings/${id}`), {
      ...filler,
      id,
      status: "completed",
      bookingNumber: `OWN-ARCHIVE-${i}`,
      items: [
        {
          ...item,
          itemStatus: "confirmed",
          dates: { start: "2025-01-01", end: "2025-01-07" },
        },
      ],
    });
  }
  await batch.commit();
  await employee.page.goto(`${base}/admin/bookings`);
  assert.match(await mainText(employee.page), /TLC-DEMO-BALI/);
  assert.doesNotMatch(await mainText(employee.page), /AUDIT-OTHER/);
  await employee.page
    .getByRole("link", { name: "Next page", exact: true })
    .click();
  assert.match(await mainText(employee.page), /OWN-ARCHIVE/);
  assert.doesNotMatch(await mainText(employee.page), /AUDIT-OTHER/);
  await client.page.goto(`${base}/client/history?kind=bookings`);
  assert.match(await mainText(client.page), /57 records/);
  await client.page
    .getByRole("link", { name: "Next page", exact: true })
    .click();
  assert.match(await mainText(client.page), /OWN-ARCHIVE/);
  assert.doesNotMatch(await mainText(client.page), /AUDIT-OTHER/);
  await client.page.goto(`${base}/client/history?kind=itineraries`);
  assert.match(await mainText(client.page), /Superseded/);
  assert.match(await mainText(client.page), /Itinerary in preparation/);
  const owner = await login("owner");
  const dispatchBody = {
    kind: "conversation",
    id: "audit-whatsapp-unassigned",
    assignedUid: "smoke-sales",
    expectedUid: "unassigned",
    requestId: randomUUID(),
  };
  const forbiddenAssign = await employee.context.request.patch(
    `${base}/api/admin/assign-work`,
    { headers: { origin: base }, data: dispatchBody },
  );
  assert.equal(forbiddenAssign.status(), 403);
  const badAssign = await owner.context.request.patch(
    `${base}/api/admin/assign-work`,
    {
      headers: { origin: base },
      data: { ...dispatchBody, assignedUid: "smoke-marketing" },
    },
  );
  assert.equal(badAssign.status(), 403);
  await owner.page.goto(`${base}/admin/dispatch`);
  await owner.page
    .getByLabel("Assign conversation audit-whatsapp-unassigned")
    .selectOption("smoke-sales");
  const assignedResponse = owner.page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/admin/assign-work") &&
      response.request().method() === "PATCH",
  );
  await owner.page
    .locator("form")
    .filter({
      has: owner.page.getByLabel(
        "Assign conversation audit-whatsapp-unassigned",
      ),
    })
    .getByRole("button", { name: "Assign work", exact: true })
    .click();
  assert.equal((await assignedResponse).status(), 200);
  await employee.page.goto(`${base}/admin/conversations`);
  await employee.page
    .getByText("New WhatsApp unassigned case", { exact: true })
    .waitFor();
  assert.equal(
    (await db.doc("customers/smoke-customer").get()).data().ownerUid,
    "smoke-sales",
  );
  const conflict = await owner.context.request.patch(
    `${base}/api/admin/assign-work`,
    {
      headers: { origin: base },
      data: { ...dispatchBody, assignedUid: "smoke-owner" },
    },
  );
  assert.equal(conflict.status(), 409);
  const newCustomer = "smoke-wa-link";
  const phone = "919888777666";
  const token = randomBytes(32).toString("hex");
  const hash = createHash("sha256").update(token).digest("hex");
  await db.doc(`customers/${newCustomer}`).set({
    orgId,
    name: "Linked WhatsApp Traveller",
    phones: [`+${phone}`],
    emails: [],
    ownerUid: "smoke-sales",
    whatsappRegistrationStatus: "registered",
    communicationPreferences: { personalization: false },
  });
  await db.doc("conversations/link-phone-proof").set({
    orgId,
    customerId: newCustomer,
    channel: "whatsapp",
    whatsappAddress: phone,
    whatsappVerifiedUntil: new Date(Date.now() + 86400000).toISOString(),
    whatsappIdentityAmbiguous: false,
  });
  await db.doc(`whatsappAccountLinks/${hash}`).set({
    orgId,
    customerId: newCustomer,
    conversationId: "link-phone-proof",
    address: phone,
    used: false,
    expiresAt: new Date(Date.now() + 600000).toISOString(),
  });
  await client.page.goto(`${base}/connect-whatsapp?token=${token}`);
  await client.page.getByRole("checkbox").check();
  await client.page
    .getByRole("button", { name: "Connect my traveller", exact: true })
    .click();
  await client.page
    .getByText(
      "Your WhatsApp traveller is connected to this verified account.",
      { exact: true },
    )
    .waitFor();
  const linked = (await db.doc(`customers/${newCustomer}`).get()).data();
  assert.equal(linked.verifiedClientUid, "smoke-customer");
  assert.deepEqual(linked.emails, ["customer@example.test"]);
  assert.equal(linked.communicationPreferences.personalization, false);
  const stolen = await other.context.request.post(
    `${base}/api/client/link-whatsapp`,
    { headers: { origin: base }, data: { token, confirmed: true } },
  );
  assert.equal(stolen.status(), 403);
  const expired = randomBytes(32).toString("hex");
  await db
    .doc(
      `whatsappAccountLinks/${createHash("sha256").update(expired).digest("hex")}`,
    )
    .set({
      orgId,
      customerId: newCustomer,
      address: phone,
      conversationId: "link-phone-proof",
      used: false,
      expiresAt: "2020-01-01T00:00:00Z",
    });
  const stale = await client.context.request.post(
    `${base}/api/client/link-whatsapp`,
    { headers: { origin: base }, data: { token: expired, confirmed: true } },
  );
  assert.equal(stale.status(), 403);
  for (const kind of ["enquiries", "documents", "payments", "support"]) {
    await client.page.goto(`${base}/client/history?kind=${kind}`);
    await client.page
      .getByRole("heading", { name: "Your travel history", exact: true })
      .waitFor();
    assert.doesNotMatch(
      await mainText(client.page),
      /AUDIT-PRIVATE-INVOICE|PRIVATE-ANTARCTICA|AUDIT-OTHER/,
    );
    assert.equal(
      await client.page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      ),
      false,
      `Mobile history overflow: ${kind}`,
    );
  }
  assert.deepEqual(errors, []);
  await (
    await import("node:fs/promises")
  ).writeFile(
    "/tmp/tlc-dashboard-smoke-results.json",
    JSON.stringify({ observations, navigation, errors }, null, 2),
  );
  console.log(
    "Dashboard fixes verified: permissions, read-only controls, currency reports/CSV, current-booking counts, scoped pagination, revision states, customer archives, dispatch and verified account linking.",
  );
  console.log("Navigation routes checked:", navigation.length);
  console.log(
    "Portal checks passed: ten staff roles, verified clients, record isolation, support round trip and mobile layout.",
  );
  console.log(`Screenshots: ${output}`);
} finally {
  await browser?.close();
  if (server) {
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {
      server.kill("SIGTERM");
    }
  }
}
