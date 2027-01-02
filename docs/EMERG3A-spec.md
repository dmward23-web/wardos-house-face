# EMERG3A Spec — Kid Chores, Dad Board, Event Card & Back Navigation Fixes

## Root Cause (Date/Custody-Gated, Not EMERG2-Caused)
Live main 50984a19 (EMERG2R8D) was recorded on Fri Jan 1 2027 at 12:27 PM CT, 2h33m before the Friday 3:00 PM CT custody handoff.
1. **Chores missing everywhere (Priority 1):**
   - On kid boards (kid-ainsley.html, kid-hayes.html, kid-harris.html), KidChoreLaw.activeWeekAt() returned custody "known", onWeek false until 3:00 PM CT, and kid-chores.js returned early after painting a dim .kc-offweek line — hiding all three chore groups, all checkboxes, and Bank of Dad.
   - On sheet-chores.html, renderSheetChores() rendered only "Chores" (unknown custody) or "Off-week" (off-week), and even on-week rendered a flat ungrouped text list with zero checkboxes.
   - Fix: Always render all three chore groups (Morning on top, Evening, This week) with interactive checkboxes on all 3 kid boards and all 3 columns of sheet-chores.html regardless of off-week or unknown custody, keeping a legible Back Friday banner and Bank of Dad intact.
2. **Dad board (sheet-today.html):**
   - Yellow BOARD (.kid-tap) and TAP (.qtile-tap) pills had white text on bright yellow, appearing blank. Fixed with dark #121418 ink and centered TAP alignment.
   - Bottom-left Musts / Jar / Days tiles had single-word labels and looked empty. Added crisp descriptive sub-labels (Daily chores, Bank of Dad, Month calendar).
   - house-today-bind.js now falls back to the kid's next upcoming event when today is clear.
3. **Grey-green flash on Dad tile (sheet-today.html):**
   - #nf-veil had #062018 dark green and html/body/.panel had #d8dadf light grey. Changed both to #0b1018 deep night navy matching Ori.
4. **Hayes hero card (kids-data.js):**
   - consumeCountdown() duplicated weekday+time next to .consume-hero-when. Deduplicated when .consume-hero-when already carries weekday+time, and added flex-wrap gap.
5. **Harris hero card (kids-data.js):**
   - kids-week.json carried bare "7:00" without AM/PM. consumeParseWhen() now infers AM (7:00-11:59) / PM (12:00-6:59) so Harris displays "TUE 7:00 AM".
6. **Chores header Friday cue (kids-data.js):**
   - placeWeekCue() appended .week-ahead outside .cheer-body on sheet-chores.html, crowding the top-right edge. Now appends inside .cheer-body with nowrap and clean flex spacing.
7. **Back navigation (house-home.js, emerg1-back.js):**
   - emerg1-back.js hijacked .wardos-home on kid boards to redirect to sheet-today.html and painted a bottom-left button overlapping Home tiles. On kid boards and Dad boards, Back/Home now always goes to Home (wall.html or sheet-index.html).
   - Added a 450 ms capture-phase wardos-nav-guard in house-home.js on Home pages to prevent touch click-through onto underlying Home tiles (Spotify/Chores).

## Declared 1920 Intended-Change Boxes (vs Base 50984a19, Frozen Clock 2027-01-01 12:27 PM CT)
| Page | Pixels > 12 | Bounding Box [x0, y0, x1, y1] | Intended Reason |
|---|---|---|---|
| sheet-dan.html | 0 | none | Unchanged at 1920 |
| sheet-today.html | 17,246 | [169, 182, 1792, 1017] | Dark ink on BOARD/TAP pills, Musts/Jar/Days sub-labels |
| sheet-chores.html | 992,933 | [85, 0, 1845, 1038] | All 3 kid columns populated with Morning/Evening/This week checkboxes + Friday cue inside .cheer-body |
| kid-ainsley.html | 765,359 | [33, 150, 1879, 1012] | All 3 chore groups with checkboxes + legible Back Friday banner + Bank of Dad restored |
| kid-hayes.html | 816,124 | [31, 150, 1879, 1077] | All 3 chore groups with checkboxes + deduped hero countdown + Bank of Dad restored |
| kid-harris.html | 847,252 | [31, 150, 1879, 1011] | All 3 chore groups with checkboxes + TUE 7:00 AM + Bank of Dad restored |
