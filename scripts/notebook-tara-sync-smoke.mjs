import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const origin = process.env.TLC_PREVIEW_URL || "http://localhost:3108",
  browser = await chromium.launch({ headless: true }),
  checks = [];
const page = await browser.newPage({
  serviceWorkers: "block",
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
});
let fail = true,
  chatCalls = 0,
  note = {
    id: "00000000-0000-4000-8000-000000000010",
    context: { key: "general", title: "My travel ideas", href: "/saved" },
    body: "A quiet room",
    shareWithTara: false,
    revision: 1,
    updatedAt: new Date().toISOString(),
  };
await page.route("**/api/**", async (route) => {
  const url = new URL(route.request().url()),
    method = route.request().method();
  if (url.pathname === "/api/client/notes") {
    if (method === "GET")
      return route.fulfill({ json: { uid: "alice", notes: [note] } });
    if (fail)
      return route.fulfill({
        status: 503,
        json: { error: "Device copy saved; sync unavailable." },
      });
    note = {
      ...route.request().postDataJSON(),
      revision: note.revision + 1,
      updatedAt: new Date().toISOString(),
    };
    return route.fulfill({ json: { note } });
  }
  if (url.pathname === "/api/concierge/session")
    return route.fulfill({
      json: { sessionId: "00000000-0000-4000-8000-000000000001" },
    });
  if (url.pathname === "/api/concierge/messages")
    return route.fulfill({ json: { messages: [] } });
  if (url.pathname === "/api/concierge/chat") {
    chatCalls++;
    return route.fulfill({
      json: {
        message: "We can plan this together.",
        cards: [],
        followUpQuestions: [],
        handover: { required: false },
        preferenceUpdates: [],
      },
    });
  }
  return route.fulfill({ json: {} });
});
try {
  await page.goto(origin + "/saved", { waitUntil: "networkidle" });
  await page
    .locator(".notebook-card textarea")
    .fill("A private idea that cannot sync right now.");
  await page.waitForTimeout(1000);
  await page.locator(".concierge-launcher").click();
  const composer = page.locator(".concierge-composer textarea");
  await composer.fill("Plan five nights in Bali");
  await composer.press("Enter");
  await page.waitForFunction(() =>
    document
      .querySelector(".concierge-thread")
      ?.textContent?.includes("We can plan this together."),
  );
  assert.equal(chatCalls, 1);
  checks.push("Failed private-note sync leaves Tara available");
  await page.getByRole("button", { name: "Close travel assistant" }).click();
  fail = false;
  await page
    .locator(".notebook-card")
    .getByLabel("Share this note with Tara")
    .check();
  await page.waitForTimeout(1200);
  assert.equal(note.shareWithTara, true);
  fail = true;
  await page
    .locator(".notebook-card")
    .getByLabel("Share this note with Tara")
    .uncheck();
  await page.waitForTimeout(900);
  await page.locator(".concierge-launcher").click();
  await composer.fill("Suggest a relaxed holiday");
  await composer.press("Enter");
  await page
    .locator(".concierge-error")
    .getByText(/shared-note changes have not synced/)
    .waitFor();
  assert.equal(chatCalls, 1);
  checks.push(
    "An unsynced sharing withdrawal prevents sending stale shared context to Tara",
  );
  fail = false;
  await composer.press("Enter");
  await page.waitForTimeout(1200);
  assert.equal(chatCalls, 2);
  assert.equal(note.shareWithTara, false);
  checks.push(
    "Retry sync persists withdrawn consent before the next assistant request",
  );
  await writeFile(
    "artifacts/liquid-travel-2026-12-06/tara-sync-checks.json",
    JSON.stringify({ checks }, null, 2),
  );
  console.log(JSON.stringify({ checks }, null, 2));
} finally {
  await browser.close();
}
