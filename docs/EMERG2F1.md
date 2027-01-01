# EMERG2F1

Follow-up to EMERG2 r6 (a6480938ec36a5b5f1ae987c059d8e78502651c4), addressing Alfred's four non-blocking defects. Do not freeze until r6 is live on main.

## Changes

1. IL-198: hotfix1_r7.py exits nonzero when any strip case shows fewer than 3 rows. hotfix1-r7.test.mjs fails independently and prints the complete IL198_STRIP_DUMP.
2. Shards: shard 8 now runs emerg2_static and the EMERG2F1 regression checks. Shards 10 and 11 render janroll1 parts 1–2 and 3–4. Shard 12 merges all four parts and runs all 19 janroll1 tests. Missing parts or parts from another package fail the shard. Run shards 10, 11 and 12 in that order. test.sh reports FROZEN_TEST_RC on every exit and on catchable termination signals.
3. IL-203: kid-chores.js and house-fresh.js use EMERG2F1. Two other dynamic loaders of the changed wardos-stage.js were stale or untagged: house-links.js used HOTFIX1, and kid-world.js used no cache tag. Both loaders now request EMERG2F1, and pages request those two loaders with EMERG2F1. Release stamp: EMERG2F1.
4. housefresh_stamp_mutant.py uses TMPDIR and rejects directories outside /workspace or inside disallowed folder names.

Mutants: run with TMPDIR set to a directory under /workspace:

    python3 scripts/qa/emerg2f1_mutants.py

## At freeze

Copy scripts/qa/emerg2f1/test.sh to the new package's test.sh. It is a draft derived from the r6 package: reset its BASE, BASETREE and HEADTREE to the installed r6 base and the new head, and update package names, payload checks and release checks before freezing. The freeze runner must run shards 1 through 12.
