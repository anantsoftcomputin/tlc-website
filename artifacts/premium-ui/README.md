# TLC premium UI review

Implemented 4 December 2026. These examples use synthetic travel plans and local demo accounts; they are not customer records or bookable quotations.

## Review files

- `sample-itinerary.pdf`: generated A4 travel proposal, including cover, route, six days, optional arrangements, planning conditions, company contact details and page numbers.
- `pdf-cover.png`: the proposal cover in the export preview.
- `planner-desktop.png`, `planner-mobile.png`: itinerary reading/editing workspace.
- `admin-desktop.png`, `admin-mobile.png`: owner dashboard.
- `employee-desktop.png`: employee dashboard.
- `quote-builder-mobile.png`: responsive quote form.
- `homepage-mobile.png`, `homepage-desktop.png`: the public visual theme.

## Verification

- Production build passed, including lint and TypeScript checks.
- Web unit suite: 141 passed; opt-in provider suites are separate.
- Shared suite: 65 passed. Places integration suite: 3 passed.
- Seven new Google hotel tests cover exact dates/guests, missing rates, provider failure, multi-room/infant handling, hotel classes versus review scores and ID-only persistence.
- Live read-only Google hotel discovery passed for Tokyo.
- An end-to-end search through the local API returned eight actual Google hotels, persisted only Place IDs/choices, and resolved an attributed hotel photo through the server proxy without exposing the Maps key. The temporary search was deleted from the demo emulator.
- Authenticated owner/employee browser checks passed across 42 page/width combinations. Public pages were checked at 390, 768 and 1440px. The planner was checked at 390, 768, 1024 and 1440px.
- PDF text and rendering were inspected. Private budget and notes are excluded. Browser checks verify the preview, contacts, address, terms, day count, image failures and stale-rate suppression.

## Hotel rate configuration

The existing Google Places key supplies actual hotels, addresses, guest review scores and attributed photos. It does not supply date-specific nightly rates. The optional Google Hotels comparison adapter uses server-only `SERPAPI_API_KEY`; no key for that service was present during this work.

Provider references: [Google Places response fields](https://developers.google.com/maps/documentation/places/web-service/reference/rest/v1/places), [Google Hotels comparison API parameters](https://serpapi.com/google-hotels-api), and [Google Maps attribution requirements](https://developers.google.com/maps/documentation/places/web-service/policies).

Until configured, cards link to Google to check current rates and remain availability-on-request. With the rate adapter configured, valid one-room comparison prices show their dates, basis, check time and tax caveat; comparisons older than 15 minutes are hidden. Multiple rooms and infants require consultant checking. Production TBO availability continues to take priority when available. Google comparison rates are not supplier booking offers or confirmed TLC package prices.

## Resume and reproduce

Read `docs/UI-REDESIGN-WORKLOG.md` and `git log` first. Use the existing local demo workflow to run Auth/Firestore emulators and the web preview; no production customer records are needed. Then run:

```sh
node scripts/itinerary-presentation-smoke.mjs
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node scripts/premium-ui-smoke.mjs
```

Both scripts default to `http://localhost:3107`; set `TLC_PREVIEW_URL` for another local preview address. Demo accounts and documents use the `premium-ui-smoke` organization. Screenshots and results are written to `/tmp`, with selected synthetic artifacts retained here.

This change was verified locally. A live deployment has not been verified.
