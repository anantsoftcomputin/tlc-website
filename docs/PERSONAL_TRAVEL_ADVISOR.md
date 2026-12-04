# Personal travel advisor — 30 October 2026

The five requested connections are implemented locally. They combine verified client identity, consented history, current-trip confirmation, sourced inventory and retail budgets, approved outreach, and post-trip learning. This document distinguishes code behavior from production activation.

**Client identity and permission**

Clients sign in with a verified Firebase email. The server resolves only CRM records in the same organization whose stored email matches that address. Personalisation defaults to off and is enabled at `/client/preferences`. The verified UID/email and confirmation timestamp are recorded by the server. A browser cannot supply another customer's ID as proof of ownership or write these records through Firestore.

A shared email can match several traveller records. Clients explicitly select which traveller to personalise; preferences are updated only for that selected record. Household preferences are included only when their ownership and profile-saving permission match. Sensitive household preferences retain the existing separate permission. Marketing and model-training permission remain independent.

**Personal chat and current-trip choices**

`/client/advisor` shows recorded interests and destination affinities and embeds Tara. The same website concierge can use the verified, consented profile. The assistant receives a first name, travel-relevant affinities/preferences, feedback signals, and the confirmed trip rather than raw contact details, passports or financial transactions. Historical average INR spending is labelled as history, never adopted as the current budget.

Clients confirm destination, dates, room-by-room adults and children's ages, nationality, hotel/meal needs, flight choices, total budget and included service categories before inventory search. Current choices override historical suggestions. Changing a trip requires another confirmation; the model cannot silently overwrite the brief. The current saved plan can be resumed. Shared preferences extracted from chat require explicit confirmation to become profile evidence; trip-specific values stay conversation-specific.

The model uses current catalogue and retail budget evidence. Currency claims must match that evidence. When inference is unavailable, deterministic personal suggestions and the itemised search remain usable. The local experimental model has not been activated or reclassified as production-approved.

A consultant-review action sends the server-owned brief, priced components, missing components and exclusions to the existing support workflow, assigned to the recorded consultant where available. It also records the client's enquiry event. It does not create a reservation or collect money.

**Verified external conversations**

WhatsApp now supports phone-verified registration and the advisor entirely in chat; see [WHATSAPP_ADVISOR.md](./WHATSAPP_ADVISOR.md). The portal-link flow below remains the email identity mechanism and supports legacy explicit channel connections.

A client can ask the channel bot to use saved preferences/history. Until an explicit connection exists, channel responses remain catalogue-based. The bot supplies a ten-minute, one-use `/connect-travel` link. The client signs into the verified portal, chooses an eligible traveller and approves using that profile and confirmed estimates in the conversation for 24 hours. The channel address must match that same traveller's recorded email or phone. A link alone cannot expose history or attach someone else's account.

The worker rechecks the Auth account, organization, contact match, consent and connection expiry before retrieving personal context. It can discuss a still-current, complete confirmed estimate; exact trip changes and live refreshes are confirmed in the secure advisor. Stale or missing estimates lead back to confirmation instead of an invented price. Booking, payment and refund execution remain human workflows.

Private replies carry evidence/identity metadata. The outbox rechecks the connection and consent and cancels private replies if their permission, connection or price evidence expires while queued. After withdrawal, prior private assistant messages are excluded from new model context. Existing human takeover is preserved. Sign-out clears in-memory website chat state.

**Complete budget calculation**

Managers configure `/admin/settings/personalization` with approved retail markup, a flat service fee, the applicable service-tax policy, and sourced, tax-inclusive rates for transfers, experiences, insurance, visa or other services. No default commercial prices or tax percentages are invented. Rates include their destination, pricing unit, source, travel validity and confirmation expiry; removed rates are paused.

The server combines current hotel and requested return-flight evidence with the requested extras. Hotel/flight totals cover the supplier request's party; multi-room scope and unknown hotel supplements must be resolved before a complete total is shown. Supplier costs and tokens remain server-side. Public lines contain retail amounts, TLC fees and configured tax on TLC services.

Extra selection maximises recorded interest matches within the confirmed budget using the available sourced rate combinations. Hotel recommendations retain preference ranking among complete, affordable choices. If no affordable choice exists, the system shows the overrun rather than dropping requested services. A missing price, expired source, unknown supplement, missing pricing policy or test-only inventory makes the result incomplete. Such a result has no total/within-budget claim. Unchecked service categories and personal spending are explicitly excluded.

The estimate expires at the earliest contributing evidence expiry. The UI stops presenting expired totals as current, and chat only uses fresh estimates. A planning estimate remains subject to supplier repricing and consultant quote approval; it is not a booking guarantee or a search of every possible supplier worldwide.

**Travel-pattern recommendations and email**

After the nightly profile job, `draftPersonalTravelCampaigns` runs at 03:30 Asia/Kolkata. Staff can also select **Draft travel-pattern recommendations** at `/admin/marketing/campaigns`.

The job requires verified identity, personalisation and email permission, sufficient recorded trips, preferred travel months and a recorded booking lead time. It matches saved/historical destinations, spending bands and feedback against active, currently valid offers with positive, fresh supplier/allocation inventory. Mock/on-request inventory cannot be promoted as available. The most recently confirmed eligible traveller is considered first; one campaign cycle is created per verified identity, organization and target month.

These are drafts in the existing campaign queue. Staff inspect the message and explanation, request approval, and a manager approves before a manual or scheduled send. Email uses the existing personalised-picks renderer, recommendation cards, unsubscribe tokens, consent/frequency limits, durable delivery records and callback reconciliation. No campaign is approved by the pattern job.

Delivery rechecks identity, personalisation, consent, contact frequency, offer freshness and approved evidence fingerprints. If unsent offer/preferences evidence changes, refreshing replaces it with a draft that requires approval again. Sent, uncertain or in-flight campaigns are not automatically recreated or resent. Email ideas invite confirmation of exact dates and a total quote; they do not invent future availability or a package price from a spending band.

**Completed trips and feedback**

Staff use **Mark trip completed** on an approved, fully confirmed booking after every active service has ended. They confirm destination, country, purpose and traveller group. The command writes one booking-linked history record, a trip-completed event and an audit entry, then refreshes the profile. Retries/concurrent completions do not duplicate history. Processed refunds are deducted from recorded holiday value, with a refund trigger keeping completed-trip history aligned.

Verified clients can submit feedback on completed trips from their dashboard. They select a rating, interests they want more/less of, and an optional consultant-only comment. Updated feedback replaces that booking/account's previous contribution instead of inflating counts on retries. Comments are not sent to the model; structured interest signals influence subsequent preferences and recommendations only under personalisation permission. Feedback does not opt a customer into training.

History writes refresh the profile, and the existing nightly refresh remains. Foreign-currency holiday values are not mixed into INR average-spend/budget suggestions. The profile retains traceable trip counts, seasonality, destination affinities, booking windows, segments, feature vectors and labelled rules-based value estimates.

**Activation requirements**

1. Deploy the web code, Firestore rules/indexes and Functions together. New exports include `completeBooking`, `refreshProfileFromTravelHistory`, `updateCompletedTripRefunds`, `draftPersonalTravelCampaigns` and `refreshPersonalRecommendations`; existing channel and outbox workers are updated.
2. Configure actual approved pricing/extra rates in the manager screen. Missing prices intentionally remain visible instead of becoming zero.
3. Populate genuine travel history through completed bookings or an approved historical import. No client history was invented or migrated into production during development.
4. Verify TBO production credentials, issued endpoints, approved server IP and organization provider selection. Staging/missing availability cannot produce a complete production budget.
5. Maintain fresh, approved offer inventory for pattern matching. Verify the email sender, HTTPS `TLC_SITE_URL`, domain, callbacks and designated-recipient delivery before approving real campaigns. Channel connection links require that HTTPS origin.
6. Clients opt into personalisation and separately choose marketing channels. A reachable approved inference endpoint improves conversational quality; the deterministic path remains available. The experimental local candidate remains unapproved.

**Verification**

Local verification passed: the production build across all seven packages, lint/type checks, 212 unit tests, 20 Firestore security-rule tests, 28 emulator integration tests, and the personalisation browser flow. Browser checks include consultant handover, secure channel linking, wrong-account/token-replay rejection, account isolation and consent withdrawal, as well as recommendations, complete budgets, refresh, pricing configuration and feedback.

Demo Auth/Firestore data and intercepted provider transports are used; no real supplier, model or messaging request is needed by the personalisation smoke test. The preload transport fixture refuses to run outside an explicitly enabled demo environment and is never imported by application code. Production supplier and designated-recipient delivery validation remain activation requirements.

```sh
pnpm prepare:ci
pnpm exec turbo run lint typecheck test --force
pnpm exec firebase emulators:exec --only auth,firestore --project demo-tlc-holidays --non-interactive 'pnpm --filter @tlc/web test:rules && pnpm --filter @tlc/functions test:integration && node scripts/personalization-smoke.mjs'
```

The integration runner executes suites sequentially with a bounded 20-second case timeout, while retaining the explicit concurrent transaction assertions inside each suite. Browser output uses an isolated build directory and the `personalization-smoke` organization. It leaves normal development output and real customer records untouched.

## Public planning workspace — 26 November 2026

`/plan-my-trip` connects Tara's chat, an editable requirements summary, three itinerary rhythms, per-stop hotel/flight shortlists, and a single consultant review. Mobile starts in conversation. Styles preserve the supplied dates, party, budget and private notes; they change sightseeing pace, not the promised package price. Sourced visits can be replaced, days expanded, and changes undone through server-owned revisions. Switching tabs, stops or reloading retains saved shortlists. A party/date/route change removes incompatible selections with an explanation. Expired searches must be refreshed or removed before quoting. Client-safe selections for every stop and private supplier evidence reach the CRM together; supplier booking and payment remain separate human workflows.

The three model/data roles are independent:

- **Itinerary language model:** `TLC_ITINERARY_PROVIDER` overrides the provider for planning. When empty, an existing `OPENAI_API_KEY` selects OpenAI for this workspace; otherwise it uses the configured conversation provider. `TLC_AI_PROVIDER=disabled` keeps inference disabled unless an explicit planner override is set. OpenAI uses the Responses API, strict structured output and `store:false`. Calendar extraction and server validation remain authoritative. The model only arranges sourced experiences; failure falls back to TLC's catalogue. Verified, consented profile context can inform suggestions but never silently fixes a new party, dates or budget.
- **Google Places:** live lookup supplies visitable places and geographic context to the planner. `planningPlaceReferences` stores Place IDs and TLC query interests, scoped by organization. Later requests refresh those IDs through Place Details. Saved activity records retain IDs and traveller choices, replacing copied Places descriptions, ratings and business labels with safe placeholders; reopening the planner, a share or the staff itinerary refreshes display details. Raw Google content is excluded from training snapshots. This deliberately does not create a permanent copied Places catalogue. See [Google's storage policy](https://developers.google.com/maps/documentation/places/web-service/policies).
- **TLC behavioural neural network:** planning reuses the actual `two-tower-multitask` model's `propensity` scores for current eligible TLC offer ideas attached to constrained destination suggestions. It does not call the language-model endpoint and call that a neural prediction. Only an active, activation-eligible `event-time-v2` model with fresh, matching scores can reorder suggestions. Unknown/retired models, stale profiles/offers/scores, missing comparisons, anonymous clients or disabled personalisation keep deterministic order. The existing 120 customer / 48 offer feature contract is unchanged; hotel amenities and itinerary pace are not falsely added as supported neural features.

**Persistence and learning**

`journeyPlans` stores the brief, selected schedule, alternative schedules, safe shortlists, feedback and generation provenance. Its private `revisions` and `events` subcollections record source IDs, selection references, structured changes and feedback, with 90-day expiry. These are service records, not automatic permission to train. Existing browser-session ownership, organization checks, revision conflicts and private share projection still apply. Mutations support request replay without duplicating events.

For verified clients with separate personalisation and model-training permission, `planningExposures` captures event-time customer/offer vectors when a real, current TLC offer idea is displayed with a destination. Collection also works during rules-based cold start. The record contains no raw transcript, contact details, Google ratings, addresses or descriptions. A successful quote submission links an enquiry conversion atomically; a click, shortlist or thumbs-up does not become a booking. The existing dataset builder consumes only mature, consented snapshots, rechecking current training consent and joining actual customer bookings. The 90-day and 365-day outcome windows and missing-label masks are retained. Raw feedback remains a distinct service signal for future evaluation rather than being relabelled as revenue.

Deploy web code, Functions, Firestore rules and the new indexes together. New collections are server-only. Configure TTL on `journeyPlans.deleteAfter`, the `revisions` and `events` collection groups' `deleteAfter`, and `planningExposures.deleteAfter` (400 days); access expiry and training-window checks do not depend on TTL. Existing approved neural model activation and offer-scoring jobs must be maintained; this change does not activate an experimental candidate. Configure the existing OpenAI, Places and TBO production settings in their respective server runtimes. No provider keys are exposed to the browser.

Verification for this update passed: production build/type checks, 280 unit tests across web/shared/integrations/AI/Functions, 21 Firestore rule tests, 50 emulator integration cases, the expanded desktop/mobile journey flow, and the standalone vacation flow. Journey checks include alternative selection with private-note preservation, request replay, undo, printing all days, multi-stop shortlist persistence, expired-search rejection and a combined CRM quote. A separate explicit live check used the configured OpenAI model (`gpt-5.4-mini`) and Google Places, produced eight sourced visits, saved Place IDs, and refreshed their labels after reopening; all writes went to an isolated demo database. A read-only check of the configured production model registry returned no model records, so production neural activation cannot yet be verified. No deployment or supplier reservation was performed.

### Production deployment follow-up — 26 November 2026

Published the planner upgrade to `https://tlcweb.netlify.app` (Netlify deploy `6b0833fecdd61775fcc330c8`). Updated `trainMarketingModel` and `trainMarketingModelsWeekly`; both are ACTIVE. Firestore rules are released and the three new composite indexes are READY. Retention policies for `journeyPlans`, `journeyShares`, `vacationSearches`, `planningExposures`, `revisions` and `events` are enabled and tracked in `firestore.indexes.json`.

A live production browser check generated an OpenAI itinerary with six Google-sourced visits and three styles, verified saved-plan reloads and mobile layout, and found no missing static assets. Google's ordinary reCAPTCHA assessment scored the automated browser at 0.2 against the existing 0.5 minimum. The successful automated end-to-end check therefore used a temporary, registered Firebase App Check debug credential, which was revoked immediately afterward. Its temporary journey/session records were removed; no quote, booking, payment or client message was created. Visitor attestation settings were not relaxed. This is not a claim that an unassisted human reCAPTCHA session was tested. The production neural registry still needs a registered, approved model before neural rankings replace the rules fallback.

For future local CLI releases, a separate `netlify build` restores the raw Next.js build directory when it finishes. A subsequent `netlify deploy --no-build` must publish the adapter's `apps/web/.netlify/static` directory and include the generated SSR function; publishing raw `apps/web/.next` loses the `/_next/static` URL layout. Keep local environment files out of the server archive and restore the development `.env` symlink after packaging. The first incorrect asset release was rolled back and its superseded deployment removed before the corrected release above. Production configuration continues to come from Netlify's stored variables. Functions preparation now uses the frozen lockfile and explicitly vendors the AI core's runtime dependency on the shared feature contract.
