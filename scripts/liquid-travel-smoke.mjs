import { chromium, webkit } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
const origin = process.env.TLC_PREVIEW_URL || "http://localhost:3107";
const fixture = JSON.parse(
  await readFile(
    "artifacts/itinerary-polish-2026-12-06/bangkok-fixture.json",
    "utf8",
  ),
);
const engineName = process.env.TLC_BROWSER || "chromium";
const browser = await (engineName === "webkit" ? webkit : chromium).launch({
  headless: true,
});
const out = "artifacts/liquid-travel-2026-12-06";
const checks = [],
  errors = [];
async function pageFor(width = 390, height = 844, account = false) {
  const page = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width, height },
    reducedMotion: "reduce",
  });
  page.on("pageerror", (error) => errors.push(error.message));
  const notes = new Map();
  let revision = 0;
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url()),
      method = route.request().method();
    if (url.pathname === "/api/client/notes") {
      if (!account)
        return route.fulfill({
          status: 401,
          json: { error: "Sign in to sync." },
        });
      if (method === "GET")
        return route.fulfill({
          json: { uid: "test-traveller", notes: [...notes.values()] },
        });
      const input = route.request().postDataJSON();
      if (method === "DELETE") {
        notes.delete(input.id);
        return route.fulfill({ json: { note: null } });
      }
      const note = {
        ...input,
        revision: ++revision,
        updatedAt: new Date().toISOString(),
      };
      notes.set(input.id, note);
      return route.fulfill({ json: { note } });
    }
    if (url.pathname === "/api/concierge/session")
      return route.fulfill({
        json: { sessionId: "00000000-0000-4000-8000-000000000002" },
      });
    if (url.pathname === "/api/concierge/plan")
      return route.fulfill({
        json:
          method === "GET" && !url.searchParams.has("id")
            ? { records: [fixture] }
            : { record: fixture, changes: [] },
      });
    if (url.pathname === "/api/concierge/messages")
      return route.fulfill({ json: { messages: [] } });
    return route.fulfill({ json: {} });
  });
  return { page, notes };
}
try {
  for (const width of engineName === "webkit"
    ? [390, 768]
    : [360, 390, 430, 1440]) {
    const { page } = await pageFor(width, width === 1440 ? 1000 : 844);
    await page.goto(`${origin}/plan-my-trip?plan=${fixture.id}`, {
      waitUntil: "networkidle",
    });
    await page.locator(".day-card-artwork").first().waitFor();
    assert.equal(
      await page.locator(".journey-day").count(),
      fixture.plan.days.length,
    );
    assert.equal(await page.locator(".journey-day-content[open]").count(), 0);
    assert.equal(
      await page.locator(".day-card-artwork img").count(),
      fixture.plan.days.length,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    if (width <= 430) {
      assert(
        await page
          .locator(".journal-disclosure .day-card-more")
          .first()
          .evaluate((el) => parseFloat(getComputedStyle(el).fontSize) >= 12),
        "The details label should be readable on a phone",
      );
      const first = await page.locator(".journey-day").first().boundingBox();
      const second = await page.locator(".journey-day").nth(1).boundingBox();
      const footer = await page
        .locator(".journey-mobile-actions")
        .boundingBox();
      assert(
        first &&
          second &&
          footer &&
          second.y >= first.y + first.height &&
          second.y + second.height <= footer.y,
        "The first two complete day cards should fit above the phone dock",
      );
    }
    await page.screenshot({
      path: `${out}/${engineName}-itinerary-${width}.png`,
      fullPage: true,
    });
    await page.locator(".journey-day-summary").first().click();
    assert.equal(await page.locator(".journey-day-content[open]").count(), 1);
    await page.screenshot({
      path: `${out}/${engineName}-day-expanded-${width}.png`,
      fullPage: true,
    });
    await page
      .getByRole("navigation", { name: "Navigate from day 1" })
      .getByRole("button", { name: "Next day: Day 2" })
      .click();
    assert.equal(await page.locator(".journey-day-content[open]").count(), 1);
    assert.equal(
      await page
        .locator(".journey-day-summary")
        .nth(1)
        .evaluate((el) => document.activeElement === el),
      true,
    );
    await page
      .getByRole("navigation", { name: "Navigate from day 2" })
      .getByRole("button", { name: "Previous day: Day 1" })
      .click();
    await page.locator(".journey-day-summary").first().click();
    await page.locator(".trip-calendar-card>summary").click();
    await page.locator(".trip-calendar-grid .is-trip-date").nth(1).click();
    assert.equal(
      await page.locator(".journey-day-content").nth(1).getAttribute("open"),
      "",
    );
    await page.screenshot({
      path: `${out}/${engineName}-calendar-${width}.png`,
      fullPage: true,
    });
    checks.push(
      `${width}px: day images, collapsed overview, details expansion, calendar day navigation, no horizontal overflow`,
    );
    if (width === 390) {
      const fourth = page.locator(".journey-day").nth(3);
      await fourth.evaluate((card) => card.scrollIntoView({ block: "center" }));
      await page.screenshot({ path: `${out}/${engineName}-day-stack-390.png` });
      const trigger = page.locator(".day-card-note button").nth(1);
      await trigger.click();
      const sheet = page.locator(".travel-note-sheet");
      assert.equal(await sheet.evaluate((n) => n.open), true);
      await sheet
        .locator("textarea")
        .fill("Prefer an early start, then a relaxed afternoon by the pool.");
      await sheet.getByLabel("Share this note with Tara").check();
      await page.screenshot({
        path: `${out}/${engineName}-day-note-390.png`,
        fullPage: true,
      });
      await page.keyboard.press("Escape");
      assert.equal(await sheet.evaluate((n) => n.open), false);
      await page.reload({ waitUntil: "networkidle" });
      await page.locator(".day-card-note button").nth(1).click();
      assert.equal(
        await page.locator(".travel-note-sheet textarea").inputValue(),
        "Prefer an early start, then a relaxed afternoon by the pool.",
      );
      await page.keyboard.press("Escape");
      await page.goto(`${origin}/saved`, { waitUntil: "networkidle" });
      assert.equal(await page.locator(".notebook-card").count(), 1);
      await page.locator(".travel-notebook-panel").scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `${out}/${engineName}-notebook-390.png`,
        fullPage: true,
      });
      checks.push(
        "Guest notes: immediate device storage, reload persistence, saved notebook discovery, per-note Tara control, Escape/focus modal behaviour",
      );
    }
    if (width === 390 || width === 1440) {
      const palace = page
        .locator(".journey-day")
        .filter({
          has: page.locator(".journal-highlights", { hasText: "Grand Palace" }),
        })
        .first();
      await page.goto(`${origin}/plan-my-trip?plan=${fixture.id}`, {
        waitUntil: "networkidle",
      });
      await palace.locator("summary").first().click();
      const hero = palace.locator(".journal-summary");
      const picture = await hero.locator(".journal-picture").boundingBox();
      const bounds = await hero.boundingBox();
      assert(
        picture &&
          bounds &&
          picture.height >= 220 &&
          Math.abs(picture.height - bounds.height) < 3 &&
          Math.abs(picture.width - bounds.width) < 3,
        "An expanded day photograph fills the entire hero",
      );
      await hero.screenshot({
        path: `${out}/${engineName}-palace-glass-${width}.png`,
      });
      checks.push(
        `${width}px: expanded Bangkok palace photograph fills the header`,
      );
    }
    await page.close();
  }
  const { page, notes } = await pageFor(390, 844, true);
  await page.goto(`${origin}/saved`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await page
    .locator(".travel-note-sheet textarea")
    .fill("A small boutique hotel and vegetarian breakfast.");
  await page
    .locator(".travel-note-sheet")
    .getByLabel("Share this note with Tara")
    .check();
  await page.waitForFunction(() =>
    document
      .querySelector(".notebook-status")
      ?.textContent?.includes("Saved to your account"),
  );
  assert.equal(notes.size, 1);
  assert.equal([...notes.values()][0].shareWithTara, true);
  await page.keyboard.press("Escape");
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(
    await page.locator(".notebook-card textarea").inputValue(),
    "A small boutique hotel and vegetarian breakfast.",
  );
  await page
    .locator(".notebook-card")
    .getByLabel("Share this note with Tara")
    .uncheck();
  await page.waitForTimeout(1100);
  assert.equal([...notes.values()][0].shareWithTara, false);
  checks.push(
    "Account notes: autosave, dashboard-compatible cloud reload, sharing withdrawal persisted",
  );
  const manifest = await (
    await page.request.get(`${origin}/manifest.webmanifest`)
  ).json();
  assert.equal(manifest.display, "standalone");
  for (const icon of manifest.icons)
    assert.equal((await page.request.get(origin + icon.src)).status(), 200);
  checks.push("PWA manifest and all install icons available");
  await page.close();
  assert.deepEqual(errors, []);
  await writeFile(
    `${out}/${engineName}-checks.json`,
    JSON.stringify({ checks, errors }, null, 2),
  );
  console.log(JSON.stringify({ checks, errors }, null, 2));
} finally {
  await browser.close();
}
