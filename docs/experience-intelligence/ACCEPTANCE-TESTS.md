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

The implementation ledger records the research, pricing, commerce and discovery checks exercised locally. The Phase 5–6 checks also exercise model artifacts, consent withdrawal, family session ranking, multi-session schedules, cost restoration, expiry and sharing. Post-booking delivery is covered by the later phases. Synthetic fixtures may only be exercised as demo inventory.
