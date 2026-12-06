# Tara and phone trip-planning fixes

Implemented locally on 6 December 2026 following the [detailed study](PLANNER_TARA_MOBILE_STUDY_2026-12-06.md). No production deployment or customer-data changes were made.

## Changed behavior

- Tara and the planner now share user-choice parsing and the same conversational model-selection wrapper. The independent catalogue ranker keeps its existing provider configuration.
- Catalogue search consumes user decisions in order. Assistant suggestions do not become destination constraints. Destination corrections, explicit additions and exclusions are handled before retrieval.
- Ooty and other supplemental planning destinations use the planner’s vocabulary. A named destination outside the published catalogue produces an acknowledgment and a planner/expert continuation, rather than unrelated holiday cards.
- A validated partial trip context preserves supplied fields through longer conversations. It deliberately adds no defaults for unknown party composition, dates or budget.
- The planner handoff carries that context and a bounded, role-labelled conversation, including assistant replies and explicitly confirmed preferences. Published cards have an explicit “Plan this trip” action; ordinal references such as “the second option” resolve to the displayed choice.
- Assistant follow-up questions are displayed as questions, rather than buttons that send the question back to Tara.
- Saved-trip links and saved-trip selection open the itinerary. Sending an ordinary amendment keeps the conversation stable; the first generated itinerary opens when ready.
- Session failures and amendment errors remain visible in either pane. Reconnect/retry preserves the draft and avoids duplicating a failed message.
- Basic questions about a saved day, route, nights or requested services are answered from the saved plan without regenerating it. These exchanges are persisted transactionally without creating a new itinerary revision or invalidating shortlists. Private activity notes are omitted from day explanations.
- The planner honors the conversation’s human-takeover state before generating changes.

## Phone layout

- Replaced the large entry cover with a compact trip title and destination image. Dates, party and draft status remain near the title; unconfirmed guests are identified.
- Moved copy/share/PDF actions into a secondary menu and expanded requirements into a disclosure.
- Made all four trip views fit the phone width, including Quote. Tab changes position the selected section for reading and expose matching accessible tab panels.
- Removed the floating planner button and the global five-item dock from the planner. Contextual bottom actions occupy layout space and cannot cover a day card.
- Simplified day navigation into a phone day picker, explicit editing and a view menu. Active-day state follows reading scroll. Dirty edits offer “Save itinerary.”
- Improved day-card hierarchy, travel-day labels, activity spacing, overnight context and per-day Tara actions.
- Simplified both composers. Tara’s itinerary action is full-width in the conversation; expert contact, rating and disclosure no longer compete in a tiny footer row.
- Increased important control sizes, added phone-dialog focus handling, and moved the public Tara launcher above the package-customise action.

## Measured results

Measurements use the same synthetic six-day Bali fixture and normal phone viewport sizes, against baseline and updated source.

| Check | Before | After |
| --- | --- | --- |
| First day top, 390 × 844 | Approximately 1,687px | Approximately 645px; the first day is readable on the opening screen |
| Conversation thread, 390 × 500 | Approximately 117px | Approximately 296px |
| Trip tabs visible at phone width | Quote initially off-screen | All four visible |
| Floating planner action | Covers itinerary content | Replaced by actions that reserve layout space |
| Saved-trip entry | Starts on chat | Starts on itinerary |

[Updated phone overview](../artifacts/planner-tara-fixes-2026-12-06/itinerary-top-390.png) · [Expanded day](../artifacts/planner-tara-fixes-2026-12-06/itinerary-expanded-390.png) · [Tara](../artifacts/planner-tara-fixes-2026-12-06/tara-after-message-390x844.png) · [Measurements](../artifacts/planner-tara-fixes-2026-12-06/measurements.json) · [Browser checks](../artifacts/planner-tara-fixes-2026-12-06/browser-checks.json)

The evidence directory contains 31 updated screenshots, a synthetic fixture, capture script and deterministic behavior-comparison harness. The original study screenshots were captured from an isolated baseline checkout to keep before/after evidence separate.

## Validation

- Web tests: 168 passed; 18 live/emulator-dependent tests intentionally skipped.
- TypeScript, lint and production build passed with external services disabled for the local build. Deployment security settings were not changed.
- `scripts/planner-tara-smoke.mjs`: saved-trip entry, all tabs and first-day visibility at 360/390/430/768/1440px, footer bounds, failure retry, reconnect, stable conversation, full handoff, direct option selection, ordinal selection and short-screen conversation space.
- `scripts/itinerary-presentation-smoke.mjs`: day expansion, navigation, editing and saving, route editor, privacy-aware copy/PDF, image fallbacks, print restoration, themes/access requirements and stale hotel-price suppression.
- No horizontal page overflow in the captured sizes; browser runs reported no application exceptions.

The browser checks use intercepted API responses and synthetic records. Deterministic engine tests and repository transaction tests cover the actual application logic without production writes. Live model quality, real supplier inventory, physical iOS/Android keyboards and signed-in production quote continuation were not exercised in this local pass.

## Reproduction

With an isolated local preview running:

```sh
pnpm --filter @tlc/web exec vitest run src
pnpm --filter @tlc/web exec tsc --noEmit
node scripts/planner-tara-smoke.mjs
node scripts/itinerary-presentation-smoke.mjs
node artifacts/planner-tara-fixes-2026-12-06/capture.mjs
```

Browser scripts default to `http://localhost:3107`; set `TLC_PREVIEW_URL` for another isolated preview. Use the normal repository deployment process to publish the source changes.
