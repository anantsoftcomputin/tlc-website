# Updated planner and Tara — 6 December 2026

31 screenshots from the implemented local React UI using intercepted API responses and a synthetic Bali itinerary. These are UI verification artifacts, not live supplier or AI-response evidence.

Start with `itinerary-top-390.png`, `itinerary-expanded-390.png`, `tara-after-message-390x844.png` and `new-planner-short-390x500.png`.

`measurements.json` records viewport bounds and content depth. `browser-checks.json` records the dedicated planner/Tara smoke checks. `behavior-comparison.json` records actual deterministic engine outputs with models and external services disabled.

Details and validation: [implementation record](../../docs/PLANNER_TARA_FIXES_2026-12-06.md).

Run `node artifacts/planner-tara-fixes-2026-12-06/capture.mjs` with a local isolated preview at port 3107 to refresh screenshots. Browser APIs are mocked; use a preview with production Firebase Admin access disabled. Run `pnpm exec vitest run --config artifacts/planner-tara-fixes-2026-12-06/vitest.config.mjs` to refresh the deterministic comparison.
