# EMERG2 r7

Rebased onto live main `6dd16a8465095c18ba92106bfc821cfadbbee969` (tree `bfd6a22d805c4efcef51a18599df7a68632d0bf0`, post-r6 revert).
Includes EMERG2 r6 + Alfred's 4 follow-up fixes (IL-198 loud fail + dump, janroll1 4-part shard split + `FROZEN_TEST_RC`, IL-203 fresh `EMERG2R7` cache tags, `housefresh_stamp_mutant.py` `TMPDIR`) + the 390 px phone kid-strip layout fix.

## Root cause of the EMERG2 r6 phone revert

1. `prism-face.css:1268-1294` applies outside any wall `@media` query and forces `#sec-days .consume-hero` and `.consume-hero-inner` to `display: flex !important` (row) with `height: 64px !important; max-height: 64px !important`, and `.consume-hero-title` / `.consume-hero-name` to `overflow: hidden; text-overflow: clip`.
2. On a 390 px phone, all three children of `.consume-hero-inner` (`.consume-hero-top`, `.consume-hero-title`, `.consume-hero-meta`) were shoved side-by-side into one ~330 px × 64 px horizontal row:
   - Ainsley: `Appointment` hard-clipped to `Appointmer` (`scrollWidth 135 > clientWidth 121`).
   - Hayes: `basketball practice` squeezed to `35 px` of `107 px` and overlapped `YOUR board · Victory loadout`.
   - Harris: `School specials` squeezed to `56 px`, wrapped to 3 lines (`96 px`), and overlapped `board · Gem`.
3. Why r6's renders missed it: `scripts/qa/emerg2_phone.py` mocked `**/api/**` with `{}`, so kid strips rendered `Nothing next` with no countdown pill or long titles.

## Fix

- `emerg2-phone.css` (strictly scoped to `html[data-emerg2-phone="1"]`, so 1920×1080 wall is 0 changed pixels): stacks `.consume-hero-inner` and `.consume-ahead-row` vertically on phone so time/countdown, title (max 2 lines with ellipsis, full strip width), and `.consume-hero-meta` never clip or intersect.
- `wardos-stage.js`: bumped `emerg2-phone.css?v=EMERG2R7`.
- All changed assets carry the new unused `EMERG2R7` stamp.

## New test + mutant

- `scripts/qa/emerg2_phone_strip.py` + `scripts/qa/emerg2-phone-strip.test.mjs`: true-width geometry test at `360x780`, `390x844`, `430x932` for all 3 kids with realistic live-shaped dump (`Appointment`, `basketball practice`, `School specials`, plus 40-char `Winter Orchestra Rehearsal and Music Lab`) + kid privacy check + 1920×1080 pixel-compare vs r6 (0 changed pixels).
- `scripts/qa/emerg2_phone_strip_mutant.py`: reverts the r7 CSS block and goes RED with the exact r6 failures (`ainsley@390 sw=135 cw=121`, `hayes@390 sw=107 cw=35`, `harris@390 sw=81 cw=56 lines=3`).

## Pre-existing base failures (verified identical on base `6dd16a84`)

- `scripts/qa/world23cb.test.mjs`: 4/5 pass, fails on `ori/plates/painted/manifest.js loads 20` on both base `6dd16a84` and head.
- `scripts/qa/hayesjar1.test.mjs`: fails on `actual: 'ROUND1A', expected: 'TILECUE1'` on both base `6dd16a84` and head.
- `scripts/qa/jartap1.test.mjs`: 6/7 pass, fails on `kid pages load the JARTAP1 bytes (cache tokens)` on both base `6dd16a84` and head.
