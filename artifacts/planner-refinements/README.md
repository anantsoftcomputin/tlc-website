# Hero query and trip editor refinements — 5 December 2026

Screenshots captured against a production build using synthetic Bali/Dubai plans. No real itinerary or booking was changed.

- `hero-prompt-{390,768,1440}.png`: borderless textarea with focus feedback on the outside of the query card.
- `route-{390,768,1440}.png`: two-stop route, styled edit action and separate map link.
- `trip-editor-{390,768,1440}.png`: modal/sheet with a fixed header and save action, scrollable body and readable form controls.

Passed the production build and `scripts/itinerary-presentation-smoke.mjs`: hero query handoff; focused input appearance; two-stop route/map link; editor sizing and visible save button; Escape close and scroll restoration; preference replanning; imagery/fallbacks; daily editing; PDF privacy and branding; hotel rate freshness; and overflow checks at 390/768/1024/1440 pixels. Reduced-motion browser contexts make sheet captures deterministic.

These are website UI changes. No new Firebase Function or rule deployment is required.
