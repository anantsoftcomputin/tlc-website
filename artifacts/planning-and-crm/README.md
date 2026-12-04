# Planning and lead CRM review

Captured on 5 December 2026 against the production build, using synthetic travellers and staff in the demo Firebase emulators. No real customer message or notification was sent.

- `planning-loader-mobile.png`, `planning-loader-desktop.png`: guest sign-in invitation and signed-in greeting, rotating planning content and long-wait guidance.
- `employee-lead-390.png`, `employee-lead-768.png`, `employee-lead-1440.png`: responsive employee lead workspace.
- `owner-lead-desktop.png`: manager lead workspace.
- `lead-messaging-mobile.png`: mobile conversation and explicit no-device notification feedback.
- `checks.json`: successful relationship smoke-test results.

Reproduce with demo Auth/Firestore emulators, `scripts/local-web.mjs build/start` and `scripts/relationship-workspace-smoke.mjs`. Set `TLC_LOCAL_ORG_ID=relationship-preview` for the web build/start to isolate the public catalogue from rules-test fixtures. The smoke test requires `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`, `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` and the correct `TLC_PREVIEW_URL`.

The browser test covers private notes, multiple reminders, dashboard follow-ups, staff/client message round trips, role/tenant/CSRF boundaries, push endpoint validation, long-wait content and query preservation across sign-in. Push provider success/failure/expiration are adapter-tested; a physical-device notification has not been verified. Email/WhatsApp delivery still uses the existing outbound workers; WhatsApp requires an active service window.

Release the web update and Functions supervisor change together. Production deployment is outside these local verification results.
