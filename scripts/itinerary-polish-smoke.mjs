// Layout, export and deliberately slow-request checks. All application APIs are intercepted.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";
const origin = process.env.TLC_PREVIEW_URL || "http://localhost:3107";
const out = new URL(
  "../artifacts/itinerary-polish-2026-12-06/",
  import.meta.url,
);
await mkdir(out, { recursive: true });
const fixture = JSON.parse(
  await readFile(new URL("bangkok-fixture.json", out), "utf8"),
);
const browser = await chromium.launch({ headless: true });
const checks = [];
const errors = [];
const measurements = [];
const gate = () => {
  let release;
  const wait = new Promise((resolve) => (release = resolve));
  return { wait, release };
};
async function setup({
  width = 390,
  height = 844,
  pending,
  listGate,
  sessionGate,
  record = fixture,
} = {}) {
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: "reduce",
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() =>
    addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.appendChild(s);
    }),
  );
  let posted = 0;
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/concierge/session") {
      if (sessionGate) await sessionGate.wait;
      return route.fulfill({
        json: { sessionId: "00000000-0000-4000-8000-000000000002" },
      });
    }
    if (url.pathname === "/api/concierge/plan") {
      if (route.request().method() === "GET") {
        if (listGate) await listGate.wait;
        return route.fulfill({
          json: url.searchParams.has("id") ? { record } : { records: [record] },
        });
      }
      posted++;
      if (pending) await pending.wait;
      return route.fulfill({ json: { record, changes: [] } });
    }
    if (url.pathname === "/api/concierge/messages")
      return route.fulfill({ json: { messages: [] } });
    if (url.pathname === "/api/concierge/chat") {
      posted++;
      if (pending) await pending.wait;
      return route.fulfill({
        json: {
          message: "Here is your holiday idea.",
          cards: [],
          followUpQuestions: [],
          handover: { required: false },
          preferenceUpdates: [],
        },
      });
    }
    return route.fulfill({ json: {} });
  });
  return { page, posted: () => posted };
}
async function screenshot(page, name) {
  await page.screenshot({ path: fileURLToPath(new URL(name + ".png", out)) });
}
async function geometry(page, label) {
  const box = await page.locator(".travel-composer").evaluate((form) => {
    const rect = (e) => {
      const r = e.getBoundingClientRect();
      return {
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
        right: r.right,
        bottom: r.bottom,
      };
    };
    return {
      form: rect(form),
      textarea: rect(form.querySelector("textarea")),
      button: rect(form.querySelector("button")),
      icon: rect(form.querySelector("button svg")),
      label: form.querySelector("button span") ? rect(form.querySelector("button span")) : null,
      overflow: document.documentElement.scrollWidth > innerWidth,
    };
  });
  assert(
    box.textarea.right <= box.button.x - 4 || box.textarea.bottom <= box.button.y,
    `${label}: text and send button do not overlap`,
  );
  assert(
    box.button.x >= box.form.x &&
      box.button.right <= box.form.right &&
      box.button.bottom <= box.form.bottom,
    `${label}: button stays within composer`,
  );
  assert(
    box.label ? box.label.right <= box.icon.x && box.icon.right <= box.button.right : Math.abs(
      box.button.x + box.button.width / 2 - box.icon.x - box.icon.width / 2,
    ) < 1,
    `${label}: icon fits its labelled or icon-only button`,
  );
  assert(
    Math.abs(
      box.button.y + box.button.height / 2 - box.icon.y - box.icon.height / 2,
    ) < 1,
    `${label}: icon centered vertically`,
  );
  assert(box.button.height >= 44 && box.button.width >= 44);
  assert(!box.overflow);
  measurements.push({ label, ...box });
}
try {
  for (const width of [360, 390, 768, 1440]) {
    const { page } = await setup({ width });
    await page.goto(origin + "/plan-my-trip");
    const text = page.getByRole("textbox", {
      name: "Message Tara",
      exact: true,
    });
    await text.waitFor();
    await text.fill("A family holiday in Bangkok");
    await page.getByRole("button", { name: "Send message to Tara" }).waitFor();
    await geometry(page, `planner-single-${width}`);
    await text.fill(
      "A family holiday in Bangkok\nTwo adults and two children\nA relaxed pace and a flexible budget\nPlease leave time by the river",
    );
    await geometry(page, `planner-multiline-${width}`);
    if (width === 390) await screenshot(page, "composer-multiline-phone");
    await page.close();
  }
  checks.push(
    "planner composer single/multiline geometry and 44px targets at 360/390/768/1440",
  );
  {
    const { page } = await setup();
    await page.goto(origin);
    await page
      .getByRole("button", { name: "Open TLC AI travel assistant" })
      .click();
    const text = page.getByRole("textbox", {
      name: "Message Tara",
      exact: true,
    });
    await text.fill("A holiday in Bangkok");
    await geometry(page, "tara-single-390");
    await text.fill("A holiday in Bangkok\nFor two adults\nAnd two children");
    await geometry(page, "tara-multiline-390");
    await screenshot(page, "tara-composer-phone");
    await page.close();
  }
  checks.push(
    "floating Tara uses the same input alignment and multiline behavior",
  );
  {
    const pending = gate();
    const listing = gate();
    const { page, posted } = await setup({ pending, listGate: listing });
    await page.clock.install();
    const submitted = page.waitForRequest(
      (request) =>
        request.url().includes("/api/concierge/plan") &&
        request.method() === "POST",
    );
    await page.goto(
      origin +
        "/plan-my-trip#idea=" +
        encodeURIComponent("A family holiday in Bangkok for 7 days"),
    );
    await page.locator(".journey-generation-screen .planning-loader").waitFor();
    await submitted;
    assert(await page.locator(".journey-generation-screen").isVisible());
    assert.equal(
      posted(),
      1,
      "New query starts without waiting for the saved-trip list",
    );
    assert.equal(await page.locator(".journey-chat").isVisible(), false);
    await screenshot(page, "loader-phone");
    await page.clock.fastForward(46000);
    await page.getByText(/This request is taking a little longer/).waitFor();
    await screenshot(page, "loader-long-wait-phone");
    pending.release();
    listing.release();
    await page.locator(".journey-cover").waitFor();
    assert.equal(await page.locator(".journey-generation-screen").count(), 0);
    checks.push(
      "branded phone loader is visible during the request, before saved trips load, and explains long waits",
    );
    await page.close();
  }
  {
    const session = gate();
    const { page } = await setup({ sessionGate: session });
    await page.goto(origin + "/plan-my-trip");
    await page.getByText("Connecting with Tara…", { exact: true }).waitFor();
    await screenshot(page, "connecting-phone");
    session.release();
    await page.close();
    checks.push("session bootstrap has visible connecting feedback");
  }
  {
    const pending = gate();
    const { page, posted } = await setup({ pending });
    await page.goto(origin + "/plan-my-trip");
    const text = page.getByRole("textbox", {
      name: "Message Tara",
      exact: true,
    });
    await text.fill("Plan a family holiday in Bangkok");
    await page
      .getByRole("button", { name: "Send message to Tara" })
      .waitFor({ state: "visible" });
    await page.waitForFunction(
      () => !document.querySelector(".travel-composer button").disabled,
    );
    const start = Date.now();
    await page.getByRole("button", { name: "Send message to Tara" }).click();
    await page.locator(".journey-generation-screen").waitFor();
    const latency = Date.now() - start;
    assert(
      latency < 1000,
      `Pending feedback appears immediately (${latency}ms)`,
    );
    measurements.push({
      label: "send-to-visible-loader",
      milliseconds: latency,
    });
    assert.equal(posted(), 1);
    pending.release();
    await page.locator(".journey-cover").waitFor();
    await page.close();
    checks.push("click-to-processing feedback under one second on a warm page");
  }
  {
    const session = gate();
    const { page, posted } = await setup({ sessionGate: session });
    await page.goto(
      origin +
        "/plan-my-trip#idea=" +
        encodeURIComponent("A Bangkok family holiday"),
    );
    await page
      .getByRole("heading", {
        name: "Opening your planning space.",
        exact: true,
      })
      .waitFor();
    assert.equal(
      posted(),
      0,
      "Connecting state is distinct from model processing",
    );
    await screenshot(page, "loader-connecting-phone");
    session.release();
    await page.locator(".journey-cover").waitFor();
    await page.close();
    checks.push(
      "initial prompt shows the branded connecting state before session setup completes",
    );
  }
  {
    const pending = gate();
    const { page, posted } = await setup({ pending });
    await page.goto(origin + "/plan-my-trip");
    const text = page.getByRole("textbox", {
      name: "Message Tara",
      exact: true,
    });
    await text.fill("A Bangkok holiday");
    await page.waitForFunction(
      () => !document.querySelector(".travel-composer button").disabled,
    );
    await text.dispatchEvent("keydown", {
      key: "Enter",
      code: "Enter",
      isComposing: true,
    });
    assert.equal(posted(), 0, "IME composition does not submit");
    await text.press("Shift+Enter");
    assert(
      (await text.inputValue()).includes("\n"),
      "Shift+Enter inserts a line break",
    );
    assert.equal(posted(), 0);
    const submitted = page.waitForRequest(
      (request) =>
        request.url().includes("/api/concierge/plan") &&
        request.method() === "POST",
    );
    await page.locator(".travel-composer").evaluate((form) => {
      form.requestSubmit();
      form.requestSubmit();
    });
    await submitted;
    assert.equal(posted(), 1, "Repeated submission sends one request");
    pending.release();
    await page.locator(".journey-cover").waitFor();
    await page.close();
    checks.push(
      "IME, Shift+Enter and duplicate submissions behave consistently",
    );
  }
  {
    const navigation = gate();
    const { page } = await setup();
    await page.route("**/plan-my-trip*", async (route) => {
      await navigation.wait;
      await route.continue();
    });
    await page.goto(origin);
    const text = page.getByRole("textbox", {
      name: "Describe your holiday",
      exact: true,
    });
    await text.fill("A family holiday in Bangkok for 7 days");
    await page
      .getByRole("button", { name: "Start my trip", exact: true })
      .click();
    await page
      .getByText("Your idea is ready. Opening your planning space…", {
        exact: true,
      })
      .waitFor();
    await screenshot(page, "homepage-navigation-feedback");
    navigation.release();
    await page.waitForURL("**/plan-my-trip*");
    await page.close();
    checks.push(
      "homepage acknowledges the query while route navigation is delayed",
    );
  }
  {
    const { page } = await setup({ width: 1440, height: 1000 });
    await page.goto(origin + "/plan-my-trip?plan=" + fixture.id);
    await page.locator(".journey-cover").waitFor();
    await page.locator(".journey-share-menu > summary").click();
    await page.getByRole("button", { name: "Export PDF", exact: true }).click();
    const dialog = page.getByRole("dialog", {
      name: "Your TLC travel proposal",
    });
    await dialog.waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await dialog.locator(".document-day").count(), 7);
    await page.pdf({
      path: fileURLToPath(new URL("family-bangkok-revised.pdf", out)),
      printBackground: true,
      preferCSSPageSize: true,
    });
    await dialog.locator(".document-cover").screenshot({
      path: fileURLToPath(new URL("pdf-preview-header.png", out)),
    });
    await page.emulateMedia({ media: "print" });
    assert.equal(
      await page
        .locator(".document-day")
        .first()
        .evaluate((el) => getComputedStyle(el).breakInside),
      "auto",
    );
    assert.equal(
      await page
        .locator(".document-section-heading")
        .first()
        .evaluate((el) => getComputedStyle(el).breakAfter),
      "avoid",
    );
    await page.emulateMedia({ media: "screen" });
    await page.setViewportSize({ width: 390, height: 844 });
    assert(await dialog.evaluate((el) => el.scrollWidth <= innerWidth));
    await screenshot(page, "pdf-preview-phone");
    await page.close();
    checks.push(
      "Bangkok PDF exports all 7 days with flowing days and grouped section headings; preview fits phones",
    );
  }
  {
    const record = structuredClone(fixture);
    const paragraph =
      "Allow time for this synthetic layout visit, then leave room to pause before continuing. ";
    record.plan.days[1].activities = Array.from({ length: 10 }, (_, i) => ({
      id: "stress-" + i,
      kind: "experience",
      title: "Layout stress visit " + (i + 1),
      description: paragraph.repeat(7).slice(0, 650),
      planningNote: paragraph.repeat(7).slice(0, 650),
      timeOfDay: "flexible",
    }));
    const { page } = await setup({ width: 1440, height: 1000, record });
    await page.goto(origin + "/plan-my-trip?plan=" + record.id);
    await page.locator(".journey-cover").waitFor();
    await page.locator(".journey-share-menu > summary").click();
    await page.getByRole("button", { name: "Export PDF", exact: true }).click();
    await page
      .getByRole("dialog", { name: "Your TLC travel proposal" })
      .waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.pdf({
      path: "/tmp/tlc-long-itinerary.pdf",
      printBackground: true,
      preferCSSPageSize: true,
    });
    await page.close();
    checks.push(
      "long-day print fixture exports for cross-page fragmentation verification",
    );
  }
  assert.deepEqual(errors, []);
  await writeFile(
    new URL("ui-checks.json", out),
    JSON.stringify({ status: "passed", checks, measurements }, null, 2),
  );
  console.log(
    JSON.stringify({ status: "passed", checks, output: fileURLToPath(out) }),
  );
} finally {
  await browser.close();
}
