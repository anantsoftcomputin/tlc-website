// Explicit live OpenAI + Places verification, saving only isolated demo Firestore records.
// Run with --env-file=.env, demo emulators, TLC_NEXT_DIST_DIR and PLANNING_VERIFY_LIVE=1.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
if (
  process.env.PLANNING_VERIFY_LIVE !== "1" ||
  !process.env.FIRESTORE_EMULATOR_HOST ||
  !process.env.FIREBASE_AUTH_EMULATOR_HOST ||
  !(process.env.GCLOUD_PROJECT || "").startsWith("demo-")
)
  throw new Error(
    "Explicit live-provider flag and demo Auth/Firestore emulators are required.",
  );
if (!process.env.OPENAI_API_KEY || !process.env.GOOGLE_PLACES_API_KEY)
  throw new Error("Both existing provider keys are required.");
const require = createRequire(
  new URL("../apps/web/package.json", import.meta.url),
);
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const db = getFirestore();
const orgId = `planning-provider-${randomUUID()}`;
const origin = "http://127.0.0.1:3109";
const output = "/tmp/tlc-planning-provider-smoke";
await mkdir(output, { recursive: true });
await db
  .doc(`orgs/${orgId}`)
  .set({ settings: { catalogueMigrated: true, integrations: {} } });
await db.doc(`destinations/${orgId}-dubai`).set({
  orgId,
  slug: "dubai",
  name: "Dubai",
  country: "United Arab Emirates",
  status: "published",
  image: "/images/destinations/dubai.jpg",
  imageAlt: "Dubai",
  description: "A family holiday in Dubai.",
  styles: ["Family", "Culture"],
  experiences: [],
});
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-p", "3109", "-H", "127.0.0.1"],
  {
    cwd: new URL("../apps/web", import.meta.url),
    env: {
      ...process.env,
      FIREBASE_PROJECT_ID: process.env.GCLOUD_PROJECT,
      FIREBASE_PRIVATE_KEY: "",
      FIREBASE_CLIENT_EMAIL: "",
      TLC_ORG_ID: orgId,
      APP_CHECK_ENFORCEMENT: "off",
      TLC_ITINERARY_PROVIDER: "openai",
      TBO_API_USERNAME: "",
      TBO_API_PASSWORD: "",
      TBO_STATIC_USERNAME: "",
      TBO_STATIC_PASSWORD: "",
    },
    stdio: ["ignore", "ignore", "pipe"],
  },
);
let serverError = "";
server.stderr.on("data", (chunk) => {
  serverError += chunk.toString();
});
let browser;
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null)
      throw new Error("Provider-check website did not start.");
    try {
      ready = (await fetch(`${origin}/plan-my-trip`)).ok;
    } catch {}
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  assert(ready);
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  await page.goto(`${origin}/plan-my-trip`);
  const date = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
  await page
    .getByLabel("Message Tara")
    .fill(
      `Plan a relaxed 5-day family trip to Dubai from Delhi starting ${date}, with 2 adults and a child aged 7, budget INR 200000. We enjoy culture and family-friendly attractions.`,
    );
  const generated = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/concierge/plan") &&
      response.request().method() === "POST",
    { timeout: 65000 },
  );
  await page.getByRole("button", { name: "Send message to Tara" }).click();
  const response = await generated;
  assert.equal(response.status(), 200);
  const payload = await response.json();
  assert(
    payload.usedModel,
    "OpenAI did not produce an accepted structured itinerary.",
  );
  const record = payload.record;
  assert.equal(record.provenance.provider, "openai");
  assert(
    record.provenance.places > 0,
    "Google Places did not contribute sourced visits.",
  );
  const liveVisit = record.plan.days
    .flatMap((day) => day.activities)
    .find(
      (activity) =>
        /:p:/.test(activity.sourceId || "") &&
        activity.title !== "Suggested visit",
    );
  assert(
    liveVisit,
    "Place Details did not refresh a saved Place ID for display.",
  );
  const stored = (await db.doc(`journeyPlans/${record.id}`).get()).data();
  const visits = stored.plan.days
    .flatMap((day) => day.activities)
    .filter((activity) => /:p:/.test(activity.sourceId || ""));
  assert(visits.length > 0);
  assert(
    visits.every(
      (activity) =>
        activity.title === "Suggested visit" &&
        !/Rated \d|reviewers/.test(activity.description),
    ),
  );
  const references = await db
    .collection("planningPlaceReferences")
    .where("orgId", "==", orgId)
    .get();
  assert(references.size > 0);
  assert(
    references.docs.every(
      (doc) => doc.data().placeIds?.length && !doc.data().places,
    ),
  );
  await page.reload();
  await page
    .getByRole("heading", { name: record.plan.title, exact: true })
    .waitFor();
  assert(
    (await page.locator(".journey-activity h4").allTextContents()).includes(
      liveVisit.title,
    ),
    "Reload did not restore current Google place details.",
  );
  await page
    .getByRole("heading", { name: "Choose your kind of holiday", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${output}/desktop.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "My itinerary", exact: true }).click();
  await page
    .getByRole("heading", { name: "Choose your kind of holiday", exact: true })
    .scrollIntoViewIfNeeded();
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.screenshot({ path: `${output}/mobile.png` });
  console.log(
    JSON.stringify({
      status: "passed",
      provider: record.provenance.provider,
      model: record.provenance.model,
      sourcedVisits: visits.length,
      durablePlaceReferenceSets: references.size,
      savedOnlyToDemoDatabase: true,
      screenshots: output,
    }),
  );
} finally {
  await browser?.close();
  server.kill("SIGTERM");
  await db.terminate();
  // Deliberately do not print provider payloads, prompts or environment values.
  void serverError;
}
