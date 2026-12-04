# TLC premium UI upgrade — work log

Started: 4 December 2026. Base commit: `4dd66cc` on `main`.

## Objective

Deliver a coherent, mobile-first TLC experience with subtle gradients, readable operations screens, a branded itinerary PDF containing company contacts and terms, and worldwide hotel discovery while TBO production availability is pending. Preserve working planning, authentication, supplier and quote flows.

## Checklist

- [x] Save this implementation checklist and resumable history in the repository.
- [x] Audit public/planner/admin layouts, existing branding, contact details and policies.
- [x] Establish shared premium visual foundations: accessible typography, subtle gradients, spacing, focus states and touch targets.
- [x] Refine the mobile planning experience and itinerary presentation; adapt gracefully to tablet and desktop.
- [x] Create a dedicated branded PDF/print document with cover, route, daily plans, contact details, terms and page-safe layout.
- [x] Implement Google hotel discovery and honest rate handling; preserve the existing TBO integration.
- [x] Repair admin/employee typography, navigation, tables, forms, cards, responsive grids and overflow.
- [x] Test hotel fallbacks, export privacy and relevant business behavior.
- [x] Run production build and inspect representative public/planner/admin pages at phone, tablet and desktop widths.
- [x] Save screenshots and sample PDF, document results and remaining configuration, and commit checkpoints.

## Decisions and constraints

- Keep the existing TLC red/wine identity, with restrained blush/lavender gradients and crisp white content surfaces.
- Use existing published company contact details and policies. Do not invent legal clauses, business addresses or hotel prices.
- Google Places supplies hotel identity/location/reviews, not date-specific nightly room rates. Verify supported rate access before implementation; show clear source, timestamp and availability status for any returned price.
- Business PDFs/spreadsheets already untracked at the start are outside this task.
- Never log or commit credentials; use synthetic fixtures for browser tests and avoid creating customer bookings or messages.
- Existing deployment is Netlify. This work uses the existing repository and local preview; do not create a separate Sites project.

## Progress

### Checkpoint 0 — audit started

- Confirmed baseline pushed to GitHub: `4dd66cc`.
- Existing application: Next.js 15 / React 19; Playwright and Vitest are already installed.
- Existing itinerary export uses the browser's print dialog and the interactive page's CSS; a dedicated document is needed.
- Existing admin shell contains 8–11px task text, which accounts for the reported readability problems.
- Company footer provides phone/WhatsApp `+91 89488 88873`, email `info@tlcholidays.in`, and Kanpur office address. Further policy audit in progress.

## Resume instructions

Read this file, run `git status --short`, and inspect the latest checkpoint commit before making changes. Continue unchecked items; preserve user documents and credentials. Record verification commands, artifact paths, design decisions and material limitations here at each checkpoint.

### Checkpoint 1 — design and document foundations

- Added `premium.css` after legacy dashboard styles: shared wine/blush/lavender palette, subtle gradients, legible controls, bounded tables, responsive dashboard grids, wider sidebar items and larger task text.
- Replaced sub-14px task text in `13-admin-shell.css`; typography refinements are scoped to operations screens.
- Created `JourneyDocument` and an accessible PDF preview dialog using a React portal. A4 print CSS hides app chrome and contains a cover, route, daily activities, optional details, planning conditions, contact panel and printed page numbers.
- Published contact information is centralized in `src/lib/company.ts`; added `/terms` and footer link. Terms describe planning/booking status and defer commercial cancellation/payment details to the written quote.
- Added Google hotel fallback and optional SerpApi comparison adapter. **The existing Maps key is configured; `SERPAPI_API_KEY` is not configured.** Live rate amounts cannot be shown until a hotel rate provider is configured. Google hotel search links remain available.
- Google review scores remain distinct from hotel star classifications; no rates, meal inclusions, accessibility or refund guarantees are fabricated. Multi-room/infant requests do not use an unsupported one-room comparison.
- Persistent Google Places hotel snapshots keep IDs and traveller selections; current labels/ratings/photos are refreshed on display. Existing TBO production search still takes priority.
- First typecheck passed before hotel additions. Existing itinerary presentation smoke passed all image, preference-edit, print-state and 390/768/1024/1440px overflow checks.
- Browser previews currently use an isolated `.next-premium` build and the demo Auth/Firestore emulators. Ongoing: hotel tests, export PDF inspection and actual authenticated admin-page QA.

### Checkpoint 2 — browser refinements and provider verification

- First checkpoint committed as `ab4dbce`.
- Extended readable typography to the older CRM, travel-details, email-studio and dashboard rules that had been overriding the shell. Task text now starts at 14px, with 16px forms/body text and clear headings.
- Fixed mobile header titles hidden by legacy rules, the off-screen sidebar shadow, and a homepage grid intrinsic-width bug that clipped the holiday prompt despite hiding outer overflow.
- Added accessible focus containment, return focus, Escape handling and inert background/navigation for the mobile menu and command palette. Auto-collapsed navigation retains accessible names.
- Native print export is a dedicated preview with A4 page numbering and all company contacts. Day blocks stay together where page height allows. The synthetic Bali example generates six pages; rendered PDF pages inspected with PyMuPDF in a temporary environment.
- Existing presentation smoke now checks the PDF document, contact/address/terms content, privacy, mobile preview, and (in final run) dated Google hotel cards and suppression of stale comparison prices.
- Hotel unit tests: **7 passed**. Web unit suite: **141 passed**, 8 opt-in tests skipped at that point. Shared suite: **65 passed**.
- Live Google hotel discovery: **passed for Tokyo** with an empty hotel catalogue, actual hotel Place IDs and attributed photo references. This test performs no Firebase or supplier writes. The optional rate API is tested with fixtures because no SerpApi key is configured.
- First authenticated admin browser run passed **42 screen/width combinations** across owner/employee, CRM board/list, quotes, quote builder, customers, finance, team and marketing. Subsequent refinements are being checked against the production build to avoid development hot-reload races.
- Final verification in progress: production build, final browser runs, PDF/privacy checks and retained screenshots/artifacts. Temporary previews and emulator data are local only.

### Checkpoint 3 — completed review and handoff

- Second checkpoint committed as `9ecc3a1`; implementation and review history are durable in Git.
- Final production browser runs passed: **42 authenticated owner/employee page/width combinations**, public home/contact/terms/login at 390/768/1440px, and the itinerary workspace at 390/768/1024/1440px.
- PDF browser verification passed, including contact details, office address, planning conditions, all days, hiding app chrome and excluding private notes/budget. The retained sample is a six-page synthetic Bali itinerary.
- Google hotel card verification passed: exact-date comparison display, unavailable rates and hiding stale comparison amounts.
- Live local API integration passed: **eight real Tokyo hotels**, ID-only persistent snapshots, and a working **302 photo proxy** to Google's image host with no key sent to the browser. Only demo-emulator search/rate-limit records were written; the temporary search was deleted. No customer booking, supplier reservation, payment or message was created.
- Removed supplier-test notices and neural-ranking claims when Google replaces staging hotel results. Google cards describe the hotels as options to explore, with suitability and availability still to be confirmed.
- Final production build includes lint and type checking; all applicable unit checks passed. Browser QA waits for actual page content rather than Firebase's long-lived network connections.
- Review files are in `artifacts/premium-ui/`. See that directory's README for verification and reproducible commands.
- **External configuration still needed for numeric Google Hotels comparisons:** add `SERPAPI_API_KEY` to the server environment. The adapter and failure/occupancy/stale-price behavior are implemented and tested; no rate-provider account was created and no key was invented. Existing Google Places discovery works without this additional setting.
- Changes are being committed and pushed to the existing GitHub repository. No manual production deployment has been performed, and the live site's deployment status is not claimed by this log.
