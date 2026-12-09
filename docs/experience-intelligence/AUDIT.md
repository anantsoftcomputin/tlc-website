# Experience intelligence baseline

Reviewed main at 878d6d0. The local baseline on Node 22 was 392 passing workspace tests, 68 skipped and two passing Python corpus tests. Live provider and deployment status must be verified independently.

| Capability | Current implementation | Decision |
| --- | --- | --- |
| Tara and trip intake | journey-intake, concierge-constraints and journey-engine carry explicit choices, corrections and conversational handoff. | Extend the current brief with booking status and expense scope in phase 4. |
| Destination ideas | journey-planner's experienceCatalogue combines editorial suggestions, routes and place references. | Introduce stable verified experience IDs alongside legacy IDs in phase 5. |
| Place retention | journey-repository uses persistableJourney before storage and hydrateJourneyPlaces on display. | Keep Google hydration transient. No bulk discovery from Places. |
| Budget | integrations/travel/personal-budget prices declared services against fresh inventory, supplied rates and an organization pricing policy. | Extend with a trip ledger, external payments and protected reserves. |
| Recommendations | planning-neural reads active models, propensity, consent and offers, then records planningExposures. | Apply deterministic exclusions first. Preserve cold-start behaviour and existing model artifacts. |
| Quotes and fulfilment | Shared commerce supports activity and insurance items. Accepted quote revisions feed booking-workflow and supplier fulfilment. | Reuse the existing cart and approval chain. Activity supplier availability needs separate commercial authorization. |
| Communications | lifecycle-notifications detects supplier-confirmed bookings and queues email. Communication delivery and Meta transport already exist. | Extend the existing outbox for approved utility templates, receipts and retries. |
| Background processing | Functions exports scheduled catalogue sync and model jobs. | Build the research worker here using bounded leases, checkpoints, review and an offline dry run. |
| Editorial catalogue | Content CMS manages published destinations, hotels, trips, styles and categories. CRM activities track lead work. | Add a distinct staff experience catalogue under Inventory with an entry from Content. |
| Security and media | Verified staff sessions, tenant permissions, Firestore rules/indexes, CMS media registry and Storage exist. | Use server commands, tenant paths, revision checks and licensed media references. |
| Commercial permissions | Repository records TBO hotel staging evidence. Activity distribution rights, media rights and account-specific source licences require operator evidence. | Start with manual records. Keep external sourcing and live activity sales pending. |
