# EMERG3B — Kid Chores, Dad Board, Hayes Stacked Days & Harris Source AM/PM

- Base commit: `50984a1957a698a2b3bda7ad8bfef52c5d3a7c5b` (`BASETREE=4ce32d7bd20793b5489a2db9633b17179fa43466`)
- Stamp: `EMERG3B` (supersedes `EMERG3A` / `emerg3a-ae6d89a4`)
- Root cause: Date/custody-gated bugs + pre-existing UI defects reproduced on live `50984a19` using real `/home/box/.local/share/wardos-private/` data at `2027-01-01T12:27:00-06:00` (before Fri 3:00 PM CT custody handoff).

## Fixes
1. **Chores always rendered (Morning / Evening / This week + checkboxes + Bank of Dad):** `kid-chores.js`, `kid-chores.css` — removed early return on off-week / unknown custody in both `renderKidBoard()` and `renderSheetChores()`.
2. **Dad board contrast & sub-labels & next-upcoming fallback:** `sheet-today.html`, `house-today-bind.js` — dark `#121418` ink on yellow `BOARD`/`TAP` pills, centered `TAP`, descriptive sub-labels on bottom-left tiles (`Daily chores`, `Bank of Dad`, `Month calendar`), next-upcoming fallback when today is clear.
3. **No grey-green flash on Dad tile:** `sheet-today.html` — `#nf-veil`, `html, body`, `.panel` set to `#0b1018`.
4. **Hayes hero deduplication + stacked `#sec-days`:** `kids-data.js`, `kid-chores.css` — deduplicated weekday+time in `.consume-countdown`, and overrode `prism-face.css:1577` so `#sec-days > .consume-ahead` stacks vertically (`display: flex !important; flex-direction: column !important; grid-template-columns: 1fr !important; gap: 6px !important;`).
5. **Harris AM/PM from real source (no guessing heuristic):** `scripts/calendar-refresh.mjs`, `kids-data.js` — real source `/home/box/.local/share/wardos-private/calendar-dump.json` has `"Harris — SRE specials: PE (tennis shoes)"` at `"start": { "dateTime": "2027-01-05T07:00:00-06:00", "timeZone": "America/Chicago" }` (7:00 AM CT). Added `fmtTime12()` in `scripts/calendar-refresh.mjs` for `whenTime()` so `kids-week.json` carries true `AM`/`PM` from the calendar event; dropped guessing heuristic in `kids-data.js` (never invents meridiem when absent).
6. **Chores header Friday cue:** `kids-data.js` — `.week-ahead` appended cleanly inside `.cheer-body` with `white-space: nowrap`.
7. **Back navigation:** `house-home.js`, `emerg1-back.js` — stopped `emerg1-back.js` from hijacking `.wardos-home` or painting over Home tiles; added 450ms capture-phase `wardos-nav-guard` on Home pages.
