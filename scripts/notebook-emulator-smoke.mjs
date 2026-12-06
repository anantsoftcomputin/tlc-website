// Runs only against disposable local Firebase services. Never targets a live project.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8080");
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
const require = createRequire(resolve("apps/web/package.json"));
const { initializeApp, deleteApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");
const { initializeTestEnvironment } = require("@firebase/rules-unit-testing");
const { doc, getDoc } = require("firebase/firestore");
const projectId = "demo-tlc-notebook",
  origin = "http://localhost:3109";
const app = initializeApp({ projectId }),
  auth = getAuth(app),
  db = getFirestore(app),
  checks = [];
const rules = await initializeTestEnvironment({
  projectId,
  firestore: {
    host: "127.0.0.1",
    port: 8080,
    rules: await readFile("firebase/firestore.rules", "utf8"),
  },
});
const users = [];
let browser;
async function login(label) {
  const email = `${label}-${Date.now()}@example.test`,
    password = "LocalEmulatorOnly!2026";
  const user = await auth.createUser({
    email,
    emailVerified: true,
    password,
    displayName: `${label} · Local test`,
  });
  users.push(user.uid);
  await auth.setCustomUserClaims(user.uid, {
    role: "customer",
    orgId: "tlc-vacations",
  });
  const signed = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=local-test",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  assert.equal(signed.status, 200);
  const token = await signed.json();
  const session = await fetch(origin + "/api/auth/session", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: token.idToken }),
  });
  assert.equal(session.status, 200, "Emulator session creation failed");
  const cookie = session.headers.get("set-cookie").split(";")[0];
  return {
    uid: user.uid,
    cookie,
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      Cookie: cookie,
    },
  };
}
async function api(owner, method, body) {
  const response = await fetch(origin + "/api/client/notes", {
    method,
    headers: owner?.headers || {},
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { response, data: await response.json() };
}
try {
  const alice = await login("Alice"),
    bob = await login("Bob");
  assert.equal((await api(null, "GET")).response.status, 401);
  const id = crypto.randomUUID(),
    input = {
      id,
      context: {
        key: "destination:bangkok",
        title: "Bangkok inspiration",
        href: "/destinations/thailand",
      },
      body: "A quiet hotel, with a little room for spontaneity.",
      shareWithTara: false,
      revision: 0,
    };
  let saved = await api(alice, "PUT", input);
  assert.equal(saved.response.status, 200);
  assert.equal(saved.data.note.revision, 1);
  assert.equal(
    (
      await db
        .collection("users")
        .doc(alice.uid)
        .collection("travelNotes")
        .doc(id)
        .get()
    ).data().body,
    input.body,
  );
  assert.equal((await api(bob, "GET")).data.notes.length, 0);
  assert.equal(
    (await api(bob, "PUT", { ...input, uid: alice.uid })).response.status,
    400,
  );
  await api(bob, "PUT", { ...input, body: "Bob’s separate private idea." });
  assert.equal((await api(alice, "GET")).data.notes[0].body, input.body);
  assert.equal(
    (await api(alice, "PUT", { ...input, body: "Stale version" })).response
      .status,
    409,
  );
  checks.push(
    "Real verified sessions, transactional note storage, owner isolation, rejected owner injection, and stale-revision protection",
  );
  const ownClient = rules
    .authenticatedContext(alice.uid, {
      role: "customer",
      orgId: "tlc-vacations",
    })
    .firestore();
  await assert.rejects(
    getDoc(doc(ownClient, `users/${alice.uid}/travelNotes/${id}`)),
    (error) => error.code === "permission-denied",
  );
  checks.push(
    "Actual repository Firestore rules deny direct browser access to notebook documents",
  );
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  // Secure cookies are relaxed only in this disposable HTTP-localhost test context.
  await context.addCookies([
    {
      name: "__session",
      value: alice.cookie.slice("__session=".length),
      url: origin,
      httpOnly: true,
      secure: false,
      sameSite: "Strict",
    },
  ]);
  const page = await context.newPage(),
    errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(origin + "/client/notes", { waitUntil: "domcontentloaded" });
  const textarea = page.locator(".notebook-card textarea");
  await textarea.waitFor();
  assert.equal(await textarea.inputValue(), input.body);
  const body = "A balcony, vegetarian breakfast, and a relaxed afternoon.";
  await textarea.fill(body);
  await page
    .locator(".notebook-card")
    .getByLabel("Share this note with Tara")
    .check();
  await page.waitForFunction(() =>
    document
      .querySelector(".notebook-status")
      ?.textContent?.includes("Saved to your account"),
  );
  saved = await api(alice, "GET");
  assert.equal(saved.data.notes[0].body, body);
  assert.equal(saved.data.notes[0].shareWithTara, true);
  await page.screenshot({
    path: "artifacts/liquid-travel-2026-12-06/dashboard-notebook-390.png",
    fullPage: true,
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await textarea.waitFor();
  assert.equal(await textarea.inputValue(), body);
  await page.goto(origin + "/client", { waitUntil: "domcontentloaded" });
  await page
    .locator(".notebook-dashboard-preview")
    .getByText(/1 idea saved/)
    .waitFor();
  await page.locator(".notebook-dashboard-preview").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "artifacts/liquid-travel-2026-12-06/dashboard-notebook-preview-390.png",
  });
  checks.push(
    "Unmocked dashboard page, browser autosave through authenticated API, Firestore persistence, Tara-sharing consent, reload, and dashboard preview",
  );
  assert.deepEqual(errors, []);
  const current = (await api(alice, "GET")).data.notes[0];
  assert.equal(
    (await api(alice, "DELETE", { id, revision: current.revision })).response
      .status,
    200,
  );
  assert.equal((await api(alice, "GET")).data.notes.length, 0);
  assert.equal((await api(bob, "GET")).data.notes.length, 1);
  checks.push(
    "Deleting one traveller’s note leaves the other traveller’s notebook intact",
  );
  await writeFile(
    "artifacts/liquid-travel-2026-12-06/emulator-checks.json",
    JSON.stringify({ projectId, checks, errors }, null, 2),
  );
  console.log(JSON.stringify({ projectId, checks, errors }, null, 2));
} finally {
  await browser?.close();
  for (const uid of users) {
    await db.recursiveDelete(db.collection("users").doc(uid));
    await auth.deleteUser(uid);
  }
  await rules.cleanup();
  await deleteApp(app);
}
