// UI regression checks with synthetic records; no customer or supplier writes.
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
const origin = process.env.TLC_PREVIEW_URL || "http://localhost:3107";
const output = "/tmp/tlc-planner-tara";
await mkdir(output, { recursive: true });
const fixture = JSON.parse(
  await readFile(
    new URL(
      "../artifacts/planner-tara-fixes-2026-12-06/fixture.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
const browser = await chromium.launch({ headless: true });
const checks = [];
const failures = [];
async function pageFor({
  width = 390,
  height = 844,
  failSession = false,
  failEdit = false,
} = {}) {
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: "reduce",
  });
  page.on("pageerror", (error) => failures.push(error.message));
  await page.addInitScript(() =>
    addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.appendChild(s);
    }),
  );
  let sessions = 0,
    edits = 0;
  const submitted = [];
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/concierge/session") {
      sessions++;
      return route.fulfill(
        failSession && sessions === 1
          ? { status: 503, json: { error: "Synthetic session failure" } }
          : { json: { sessionId: "audit-session" } },
      );
    }
    if (url.pathname === "/api/concierge/plan") {
      if (route.request().method() === "GET")
        return route.fulfill({
          json: url.searchParams.has("id")
            ? { record: fixture }
            : { records: [fixture] },
        });
      const input = route.request().postDataJSON();
      submitted.push(input);
      edits++;
      if (failEdit && edits === 1)
        return route.fulfill({
          status: 400,
          json: {
            error: "Synthetic change failed; your saved trip is unchanged.",
          },
        });
      if (input.message?.startsWith("What"))
        return route.fulfill({
          json: {
            message:
              "Day 3 includes a temple visit. Your itinerary has not changed.",
          },
        });
      return route.fulfill({
        json: {
          record: {
            ...fixture,
            revision: 2,
            plan: input.plan || fixture.plan,
            messages: [
              ...(input.conversation || fixture.messages),
              ...(input.message
                ? [{ role: "user", content: input.message }]
                : []),
              { role: "assistant", content: "Your changes are saved." },
            ],
          },
          changes: ["Trip updated"],
        },
      });
    }
    if (url.pathname === "/api/concierge/chat")
      return route.fulfill({
        json: {
          message: "Here are two published holiday ideas.",
          cards: [
            {
              kind: "destination",
              entityId: "bali",
              title: "Bali",
              href: "/destinations/bali",
              highlights: ["Beach and culture"],
              planningPrompt: "Plan a trip to Bali",
            },
            {
              kind: "destination",
              entityId: "goa",
              title: "Goa",
              href: "/destinations/goa",
              highlights: ["Time by the sea"],
              planningPrompt: "Plan a trip to Goa",
            },
          ],
          followUpQuestions: ["How many nights would you like?"],
          preferenceUpdates: [],
          tripContext: {
            destinationSlugs: ["bali"],
            nights: 5,
            budget: 180000,
            rooms: [{ adults: 2, childrenAges: [] }],
          },
          handover: { required: false },
        },
      });
    if (url.pathname === "/api/concierge/messages")
      return route.fulfill({ json: { messages: [] } });
    return route.fulfill({ json: {} });
  });
  return { page, submitted };
}
try {
  for (const width of [360, 390, 430, 768, 1440]) {
    const { page } = await pageFor({ width });
    await page.goto(origin + "/plan-my-trip?plan=visual-plan");
    await page.locator(".journey-cover").waitFor();
    assert(
      await page.locator(".journey-canvas").isVisible(),
      "Saved trip opens its itinerary",
    );
    assert.equal(await page.locator(".mobile-bottom-nav").count(), 0);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (width <= 900) {
      const first = await page.locator(".journey-day").first().boundingBox();
      assert(first && first.y < 720, `Daily plan is visible at ${width}px`);
      for (const tab of await page.getByRole("tab").all()) {
        const box = await tab.boundingBox();
        assert(
          box && box.x >= 0 && box.x + box.width <= width,
          "Every trip tab fits",
        );
      }
      const canvas = await page.locator(".journey-canvas").boundingBox();
      const actions = await page
        .locator(".journey-mobile-actions")
        .boundingBox();
      assert(
        canvas.y + canvas.height <= actions.y + 1,
        "Bottom actions reserve layout space",
      );
    }
    await page.screenshot({ path: `${output}/trip-${width}.png` });
    await page.close();
  }
  checks.push(
    "saved-trip entry, all tabs visible, first-day visibility, reserved footer and no overflow at 360/390/430/768/1440",
  );
  {
    const { page, submitted } = await pageFor({ failEdit: true });
    await page.goto(origin + "/plan-my-trip?plan=visual-plan");
    await page.locator(".journey-cover").waitFor();
    await page
      .getByRole("button", { name: "Talk to Tara", exact: true })
      .click();
    const textbox = page.getByRole("textbox", {
      name: "Message Tara",
      exact: true,
    });
    await textbox.fill("Make the pace more relaxed");
    await page.getByRole("button", { name: "Send message to Tara" }).click();
    await page.locator(".journey-error").waitFor();
    assert(
      await page.locator(".journey-chat").isVisible(),
      "Failure remains in the conversation",
    );
    assert.equal(await textbox.inputValue(), "Make the pace more relaxed");
    await page.getByRole("button", { name: "Try this change again" }).click();
    await page.getByText("Your changes are saved.", { exact: true }).waitFor();
    assert.equal(submitted.length, 2);
    assert(
      await page.locator(".journey-chat").isVisible(),
      "Refinement does not switch panes",
    );
    await textbox.fill("What is planned for day 3?");
    await page.getByRole("button", { name: "Send message to Tara" }).click();
    await page
      .getByText(
        "Day 3 includes a temple visit. Your itinerary has not changed.",
        { exact: true },
      )
      .waitFor();
    assert.equal(await page.locator(".planning-loader").count(), 0);
    checks.push(
      "failed amendment preserves draft, visible retry, stable chat and question flow",
    );
    await page.close();
  }
  {
    const { page } = await pageFor({ failSession: true });
    await page.goto(origin + "/plan-my-trip");
    await page.locator(".journey-error").waitFor();
    await page.getByRole("button", { name: "Reconnect", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Message Tara", exact: true })
      .fill("A relaxed holiday");
    await page.waitForFunction(
      () =>
        !document.querySelector('button[aria-label="Send message to Tara"]')
          .disabled,
    );
    assert.equal(await page.locator(".journey-error").count(), 0);
    checks.push("initial session failure is visible and reconnects");
    await page.close();
  }
  for (const selection of ["handoff", "card", "ordinal"]) {
    const { page, submitted } = await pageFor();
    await page.goto(origin);
    await page
      .getByRole("button", { name: "Open TLC AI travel assistant" })
      .click();
    const textbox = page.getByRole("textbox", {
      name: "Message Tara",
      exact: true,
    });
    await textbox.fill("A trip for 2 adults for 5 nights, budget INR 180000");
    await page
      .getByRole("button", { name: "Send message", exact: true })
      .click();
    await page
      .getByText("Here are two published holiday ideas.", { exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "How many nights would you like?" })
        .count(),
      0,
    );
    if (selection === "ordinal") {
      await textbox.fill("The second option");
      await page
        .getByRole("button", { name: "Send message", exact: true })
        .click();
      await page
        .getByText("The second option. Plan a trip to Goa", { exact: true })
        .waitFor();
      await page.locator(".concierge-thinking").waitFor({ state: "hidden" });
    }
    if (selection === "card")
      await page
        .getByRole("button", { name: "Plan this trip", exact: true })
        .nth(1)
        .click();
    else
      await page
        .getByRole("button", {
          name: "Build my day-by-day itinerary",
          exact: true,
        })
        .click();
    await page.waitForURL("**/plan-my-trip*");
    await page.locator(".journey-cover").waitFor();
    assert.equal(submitted.length, 1);
    assert.equal(submitted[0].tripContext.budget, 180000);
    assert(
      submitted[0].conversation.some(
        (turn) => turn.role === "user" && turn.content.includes("2 adults"),
      ),
    );
    if (selection !== "handoff")
      assert(
        submitted[0].conversation.some(
          (turn) => turn.role === "user" && /Goa/.test(turn.content),
        ),
      );
    assert(
      submitted[0].conversation.some(
        (turn) =>
          turn.role === "assistant" &&
          /published holiday ideas/.test(turn.content),
      ),
    );
    assert(await page.locator(".journey-canvas").isVisible());
    checks.push(
      `${selection}: structured context and conversation survive entry to planner`,
    );
    await page.close();
  }
  {
    const { page } = await pageFor({ height: 500 });
    await page.goto(origin + "/plan-my-trip");
    await page
      .getByRole("textbox", { name: "Message Tara", exact: true })
      .waitFor();
    await page.getByRole("button",{name:"Plan a trip to Thailand",exact:true}).click();
    const input=page.getByRole("textbox",{name:"Message Tara",exact:true});
    assert.match(await input.inputValue(),/Thailand/);
    assert(await input.evaluate(el=>el===document.activeElement),"Choosing a place focuses the editable trip idea");
    await page.screenshot({ path: `${output}/short-screen.png` });
    checks.push("short viewport supports selecting and editing a destination");
    await page.close();
  }
  {
    const { page } = await pageFor();
    await page.addInitScript(() => {
      window.SpeechRecognition = class {
        start() { window.testMic = this; }
        abort() {}
      };
      window.speechSynthesis.speak = utterance => { window.spokenReply = utterance.text; };
    });
    const requests = [];
    let finish;
    const waiting = new Promise(resolve => { finish = resolve; });
    await page.route("**/api/concierge/plan", async route => {
      if (route.request().method() !== "POST") return route.fallback();
      const body = route.request().postDataJSON();
      requests.push(body);
      if (requests.length > 1) return route.fallback();
      await waiting;
      return route.fulfill({json:{message:"Let's plan Vietnam.",question:"How many nights would you like to stay?"}});
    });
    await page.goto(origin + "/plan-my-trip");
    const mic = page.getByRole("button",{name:"Speak to Tara",exact:true});
    await mic.click();
    await page.evaluate(() => window.testMic.onerror({error:"not-allowed"}));
    await page.getByText(/Allow microphone access/).waitFor();
    assert.equal(requests.length,0);
    await mic.click();
    await page.evaluate(() => window.testMic.onresult({results:[{isFinal:true,0:{transcript:"Vietnam with my family"}}]}));
    await page.getByRole("button",{name:"Days",exact:true}).click();
    await page.getByText(/Open any day to explore/).waitFor();
    await page.screenshot({path:output+"/interactive-planning.png"});
    finish();
    await page.waitForFunction(()=>window.spokenReply?.includes("How many nights"));
    await page.getByRole("button",{name:"5 nights",exact:true}).click();
    await page.locator(".journey-cover").waitFor();
    assert.deepEqual(requests.map(body => body.message),["Vietnam with my family","5 nights"]);
    assert(requests[1].conversation.some(item => item.content.includes("How many nights")));
    const day = page.locator(".journey-day-content").first();
    if (!(await day.evaluate(el=>el.open))) await day.locator("summary").click();
    assert.equal(await day.locator(".journal-sheet").evaluate(el => getComputedStyle(el).backgroundColor),"rgb(255, 255, 255)");
    await day.scrollIntoViewIfNeeded();
    await page.screenshot({path:output+"/readable-day.png"});
    await page.goto(origin);
    await page.getByRole("button", {name:"Open TLC AI travel assistant"}).click();
    await page.getByRole("button", {name:"Speak to Tara"}).click();
    await page.evaluate(() => window.testMic.onresult({results:[{isFinal:true,0:{transcript:"Show me a beach holiday"}}]}));
    await page.getByText("Here are two published holiday ideas.", {exact:true}).waitFor();
    await page.getByRole("button",{name:"7 nights",exact:true}).click();
    await page.locator(".concierge-message.user").filter({hasText:"7 nights"}).waitFor();
    checks.push("microphone denial and final transcript, interactive wait, spoken clarification, one-tap answers, chat results, itinerary and expanded day contrast");
    await page.close();
  }
  assert.deepEqual(failures, []);
  await writeFile(
    `${output}/checks.json`,
    JSON.stringify({ status: "passed", checks }, null, 2),
  );
  console.log(
    JSON.stringify({ status: "passed", checks, screenshots: output }),
  );
} finally {
  await browser.close();
}
