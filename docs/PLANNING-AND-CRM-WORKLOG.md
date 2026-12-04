# Planning experience and lead CRM — 4 December 2026

Base: `b634872`. Preserve the prior UI history in `UI-REDESIGN-WORKLOG.md`.

## Checklist

- [x] Audit the planner wait state, sign-in return paths, lead page, activity notes, follow-ups and client messaging.
- [ ] Replace the spinner with a responsive, accessible planning experience: changing icons/copy, useful tips, honest long-wait messaging and optional returning-guest sign-in.
- [ ] Preserve the current query or saved plan across sign-in; use verified profile context only when available.
- [ ] Rebuild lead detail into a consistent mobile-first workspace with prominent actions, a clear brief and activity history.
- [ ] Connect notes, status/ownership updates and reminders through authenticated, audited, retry-safe server actions.
- [ ] Connect per-lead messaging to the existing client inbox and outbound channel infrastructure.
- [ ] Implement opt-in browser push subscriptions and actual server delivery, with explicit delivery/failure states.
- [ ] Connect lead reminders to dashboard follow-ups and due alerts.
- [ ] Verify permission boundaries, retries, invalid input, note/reminder persistence and client communication with emulator fixtures.
- [ ] Run build and browser checks for the loader, owner/employee lead pages and client inbox; retain screenshots and commit checkpoints.

## Decisions

- An anonymous visitor's booking history is unknown. Invite returning guests to sign in rather than asserting they are first-time travellers.
- Timed loading messages are explanatory, not live API progress percentages. Do not claim a provider has completed a step unless the server confirms it.
- Existing lead actions use Cloud Functions; the new workspace uses same-origin authenticated API actions so core CRM edits share the web session and a coherent permission boundary.
- Actual browser push requires a user gesture and device opt-in. The secure client inbox remains available regardless of browser support or notification permission.
- Tests use the demo Firebase project only. Do not send messages to real clients as verification.
- Preserve the untracked project PDFs/spreadsheet.

## Resume

Read this file, the latest checkpoint commit and `git status --short`. Continue unchecked items and record results here. Existing public UI review artifacts remain in `artifacts/premium-ui/`.

## Checkpoint 1 — implementation and integration tests

- Added a responsive animated planning experience with rotating icons, explanatory copy, travel tips, long-wait messaging, reduced-motion support and guest/member variants. It makes no claims about first-time booking history or live API-stage completion.
- Added safe itinerary sign-in return paths and query handoff; a completed request from an unmounted planner cannot erase the pending sign-in query.
- Rebuilt lead detail with an immediately available action workspace, readable brief/SLA cards, named staff authors and an expandable saved itinerary.
- Notes, status/priority/ownership, multiple reminders and direct client messages now share a same-origin session-authenticated API. Role/organisation/lead ownership checks, transaction-level audit and request-ID replay protection apply to every write.
- The earliest open reminder updates `sla.nextFollowUpAt` and the legacy follow-up field used by the dashboard and AI supervisor. Completing/cancelling advances or clears it; ownership changes move open reminders. Old follow-up promises are preserved as tasks.
- Added per-reminder supervisor alert identities so resolving one missed follow-up cannot suppress a different, later promise. This small Functions change must be released with the web update.
- Client messages use existing conversations/message records. Inbox messages are posted immediately. Email is queued through the existing delivery worker; WhatsApp requires a real active service window. Internal notes never become client messages.
- Added actual opt-in Web Push registration, a notification-only service worker, server delivery and status reporting. VAPID keys are generated once per organisation and stored in a server-only Firestore collection. Device bindings are private, bound to the current account and removed on client sign-out. Push content is generic and opens the authenticated inbox.
- Push provider endpoints are restricted to supported browser services. Accepted-by-provider, partial, failed and no-device states are distinct; expired subscriptions are removed. No production client notification was sent during testing.
- **Passed:** 8 real-Firestore-emulator CRM integration tests, 2 push-boundary tests, 4 sign-in handoff tests, 2 supervisor alert-identity tests, 22 Firestore rule tests, and web/Functions type checks at the initial implementation checkpoint.
- Browser verification is ongoing. Test fixtures are scoped to the demo project; no real client delivery is used. The first browser run verified note persistence and exposed a test timezone issue, which was corrected by using a deterministic UTC browser context. Headless notification permission is not assumed; tests check that permission is never requested without a gesture.
