# EMERG2F1 known load items

These are logged only. EMERG2F1 does not change either test or its product code.

## IL-201 — RMSTILL1 under load

- Test: scripts/qa/framebudget1.test.mjs:186, "RMSTILL1 a delayed plate stays blank unless the load event redraws it".
- Error: AssertionError [ERR_ASSERTION]: delayed plate stretch 2 poster ink 0 at 727 ms.
- EMERG2 r6 comparison with 8 CPU workers: head 0/5 passed, base 9d9a7b79 0/5 passed. Deterministic under that load on live main too.
- Passed in the frozen unloaded shard 3.

## IL-202 — cinema-xmas reduced-motion timeout

- Test: scripts/qa/cinema-xmas.test.mjs, "browser: reduced motion paints no arrive iris on month, home, or lights".
- Error: Error: wait Page.loadEventFired, at cinema-xmas.test.mjs:537:43.
- EMERG2 r6 comparison with 8 CPU workers: head 5/15 failed, base 9d9a7b79 5/15 failed. No comparison failure reported an iris being painted.
- Pre-existing load timeout.

Evidence: /workspace/wardos-work/EMERG2/runs/r6-stamp-chain/LOADFAIL-VERDICT.md.
