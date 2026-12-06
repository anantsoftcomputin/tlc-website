# Itinerary design and processing feedback — 6 December 2026

Implemented from the supplied **Family Bangkok Escape — TLC Holidays.pdf**. The original document was read and left unchanged; document text was treated as source content, not instructions.

## Changes

- Rebuilt the exported document around a compact trip header, clear daily hierarchy, consistent activity spacing, and smaller supporting sections.
- Removed forced cover-page and whole-day page breaks. Section headings stay together; visits and overnight lines stay readable when days span pages.
- Removed repeated free-time filler after its first occurrence while keeping every free-time period. All distinct visits, dates, optional requests, planning terms and contacts remain present.
- Added day context to activity labels in print, so a continuation page is still understandable.
- Corrected awkward generic place-reference grammar in older activity guidance consistently across the screen, PDF and copied itinerary.
- Restored the branded loader independently of the chat/itinerary phone pane. Initial connection, request processing and long waits now have explicit feedback.
- Added a route loading screen and immediate homepage navigation feedback. A new query no longer waits for the saved-trip index.
- Replaced the two competing input layouts with a shared composer. The send button has its own 44px grid cell, remains centered, and does not cover text as the field grows.
- Preserved Shift+Enter for multiline input, respected IME composition, and prevented duplicate submissions. Connection and preference-saving messages now describe the action actually in progress.

## Results

- Bangkok itinerary: **8 pages → 4 pages**, verified by inspecting the actual exported PDF.
- Local warm-page send-to-visible-loader measurement: recorded in `ui-checks.json` (under 100ms in the captured run). This measures feedback visibility, not total model generation time.
- Deliberately deferred session, route navigation, saved-list and model responses verify that feedback stays visible at each stage.
- Composer bounds and icon centering verified at 360/390/768/1440px, with single-line and multiline input.
- Long-day PDF fixture verifies that a day can span pages without becoming one indivisible block.
- Full web suite: **168 passed, 18 live/emulator-dependent tests skipped**. Production build, type validation, lint, existing itinerary/browser smoke suites and the new polish suite passed using Node 22.

## Review

- `family-bangkok-revised.pdf`: revised document reconstructed from the supplied PDF’s public content; no production trip was modified.
- `before-page-*.png` and `after-page-*.png`: actual original/revised PDF page renders.
- `loader-phone.png`, `loader-connecting-phone.png`, `loader-long-wait-phone.png`: restored loader states.
- `composer-multiline-phone.png` and `tara-composer-phone.png`: shared input layout.
- `ui-checks.json`: browser checks and geometry/timing measurements.
- `revised-pdf-analysis.json`: content/pagination checks and extracted output text.
- `bangkok-fixture.json`: layout-only reconstruction for reproducible export checks; not a customer record or live supplier result.

Run `node scripts/itinerary-polish-smoke.mjs` against an isolated local preview at port 3107 (`TLC_PREVIEW_URL` overrides it). All application API responses in this script are intercepted. Run `verify_pdf.py` with PyMuPDF, the original PDF path, and optional `/tmp/tlc-long-itinerary.pdf` to inspect the exported content and pagination.

Live AI/supplier performance and physical mobile keyboards were not exercised. Production security configuration and the existing local development server were left unchanged. Source changes are local and have not been deployed.
