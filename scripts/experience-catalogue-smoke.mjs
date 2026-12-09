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
  role: "content_editor",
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
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page
    .context()
    .addCookies([{ name: "__session", value: session, url: origin }]);
  const base = origin + "/admin/inventory/experiences";
  await page.goto(base);
  await page.getByRole("link", { name: "New experience" }).click();
  for (const [label, value] of [
    ["Stable ID", "fixture-walk"],
    ["Name", "Synthetic nature walk"],
    ["Country", "Thailand"],
    ["City or region", "Bangkok"],
    ["Destination slug", "thailand"],
    ["Category", "Nature"],
    ["Description", "Synthetic catalogue smoke record."],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByRole("button", { name: "Save experience" }).click();
  await page.waitForURL((url) => url.searchParams.get("id") === "fixture-walk");
  await page.getByRole("heading", { name: "Synthetic nature walk" }).waitFor();
  const form = page.locator("form.experience-form").first();
  await form.locator("select[name=status]").selectOption("published");
  await form.getByRole("button", { name: "Save experience" }).click();
  await page.getByText(/Current authorized evidence is required/).waitFor();
  await form.locator("select[name=status]").selectOption("archived");
  const saved = page.waitForResponse(
    (r) => r.url().endsWith("/api/admin/experiences") && r.status() === 200,
  );
  await form.getByRole("button", { name: "Save experience" }).click();
  await saved;
  await page.goto(base + "?status=archived");
  await page.getByRole("link", { name: /Synthetic nature walk/ }).waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
    false,
  );
  console.log(
    "Passed mobile staff catalogue create, evidence rejection, archive and filtered lookup.",
  );
} finally {
  await browser.close();
}
