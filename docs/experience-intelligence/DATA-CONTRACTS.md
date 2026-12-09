# Contracts

The executable contracts are in `packages/shared/src/schemas/experience.ts`. The generated collection index is in `../DATA_MODEL.md`.

| Entity | Identity and lifecycle |
| --- | --- |
| Travel experience | Stable lowercase ID under the authenticated organization. References a destination slug and optional attraction or Google Place IDs. Locality identifies the city within the destination. Draft, published and archived states share a monotonic revision. |
| Manual product | Separate stable ID below its parent experience. Holds supplier identity, reference, booking terms, evidence and product-specific restrictions. It conveys no price or confirmed availability. |
| Evidence | Bounded set of source URLs, provider names, rights and permission references, verification methods, retrieval and review dates, and groups of fields covered. Missing evidence remains unknown. |
| Media | Reference to a same-organization public CMS media record. Creator, source, license, attribution, retention and commercial permissions are required. Modification and expiry are explicit. |
| Restrictions | Omitted ages, height, supervision, accessibility and swimming information remain unknown. A minimum age of zero is an explicit operator assertion. Family eligibility reports reasons for exclusion, uncertainty or additional checks. |
| History | Server assigns tenant, author, timestamps and revision. An ever-published record can be archived or restored; permanent deletion is limited to never-published drafts without child products. |

Public fields are selected explicitly. Internal evidence, staff identities, permission documents and supplier references are excluded. New rate or net-cost fields require separate private contracts. The rules suite exercises both levels of the hierarchy. Lists return 25 records plus a continuation cursor. Destination and status filters can be combined.

## Research, commerce and private discovery

| Contract | Storage and ownership |
| --- | --- |
| Partner batch | `experience-research.ts` validates the partner, authorization, destination, source IDs and field-group evidence before processing. Job input is immutable under `experienceResearchJobs/{job}/input/export`. |
| Worker state | Server-owned jobs, events, source policies and usage counters track cursors, permission, leases, failures and page budgets. Tenant-scoped `experienceSourceIdentities` binds the original source ID to a stable experience. |
| Review proposal | `orgs/{orgId}/experienceReviewQueue/{id}` keeps candidate fields, conflicting staff values and base revision. A reviewer must select the existing fields they wish to replace. |
| Activity | `experience-commerce.ts` defines session rates, party selection and comparison terms. `orgs/{orgId}/experienceSessions/{id}` stores the current rate and capacity with immutable rate snapshots in its revisions subcollection. The public quote projection excludes internal costs. |
| External hotel | Customer-reported offers and staff comparisons are separate private organization records in `customerHotelOffers` and `hotelComparisons`. |
| Private intake | `holiday-discovery.ts` defines reported costs and family preferences. Conversation state lives at `conversations/{id}/privateDiscovery/current` and transfers to the owner’s journey record. Public share projections exclude the summary. |

## Recommendation and ledger contracts

`trip-companion.ts` defines fixed local time windows, INR expenses, session choice snapshots, settings and revision-checked commands. Owner-only state lives in `journeyPlans/{id}/privateTripCompanions/current` with a TTL tied to the journey. Source currency, supplier references and net rates stay on existing staff records. A selection preserves the dated retail estimate. Every add or swap re-evaluates its price and evidence in the transaction. Reserving funds in this workspace does not reserve inventory.

Consented activity displays use `planningExposures` with kind `trip-experience` and a 48-element compatible offer vector. Events reference the displayed session through the exposure. Explicit adds, removals and dismissals are distinct from quote and booking outcomes. The current marketing training pipeline excludes these activity exposures.

## Post-booking contracts

- `bookings/{id}/privatePreparation/current` stores the checklist, customer-reported policy, assistance flag, revision and last request ID. The customer API checks the organization and verified contact inside the transaction. The public itinerary and direct Firestore SDK cannot read this subcollection.
- `customers/{id}.bookingWhatsApp` stores an explicit booking update grant with its address, UID and timestamp. Granting requires the customer's verified phone. Withdrawal is available to the verified owner. Marketing consent continues to use its existing fields.
- Booking utility messages use the existing conversation, message, outbox and receipt records. Set `TLC_SITE_URL` to the HTTPS portal origin. The sender is scoped to `TLC_ORG_ID`. Each key in `TLC_WHATSAPP_UTILITY_TEMPLATES` names an event and has `category: "UTILITY"`, `approved: true`, the actual approved template name and its language. Keys are `enquiry-received`, `booking-requested`, `supplier-pending`, `booking-confirmed`, `booking-changed`, `booking-cancelled` and `refund-processed`. Missing keys suppress that event. Enable `TLC_BOOKING_WHATSAPP_ENABLED` only after approval and activation of the linked portal.
- Meta body parameters, in order, are the customer's first name, public reference, dates, booked services, party size, payment status, scoped voucher link or document-status hint, portal support link, cancellation status and authenticated trip link. Confirmation and enquiry templates have independent approved wording. Marketing content has its own consent and delivery path.
- A booking document of kind `hotelVoucher` and status `verified` can reference `bookings/{orgId}/{bookingId}/vouchers/{filename}`. An authenticated GET streams the object with private caching and download disposition. Staff must provision the actual file and verify the record. Other document types retain their existing status-only projection.
- Trip Companion accepts an optional checklist on existing private state. The booking preparation API uses the server's current inventory, age and budget calculation for both recommendations and activity enquiries. A submitted enquiry includes a session revision and party price. All commercial fulfilment continues through the existing quote and booking workflow.
