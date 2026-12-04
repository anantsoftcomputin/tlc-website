// Isolated browser QA. Only the demo Firebase emulators may be used.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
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
  throw new Error("Local demo emulators are required");
const projectId = "demo-tlc-holidays";
initializeApp({ projectId });
const db = getFirestore();
const auth = getAuth();
const origin = process.env.TLC_PREVIEW_URL || "http://localhost:3107";
const output = process.env.TLC_UI_ARTIFACTS || "/tmp/tlc-premium-ui";
const orgId = "premium-ui-smoke";
await mkdir(output, { recursive: true });
await db.doc(`orgs/${orgId}`).set({ name: "TLC UI preview", settings: {} });
const password = "LocalPreview123!";
const now = new Date().toISOString();
const browser = await chromium.launch({ headless: true });
const errors = [];
const checks = [];
async function verifyBounds(page, label) {
  const state = await page.evaluate(() => ({
    width: innerWidth,
    body: document.documentElement.scrollWidth,
    main: document.querySelector(".admin-main")?.getBoundingClientRect().right,
  }));
  assert.ok(
    state.body <= state.width + 1,
    `${label}: document overflow ${JSON.stringify(state)}`,
  );
  if (state.main !== undefined)
    assert.ok(
      state.main <= state.width + 1,
      `${label}: main extends beyond viewport`,
    );
}
try {
  for (const role of ["owner", "sales"]) {
    const uid = `premium-ui-${role}`;
    await auth.deleteUser(uid).catch(() => {});
    await auth.createUser({
      uid,
      email: `premium-${role}@example.test`,
      password,
      emailVerified: true,
      displayName:
        role === "owner"
          ? "Aarav · TLC operations"
          : "Priya · Travel consultant",
    });
    await auth.setCustomUserClaims(uid, { role, orgId });
    await db.doc(`users/${uid}`).set({ uid, orgId, role, active: true });
    for (let i = 0; i < 3; i++) {
      await db.doc(`leads/premium-ui-${role}-${i}`).set({
        orgId,
        id: `premium-ui-${role}-${i}`,
        assignedUid: uid,
        status: ["new", "contacted", "qualified"][i],
        priority: "high",
        title: [
          "A thoughtful anniversary escape through Japan",
          "A family holiday with a very long destination name and travel preferences",
          "A beautiful beginning in Rajasthan",
        ][i],
        customerName: "Aanya & Rohan Mehta",
        createdAt: now,
        updatedAt: now,
        requirement: {
          destinationIds: ["bali"],
          adults: 2,
          children: 0,
          budget: 220000,
          notes: "Synthetic preview only",
        },
      });
    }
    const response = await fetch(
      `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: `premium-${role}@example.test`,
          password,
          returnSecureToken: true,
        }),
      },
    );
    const signed = await response.json();
    assert.ok(signed.idToken, "Demo login succeeded");
    const cookie = await auth.createSessionCookie(signed.idToken, {
      expiresIn: 86400000,
    });
    const context = await browser.newContext();
    await context.addCookies([
      {
        name: "__session",
        value: cookie,
        url: origin,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(`${role}: ${error.message}`));
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const route of [
        `/admin/${role === "owner" ? "owner" : "employee"}`,
        "/admin/crm?view=list",
        "/admin/crm",
        "/admin/quotes",
        "/admin/quotes/new",
        ...(role === "owner"
          ? [
              "/admin/customers",
              "/admin/finance",
              "/admin/team",
              "/admin/marketing",
            ]
          : []),
      ]) {
        await page.goto(`${origin}${route}`, {
          waitUntil: "domcontentloaded",
          timeout: 90000,
        });
        await page.locator(".admin-main").waitFor();
        await page.locator(".admin-main h1").first().waitFor();
        await page.evaluate(() => document.fonts.ready);
        await verifyBounds(page, `${role} ${route} ${width}`);
        const sizes = await page.locator(".admin-main").evaluate((main) =>
          [...main.querySelectorAll("p, label, th, td")]
            .filter(
              (el) =>
                el.getBoundingClientRect().width > 0 && el.textContent.trim(),
            )
            .map((el) => ({
              tag: el.tagName,
              size: parseFloat(getComputedStyle(el).fontSize),
              text: el.textContent.trim().slice(0, 65),
            }))
            .filter((el) => el.size < 12),
        );
        assert.deepEqual(
          sizes,
          [],
          `Unreadable text: ${role} ${route} ${width}`,
        );
        if (
          route === "/admin/owner" ||
          route === "/admin/employee" ||
          route === "/admin/crm?view=list" ||
          route === "/admin/quotes/new"
        )
          await page.screenshot({
            path: `${output}/${role}-${route.includes("crm") ? "leads" : route.includes("new") ? "quote-builder" : "dashboard"}-${width}.png`,
            fullPage: true,
          });
        checks.push(`${role} ${route} ${width}`);
      }
      if (width === 390) {
        await page
          .getByRole("button", { name: "Open navigation", exact: true })
          .click();
        await page
          .getByRole("navigation", { name: "Admin navigation" })
          .waitFor({ state: "visible" });
        assert.ok(
          await page
            .getByRole("link", { name: "Lead pipeline", exact: true })
            .isVisible(),
        );
        await page.screenshot({
          path: `${output}/${role}-mobile-navigation.png`,
        });
        await page
          .getByRole("button", { name: "Close navigation", exact: true })
          .last()
          .click();
      }
    }
    if (role === "owner") {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.locator(".admin-command-trigger").click();
      await page.getByPlaceholder("Where do you want to go?").fill("quote");
      assert.ok(
        await page
          .getByRole("dialog")
          .getByRole("link", { name: /Quotes/ })
          .isVisible(),
      );
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "Collapse sidebar", exact: true })
        .click();
      await verifyBounds(page, "Collapsed desktop sidebar");
    }
    await context.close();
  }
  const publicPage = await browser.newPage();
  for (const width of [390, 768, 1440]) {
    await publicPage.setViewportSize({ width, height: 1000 });
    for (const route of ["/", "/contact", "/terms", "/login"]) {
      await publicPage.goto(`${origin}${route}`, {
        waitUntil: "domcontentloaded",
        timeout: 90000,
      });
      await verifyBounds(publicPage, `${route} ${width}`);
      if (route === "/") {
        const hero = await publicPage
          .locator(".market-hero-content")
          .boundingBox();
        assert.ok(
          hero.x >= 0 && hero.x + hero.width <= width + 1,
          "Hero content stays inside the viewport",
        );
        for (const section of await publicPage
          .locator(".tr-home > section")
          .all()) {
          await section.scrollIntoViewIfNeeded();
          await publicPage.waitForTimeout(150);
        }
        await publicPage.evaluate(() => window.scrollTo(0, 0));
        await publicPage.waitForTimeout(500);
        await publicPage.screenshot({
          path: `${output}/home-${width}.png`,
          fullPage: true,
        });
      }
    }
  }
  assert.deepEqual(errors, [], "No browser runtime errors");
  await writeFile(
    `${output}/results.json`,
    JSON.stringify({ checks, errors }, null, 2),
  );
  console.log(
    JSON.stringify({ status: "passed", checkedScreens: checks.length, output }),
  );
} finally {
  await browser.close();
}
