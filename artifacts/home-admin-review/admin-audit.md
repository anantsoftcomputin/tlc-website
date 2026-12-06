# Homepage and admin verification · 6 December 2026

## Homepage

The homepage places the trip prompt over the destination photograph and uses frosted captions and controls on the browse and destination cards. The phone layout keeps the submit action beside Tara’s label and lets the controls wrap on narrow screens. Chromium reported zero horizontal overflow at 320, 390, 768, and 1440 pixels and applied the glass backdrop at all four widths. The screenshots show the phone and desktop layouts.

## Admin coverage

The signed-in browser review discovered all 43 admin page templates from the application directory. Exercising the three catalogue templates for each of the five collection types produced 55 page checks. Each loaded its intended page with a visible primary heading. The run recorded zero uncaught browser errors. The separate dashboard suite checked 199 role-and-route combinations across ten staff roles.

| Area | Verified locally |
| --- | --- |
| Authentication and teams | Staff and client sign-in, owner and employee routing, disabled and unverified accounts, emulated phone OTP and Google sign-in, team access changes, read-only controls and tenant isolation |
| Sales and CRM | Signed-in lead creation with optional email omitted, linked customer creation, persisted draft quote, notes, reminders, dispatch, customer archive and employee dashboard updates |
| Content | Image upload and download, publication of all five collection types, destination, trip, hotel and style detail pages, archive and public removal |
| Operations and finance | Booking visibility and state, payment and accounting workflow fixtures, finance period locks, currency-specific reports and CSV exports |
| Marketing and communications | Campaign email links, queue idempotency, unsubscribe, inbox replies, WhatsApp adviser and channel assignment, templates and preference handling |
| Settings and support | Lead assignment policy save, audited persona versions under concurrent edits, client support round trip and access controls |
| Public travel workflows | Holiday search with fixture suppliers, shortlist persistence, consent, enquiry transfer to CRM, planner handoff and responsive itinerary presentation |

## Corrections

Authenticated Firebase callables now restore the browser identity on a direct visit and omit unset optional fields when serializing form data. The CMS now generates usable emulator media links, previews published hotels, and excludes records without a public slug from the website catalogue. Campaign email branding and unsubscribe links use the same configured host. Persona versions use a Firestore transaction and organization-scoped defaults. The standalone support list has a page-level heading. Existing itineraries can still display their route if a destination is later archived in the CMS.

## Test environment and limits

The web production build and Functions build used Node 22. Verification used synthetic accounts and records in local Firebase emulators. Across the workspace packages, 392 tests passed (including the archived-stop regression), supplemented by 50 Functions integration tests, 22 Firestore rules tests and nine CRM transaction tests. Browser navigation coverage establishes that the pages are accessible and render. Detailed workflow coverage is listed above. Live supplier availability, payment collection and settlement, real email, SMS or WhatsApp delivery, production credentials, scheduled-job execution in production and deployment remain unverified.

The repeatable browser check is in `scripts/admin-feature-review.mjs`. It expects the dashboard smoke fixtures, a local web server for organization `qa-admin-features` at port 3146, and the demo Auth, Firestore, Storage and Functions emulators. The route-by-route results are in `admin-routes.json`.
