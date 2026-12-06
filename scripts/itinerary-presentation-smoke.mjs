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
      notes: "PRIVATE-TRAVELLER-NOTES",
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
record.plan.days[1].activities.push({
  id: "private-note",
  kind: "note",
  title: "PRIVATE-ACTIVITY-NOTE",
  description: "A private reminder",
});
const browser = await chromium.launch({ headless: true });
try {
  const home = await browser.newPage({
    viewport: { width: 1440, height: 1100 },
  });
  await home.goto(origin);
  const prompt = home.getByRole("textbox", {
    name: "Describe your holiday",
    exact: true,
  });
  await prompt.waitFor();
  for (const width of [390, 768, 1440]) {
    await home.setViewportSize({ width, height: 1100 });
    await prompt.focus();
    assert.equal(
      await prompt.evaluate((el) => getComputedStyle(el).outlineStyle),
      "none",
    );
    assert.equal(
      await prompt.evaluate((el) => getComputedStyle(el).borderTopWidth),
      "0px",
    );
    assert(
      await home.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await home
      .locator(".planning-prompt")
      .screenshot({ path: `${output}/hero-prompt-${width}.png` });
  }
  await prompt.fill("A quiet week in Kyoto for two");
  await home
    .getByRole("button", { name: "Start my trip", exact: true })
    .click();
  await home.waitForURL("**/plan-my-trip*");
  assert.match(home.url(), /idea=A%20quiet%20week/);
  await home.close();
  for (const failure of ["none", "optimizer", "source"]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/api/concierge/session", (route) =>
      route.fulfill({ json: { sessionId: "visual-preview" } }),
    );
    let displayedRecord = record;
    await page.route("**/api/concierge/plan?*", (route) =>
      route.fulfill({
        json: route.request().url().includes("&id=")
          ? { record: displayedRecord }
          : { records: [displayedRecord] },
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
      } else if (input.action === "save") {
        await route.fulfill({
          json: { record: { ...record, plan: input.plan } },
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
      await page.locator(".journey-day-content[open]").count(),
      0,
      "The itinerary opens in overview",
    );
    assert.doesNotMatch(
      await page.locator(".journey-days").innerText(),
      /PRIVATE-ACTIVITY-NOTE/,
    );
    assert.match(
      await page.locator(".journey-macro-route").innerText(),
      /Bali.*5 nights/,
    );
    if (failure === "none") {
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 2800 });
        if (width <= 900)
          await page
            .getByRole("button", { name: "My itinerary", exact: true })
            .click();
        await page
          .locator(".journey-days")
          .screenshot({ path: `${output}/trip-overview-${width}.png` });
      }
      await page.locator(".journey-day-summary").nth(1).click();
      assert.equal(await page.locator(".journey-day-content[open]").count(), 1);
      await page
        .locator(".journey-days")
        .screenshot({ path: `${output}/trip-expanded-1440.png` });
      await page.locator(".journey-view-options > summary").click();
      await page
        .getByRole("button", { name: "Collapse all", exact: true })
        .click();
      await page.setViewportSize({ width: 1440, height: 1000 });
    }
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
    await page.locator(".journey-share-menu > summary").click();
    await page
      .getByRole("button", { name: "Copy itinerary", exact: true })
      .click();
    const copied = await page.evaluate(() => window.__copiedItinerary);
    assert.match(copied, /OPTIONAL EXTRAS · NOT INCLUDED/);
    assert.match(copied, /Published Bali Stay/);
    assert.doesNotMatch(copied, /180000|PRIVATE-ACTIVITY-NOTE/);
    if (failure === "none") {
      await page
        .getByRole("button", { name: "Export PDF", exact: true })
        .click();
      const preview = page.getByRole("dialog", {
        name: "Your TLC travel proposal",
      });
      await preview.waitFor();
      const documentText = await preview
        .locator(".journey-document")
        .innerText();
      assert.match(documentText, /Terms & planning conditions/);
      assert.match(documentText, /info@tlcholidays.in/);
      assert.match(documentText, /89488 88873/);
      assert.match(documentText, /Karmin Apartments/);
      assert.doesNotMatch(
        documentText,
        /PRIVATE-TRAVELLER-NOTES|180000|1,80,000/,
      );
      assert.equal(
        await preview.locator(".document-day").count(),
        record.plan.days.length,
      );
      await page.evaluate(() => document.fonts.ready);
      await preview
        .locator(".document-cover")
        .screenshot({ path: `${output}/proposal-cover.png` });
      await page.pdf({
        path: `${output}/tlc-bali-proposal.pdf`,
        printBackground: true,
        preferCSSPageSize: true,
      });
      await page.emulateMedia({ media: "print" });
      assert.equal(await page.locator(".journey-workspace").isVisible(), false);
      assert.equal(await page.locator(".export-toolbar").isVisible(), false);
      assert.equal(await page.locator(".journey-document").isVisible(), true);
      await page.emulateMedia({ media: "screen" });
      await page.setViewportSize({ width: 390, height: 844 });
      assert.ok(
        await preview.evaluate((el) => el.scrollWidth <= innerWidth),
        "Mobile PDF preview fits the viewport",
      );
      await page.getByRole("button", { name: "Close PDF preview" }).click();
      await page.setViewportSize({ width: 1440, height: 1000 });
    }
    if (failure === "none") {
      displayedRecord = {
        ...record,
        plan: {
          ...record.plan,
          brief: {
            ...record.plan.brief,
            destinationSlugs: ["bali", "dubai"],
            stopNights: [3, 2],
          },
        },
      };
      await page.reload();
      await page.locator(".journey-cover").waitFor();
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        if (width <= 900)
          await page
            .getByRole("button", { name: "My itinerary", exact: true })
            .click();
        await page
          .getByRole("tab", { name: "Your route", exact: true })
          .click();
        await page
          .locator(".journey-route")
          .screenshot({ path: `${output}/route-${width}.png` });
        await page
          .getByRole("button", { name: "Edit route and nights", exact: true })
          .click();
        const editor = page.getByRole("dialog", {
          name: "Trip details",
          exact: true,
        });
        assert(await editor.evaluate((el) => el.scrollWidth <= innerWidth));
        const save = editor.getByRole("button", {
          name: "Update my trip",
          exact: true,
        });
        const box = await save.boundingBox();
        assert(
          box && box.y >= 0 && box.y + box.height <= 1000,
          "Save action remains visible",
        );
        await editor.screenshot({ path: `${output}/trip-editor-${width}.png` });
        await page.keyboard.press("Escape");
        assert.equal(await editor.count(), 0);
        assert.equal(
          await page.evaluate(() => document.body.style.overflow),
          "",
        );
      }
      await page.getByRole("tab", { name: "Day by day", exact: true }).click();
    }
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
    await page.locator(".journey-requirements > summary").click();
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
    assert.equal(await page.locator(".journey-day-content[open]").count(), 0);
    if (
      !(await page
        .locator(".journey-view-options")
        .evaluate((element) => element.open))
    )
      await page.locator(".journey-view-options > summary").click();
    await page.getByRole("button", { name: "Expand all", exact: true }).click();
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
      .getByRole("button", { name: "Save itinerary", exact: true })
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
    if (failure === "none") {
      await page.goto(`${origin}/plan-my-trip?plan=visual-plan`);
      await page.locator(".journey-cover").waitFor();
      await page
        .getByRole("tab", { name: "Stays & flights", exact: true })
        .click();
      await page.route("**/api/vacations/search", async (route) => {
        const brief = route.request().postDataJSON();
        const checkedAt = new Date().toISOString();
        await route.fulfill({
          json: {
            searchId: "a".repeat(48),
            expiresAt: new Date(Date.now() + 3600000).toISOString(),
            brief,
            notices: [
              "Comparison prices can change; TLC confirms your final quote.",
            ],
            options: [
              {
                id: "google-current",
                kind: "hotel",
                source: "google_hotels",
                title: "Synthetic hotel for layout review",
                description:
                  "A test fixture with a deliberately long hotel description for the mobile layout.",
                availability: "on_request",
                checkedAt,
                reviewRating: 4.7,
                reviewCount: 840,
                starRating: 5,
                href: "https://www.google.com/travel/search?q=test",
                reasons: ["Found on Google Hotels"],
                details: [],
                comparisonRate: {
                  amount: 42000,
                  currency: "INR",
                  basis: "stay",
                  checkIn: brief.checkIn,
                  checkOut: brief.checkOut,
                  checkedAt,
                  taxes: "Check taxes and fees on Google",
                },
              },
              {
                id: "google-stale",
                kind: "hotel",
                source: "google_hotels",
                title: "Stale comparison fixture",
                description: "Its old price must not be displayed.",
                availability: "on_request",
                reasons: [],
                details: [],
                comparisonRate: {
                  amount: 98765,
                  currency: "INR",
                  basis: "stay",
                  checkIn: brief.checkIn,
                  checkOut: brief.checkOut,
                  checkedAt: new Date(Date.now() - 3600000).toISOString(),
                  taxes: "Check taxes and fees on Google",
                },
              },
            ],
          },
        });
      });
      await page.locator(".vacation-preferences > summary").click();
      const flights = page.getByRole("checkbox", {
        name: "Find return flights for these dates",
      });
      if (await flights.isChecked()) await flights.uncheck();
      await page.getByRole("button", { name: "Find my options" }).click();
      await page
        .getByRole("heading", { name: "Synthetic hotel for layout review" })
        .waitFor();
      assert.match(
        await page.locator(".vacation-results").innerText(),
        /42,000/,
      );
      assert.doesNotMatch(
        await page.locator(".vacation-results").innerText(),
        /98,765/,
      );
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        assert.ok(
          await page
            .locator(".vacation-results")
            .evaluate((el) => el.scrollWidth <= el.clientWidth),
          `Google hotel cards fit ${width}px`,
        );
      }
      await page
        .locator(".vacation-results")
        .screenshot({ path: `${output}/google-hotel-cards.png` });
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    JSON.stringify({
      status: "passed",
      checks: [
        "borderless hero query and prompt handoff",
        "two-stop route actions and map link",
        "responsive trip editor with visible save action and Escape focus return",
        "summary-first itinerary with route nights and private-note-free highlights",
        "individual day expansion and full itinerary expansion",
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
        "branded A4 PDF with company contacts and terms",
        "PDF excludes private notes and budget",
        "Google hotel cards show dated comparison rates and hide stale prices",
        "390/768/1024/1440px overflow",
      ],
      screenshots: output,
    }),
  );
} finally {
  await browser.close();
}
