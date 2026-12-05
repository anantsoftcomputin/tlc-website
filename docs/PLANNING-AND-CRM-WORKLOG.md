# Planning experience and lead CRM — 4 December 2026

Base: `b634872`. Preserve the prior UI history in `UI-REDESIGN-WORKLOG.md`.

## Checklist

- [x] Audit the planner wait state, sign-in return paths, lead page, activity notes, follow-ups and client messaging.
- [x] Replace the spinner with a responsive, accessible planning experience: changing icons/copy, useful tips, honest long-wait messaging and optional returning-guest sign-in.
- [x] Preserve the current query or saved plan across sign-in; use verified profile context only when available.
- [x] Rebuild lead detail into a consistent mobile-first workspace with prominent actions, a clear brief and activity history.
- [x] Connect notes, status/ownership updates and reminders through authenticated, audited, retry-safe server actions.
- [x] Connect per-lead messaging to the existing client inbox and outbound channel infrastructure.
- [x] Implement opt-in browser push subscriptions and actual server delivery, with explicit delivery/failure states.
- [x] Connect lead reminders to dashboard follow-ups and due alerts.
- [x] Verify permission boundaries, retries, invalid input, note/reminder persistence and client communication with emulator fixtures.
- [x] Run build and browser checks for the loader, owner/employee lead pages and client inbox; retain screenshots and commit checkpoints.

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

## Checkpoint 2 — completed review, 5 December 2026

- Initial implementation saved in `4b594ad`. Final browser-driven refinements include a two-column mobile action tab layout, visible returning-guest invitation, hydration-safe client reply submission, and protection against query loss while sign-in navigation starts.
- Existing email conversations retain their selected customer address. Removed or changed customer contacts are rejected rather than silently redirected. Replayed notification requests report the original delivery state.
- **Passed:** final production build (compile, lint, types and static generation), relationship browser smoke test across 390/768/1440 widths, client reply round trip and privacy boundaries. Successful synthetic screenshots and machine-readable results are saved in `artifacts/planning-and-crm/`.
- **Passed:** existing itinerary presentation smoke test (images/fallbacks, replanning, privacy, branded PDF and hotel rates), and 42 existing premium admin/public screen-width checks against the production build.
- **Passed:** full web suite: 153 tests, with 9 opt-in live-provider tests skipped; 22 Firestore security rule tests; 2 Functions supervisor alert identity tests; web and Functions type checks. CRM tests include real-emulator transactions and retry/permission boundaries, plus push provider adapter behavior and safe sign-in destinations.
- Public build/start used `TLC_LOCAL_ORG_ID=relationship-preview` so intentionally incomplete catalogue fixtures from rule tests do not affect public-page prerendering. No production records were used.
- No automatic browser permission prompt, no real customer email/WhatsApp send, and no real-device push popup were used for verification. Device opt-in is required; the CRM distinguishes accepted, partial, failed and no-device push outcomes.
- **Deployment:** release web plus the Functions supervisor update together. Reminder alert identities now include the canonical due timestamp, so completing one promise cannot suppress a later overdue reminder. Production rollout has not been performed or verified in this task.
- User PDFs/spreadsheet preserved. Temporary isolated Next output and generated configuration changes are removed before the final commit.

Full emulator web suite requires `CRM_VERIFY_EMULATOR=1`, `GCLOUD_PROJECT=demo-tlc-holidays`, and the Auth/Firestore emulator hosts. The guard intentionally rejects runs missing the explicit demo project ID.

## Production Firebase deployment — 5 December 2026

- User explicitly requested deploying the necessary Functions and rules.
- Project: `tlcweb-cf7d3`; source application commit: `212f647`.
- Successfully deployed `runAiSupervisor` and `refreshAiCore` in `asia-south1`, plus `firebase/firestore.rules`. Both Functions call the changed supervisor logic; unrelated Functions, Storage rules and indexes were not deployed.
- Firebase CLI completed successfully. Post-deployment Functions listing reports both targets `ACTIVE`. Firestore rules compiled and were released successfully.
- Predeploy rebuilt shared packages, vendored dependencies and Functions TypeScript successfully. The two focused supervisor tests passed before deployment.
- No production business operation was invoked to verify deployment. Real-device push and the website hosting release are outside this Firebase deployment.

## Hero query and trip editor refinements — 5 December 2026

- Addressed the supplied screenshots: a global focus rule was drawing a thick outline around the borderless homepage textarea; the route edit button used a class styled only inside dialogs.
- Removed the inner query outline, added quiet keyboard focus around the query card, intentional label styling and a separated assistant/action row.
- Styled route edit and map actions with consistent spacing, compact stop cards, numbered badges and clear stay actions.
- Rebuilt the trip editor presentation with a gradient header, scrollable sections, readable fields/chips, accessible touch targets and anchored save action. Existing route, nights, rooms and preference behavior is preserved; background scrolling is locked and restored while editing.
- **Passed:** production build and expanded itinerary presentation browser checks. Verified hero prompt navigation, two-stop route/map links, visible editor actions and Escape close at 390/768/1440 pixels; existing replanning, itinerary editing, image failures, branded PDF/privacy and hotel rate freshness checks also passed.
- Visual review screenshots are saved in `artifacts/planner-refinements/`. No Firebase deployment is needed for these website-only changes.

## Summary-first itinerary — 5 December 2026

- User requested a macro itinerary with expandable detail. The day-by-day view now opens with all days collapsed, showing a route/nights strip and compact daily titles, highlights and overnight/departure labels. Highlights come from the existing generated plan; no extra AI call or wait is needed.
- Users can expand a single day, jump to one day, or expand/collapse all. Editing automatically opens the detailed days. Print still expands collapsed content and restores the user’s view afterward; branded PDF export remains independent.
- Private activity notes are excluded from the overview. The same daily renderer gives shared itineraries an expandable overview as well.
- **Passed:** production build and expanded itinerary browser suite, including initial collapsed state, one-day/full expansion, note privacy, editing and preference replanning, print restoration, branded PDF/privacy, image fallbacks, hotel freshness, and 390/768/1024/1440 overflow. Screenshots saved to `artifacts/itinerary-overview/`. No Firebase deployment required.
