# Acceptance scenarios

## Catalogue foundation

Run the shared contract tests, the web unit suite and the root Firestore rules command. The latter runs both direct-client rules and server repository tests against a local demo project. The browser smoke script requires local Auth and Firestore emulators, the demo server on port 3182 and the catalogue flag enabled.

- A verified staff editor creates an experience and manual supplier product. Two editors writing the same revision yield one success. An unrelated tenant cannot operate on the first tenant's record.
- Direct SDK readers and writers cannot obtain the source evidence or private product. The public projection returns current published content only and omits internal fields.
- Publication requires current authorized evidence covering each supplied group of claims. Withdrawal and expiry stop projection. Missing age and safety evidence yields insufficient information.
- Test a synthetic family with children aged 10 and 12. A minimum age of 12 excludes the younger child regardless of order. A wildlife contact condition prompts operator review.
- Archive and restore preserve the stable ID. Records with a publishing history and drafts with child products cannot be physically deleted.

## Cross-phase Thailand fixture

Travel dates are 25 December 2026 to 1 January 2027. Use two adults and children aged 10 and 12. All spending below is synthetic INR. Under a 200,000 ceiling, flights of 70,000 and hotels of 55,000 leave 75,000. Meals of 15,000, transport of 10,000, insurance of 5,000 and a protected reserve of 10,000 leave **35,000 for experiences**. A combined payment reported by the traveller must never be counted again as two additional expenses.

| Gate | Required demonstration |
| --- | --- |
| Research | Duplicate/concurrent jobs, interrupted worker and resume, changed restrictions, source conflict, unsafe or restricted input, unavailable licensed image and provider outage. |
| Pricing | Stale price, expired FX, individual child and group pricing, closed date and missing availability. |
| Tara | Recognize existing bookings, Christmas/New Year crossing, child ages and preferences. Ask only for missing information. Allow individual corrections. |
| Plan | Respect booked dates, local time, closures, travel, meals and rest. Offer lower-cost options. Add/remove activities and recompute remaining spend without mutating confirmed costs. |
| Commerce | Validate activity quote item, run the existing booking lifecycle, deduplicate confirmations, separate optional recommendations and respect marketing opt-outs. |
| Privacy and ML | Exercise expired and shared journeys, supplier-cost redaction, tenant isolation, existing model artifacts, consent and cold start. |

The implementation ledger records the research, pricing, commerce and discovery checks exercised locally. The Phase 5–6 checks also exercise model artifacts, consent withdrawal, family session ranking, multi-session schedules, cost restoration, expiry and sharing. The Functions integration suite exercises post-booking delivery using an injected provider. Synthetic fixtures may only be exercised as demo inventory.

## Post-booking and pilot acceptance

With Node 22, build the workspace dependencies using `pnpm prepare:ci`. Run the workspace tests, lint and typecheck, `pnpm test:rules` and `pnpm test:integration`. For the browser checks, start local Auth, Firestore and Storage emulators for `demo-tlc-holidays`, enable the experience catalogue in the local web process on port 3182, and export the corresponding loopback emulator hosts and demo project to the smoke scripts.

1. Run `node scripts/experience-discovery-smoke.mjs --companion --explore` and `node scripts/experience-catalogue-smoke.mjs` for the family itinerary and the staff publication flow.
2. Run `node scripts/experience-booking-smoke.mjs`. This signs in an isolated verified demo customer and exercises pending and confirmed services, recommendation and enquiry, document access, private checklist, insurance and access loss. The script reports warm API latency for ten requests and checks keyboard interaction and both mobile and desktop widths.
3. Run `node scripts/experience-pilot-review.mjs demo-tlc-holidays ORG_ID thailand` with the emulator host set. The authenticated booking smoke also checks that its synthetic experience is excluded from verified coverage.
4. For production review, compare the per-destination report with staff evidence checks and source agreements. Independently verify customer support, language-specific approved sender templates, supplier rates, rights expiry, media availability, activation of the Firestore index and insurance escalation before piloting real bookings.
