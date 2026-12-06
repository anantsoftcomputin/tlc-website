# Phone-first itinerary cards and travel notebook

Implemented 6 December 2026. This extends the earlier planner/Tara fixes and compact PDF layout; it does not replace the planning, inventory, quote, sharing, or export systems.

## Experience

- Each itinerary day is an image-led card with its day/date, location, up to three highlights, overnight/departure information, a notebook action, and a visible Details control. Native disclosure semantics preserve keyboard access. Expanded days keep the existing activity descriptions, maps, editing/reordering, replacement suggestions, itinerary notes, and Tara questions.
- Phone layouts show one card per row; desktop layouts show two, with an expanded day spanning both columns. Setup controls are condensed so the first day is visible on the opening phone screen. The marketing introduction follows the cards.
- The calendar opens inside a glass card, offers month navigation, and opens the selected itinerary day. Changing travel dates uses the existing trip editor.
- Glass surfaces use a consistent plum/rose palette, translucent navigation, subtle blur, white borders, and restrained shadows. Detailed text stays on opaque surfaces. Primary touch actions use 44px targets; motion/transparency preferences and display cutouts have fallbacks.
- Published package itineraries use the same day cards. Their original descriptions are retained. Explicit route mentions determine the displayed city; departure days are identified separately. The package itself and its booking/customisation data are unchanged.
- Destination and holiday cards have note actions separate from navigation links. Package Save/Share controls work, saved-trip changes update across components, and damaged device-storage JSON no longer crashes saved-trip views.

## Images

Current Google place photos are hydrated alongside place names, without extra place-detail requests. Photo references and credits are transient response metadata, outside the persisted JourneyPlan. A private photo proxy validates references/redirect hosts, protects the API key, and uses a separate itinerary-image quota so it does not consume hotel-image allowances. Author credits remain visible on collapsed cards.

Bundled landmark photos are used for matching landmarks. Broader imagery is labelled as destination inspiration. A verified Bangkok/Wat Arun photograph was added with provenance in `IMAGE_CREDITS.md`; Chiang Mai imagery is not presented as Bangkok. Images retain failure handling and lazy loading.

## Notebook and Tara

Notes are available while browsing destinations/packages and on individual itinerary days. They appear in Saved, `/client/notes`, and the dashboard notebook preview/navigation.

Device copies are saved immediately; signed-in account sync is debounced by 750ms. Guests can explicitly import device notes after signing in. Account caches are separated by UID; signing out clears the account notebook from the current view. Revisions prevent silent overwrites, with explicit choices to keep the account or device copy. Deleting during an initial save cannot resurrect a note. Emptying a shared note replaces its previous cloud content. Storage/network errors retain the device draft and show status/retry controls.

Every note has a Share with Tara control, off by default. On each assistant/planner request the server reads recent, explicitly shared notes from the verified customer's own notebook. It passes at most eight ideas with bounded text as inspiration; current explicit trip choices take precedence. Notes do not become confirmed dates, guest counts, budgets, bookings, or inventory evidence. Private notes are excluded from this context.

Before a message, pending changes affecting shared context are flushed, including consent withdrawals and deletions. Failed private-note sync does not prevent using Tara. An in-flight shared save is tracked conservatively so its sharing withdrawal cannot race a new assistant request.

Storage is under `users/{uid}/travelNotes`, through authenticated server APIs. The server chooses the owner and organisation, checks verified customer identity and mutation origin, validates payloads, rate-limits writes, enforces a 100-note limit, and compares revisions in Firestore transactions. Browser clients cannot read/write notebook documents directly under the existing Firestore rules. Notebook text is not inserted into shared itineraries, public exports, or PDFs.

## PWA

Added standalone install metadata, brand icons, Apple web-app metadata, viewport-fit support, and safe-area handling. The existing notification worker is reused. Its only Cache Storage entry is the neutral offline page: customer pages, itinerary pages, and API responses are never cached by this worker. Planning and account sync still require connectivity.

## Verification and evidence

Use Node 22, matching the functions engine. Production build, TypeScript and ESLint checks pass. 192 tests pass; 18 opt-in live/integration tests remain skipped in the source-suite run. The separate notebook Auth/Firestore emulator test passes. The complete source suite and new notebook/photo/policy tests cover planner behaviour, ownership, consent, stale updates, deletion, grounding, image paths, and image-proxy quotas. Live supplier/model tests remain opt-in.

Browser scripts:

- `scripts/liquid-travel-smoke.mjs`: Chromium at 360/390/430/1440px; WebKit at 390/768px; cards, calendar, notes, reloads, consent and install assets.
- `scripts/liquid-public-smoke.mjs`: destination/package browsing and notes, saved state, package disclosure, and phone/desktop overflow.
- `scripts/notebook-sync-smoke.mjs`: simultaneous edits, explicit conflict recovery, cleared/shared content, deletion during a save, sign-out and account-scoped guest import.
- `scripts/notebook-tara-sync-smoke.mjs`: private sync failures leave Tara available; shared-context withdrawals must sync before the next assistant request.
- `scripts/travel-pwa-smoke.mjs`: actual worker installation/cache contents and offline navigation; private/API requests do not receive cached HTML.
- `scripts/notebook-emulator-smoke.mjs`: unmocked Auth/Firestore/API/dashboard autosave with two verified travellers on the disposable `demo-tlc-notebook` project. Loads the repository Firestore rules, checks direct-client denial, owner isolation, revisions, persistence, reload, dashboard preview, and independent deletion. Never targets a live Firebase project.
- Existing `planner-tara-smoke.mjs`, `itinerary-presentation-smoke.mjs`, and `itinerary-polish-smoke.mjs` cover editing, saved plans, all tabs, failures/retry, conversation handoff, loaders, composer geometry/IME/duplicate guards, sharing, privacy and branded PDF export.

Screenshots and machine-readable check results are in `artifacts/liquid-travel-2026-12-06/`. These are browser-engine and emulator checks, not physical-device certification or a production deployment. No production customer records were changed.
