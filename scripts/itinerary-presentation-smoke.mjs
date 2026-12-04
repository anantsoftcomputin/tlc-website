// Browser checks with synthetic plans; no Firebase or supplier records are written.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
const origin = process.env.TLC_PREVIEW_URL || "http://localhost:3107";
const output = "/tmp/tlc-itinerary-presentation";
await mkdir(output, { recursive: true });
const record = {
  id: "visual-plan",
  revision: 1,
  updatedAt: new Date().toISOString(),
  messages: [
    {
      role: "assistant",
      content:
        "Your holiday is ready. Explore each day and tell me what you would like to change.",
    },
  ],
  plan: {
    title: "Bali, at your own pace",
    summary:
      "Temple visits, green rice terraces and time by the sea. A relaxed escape with space to discover the island together.",
    brief: {
      destinationSlugs: ["bali"],
      nights: 5,
      startDate: "2026-12-28",
      originCity: "Vadodara",
      rooms: [{ adults: 2, childrenAges: [] }],
      nationality: "IN",
      budget: 180000,
      pace: "relaxed",
      interests: ["nature"],
      amenities: [],
      minStars: 4,
      includeFlights: true,
      notes: "",
    },
    days: Array.from({ length: 6 }, (_, i) => ({
      id: "day-" + i,
      day: i + 1,
      destinationSlug: "bali",
      title: [
        "Welcome to Bali",
        "Ubud’s creative heart",
        "Temples & rice terraces",
        "A little time by the sea",
        "Your island, your way",
        "Until next time, Bali",
      ][i],
      activities: [
        {
          id: "activity-" + i,
          kind: i === 0 ? "arrival" : i === 5 ? "departure" : "experience",
          title: [
            "Arrive and settle in",
            "Ubud art & village walk",
            "Tanah Lot at sunset",
            "Beach time in Seminyak",
            "Explore the rice terraces",
            "Your journey home",
          ][i],
          description:
            "Take your time and enjoy the surroundings. Your TLC travel expert will confirm transport and opening hours for your dates.",
        },
        ...(i > 0 && i < 5
          ? [
              {
                id: "free-" + i,
                kind: "free_time",
                title: "An afternoon at your own pace",
                description:
                  "Leave room for a leisurely lunch, a quiet walk or time to unwind at your hotel.",
              },
            ]
          : []),
      ],
    })),
  },
};

record.plan.brief = {
  language: "English",
  themes: [],
  avoid: [],
  mustVisit: [],
  destinationDetails: [],
  ...record.plan.brief,
};
record.plan.design = {
  routeReason:
    "Five nights in Bali, with time for heritage visits and quiet evenings together.",
  travelNotes: ["Arrival sightseeing depends on your flight time."],
  extras: [
    {
      title: "A special dinner",
      description: "Request one dinner arrangement, quoted separately.",
    },
  ],
  stays: [
    {
      destinationSlug: "bali",
      sourceId: "published-stay",
      slug: "bali-stay",
      name: "Published Bali Stay",
      description: "A stay from the published collection.",
    },
  ],
};
for (const day of record.plan.days) {
  day.overview = "A considered day with space to enjoy the island together.";
  for (const activity of day.activities) {
    if (activity.kind === "experience") {
      activity.timeOfDay = "morning";
      activity.planningNote =
        "Take time for the visit, then leave the afternoon unhurried.";
    }
  }
}
const browser = await chromium.launch({ headless: true });
try {
  for (const failure of ["none", "optimizer", "source"]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/api/concierge/session", (route) =>
      route.fulfill({ json: { sessionId: "visual-preview" } }),
    );
    await page.route("**/api/concierge/plan?*", (route) =>
      route.fulfill({
        json: route.request().url().includes("&id=")
          ? { record }
          : { records: [record] },
      }),
    );
    let submittedBrief;
    await page.route("**/api/concierge/plan", async (route) => {
      const input = route.request().postDataJSON();
      if (input.action === "replan") {
        submittedBrief = input.brief;
        const next = {
          ...record,
          plan: { ...record.plan, brief: input.brief },
        };
        await route.fulfill({
          json: { record: next, changes: ["Trip preferences updated"] },
        });
      } else await route.fulfill({ json: { record } });
    });
    if (failure !== "none") {
      await page.route("**/_next/image?*", (route) =>
        route.request().url().includes("bali.jpg")
          ? route.fulfill({ status: 503, body: "Image optimizer unavailable" })
          : route.continue(),
      );
    }
    if (failure === "source") {
      await page.route("**/images/destinations/bali.jpg", (route) =>
        route.fulfill({ status: 404, body: "Missing photo" }),
      );
    }
    await page.goto(`${origin}/plan-my-trip?plan=visual-plan`);
    await page.locator(".journey-cover").waitFor();
    const hero = page.locator(".journey-cover img");
    await page.waitForFunction(() => {
      const image = document.querySelector(".journey-cover img");
      return image?.complete && image.naturalWidth > 0;
    });
    if (failure === "optimizer")
      assert.equal(
        new URL(await hero.getAttribute("src"), origin).pathname,
        "/images/destinations/bali.jpg",
      );
    if (failure === "source")
      assert.match(await hero.getAttribute("src"), /destination-panorama/);
    assert.equal(
      await page.locator(".journey-day-overnight").count(),
      record.plan.days.length - 1,
    );
    assert.equal(
      await page
        .getByRole("heading", { name: "Stays to consider", exact: true })
        .count(),
      1,
    );
    assert.equal(
      await page.getByText("Published Bali Stay", { exact: true }).count(),
      1,
    );
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text) => {
            window.__copiedItinerary = text;
          },
        },
      });
    });
    await page
      .getByRole("button", { name: "Copy itinerary", exact: true })
      .click();
    const copied = await page.evaluate(() => window.__copiedItinerary);
    assert.match(copied, /OPTIONAL EXTRAS · NOT INCLUDED/);
    assert.match(copied, /Published Bali Stay/);
    assert.doesNotMatch(copied, /180000/);
    await page
      .getByRole("button", { name: "Trip details", exact: true })
      .click();
    await page
      .getByLabel(/Interests or theme/)
      .fill("anime, vegetarian street food");
    await page
      .getByLabel("Places you don’t want to miss", { exact: true })
      .fill("A local art museum");
    await page
      .getByLabel("Things to avoid or access needs", { exact: true })
      .fill("No nightclubs");
    await page
      .getByRole("button", { name: "Update my trip", exact: true })
      .click();
    await page.getByText("Your focus", { exact: true }).waitFor();
    assert.deepEqual(submittedBrief.themes, [
      "anime",
      "vegetarian street food",
    ]);
    assert.deepEqual(submittedBrief.avoid, ["No nightclubs"]);

    assert.equal(
      await page.getByLabel("Day 1 title", { exact: true }).count(),
      0,
    );
    assert.equal(
      await page.locator(".journey-day-content[open]").count(),
      record.plan.days.length,
    );
    await page
      .getByRole("button", { name: "Collapse all", exact: true })
      .click();
    assert.equal(await page.locator(".journey-day-content[open]").count(), 0);
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    assert.equal(
      await page.locator(".journey-day-content[open]").count(),
      record.plan.days.length,
    );
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    assert.equal(await page.locator(".journey-day-content[open]").count(), 0);
    await page.getByRole("button", { name: "Day 2", exact: true }).click();
    assert.equal(
      await page.locator("#itinerary-day-1 details[open]").count(),
      1,
    );
    await page.getByRole("button", { name: "Expand all", exact: true }).click();
    await page
      .getByRole("button", { name: "Edit itinerary", exact: true })
      .click();
    await page
      .getByLabel("Day 1 title", { exact: true })
      .fill("A beautiful beginning");
    await page
      .getByRole("button", { name: "Done editing", exact: true })
      .click();
    assert.equal(
      await page.getByLabel("Day 1 title", { exact: true }).count(),
      0,
    );
    assert.match(
      await page.locator(".journey-day-summary").first().innerText(),
      /A beautiful beginning/,
    );
    await page
      .locator(".journey-canvas")
      .evaluate((element) => (element.scrollTop = 620));
    await page.screenshot({ path: `${output}/desktop-${failure}.png` });
    for (const width of [390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      if (width <= 900)
        await page
          .getByRole("button", { name: "My itinerary", exact: true })
          .click();
      if (width <= 900)
        await page.waitForFunction(() =>
          document
            .querySelector(".journey-layout")
            ?.classList.contains("mobile-plan"),
        );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `Page overflow at ${width}px`,
      );
      assert(
        await page
          .locator(".journey-canvas")
          .evaluate((element) => element.scrollWidth <= element.clientWidth),
        `Itinerary overflow at ${width}px`,
      );
      if (width === 390)
        await page.screenshot({ path: `${output}/mobile-${failure}.png` });
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    JSON.stringify({
      status: "passed",
      checks: [
        "normal images",
        "optimizer failure retries original image",
        "missing destination image falls back",
        "reading and editing views",
        "day navigation",
        "daily guidance and overnight stays",
        "source-backed stay ideas and optional extras",
        "forwardable copy excludes the private budget",
        "custom themes and access preferences trigger a replan",
        "print restores collapsed days",
        "390/768/1024/1440px overflow",
      ],
      screenshots: output,
    }),
  );
} finally {
  await browser.close();
}
