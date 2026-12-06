import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const origin = process.env.TLC_PREVIEW_URL || "http://localhost:3108";
const browser = await chromium.launch({ headless: true }),
  checks = [],
  errors = [];
let account = "alice",
  hold = null;
const accounts = new Map([
  ["alice", new Map()],
  ["bob", new Map()],
]);
const page = await browser.newPage({
  serviceWorkers: "block",
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
});
page.on("pageerror", (e) => errors.push(e.message));
const waitUntil = async (test, message) => {
  for (let i = 0; i < 70; i++) {
    if (await test()) return;
    await page.waitForTimeout(100);
  }
  throw new Error(message);
};
await page.route("**/api/**", async (route) => {
  const request = route.request(),
    url = new URL(request.url());
  if (url.pathname !== "/api/client/notes")
    return route.fulfill({ status: 401, json: { error: "Not signed in" } });
  if (!account)
    return route.fulfill({ status: 401, json: { error: "Sign in to sync" } });
  const notes = accounts.get(account);
  if (request.method() === "GET")
    return route.fulfill({
      json: { uid: account, notes: [...notes.values()] },
    });
  const input = request.postDataJSON();
  if (hold && request.method() === "PUT") {
    const wait = hold.wait;
    hold = null;
    await wait;
  }
  const prior = notes.get(input.id);
  if ((prior?.revision || 0) !== input.revision)
    return route.fulfill({
      status: 409,
      json: {
        error:
          "This note changed on another device. Choose which copy to keep.",
        conflict: true,
        note: prior || null,
      },
    });
  if (request.method() === "DELETE") {
    notes.delete(input.id);
    return route.fulfill({ json: { note: null } });
  }
  const note = {
    ...input,
    revision: (prior?.revision || 0) + 1,
    updatedAt: new Date().toISOString(),
  };
  notes.set(input.id, note);
  return route.fulfill({ json: { note } });
});
try {
  await page.goto(origin + "/saved", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "New note", exact: true }).click();
  const sheet = page.locator(".travel-note-sheet");
  await sheet
    .locator("textarea")
    .fill("A slow morning and a room with a balcony.");
  await sheet.getByLabel("Share this note with Tara").check();
  await waitUntil(
    () => accounts.get("alice").size === 1,
    "Initial save missing",
  );
  await waitUntil(
    () =>
      sheet
        .locator(".notebook-status")
        .textContent()
        .then((text) => text.includes("Saved to your account")),
    "Save acknowledgement missing",
  );
  const id = [...accounts.get("alice").keys()][0];
  const remote = accounts.get("alice").get(id);
  accounts.get("alice").set(id, {
    ...remote,
    body: "Updated on another device",
    revision: remote.revision + 1,
  });
  await sheet.locator("textarea").fill("This device has a different idea.");
  await sheet
    .getByRole("button", { name: "Use account copy", exact: true })
    .waitFor();
  await sheet
    .getByRole("button", { name: "Use account copy", exact: true })
    .click();
  assert.equal(
    await sheet.locator("textarea").inputValue(),
    "Updated on another device",
  );
  checks.push("Concurrent edits offer an explicit account-copy recovery");
  const latest = accounts.get("alice").get(id);
  accounts.get("alice").set(id, {
    ...latest,
    body: "Another remote update",
    revision: latest.revision + 1,
  });
  await sheet.locator("textarea").fill("Keep this traveller idea.");
  await sheet
    .getByRole("button", { name: "Keep device copy", exact: true })
    .click();
  await waitUntil(
    () => accounts.get("alice").get(id)?.body === "Keep this traveller idea.",
    "Device copy not recovered",
  );
  checks.push("Keeping a device copy uses the current server revision");
  await sheet.locator("textarea").fill("");
  await sheet.getByLabel("Share this note with Tara").uncheck();
  await waitUntil(
    () =>
      accounts.get("alice").get(id)?.body === "" &&
      accounts.get("alice").get(id)?.shareWithTara === false,
    "Clear/unshare not synced",
  );
  checks.push(
    "Clearing text and withdrawing sharing replace the old cloud content",
  );
  await page.keyboard.press("Escape");
  let release;
  const wait = new Promise((resolve) => (release = resolve));
  hold = { wait };
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await sheet
    .locator("textarea")
    .fill("Delete this while the first save is still in flight.");
  await page.waitForTimeout(900);
  await sheet.getByRole("button", { name: /Delete note for/ }).click();
  release();
  await page.waitForTimeout(1900);
  assert.equal(accounts.get("alice").size, 1);
  assert.equal(
    [...accounts.get("alice").values()].some((note) =>
      note.body.includes("Delete this"),
    ),
    false,
  );
  checks.push(
    "Deleting during the first save does not resurrect a shared note",
  );
  await page.keyboard.press("Escape");
  account = null;
  await page.evaluate(() =>
    window.dispatchEvent(new Event("tlc-session-ended")),
  );
  await waitUntil(
    async () => (await page.locator(".notebook-card").count()) === 0,
    "Account notes remained visible after sign-out",
  );
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await sheet.locator("textarea").fill("Guest idea kept on this device.");
  await page.keyboard.press("Escape");
  account = "bob";
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page
    .getByRole("button", { name: /Sync 1 device note to this account/ })
    .waitFor();
  assert.equal(accounts.get("bob").size, 0);
  await page
    .getByRole("button", { name: /Sync 1 device note to this account/ })
    .click();
  await waitUntil(() => accounts.get("bob").size === 1, "Guest import missing");
  assert.equal(
    [...accounts.get("bob").values()][0].body,
    "Guest idea kept on this device.",
  );
  assert.equal(await page.locator(".notebook-card").count(), 1);
  checks.push(
    "Sign-out removes account notes from view; guest import is explicit and scoped to the new account",
  );
  assert.deepEqual(errors, []);
  await writeFile(
    "artifacts/liquid-travel-2026-12-06/sync-checks.json",
    JSON.stringify({ checks, errors }, null, 2),
  );
  console.log(JSON.stringify({ checks, errors }, null, 2));
} finally {
  await browser.close();
}
