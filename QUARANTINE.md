# QUARANTINE

Known reds, each with its reason and exit condition, so that any other red means broken. Nothing here is skipped or weakened: the
tests still run and still fail until the exit condition is met.

| Suite / assertion | Since | Fixture and current value | Reason | Exit condition | Ledger |
|---|---|---|---|---|---|
| `scripts/qa/dadfit1080.test.mjs` tests 2 and 3, DADTYPE24 ("Dad text under 24 px") | HOTFIX1 r7 (Dec 9 2026) | real Dec 4 fixture, day and night: 20 week-card labels at 22 px (none under 22 px); cut 0, clipped 0, off-canvas 0, 7/7 cards whole | HOTFIX1 (c) fits the leave-by footer inside 1080, so the Dad seat is 98 px shorter and the week steps to 22 px. Allowed under the HOTFIX1 16 px Dad waiver (Atlas, Dec 8 5:49 PM). Atlas ruling Dec 9 9:30 AM, option A | green again when the header band above the Dad seat is reclaimed (its own small package after HOTFIX1) | IL-036 |
| `scripts/qa/tilecue1.test.mjs` tests 1 and 2 ("an All day part is drawn") | found Dec 9 2026 on HOTFIX1 r7 | same 2/4 on base b8a3f00b, r6 3ee914ff and r7 | base red, not caused by HOTFIX1; cause not yet found | cause found and fixed in its own package | IL-037 |
