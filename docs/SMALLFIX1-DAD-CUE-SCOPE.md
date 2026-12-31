# Dad-seat as-of cue, scoped to a reachable hub

Ruling, 10:56 PM CT Dec 30 2026: HOLD1 wins (from Atlas ask-j7g4ds plus Wright's ruling). A hub outage fails closed with a blank screen. scripts/qa/hub-outage-hold.test.mjs and its harness stay unchanged.

The Dad-seat cue stays, but dad-seat.js shows it only when the hub is reachable and the calendar never arrived.

Reachable means PrivateFeed reports at least one calendar feed (cal-live, kids-week, cal-months) with status live, and the page is not dropped or revoked. A hub that is down, returns 5xx or 530, times out, or is missing leaves those feeds offline or held, so the cue is not shown. The page can tell those states apart through that feed status, so the cue is not suppressed for every missing calendar.

The cue is cleared if the hub later drops, and a 2 s recheck shows it if a feed answers live after the first 8 s while the calendar is still missing.
