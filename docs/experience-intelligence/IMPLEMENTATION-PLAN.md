# Delivery plan

Each phase ends with updated contracts and implementation status, focused regression tests and verification of the affected application entry points. Production activation is a separate decision.

| Phase | Deliverable | Exit evidence |
| --- | --- | --- |
| 0 · Baseline | Audit Tara, catalogue, commerce, permissions and deployment boundaries. Define scope and a default-off rollout flag. | Baseline recorded and existing data remains readable. |
| 1 · Catalogue | Staff create, review, publish, archive and restore organization-owned experiences. Separate manual supplier products, evidence, image rights and family restrictions. Pilot destination references use the existing destination vocabulary. | Permission and tenant tests, concurrent edit protection, publication and current-evidence tests, manual catalogue smoke. |
| 2 · Research | Firebase worker with authorized source adapters, deduplication, leases, cancellation, budgets, checkpoints, retry/dead letter, conflict review and protected staff overrides. | Duplicate, interrupted, concurrent and hostile-source dry runs are safe. Schedules require activation. |
| 3 · Prices and commerce | Date/session-specific availability, adult/child/group retail prices, FX freshness, hotel comparison and activity quote mapping. | Expired evidence cannot produce a bookable price. Test complete party pricing and quote-to-booking flow. |
| 4 · Tara discovery | Extend the existing conversation with external bookings, total vs discretionary budget, confirmed expenses, ages, interests and editable answers. | The Thailand family can enter its requirements once and correct an individual answer. |
| 5 · Recommendations | Feed verified candidates into experienceCatalogue. Filter by evidence and restrictions before deterministic or neural ranking. Record consented exposures. | Age exclusions and unknown safety survive model/provider failure. Existing model loads. |
| 6 · Itinerary and budget | Private trip ledger, fixed bookings, essentials and reserve, geographic scheduling, rest, seasonal closures and selectable alternatives in Trip Companion. | Thailand example leaves INR 35,000. Removing an activity restores only its discretionary allocation. |
| 7 · After booking | Verified booking event, template-approved WhatsApp utility delivery, separate consent-based offers, checklist and insurance assistance. | Replayed events produce one utility message. Opt-outs block promotional delivery. |
| 8 · Pilot validation | Exercise the full synthetic journey, rules, privacy, browser accessibility, provider outages and research costs before expansion. | Acceptance scenarios pass and staff verify source rights and record quality per destination. |

Phases 0 through 8 are implemented locally. The implementation ledger records test evidence and production dependencies. The next operational milestone is a source-reviewed Thailand pilot with approved sender configuration.

Coverage goals are indicative: 200–500 verified records in Thailand, 2,000–5,000 in India and Asia, then 10,000+ globally, with 50,000+ experiences and variants a long-term ambition. No count authorizes bulk ingestion. Begin with Bangkok, Pattaya, Phuket, Krabi, Chiang Mai, Koh Samui, Ayutthaya, Kanchanaburi and Hua Hin as research priorities.
