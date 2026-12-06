// End-to-end companion to dashboard-smoke.mjs. Run after its demo fixtures are seeded.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
const require = createRequire(
  new URL("../apps/web/package.json", import.meta.url),
);
const project = "demo-tlc-holidays",
  orgId = "qa-admin-features",
  origin = "http://127.0.0.1:3146";
assert.equal(process.env.GCLOUD_PROJECT, project);
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8080");
assert.equal(process.env.FIREBASE_STORAGE_EMULATOR_HOST, "127.0.0.1:9199");
require("firebase-admin/app").initializeApp({ projectId: project });
const db = require("firebase-admin/firestore").getFirestore(),
  auth = require("firebase-admin/auth").getAuth();
const uid = "qa-feature-owner",
  email = "owner@features.example.test",
  password = "DemoOnly-feature-check-198!",
  now = new Date().toISOString();
await auth.deleteUser(uid).catch((error) => {
  if (error.code !== "auth/user-not-found") throw error;
});
await auth.createUser({ uid, email, password, emailVerified: true });
await auth.setCustomUserClaims(uid, { orgId, role: "owner" });
await db.doc("users/" + uid).set({
  uid,
  orgId,
  role: "owner",
  email,
  displayName: "Feature review",
  active: true,
});
await db
  .doc("orgs/" + orgId)
  .set({ name: "Feature review", settings: { catalogueMigrated: true } });
const browser = await chromium.launch(),
  page = await browser.newPage();
page.setDefaultTimeout(30000);
const errors = [],
  checks = [],
  routes = [];
page.on("pageerror", (error) => errors.push(error.message));
const headers = { Origin: origin };
async function request(path, options) {
  // Chromium permits secure cookies on loopback HTTP. Playwright’s API client
  // requires the corresponding cookie header explicitly for this local server.
  const cookies = (await page.context().cookies()).filter(
    (cookie) => cookie.domain === new URL(origin).hostname,
  );
  const response = await page.request.fetch(origin + path, {
    ...options,
    headers: {
      ...headers,
      cookie: cookies.map((c) => c.name + "=" + c.value).join("; "),
    },
  });
  assert(
    response.ok(),
    path +
      " " +
      response.status() +
      " " +
      (await response.text()).slice(0, 200),
  );
  return response;
}
async function visit(path) {
  const response = await page.goto(origin + path, {
    waitUntil: "domcontentloaded",
  });
  assert(response && response.ok(), path + " HTTP " + response?.status());
  await page.locator("main h1:visible").first().waitFor();
  assert(!page.url().includes("/login"), path + " redirected to sign in");
  assert.equal(
    new URL(page.url()).pathname,
    path === "/admin" ? "/admin/owner" : path,
  );
  const heading = await page.locator("main h1:visible").first().innerText();
  assert(
    !/application error|not found|^404$/i.test(heading),
    path + " " + heading,
  );
  return heading;
}
try {
  await page.goto(origin + "/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/admin/owner");
  await visit("/admin/crm/new");
  await page
    .getByRole("textbox", { name: "Traveller name *" })
    .fill("Feature Review Traveller");
  await page.getByRole("textbox", { name: "Phone *" }).fill("9999991098");
  await page.getByRole("textbox", { name: "Destinations" }).fill("Bangkok");
  await page.getByRole("button", { name: "Create lead" }).click();
  await page.waitForURL(
    (url) =>
      /\/admin\/crm\/[^/]+$/.test(url.pathname) &&
      !url.pathname.endsWith("/new"),
  );
  const leadId = new URL(page.url()).pathname.split("/").pop();
  const lead = (await db.doc("leads/" + leadId).get()).data();
  assert.equal(lead.orgId, orgId);
  const customerId = lead.customerId;
  await page.goto(origin + "/admin/quotes/new?leadId=" + leadId);
  await page
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("Private airport transfer");
  await page.getByRole("spinbutton", { name: "Supplier cost" }).fill("500");
  await page.getByRole("spinbutton", { name: "Sell price" }).fill("800");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.waitForURL(
    (url) =>
      /\/admin\/quotes\/[^/]+$/.test(url.pathname) &&
      !url.pathname.endsWith("/new"),
  );
  const quoteId = new URL(page.url()).pathname.split("/").pop();
  assert.equal((await db.doc("quotes/" + quoteId).get()).get("leadId"), leadId);
  checks.push(
    "Browser sign-in, staff lead capture, customer creation and quote draft persisted through Functions",
  );
  const media = await (
    await request("/api/admin/media", {
      method: "POST",
      multipart: {
        file: {
          name: "review.jpg",
          mimeType: "image/jpeg",
          buffer: await readFile("apps/web/public/images/bangkok-palace.jpg"),
        },
      },
    })
  ).json();
  assert(media.url.startsWith("/local-storage/v0/b/"));
  assert.equal((await fetch(new URL(media.url, origin))).status, 200);
  const id = "qa-feature-review";
  const base = {
    slug: id,
    id,
    status: "published",
    image: media.url,
    imageAlt: "Bangkok palace",
    name: "Review destination",
    description:
      "A synthetic holiday destination for local integration checks.",
    summary: "A synthetic travel itinerary for a local integration check.",
  };
  const payloads = {
    destinations: {
      ...base,
      country: "Thailand",
      region: "international",
      tagline: "Royal Bangkok",
      overview: base.description,
      bestTime: "Winter",
      idealDuration: "Four days",
    },
    trips: {
      ...base,
      title: "Review holiday",
      destination: "Thailand",
      destinationSlug: id,
      days: 4,
      nights: 3,
    },
    hotels: {
      ...base,
      destinationSlug: id,
      location: "Bangkok",
      starRating: 4,
      priceBand: "premium",
    },
    travelStyles: { ...base, note: "A quiet escape" },
    tripCategories: base,
  };
  for (const [collection, data] of Object.entries(payloads)) {
    await request("/api/admin/content", {
      method: "POST",
      data: { collection, data },
    });
    assert.equal(
      (await db.doc(collection + "/" + id).get()).get("status"),
      "published",
    );
  }
  for (const path of ["/destinations/", "/trips/", "/hotels/", "/holidays/"]) {
    const response = await page.goto(origin + path + id);
    assert(response.ok(), path + response.status());
    await page.locator("h1:visible").first().waitFor();
  }
  checks.push(
    "Public catalogue publish, destination, trip, hotel and style pages, and Storage media download",
  );
  const instances = {
    bookings: "smoke-booking",
    conversations: "audit-readonly-thread",
    financeDocuments: "smoke-private",
  };
  for (const [collection, fixture] of Object.entries(instances)) {
    const sample = (await db.doc(collection + "/" + fixture).get()).data();
    assert(sample, "Run dashboard-smoke fixtures first");
    await db.doc(collection + "/" + id).set({
      ...sample,
      orgId,
      id,
      leadId,
      quoteId,
      customerId,
      assignedUid: uid,
    });
  }
  await db.doc("supportRequests/" + id).set({
    id,
    orgId,
    assignedUid: uid,
    subject: "Airport pickup",
    body: "Please confirm my transfer.",
    status: "open",
    updatedAt: now,
  });
  const params = {
    bookings: id,
    conversations: id,
    crm: leadId,
    customers: customerId,
    quotes: quoteId,
    support: id,
    finance: id,
  };
  const files = await readdir("apps/web/src/app/admin", { recursive: true });
  for (const file of files
    .filter((f) => f === "page.tsx" || f.endsWith("/page.tsx"))
    .sort()) {
    const path =
      "/admin" +
      (file === "page.tsx" ? "" : "/" + file.replace(/\/page\.tsx$/, ""));
    const cases = path.includes("[collection]")
      ? Object.keys(payloads).map((coll) =>
          path.replace("[collection]", coll).replace("[id]", id),
        )
      : [path.replace("[id]", params[path.split("/")[2]] || id)];
    for (const item of cases) {
      const heading = await visit(item);
      const layouts = [];
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        layouts.push(await page.locator(".admin-main:visible").evaluate(main => ({
          width: innerWidth,
          titleSize: parseFloat(getComputedStyle(main.querySelector("h1")).fontSize),
          overflow: Math.max(main.scrollWidth - main.clientWidth, document.documentElement.scrollWidth - innerWidth),
        })));
      }
      routes.push({ path: item, heading, layouts });
    }
  }
  const csv = await request(
    "/admin/finance/export?report=ledger&currency=INR",
    { method: "GET" },
  );
  assert.match(csv.headers()["content-type"], /csv/);
  await visit("/admin/settings/persona");
  await page.getByRole("button", { name: "Save new version" }).click();
  await page.getByText(/Version \d+ is now active/).waitFor();
  const persona = await db.doc("personas/tara-" + orgId).get();
  assert.equal(persona.get("orgId"), orgId);
  const revisions = await Promise.all(
    [1, 2].map(async () => {
      const response = await request("/api/admin/persona", {
        method: "POST",
        data: persona.data(),
      });
      return (await response.json()).version;
    }),
  );
  assert.deepEqual(
    revisions.sort((a, b) => a - b),
    [persona.get("version") + 1, persona.get("version") + 2],
  );
  checks.push("Concurrent persona edits saved as distinct audited versions");
  await visit("/admin/settings/leads");
  await page.getByRole("button", { name: /save/i }).click();
  await page.getByText("Assignment policy saved.").waitFor();
  for (const collection of Object.keys(payloads)) {
    await request("/api/admin/content", {
      method: "DELETE",
      data: { collection, id },
    });
    assert.equal(
      (await db.doc(collection + "/" + id).get()).get("status"),
      "archived",
    );
  }
  assert.equal((await page.request.get(origin + "/trips/" + id)).status(), 404);
  checks.push(
    "Finance CSV, persona version, lead assignment settings, catalogue archive and public removal",
  );
  for (const { path, layouts } of routes) {
    for (const { width, overflow, titleSize } of layouts) {
      assert(overflow <= 1, path + " overflows by " + overflow + "px at " + width);
      assert(titleSize <= 40, path + " heading exceeds 40px at " + width);
    }
  }
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(
    page.url(),
    (
      await page
        .locator("main:visible")
        .first()
        .innerText({ timeout: 1500 })
        .catch(() => "")
    ).slice(-1400),
  );
  throw error;
} finally {
  await writeFile(
    "/tmp/tlc-admin-feature-review.json",
    JSON.stringify({ routes, checks, errors }, null, 2),
  );
  console.log(JSON.stringify({ routes: routes.length, checks, errors }));
  await browser.close();
}
