# Implementation ledger · 9 December 2026

## Phase 0

Baseline and capability matrix complete. Architecture, commercial boundaries, acceptance gates and the nine-phase sequence are documented in this directory. Start at `IMPLEMENTATION-PLAN.md` for sequencing and `AUDIT.md` for existing entry points.

## Phase 1 · Manual catalogue foundation

The staff workspace is available at `/admin/inventory/experiences` when `TLC_EXPERIENCE_CATALOGUE=true`. Authorized editors can create, inspect, revise, publish, unpublish, archive, restore and remove unused drafts. Experiences and supplier products have independent revisions and evidence. A product remains an enquiry/planning record until later commerce phases implement rates and availability. The family review evaluates entered child ages against recorded experience restrictions. Permissions, references and media are scoped to the staff organization. No production migration is required for existing journeys.

**Files added**

- `packages/shared/src/schemas/experience.ts` and `experience.test.ts` define and test the contracts, publication, projection and family checks.
- `apps/web/src/repositories/firebase/experience-catalogue.ts` and `apps/web/src/app/api/admin/experiences/route.ts` implement paginated reads, transactional commands and access control.
- `apps/web/src/app/admin/inventory/experiences/page.tsx`, `workspace.css` and `apps/web/src/components/admin/experience-editor.tsx` implement the workspace.
- `apps/web/tests/experience-catalogue.test.ts` and `scripts/experience-catalogue-smoke.mjs` exercise emulator and browser paths.
- This directory contains the audit, architecture, implementation plan, contracts, source licensing, acceptance scenarios and ledger.

**Files updated**

- `.env.example`, shared package exports, schema catalogue, and generated `docs/DATA_MODEL.md`. Regeneration also reflects existing schema fields that had drifted from the checked-in document.
- Inventory and Content entry pages, `apps/web/package.json`, existing Firestore rules tests, Firestore rules/indexes and Storage rules.
- The notebook component's ordinary helper was renamed from `useDeviceNotebook` to `switchToDeviceNotebook` after workspace lint identified it as a React hook at two existing call sites.

**Verification**

- Baseline before changes: 392 workspace unit tests passed and 68 skipped.
- After the catalogue increment: 396 workspace unit tests passed and 68 skipped. All 14 workspace lint/typecheck tasks passed.
- Firestore demo emulator: 24 tests passed across the rules suite and the transactional catalogue suite.
- Chromium at 390×844: create a draft through the normal editor, reject publication without evidence, archive, filter and check horizontal overflow. All passed. The browser smoke uses a new synthetic organization and account each run.
- The flag-enabled Next.js production build passed locally with Firebase Admin credentials disabled, generating 76 static pages.
- Image upload to real cloud Storage, real licensed products and production provider access have not been exercised. The local checks use synthetic records.

## Phase 2 · TLC Travel Research Bot

Implemented a bounded provider for authorized structured exports. Staff can submit an export, advance or cancel a job, resume a stopped job and review proposed fields in the catalogue’s **Experience operations** screen. A manager can configure a private partner feed with an authorization reference, destination, expiry, interval and daily page limit. The worker checkpoints each page, deduplicates source records, preserves the source-to-experience identity across partner slug changes, backs off after failures and alerts supervisors when restrictions conflict. Review checks the staff record revision. Accepted records return to draft for publication.

For a local preview, run `pnpm prepare:ci` then `node scripts/experience-research-dry-run.mjs docs/experience-intelligence/fixtures/thailand-export.synthetic.json`. The preview reports unique source IDs and pages without writes. Synthetic sources are accepted only by the demo Functions emulator or offline preview.

Private feeds expect uncompressed JSON at `experienceImports/{orgId}/{provider}/{destination}.json` in the Firebase Admin bucket or `TLC_EXPERIENCE_IMPORT_BUCKET`. A partner or administrator provisions the object using independently authorized storage access. Each export is limited to 100 records and 450,000 bytes. Source links identify the evidence. Media references must resolve to the organization’s licensed CMS assets. No partner credentials or production sources were supplied. The five-minute dispatcher is registered at deployment only when `TLC_RESEARCH_SCHEDULE_ENABLED=true`.

## Phase 3 · Pricing and commerce

Staff can enter dated supplier-confirmed sessions, price an entire party, and add the result to the existing quote builder. Session rates include local start time and zone, child age bands, group rates, add-ons, mandatory charges, capacity, separate freshness windows and optional sourced FX. Quotes and booking approval re-read the underlying product and rate. Approval reserves capacity transactionally. Cancellation releases it. Staff still own supplier confirmation. External hotel offers enter through the customer advisor page. Staff verify terms, compare tax-inclusive payable amounts and receive an alert for a comparable TLC rate more than 5% higher. Incomparable offers display the reasons.

## Phase 4 · Tara adaptive discovery

The existing Tara chat and journey workspace share a private, editable trip summary. The traveller can report bookings made elsewhere, a whole-trip or experience-only budget, paid amounts, costs still due, planned essentials, reserve, dates, child ages and preferences. Unknown expenses leave the discretionary figure open. The editor supports explicit corrections. The planner can carry the summary forward without adding it to shared itineraries or household preference records.

## Local verification for phases 2–4

- 403 workspace unit tests passed. Emulator-dependent cases run in separate suites.
- 54 Functions integration tests passed with demo Firestore and Storage. Coverage includes a private feed refresh, replay, permission withdrawal, worker contention, safety conflicts and the activity quote-to-booking lifecycle.
- 25 Firestore rules and transactional catalogue tests passed. All 14 workspace lint and typecheck tasks passed. Both Functions and the flag-enabled Next.js production build succeeded.
- Mobile Chromium exercised the Thailand family through chat, reserve correction and reload. The available amount changed from ₹35,000 to ₹30,000, persisted after reload, and appeared in the saved day-by-day planner after handoff. Production suppliers, production scheduling and real passenger bookings were outside the local verification.

## Phase 5 · Verified experience recommendations

Tara’s **Explore experiences for my trip** action opens Trip Companion in the saved planner. Staff continue to maintain products and dated sessions under **Experience operations**. The server joins the authenticated organization’s session, product and experience, checks publication and evidence, then calculates the party’s INR retail total. Missing admission guidance, unresolved physical conditions, expired FX, insufficient capacity, unsupported age bands, closure and incompatible dates exclude a session. The public catalogue ID uses `destination:tlc:experience-id`. Existing destination, route and Google Place IDs keep their formats.

Ranking uses stated interests, the activity allowance, locality, duration, pace, verified crowd information and source completeness. A current propensity for an explicitly linked commercial experience offer can influence ordering after eligibility checks when the signed-in customer permits personalization. Rules provide the cold-start path. Consented exposures and explicit add, remove and dismiss events use the existing planning-exposure collection. Activity events contain no child ages or raw conversation. They are excluded from marketing conversion training pending an attributable outcome.

Compatibility testing uncovered a pre-existing model loader issue with string-encoded topology and process-suffixed weight names. The loader now accepts both stored formats. The test serializes the 120/48 network, loads both formats and compares predictions on the same experience. No model was trained or promoted.

## Phase 6 · Itinerary, budget and Trip Companion

The customer can open Trip Companion from the day-by-day planner and reach the planner from the client portal. A private ledger carries the traveller’s reported spending and protected allowances into activity selection. Additional expenses have stable IDs, editable payment status and INR amounts. Optional, cancelled and refunded entries release their allocation. Experience-only budgets apply only additional activity expenses. Whole-trip budgets also account for additional non-activity costs. The existing supplier estimate path in `buildPersonalBudgets()` remains available.

Single sessions and multi-session suggestions are checked against the entire party’s allowance, destination day, pickup time, duration, fixed bookings, lunch, rest, travel buffers and daily activity limit. Value preferences are independent of itinerary pace. The customer reviews each suggested combination or swap before applying it. Private sessions and protected windows also appear on their corresponding itinerary days. Changing an operator rate, the trip or a time block can flag a saved selection for review. A flagged estimate continues to occupy its allocation until the customer changes it. All operations are planning-only and use the existing quote flow for subsequent commercial confirmation.

**Operational limits.** The planner reads up to 200 dated sessions per inventory window, plus any already selected. It discloses a truncated result and supports narrowing to a local date. Suggested multi-session combinations use a bounded search. Unknown weather and live crowd measurements are never inferred. Weather suspensions, closing times, booking deadlines, step-free access, crowd estimates and pickup buffers use staff-entered evidence. Cross-locality transfers require separate planning. Production geography, inventory and commercial coverage depend on verified sources.

**Verification.** The synthetic Thailand family starts with ₹35,000 for activities. In mobile Chromium, increasing the reserve left ₹30,000. Adding a ₹6,000 session left ₹24,000, persisted across reload and appeared on the matching day. Closing the session flagged it for review. Removing it restored ₹30,000. The browser smoke also checks stale revisions, private share projection, zero guest exposures and unchanged supplier capacity. Run `node scripts/experience-discovery-smoke.mjs --companion --explore` with the demo emulators and local flag-enabled web server. The rules suite includes the linked-offer ranking and consent-revocation workflow.

The local verification totals for Phases 5 and 6 are 409 passing workspace tests, 54 passing Functions integration tests, and 26 passing Firestore rules and repository tests. Live-provider tests require separately configured accounts.

## Phase 7 · Booking confirmation and traveller preparation

A booking qualifies for confirmation when the booking workflow has recorded approval and every service is supplier-confirmed. Pending, changed, cancelled and processed-refund events use distinct utility templates. The inbox and outbox persist each message with a deterministic ID. The delivery worker checks the source record, template and verified phone grant again before sending. An explicit rate-limit response can retry with backoff. Uncertain provider outcomes require reconciliation. The existing marketing consent and campaign delivery paths govern promotional messages.

Customers can subscribe before booking from Preferences or later from a booking. The authenticated detail page shows booked services, payment and cancellation status, and document status. A verified hotel voucher in the booking-scoped Storage path can be downloaded after a fresh ownership check. A signed-in customer can reuse a linked, unexpired private planner's allowance and preferences, confirm the amount currently available, and request a quote for a family-priced session. The server rechecks the session revision and party price before creating a support request. An operator takes it through the existing quote and activity booking workflow. When a booking lacks reliable time windows, the planner reserves the full booked flight, transfer or activity day.

The private departure checklist supports recorded external bookings in Trip Companion as well as TLC bookings in the portal. Customers can record existing insurance, compare its reported dates, destination, traveller count and age limits, and request a staff review of exclusions or coverage topics. Policy assessment and issuance remain with the provider.

**Implementation files**

- Functions use `src/booking-utility.ts`, `src/communication-delivery.ts` and `src/index.ts` under `apps/functions`. Sender settings are in `.env.example`.
- Under `apps/web/src`, the portal uses `app/client/page.tsx`, `app/client/bookings/[id]/page.tsx`, `components/dashboard/booking-preparation.tsx`, `lib/portal/booking-preparation.ts`, `repositories/firebase/booking-preparation.ts`, `app/api/client/booking-preparation/route.ts` and `app/api/client/bookings/[id]/voucher/[index]/route.ts`. Portal layout uses `app/styles/06-customer-workspace.css`.
- Preferences use `app/client/preferences/page.tsx`, `app/api/client/preferences/route.ts` and `components/dashboard/preferences-form.tsx`. Trip Companion uses `repositories/firebase/trip-companion.ts`, `components/journey/trip-companion.tsx` and `packages/shared/src/schemas/trip-companion.ts`.

## Phase 8 · Pilot validation and expansion

Chromium exercised Tara's mobile Thailand family journey, the staff catalogue and the authenticated post-booking flow against local Firebase emulators. The booking scenario checked supplier confirmation, the ₹6,000 party price, staff enquiry, voucher scope, checklist persistence, insurance follow-up and loss of ownership. The keyboard and layout review covered labelled controls, a keyboard-operated checkbox, status feedback, and overflow at 390 and 1280 CSS pixels. These measurements cover Chromium and synthetic inventory. Screen-reader testing with travellers and production load measurements remain rollout work.

The destination report pages through catalogue records and checks evidence, media, restriction coverage, active source permissions, research queues, page consumption and a current INR price for the pilot family. Run it for each proposed destination. It writes no records and excludes emulator data from verified coverage. Source contracts and human review capacity determine when the operator can expand. No production destination count was established in this increment.

**Validation files** comprise `scripts/experience-booking-smoke.mjs`, `scripts/experience-companion-smoke.mjs`, `scripts/experience-pilot-review.mjs`, `apps/functions/src/booking-utility.test.ts`, `apps/functions/src/communication-integration.test.ts`, `apps/web/tests/firestore-rules.test.ts`, `apps/web/tests/trip-companion.test.ts` and `firebase/firestore.indexes.json`. The new index supports withholding experience sessions with pending restriction conflicts. The plan, contracts, acceptance scenarios, licensing notes and this ledger are maintained under `docs/experience-intelligence/`.

**Activation dependencies** include operator-verified destination and supplier rights, licensed media where used, an approved Meta sender and per-event UTILITY templates. An authorized insurer is required for live policy offers. The local pilot uses staff-assisted enquiries. Production rollout also requires the index to be ready before enabling catalogue reads.

**Local results, 9 December 2026.** 411 workspace tests passed, 55 Functions integration tests passed and 28 Firestore rules and repository tests passed. The dependency preparation, workspace type and lint checks, Functions build and flag-enabled Next.js production build passed. Ten warm authenticated recommendation requests with one synthetic family session measured 49 ms median and 50 ms p95 on the local emulator. This sample covers one fixture and excludes production network latency. The booking smoke withheld the session immediately after a new restriction conflict entered review.
