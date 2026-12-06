import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const origin = process.env.TLC_PREVIEW_URL || "http://localhost:3108";
const browser = await chromium.launch({ headless: true }),
  checks = [];
try {
  const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    }),
    page = await context.newPage();
  await page.goto(origin + "/saved", { waitUntil: "domcontentloaded" });
  const manifest = await (
    await page.request.get(origin + "/manifest.webmanifest")
  ).json();
  assert.equal(manifest.display, "standalone");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const cache = await page.evaluate(async () => {
    const names = await caches.keys();
    return Promise.all(
      names.map(async (name) => ({
        name,
        urls: (await (await caches.open(name)).keys()).map(
          (request) => new URL(request.url).pathname,
        ),
      })),
    );
  });
  assert.deepEqual(cache, [
    { name: "tlc-public-offline-v1", urls: ["/offline.html"] },
  ]);
  checks.push(
    "Install metadata and existing notification worker share one root scope; only the neutral offline page is cached",
  );
  await context.setOffline(true);
  const apiFailed = await page.evaluate(async () => {
    try {
      await fetch("/api/client/notes", { cache: "no-store" });
      return false;
    } catch {
      return true;
    }
  });
  assert.equal(apiFailed, true);
  await page.goto(origin + "/about", { waitUntil: "load" });
  assert.match(await page.title(), /offline/);
  await page.screenshot({
    path: "artifacts/liquid-travel-2026-12-06/offline-390.png",
  });
  let privateFailed = false;
  try {
    await page.goto(origin + "/client/notes?offline-probe=1", {
      waitUntil: "load",
    });
  } catch {
    privateFailed = true;
  }
  assert.equal(privateFailed, true);
  checks.push(
    "Public pages get a useful offline fallback; APIs and private account routes never receive cached HTML",
  );
  await writeFile(
    "artifacts/liquid-travel-2026-12-06/pwa-checks.json",
    JSON.stringify({ checks }, null, 2),
  );
  console.log(JSON.stringify({ checks }, null, 2));
  await context.close();
} finally {
  await browser.close();
}
