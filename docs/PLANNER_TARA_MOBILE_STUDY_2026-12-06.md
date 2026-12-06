# Trip planner, Tara and the phone experience

Follow-up: [implemented fixes and verification](PLANNER_TARA_FIXES_2026-12-06.md). This document records the baseline findings before those changes.

Study date: 6 December 2026. Scope: current local source, actual rendered UI, deterministic engine behavior, and existing automated checks. This is an audit and proposed design direction; application behavior and styling have not been changed.

## Main finding

Tara presents one assistant identity but operates through separate conversation and planning systems. Their destination coverage, prompts, fallback behavior, state, personalization and human handoff differ. The phone layout then makes the difference harder to understand by separating conversation from itinerary, switching views automatically, and giving export controls more prominence than the trip itself.

The work needs both a common trip-understanding contract and a phone-first presentation. A visual refresh alone will leave contradictory recommendations and lost context intact.

## Evidence and limits

- Inspected both React experiences, their API routes, model selection, catalogue retrieval, preference confirmation, itinerary generation, editing, supplier-search integration and sharing/export paths.
- Captured 31 local Chromium screenshots. Planner widths: 360, 390, 430, 768 and 1440 pixels. Also reviewed 390 × 500 short viewports, homepage entry, public package itinerary, route editor, quote gate, failed edits and chatbot handoff.
- Browser API responses were intercepted with synthetic records. These screenshots establish layout and client behavior, not production AI quality or real availability.
- Separately ran the actual server-side chatbot and planner engines with model access disabled and a checked-in catalogue. No Places or supplier calls were used in this comparison.
- Existing relevant regression suite: 56 tests passed across six files. The additional behavior study also completed. Passing these tests does not establish that the two products behave consistently.
- No horizontal document overflow appeared in the captured cases. There are still obscured controls, off-screen tabs, excessive vertical depth and small text.
- Live production configuration, signed-in production journeys, real mobile keyboards, Safari, screen-reader operation and live supplier results were not exercised. The 500-pixel viewport is a space-pressure check, not a physical-keyboard test.
- The local development badge/overlay was hidden for final captures. Existing production-build screenshots were consulted as historical context, not treated as current verification.

[Evidence folder](../artifacts/planner-tara-audit-2026-12-06/) · [Measurements](../artifacts/planner-tara-audit-2026-12-06/measurements.json) · [Actual fallback outputs](../artifacts/planner-tara-audit-2026-12-06/behavior-comparison.json)

## 1. Why Tara and the planner behave differently

| Area | Floating Tara | Plan My Trip | Consequence |
| --- | --- | --- | --- |
| UI and endpoint | `ConciergeChat`, `/api/concierge/chat` | `JourneyWorkspace`, `/api/concierge/plan` | Separate interaction and response contracts behind the same identity. |
| Main purpose | Retrieve published destinations, packages and hotels; reply with cards | Create and revise a structured brief and daily itinerary | “Plan my trip” means different things depending on entry point. |
| Geographic coverage | Published public catalogue | Expanded planning destinations, saved custom stops, optional Places resolution and worldwide intent | A place recognized by the planner may not be recognized by chat. |
| Context | Last 12 client-provided turns; catalogue query includes assistant text | Saved structured plan plus latest request; accumulated user text before the first plan | Different interpretations and different memory boundaries. |
| Model selection | Shared `modelConfiguration`, using `TLC_AI_PROVIDER` | Planner wrapper adds `TLC_ITINERARY_PROVIDER`, otherwise prefers OpenAI when its key is present unless AI is disabled | They can run different providers even in the same deployment. Production settings were not inspected. |
| Degraded mode | Catalogue retrieval plus generic reply and regex questions | Explicit-field parser, catalogue itinerary builder and missing-field questions | Failure changes product capability differently in each surface. |
| Personalization | Optional customer context; session preference confirmation | Automatic verified context on generation; trip provenance/confirmed fields | There is no common evidence of what the traveller confirmed for this trip. |
| Human assistance | Handover form; polls staff replies; honors conversation bot status | Quote workflow and login gate; plan endpoint validates access but does not use bot status to suppress generation | Human takeover and quote requests do not have a uniform customer experience. |

Primary sources: [chat UI](../apps/web/src/components/concierge/concierge-chat.tsx), [planner UI](../apps/web/src/components/journey/journey-workspace.tsx), [chat engine](../apps/web/src/lib/ai/concierge-engine.ts), [planner engine](../apps/web/src/lib/ai/journey-engine.ts), [planner model selection](../apps/web/src/lib/ai/journey-model.ts).

### Reproduced behavior differences

These are actual deterministic engine outputs, not the synthetic browser dialogue.

| Same request to both engines | Floating Tara result | Planner result |
| --- | --- | --- |
| Bali, two adults, six days, Mumbai origin, ₹180,000, relaxed, flights included | Recommends “Bali” and “Bali for Two”; next asks about an expert quote | Builds six days/five nights, preserves adults, origin, budget and flight request; asks for dates |
| Ooty, two adults, 28 Dec 2026–5 Jan 2027, ₹90,000 | Recommends Maldives, Switzerland and Thailand; asks India or international | Builds nine days/eight nights in Ooty with the supplied dates and budget |
| Kyoto, two adults, seven days, ₹250,000 | Recommends Thailand, Maldives and a Dubai package; asks India or international | Acknowledges Kyoto and explains that this mode cannot draft it; then redundantly asks party size and budget |
| “I want Bali … Actually change this to Goa instead” | Constraint extractor retains both Bali and Goa | Planner has separate route replacement/append semantics |

The Ooty mismatch is particularly revealing: the planner has an expanded destination vocabulary that chat does not share. For Kyoto, the planner’s supported behavior can change when model and Places services are configured; this experiment verifies only its degraded mode.

### Root causes to fix

**Unsupported destinations can turn into unrelated recommendations.** Chat’s constraints only recognize its published destination index. If the requested destination is absent, other words and numbers can still score unrelated cards, and fallback text presents those as relevant matches. The hardcoded `nextQuestion` place list also fails to recognize Ooty and Kyoto. The response should acknowledge the named place, preserve the brief and explain the next available action.

**Earlier suggestions can become new constraints.** `answerConcierge` concatenates assistant and user history for catalogue search. The extractor unions destination mentions and does not resolve replacement or negation. An assistant suggestion can therefore affect later retrieval, and “Goa instead of Bali” can keep Bali eligible. Search should consume a current structured brief derived from user decisions, with explicit replacement, addition and exclusion semantics.

**The handoff is a lossy text replay.** The “Build my day-by-day itinerary” action joins user messages and keeps the last 2,000 characters in session storage. It does not transfer assistant proposals, selected cards, a plan identifier or structured confirmed preferences. For example, “the second option” loses its referent. Repeated and corrected requests become a new prompt to interpret rather than a resolved trip brief.

**Confirmed preferences are not a shared trip object.** Conversation confirmations are stored on the conversation; the plan route does not merge that conversation’s confirmed preferences into its brief. Sharing a session cookie is not equivalent to sharing trip state. Consent-backed profile personalization must remain separate from the traveller’s current explicit choices.

**Fallback questions and clickable answers are confused.** Chat renders `followUpQuestions` as buttons that send their text as a user message. The fallback supplies assistant questions such as “How many nights would feel right?” Clicking that sends Tara its own question. Ask the question in the assistant message and offer answer buttons such as “5 nights,” “7 nights” and “Flexible.”

**Help requests and trip changes need separate intents.** The planner sends every message through `action: generate`. Its model can answer some requests without rebuilding, but the client has no distinct question, explanation, clarification or amendment interaction. A request for an explanation should not force the same full-page planning loader as a route change.

## 2. Phone journey findings

### P1 — Saved trips open in the wrong pane

Opening `/plan-my-trip?plan=…` loads the saved record but defaults to “Talk to Tara.” The greeting asks where the traveller wants to go even when the itinerary is already present. `accept()` and `openSaved()` do not switch the phone pane to the itinerary. Direct trip links and saved-trip selection should open the trip; a new trip should open the conversation.

[Captured saved-trip entry](../artifacts/planner-tara-audit-2026-12-06/saved-trip-initial-390.png)

### P1 — Sending moves the traveller away from Tara

`send()` switches to the plan pane before it knows whether the request creates a trip, asks a question or fails. A clarification then switches back. This creates avoidable view changes and can hide a follow-up question after successful generation. Keep the conversation stable while clarifying; present a clear “View updated trip” action after a material result.

### P1 — Errors are tied to a different pane

The error alert exists inside `.journey-canvas`. Session failures can occur while the default chat pane is active, making the alert invisible. After a failed edit, switching back to chat also hides the error; the submitted request remains in the transcript without a matching assistant result. Show retryable request errors beside the affected message, keep the draft, and preserve the current itinerary. Reload should be a recovery option after retry, not the primary answer to an ordinary failed amendment.

[Failed edit in chat](../artifacts/planner-tara-audit-2026-12-06/planner-failed-edit-chat-390.png)

### P1 — The trip takes too long to reach

In the 390 × 844 Bali fixture, the first day begins at approximately viewport Y=1,687 before scrolling; the usable plan canvas is 630 pixels high. It sits about 1,561 pixels down within that canvas. A cover, a four-button export/action grid, requirements card, tabs, explanatory content and itinerary tools precede the actual days. Exact depth varies with content and optional comparison sections.

The first screen needs the route, duration/dates, party and starting days. Sharing and PDF export belong in a secondary menu. The requirements card should have a compact summary and expandable detail.

[Current first itinerary screen](../artifacts/planner-tara-audit-2026-12-06/itinerary-top-390.png)

### P1 — Too many competing navigation and action layers

The planner combines top actions, a two-pane switch, four horizontally scrolling trip tabs, a day jump strip, a floating Tara action and a five-item global bottom dock. At 390 pixels, “TLC quote” is outside the initially visible portion of the tab row. The floating Tara button covers part of the lower itinerary card. In the public package view, the floating Tara launcher overlaps the customise action.

Use one stable planning navigation model and reserve space for its controls. The primary next step should remain discoverable without horizontal scrolling. A contextual “Ask Tara about this day” action is more meaningful than a floating button over every section.

[Itinerary overlap](../artifacts/planner-tara-audit-2026-12-06/itinerary-days-390.png) · [Public package action overlap](../artifacts/planner-tara-audit-2026-12-06/catalogue-trip-days-390.png)

### P1 — Chatbot footer becomes a cramped second toolbar

At 390 pixels, the footer puts itinerary creation, human assistance, thumbs feedback and a disclaimer in one row. The itinerary action wraps onto three lines in 11-pixel text; the disclaimer is 9 pixels. In a 500-pixel-high viewport, the chat thread is only about 240 pixels tall. The planner’s new-trip conversation is tighter still: approximately 117 pixels of thread, with a 169-pixel composer area.

Keep the composer simple, give itinerary creation a full-width action near the relevant response, move rating to that response, and place expert contact in a clear menu or dedicated action. Reduce secondary links around the planner composer.

[Tara footer](../artifacts/planner-tara-audit-2026-12-06/tara-after-message-390x844.png) · [Short planner viewport](../artifacts/planner-tara-audit-2026-12-06/new-planner-short-390x500.png)

### P2 — Quote transition has a different contract

Floating chat offers direct expert handover; the planner requires login to request a quote. The login card itself is readable, but the requirement arrives after planning and can feel like a new process. Keep the existing authentication policy, explain it earlier, show the trip summary beside the quote action and verify exact trip restoration after sign-in. Do not silently turn “talk to someone” into “generate a quote.”

[Quote entry](../artifacts/planner-tara-audit-2026-12-06/quote-390.png)

## 3. Itinerary and component review

| Component | Current issue | Proposed behavior |
| --- | --- | --- |
| Trip cover | Large atmospheric image consumes the entry screen; does little to explain the journey | Compact image/title header; explicit days/nights, dates and route immediately below |
| Trip summary | Facts are distributed across several sections and edit entry points | One compact summary; a single “Edit trip” sheet for full requirements |
| Route overview | Can describe a broad region such as Bali rather than overnight bases; external maps require leaving the flow | Ordered bases with allocated nights and transfer days; distinguish a sightseeing visit from a hotel change; only show verified transfer estimates |
| Collapsed day | Title, up to three joined activity names and overnight line help scanning, but day cards still look similar | Clear date/day, base, one main highlight, transfer marker when applicable and overnight status; do not imply transport or hotel selection is confirmed |
| Expanded day | Generic overview, activity explanation, nested “About this stop,” map link and overnight text create substantial reading depth | Ordered morning/afternoon/evening blocks when known; one concise description per activity; clear optional/free time; source detail stays secondary |
| Activity timing | Broad time of day exists, but there is no consistent duration or connection summary | Display supported time windows and travel context; leave unverified durations unknown rather than inventing precision |
| Itinerary editing | “Done editing” exits editing but does not save; a separate save action is required. Existing activities are mostly reordered/removed/replaced, rather than freely rewritten | State clearly whether changes are saved; offer “Save changes” and “Discard”; expose relevant actions on the day/activity being edited |
| Day navigation | Active day changes on click, not normal reading scroll; editing and expansion tools add another toolbar | Keep active-day feedback in sync with visible content or use a simple day picker; hide editing tools until requested |
| Stay suggestions | Published stay ideas and live/search alternatives appear in different places | Explicitly distinguish “ideas,” “searched for your dates,” “shortlisted alternatives” and “confirmed”; group by overnight base |
| Stays and flights | Embedded `VacationDesigner` introduces another preference form and consent/review flow | Inherit the current brief, dates and rooming; ask only for missing fields and show exactly what a search will cover |
| Tara recommendation cards | Narrow horizontal carousel combines destination and package cards, small metadata and “Explore”; does not resolve selection into a trip | Clear type label, reason it fits, usable card width, explicit “Plan this option” selection tied to a canonical destination or route |
| Plan status | “Saved privately,” planning caveats and unconfirmed stays are spread around the page | Consistent draft/saved/needs-details/quote-requested states; never conflate saving a plan with reserving travel |
| Shared/PDF itinerary | Useful privacy-aware projections already exist; presentation varies across catalogue, planner, public snapshot and proposal | Share a common day/route reading hierarchy while preserving public/private field boundaries |

[Expanded day example](../artifacts/planner-tara-audit-2026-12-06/itinerary-expanded-390.png) · [Trip details sheet](../artifacts/planner-tara-audit-2026-12-06/trip-details-390.png)

The planner already has useful foundations: summary-first collapsed days, full-expansion controls, explicit editing mode, per-day overnight labels, broad time-of-day labels, private-note handling, revision/undo support, sourced place constraints and supplier-price freshness handling. Preserve those capabilities while reducing friction.

## 4. Proposed phone experience

1. **Start or continue.** One Tara entry point; a returning trip opens its itinerary. A new visitor can describe a trip or select an idea.
2. **Confirm what is understood.** Compact brief with destination, dates/flexible timing, adults/children, nights and budget. Clearly distinguish user-provided choices from starting assumptions. Ask one useful missing question at a time.
3. **Read the journey.** A short header, route/base sequence and the first day appear early. The traveller can immediately tell where they sleep, when they move and which days are free.
4. **Refine in context.** Open Tara from a day, activity or trip summary. The request carries the selected context. Keep the old itinerary visible during changes; show the resulting changes and an undo action.
5. **Choose stays and flights.** Reuse the brief and rooming. Separate suggestions from priced search results and selected alternatives.
6. **Continue with TLC.** Show what is included in the handover, any missing requirements and the existing sign-in requirement before submission. Preserve this exact plan through authentication.

A suitable compact day summary would read: “Day 3 · 30 Dec — Ubud temples and rice terraces · overnight Ubud.” Opening it reveals the ordered visits and free time. A transfer day should visibly explain the base change. This is a design example, not a claim that the current Bali fixture contains verified Ubud hotel nights or transfer timings.

## 5. Implementation order

### First: consistency and reliable recovery

- Introduce a shared trip intent/brief contract for discovery, clarification, explanation, generation, amendment and human help. Keep specialized catalogue, itinerary and supplier services behind it.
- Carry structured choices and stable references across entry points; preserve consent boundaries and trace which fields the user confirmed.
- Fix named-place handling, correction/negation and unrelated fallback recommendations.
- Render assistant questions separately from selectable user answers.
- Fix saved-trip entry, pane switching, visible failure/retry and human-takeover parity.

### Second: phone structure and itinerary reading

- Make the trip header compact; move export/copy/share into secondary actions.
- Reduce navigation layers; remove overlapping floating controls and keep the quote action discoverable.
- Establish one route/day/activity hierarchy across planner and public views.
- Simplify both composers and the chatbot footer; consolidate trip details and clarify save behavior.
- Make base changes and provisional/confirmed service states explicit.

### Third: visual coherence and validation

- Consolidate competing style layers across `18-journey-workspace.css`, `20-itinerary-refresh.css`, `premium.css` and `planner-refinements.css`. Several repeated mobile overrides currently make component behavior harder to predict.
- Define shared type, spacing, colors, button and surface rules for Tara, planner and package itinerary components.
- Validate on physical iOS and Android devices, including keyboards, browser bars, safe areas, text enlargement and long content.
- Recheck signed-in quote continuation, long/multi-stop itineraries, missing child ages, expired sessions and supplier failures.

## Acceptance criteria for the redesign

- The same current brief produces consistent destination, dates, party, budget and flight inclusion across both entry points, including degraded mode.
- Ooty/Kyoto-style named-place requests are acknowledged; unsupported requests never silently become unrelated holiday recommendations.
- “Goa instead of Bali,” “no nightlife,” and “the second option” resolve correctly from structured user choices.
- Opening a saved trip on a phone displays the trip; errors and retry remain visible in the current view.
- At 390 × 844, the compact route summary and the beginning of the daily plan can be reached without passing export tools or expanded requirement forms. No floating action obscures a card or CTA.
- A traveller can identify the number of nights, overnight bases, transfer days, main daily experiences and what remains unconfirmed.
- Chat suggestions answer Tara’s question instead of repeating it back. Important actions are readable and usable without tiny footer labels.
- Editing has an unambiguous saved/unsaved state; asking a question does not needlessly replace the itinerary with a generation screen.
- Current-trip choices override profile suggestions; public links and PDF exports keep private fields excluded.
- Required authentication returns to the exact trip and intended quote step.

## Reproduction

With dependencies installed, start an isolated local preview with Firebase Admin/model credentials disabled or a demo-only environment. The browser script mocks every `/api/` request; do not point the preview at a production database. The audit used an isolated Next build directory. Next can update generated TypeScript configuration when starting; those incidental source/config changes were restored after the study.

```sh
TLC_PREVIEW_URL=http://localhost:3107 node artifacts/planner-tara-audit-2026-12-06/capture.mjs
pnpm exec vitest run --config artifacts/planner-tara-audit-2026-12-06/vitest.config.mjs
pnpm --filter @tlc/web exec vitest run src/lib/ai/journey-engine.test.ts src/lib/ai/journey-worldwide.test.ts src/lib/ai/concierge-constraints.test.ts src/lib/travel/journey-planner.test.ts src/lib/travel/journey-quality.test.ts src/lib/travel/journey-experience.test.ts
```

The behavior study writes its raw comparison JSON and intentionally disables inference and Firebase access. It is an observation harness, not a regression assertion that the observed behavior is desirable. Screenshots and measurement JSON are generated by the browser capture script.
