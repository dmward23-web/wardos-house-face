# NAVFLASH1 B3 · DEFER-AUDIT

Spec: SPEC-NAVFLASH1-v2e.md §B3 (passed, law a899ed89). This file ships even when 0 scripts are deferred.

Result: **0 scripts newly deferred by NAVFLASH1.** The flash is fixed by the B4 inline head cover plus plain glass, not by reordering scripts.

Script tag counts on the NAVFLASH1 r3 head (base HUBFW1 r3 tree 6a631793; every `<script src=` tag, counted per tag, not per line / already `defer` on base, unchanged). r3: the r1 table counted lines; scripts/qa/navflash1.test.mjs now checks these numbers against the tree:

| Page | script src tags | defer (base, unchanged) |
|---|---|---|
| kid-hayes.html | 33 | 3 |
| kid-harris.html | 33 | 3 |
| kid-ainsley.html | 33 | 3 |
| sheet-today.html | 29 | 3 |

Never deferred (spec list): any script that uses document.write (kid-world.js, house-face-law.js, wardos-stage.js, house-links.js, house-hub.js, house-tapsync.js), the B2 sync stage tag, private-feed.js, kids-data.js (HOLD1 owns these).

nf-ready.js is a plain sync tag placed right after kids-data.js (kid boards) or house-today-bind.js (sheet-today). It owns no timer, so loading it late or failing to load it can't strand the glass. The head script's 4 s cap still releases the page.

Why nothing else gets deferred: deferring a sync script changes its order against document.write users and the sync stage, and B4 already hides every pre-final frame. The audit found no candidate whose deferral removes a visible frame that B4 doesn't already cover.

r3 (verified by the gate): with every private feed answering 404 the kid boards still render their musts tiles and release on kw-ready (run "nofeed"); when nf-ready.js does not load, a staged board releases at the 2.5 s floor with data-bug="nf-failopen" (run "noready-floor"); with no scripts at all the 4 s cap releases it (run "aborted-cap"). The r1 cue `#sec-musts [data-day-iso]` was stale on this base (musts render as tiles), so r3 F1 moved the kid cue to `#sec-musts [data-mount-quests] [data-check]`.
