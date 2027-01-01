# IL-198 residual strip blank

Status: diagnosed (10/10 PASS under load; diagnostic guard kept).

## Summary

Alfred observed 1 blank `strip_eve` case in 10 loaded runs of `scripts/qa/hotfix1-r7.test.mjs` on EMERG2 r6 (15/16 passing overall). Because `hotfix1_r7.py` exited 0 even when fewer than 3 rows rendered, the `IL198_STRIP_DUMP` was swallowed.

## Fix in EMERG2 r7

- `scripts/qa/hotfix1_r7.py` now exits nonzero (`strip_failures()`) and flushes `IL198_STRIP_DUMP` whenever `strip`, `strip_eve`, or `strip_resize` shows fewer than 3 rows.
- `scripts/qa/hotfix1-r7.test.mjs` independently fails and prints the complete `IL198_STRIP_DUMP` if fewer than 3 rows show.

## 10x loaded run (Dec 31 2026, 6:35–6:44 PM CT, lane B, 4 CPU workers)

- Runner: `/workspace/wardos-work/EMERG2F1/runs/il198-load10.py`
- Logs: `/workspace/wardos-work/EMERG2F1/runs/il198-load10/run-01.log` .. `run-10.log`
- Result: **10/10 PASS** (50–54 s each, 0 failures, 0 skipped, 0 `IL198_STRIP_DUMP` lines).
- Conclusion: no reproducible product-code defect triggered across 10 loaded runs. The loud-fail + dump guard remains in place so any future load flake surfaces its full DOM/timing dump immediately.
