// Synthetic guest journey. Only use with scripts/local-web.mjs and demo emulators.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
assert.equal(process.env.GCLOUD_PROJECT, "demo-tlc-holidays");
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8080");
const origin = "http://127.0.0.1:3182",
  browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(origin);
  await page.getByLabel("Open TLC AI travel assistant").click();
  async function turn(message) {
    const input = page.getByLabel("Message Tara");
    await input.fill(message);
    const reply = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/concierge/chat") &&
        r.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Send message", exact: true })
      .click();
    const res = await reply;
    assert.equal(res.status(), 200, (await res.text()).slice(0, 300));
    return res.json();
  }
  await turn(
    "Family holiday in Thailand, 25 December 2026 to 1 January 2027, two adults and two children aged 10 and 12.",
  );
  await turn(
    "Yes, both. I've spent ₹1,25,000, and my total budget is ₹2 lakh.",
  );
  const final = await turn(
    "₹15,000 for meals, ₹10,000 for local transport, ₹5,000 for insurance and ₹10,000 for reserve. Nature and beaches, avoid crowds.",
  );
  assert.match(final.message, /35,000/);
  const panel = page.locator(".tara-trip-summary");
  await panel.getByText("₹35,000", { exact: true }).waitFor();
  await panel.getByText("Edit trip details and interests").click();
  await panel
    .getByLabel("Emergency reserve (INR)", { exact: true })
    .fill("15000");
  const correction = page.waitForResponse((r) =>
    r.url().endsWith("/api/concierge/chat"),
  );
  await panel.getByRole("button", { name: "Save trip choices" }).click();
  assert.equal((await correction).status(), 200);
  await panel.getByText("₹30,000", { exact: true }).waitFor();
  await page.reload();
  await page.getByLabel("Open TLC AI travel assistant").click();
  await panel.getByText("₹30,000", { exact: true }).waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
    false,
  );
  await turn("My total budget is still ₹2 lakh.");
  const generate = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/concierge/plan") &&
      r.request().method() === "POST",
  );
  await page
    .getByRole("button", {
      name: process.argv.includes("--explore")
        ? /Explore experiences for my trip/
        : /Build my day-by-day itinerary/,
    })
    .click();
  const result = await generate;
  assert.equal(result.status(), 200, (await result.text()).slice(0, 350));
  const payload = await result.json();
  assert.ok(
    payload.record,
    JSON.stringify({
      message: payload.message,
      question: payload.question,
      context: result.request().postDataJSON().tripContext,
      discovery: result.request().postDataJSON().holidayDiscovery,
    }),
  );
  const saved = payload.record;
  assert.equal(saved.holidayDiscovery.reserve, 15000);
  assert.equal(saved.holidayDiscovery.total, 200000);
  await page
    .locator(".journey-mobile-switch")
    .getByRole("button", { name: "Talk to Tara" })
    .click();
  await page
    .locator(".tara-trip-summary")
    .getByText("₹30,000", { exact: true })
    .first()
    .waitFor();
  if (process.argv.includes("--companion")) {
    const { verifyCompanion } =
      await import("./experience-companion-smoke.mjs");
    await verifyCompanion(
      page,
      saved,
      result.request().postDataJSON().sessionId,
    );
  }
  console.log(
    "Verified Thailand family discovery, reserve correction, reload, mobile width and private planner handoff.",
  );
} finally {
  await browser.close();
}
