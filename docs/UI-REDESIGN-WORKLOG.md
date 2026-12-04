# TLC premium UI upgrade — work log

Started: 4 December 2026. Base commit: `4dd66cc` on `main`.

## Objective

Deliver a coherent, mobile-first TLC experience with subtle gradients, readable operations screens, a branded itinerary PDF containing company contacts and terms, and worldwide hotel discovery while TBO production availability is pending. Preserve working planning, authentication, supplier and quote flows.

## Checklist

- [x] Save this implementation checklist and resumable history in the repository.
- [ ] Audit public/planner/admin layouts, existing branding, contact details and policies.
- [ ] Establish shared premium visual foundations: accessible typography, subtle gradients, spacing, focus states and touch targets.
- [ ] Refine the mobile planning experience and itinerary presentation; adapt gracefully to tablet and desktop.
- [ ] Create a dedicated branded PDF/print document with cover, route, daily plans, contact details, terms and page-safe layout.
- [ ] Implement Google hotel discovery and honest rate handling; preserve the existing TBO integration.
- [ ] Repair admin/employee typography, navigation, tables, forms, cards, responsive grids and overflow.
- [ ] Test hotel fallbacks, export privacy and relevant business behavior.
- [ ] Run production build and inspect representative public/planner/admin pages at phone, tablet and desktop widths.
- [ ] Save screenshots and sample PDF, document results and remaining configuration, and commit checkpoints.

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
