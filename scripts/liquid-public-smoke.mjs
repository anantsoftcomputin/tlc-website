import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const origin = process.env.TLC_PREVIEW_URL || "http://localhost:3107",
  out = "artifacts/liquid-travel-2026-12-06";
const browser = await chromium.launch({ headless: true }),
  errors = [],
  checks = [];
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({
      serviceWorkers: "block",
      viewport: { width, height: width === 390 ? 844 : 1000 },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/api/**", (route) =>
      route.fulfill({
        status: 401,
        json: { error: "Sign in to sync your notebook." },
      }),
    );
    await page.goto(origin);
    const homeCards = page.locator(".market-destination-grid .destination-idea-card");
    await homeCards.first().waitFor();
    for (const card of await homeCards.all()) {
      const link = card.getByRole("link");
      await link.scrollIntoViewIfNeeded();
      await link.locator("img").evaluate(image => image.decode());
      const bounds = await link.boundingBox();
      assert(bounds && bounds.height >= 100 && bounds.width >= 100, "Homepage destination has a usable photo and link");
    }
    const firstCard = homeCards.first();
    await firstCard.getByRole("button").click();
    await page.locator(".travel-note-sheet textarea").waitFor();
    await page.keyboard.press("Escape");
    const firstLink = firstCard.getByRole("link");
    const firstHref = await firstLink.getAttribute("href");
    await firstLink.click();
    await page.waitForURL(origin + firstHref);
    checks.push(`${width}px: homepage destination photos, notes and navigation`);
    await page.goto(`${origin}/destinations`, { waitUntil: "networkidle" });
    const card = page.locator(".destination-idea-card").first();
    await card.scrollIntoViewIfNeeded();
    const destinationHref = await card.locator("a").getAttribute("href");
    await card.locator("button").click();
    await page
      .locator(".travel-note-sheet textarea")
      .fill("Prefer a quiet beach and a relaxed pace.");
    await page.keyboard.press("Escape");
    assert.equal(new URL(page.url()).pathname, "/destinations");
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    await page.screenshot({ path: `${out}/destinations-${width}.png` });
    await card.locator("a").click();
    await page.waitForURL(origin + destinationHref);
    assert.equal(new URL(page.url()).pathname, destinationHref);
    await page.locator(".destination-notes-action button").click();
    assert.equal(
      await page.locator(".travel-note-sheet textarea").inputValue(),
      "Prefer a quiet beach and a relaxed pace.",
    );
    await page.keyboard.press("Escape");
    await page.goto(`${origin}/trips`, { waitUntil: "networkidle" });
    const trip = page.locator(".market-trip-card").first();
    await trip.scrollIntoViewIfNeeded();
    await trip.locator(".trip-card-notes button").click();
    await page
      .locator(".travel-note-sheet textarea")
      .fill("A room with a view, please.");
    await page.keyboard.press("Escape");
    await trip.locator(".market-save").click();
    assert.equal(
      await trip.locator(".market-save").getAttribute("aria-label"),
      "Remove saved trip",
    );
    await page.screenshot({ path: `${out}/holiday-cards-${width}.png` });
    const tripHref = await trip
      .locator(".trip-card-image")
      .getAttribute("href");
    await trip.locator(".trip-card-image").click();
    await page.waitForURL(origin + tripHref);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Saved", exact: true }).waitFor();
    await page.locator(".journey-day").first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}/package-days-${width}.png` });
    await page.locator(".journey-day-summary").first().click();
    assert.equal(await page.locator(".journey-day-content[open]").count(), 1);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    checks.push(
      `${width}px: destination notes without navigation, destination-detail persistence, trip notes and saved state, package day expansion, no overflow`,
    );
    await page.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(
    `${out}/public-checks.json`,
    JSON.stringify({ checks, errors }, null, 2),
  );
  console.log(JSON.stringify({ checks, errors }, null, 2));
} finally {
  await browser.close();
}
