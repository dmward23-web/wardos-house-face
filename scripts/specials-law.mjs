/* SPECIALSLAW1 2026-10-28 · ONE law for school specials (Atlas ruling 8:33 CT: "one shared constant or helper in place
   for 'specials are a day chip, never Next Up or hero'"). Imported by BOTH feeds: calendar-refresh.mjs (kids-week:
   boardStrip head / queue / nextLeave / hottest / school chips) and cal-from-events.mjs (cal-live: nextLeave hero /
   boardStrip / upcomingLeaves). A specials marker is never a head, hero, Next Up, nextLeave, queue item or hottest card,
   on any day. Today's is a pinned DAY CHIP from 00:00 to 8:39 CT (gone at 8:40 drop-off); a later day's may show only as
   that day's all-day chip. Its timed row still leaves the today lists at end + 5 min like any finished event.
   School code from private-names.tsv role "school" (school-names.js); none known = matches nothing. No '$' here.
   SPECIALSLAW1 r2 (Alfred 9:25 CT): the title matcher has ONE source, house-face-law.js isSpecialText (loaded by the glass as a
   classic script, required here exactly as both feeds already require it); this module passes the school code. */
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const SchoolNames = req("../school-names.js");
req("../house-face-law.js");   /* sets globalThis.HouseFaceLaw (same load as calendar-refresh.mjs / cal-from-events.mjs) */
const FaceLaw = globalThis.HouseFaceLaw;

export const SPECIALS_PIN_UNTIL_MIN = 8 * 60 + 40;   /* CT minute-of-day the today chip clears (8:40 drop-off) */
export const SPECIALS_PIN_UNTIL = "8:40";            /* cal-live upcomingLeaves[].pinnedUntil */
export const SPECIALS_END_GRACE_MS = 5 * 60 * 1000;  /* finished timed row leaves the today lists at end + 5 */

/** true for a school specials marker title ("<school> specials: Art"); "No Specials" days are not markers */
export function isSpecialTitle(text) {
  return FaceLaw.isSpecialText(String(text || ""), SchoolNames.alt());
}
/** true while today's chip is pinned (ctMin = Chicago minute of day) */
export function specialsChipPinned(ctMin) {
  return ctMin < SPECIALS_PIN_UNTIL_MIN;
}
/** the only roles a special may take: "chip-today" (today, before 8:40) · "chip-day" (a later day's all-day chip) · "gone" */
export function specialRole(dayIso, todayIso, ctMin) {
  if (dayIso === todayIso) return specialsChipPinned(ctMin) ? "chip-today" : "gone";
  return dayIso > todayIso ? "chip-day" : "gone";
}
/** filter for every head / hero / Next Up / nextLeave / queue / hottest picker: false = this text may never lead */
export function mayLead(text) {
  return !isSpecialTitle(text);
}
