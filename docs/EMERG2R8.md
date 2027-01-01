# EMERG2R8

Rebased onto live main ae50a0c6 (revert of r7, tree bfd6a22d). Combines EMERG2 r7 (5d8bee2d), EMERG2R7F1 SUN day-button 40px fix at <=380px (95023c69), and the Harris phone bottom-bar fix.

## Root Cause (Harris bottom-bar overlap on r7)
- Only Harris has a room light mounted via HouseLights.mountKidLight("#kid-harris-light", "harris-room"); Ainsley and Hayes have no room light, which is why they had 0 hits on r7.
- On phone, emerg2-phone.css sets .kw-stage and .kw-hud to position: static in a vertical flex column at the bottom of the page, but never overrode .kw-light.
- house-lights.js injects #camrest4-kid-light with .kw-light { position: absolute; left: 12px; bottom: 74px; width: min(304px, calc(100vw - 136px)); }. That floated the room light pad directly over .kw-hud (.kw-name "Harris" and .kw-clock) and squeezed its width to 254px at 390px / 224px at 360px, forcing "Harris's Room" to ellipsize.

## Why r7's page-wide scan missed it
1. scripts/qa/emerg2_phone_strip.py did not serve lights-live.json (returned 404/empty) and did not set wardos-lights-proxy in localStorage, so house-lights.js hid .kw-light completely (host.hidden = true).
2. pageOverlap in emerg2_phone_strip.py only tested intersections against header.kb3-header, not all pairs of visible text-bearing elements.
3. pageClip explicitly exempted text-overflow: ellipsis, so "Harris's Room" truncating would not have been flagged.

## Fix
- Scoped strictly to html[data-emerg2-phone="1"]: .kw-stage .kw-light is now position: static in normal flex flow at width: calc(100% - 24px), with flex-wrap on .kw-hud and .light-pad and no ellipsis on .light-pad-name.
- Verified with scripts/qa/emerg2_phone_allpairs.py (live lights-live.json + proxy keys, all-pairs text overlap, short-label ellipsis, scrollWidth <= innerWidth) and planted-bug mutants scripts/qa/emerg2_harris_bottom_mutant.py and scripts/qa/emerg2_day_width_mutant.py.

## Kid-only phone mode (Dec 31 2026 11:34 PM CT decision)

r8 ships phone mode on kid pages only. The house and sheet phone layout belongs to parked PHONE1, so those pages must render at phone width exactly like base ae50a0c6.

phoneMode() in wardos-stage.js sets html data-emerg2-phone=1 only when the viewport is portrait and at most 500 px wide AND body data-kid-world=1 AND data-kid is ainsley, hayes, or harris. No body, or any other page, stays out of phone mode. The pre-theme kid pages redirect to those boards, so after the redirect they are kid pages and phone mode is on.

r7 already had the house-sheet regressions: a sample sweep of sheet-dan, sheet-google-home, sheet-index and sheet-today on r7 5d8bee2d showed phone mode on and the same hit, scroll and bodyScrollW differences vs base.
