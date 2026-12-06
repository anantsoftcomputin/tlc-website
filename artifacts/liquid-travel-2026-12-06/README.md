# Liquid travel UI review

The final production-build screenshots use `chromium-` or `webkit-` prefixes. Earlier unprefixed itinerary captures show the same implementation during layout development; prefer the prefixed captures.

- `chromium-itinerary-390.png`: phone opening view with the first day card visible.
- `chromium-calendar-390.png`: calendar day navigation and expanded itinerary.
- `chromium-day-note-390.png`: phone notebook sheet and sharing control.
- `chromium-notebook-390.png`: device notebook in Saved.
- `dashboard-notebook-390.png` and `dashboard-notebook-preview-390.png`: real local-emulator account storage and dashboard integration; synthetic travellers only.
- `package-days-390.png`: published package day cards.
- `destinations-390.png` and `holiday-cards-390.png`: browsing actions and card layout.
- `offline-390.png`: installed-worker offline fallback.

`*-checks.json` files record browser, sync, PWA and emulator assertions. Functional tests intercept external application APIs unless explicitly identified as the Auth/Firestore emulator test. No live model/supplier calls or production account changes are made by these scripts.

Implementation and validation notes: `docs/LIQUID_TRAVEL_UI_2026-12-06.md`.
