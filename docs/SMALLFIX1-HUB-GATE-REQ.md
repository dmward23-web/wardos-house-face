## Hub side (separate folder, not in the git tree)

- Source: copy of /workspace/wardos-pulserepoint/r2, the HOOKFIX1 r1 build that Alfred passed with conditions on Dec 30 2026 at 10:12 AM CT.
- HOOKFIX1 r1 GATE-REQ line 16 said the other helper files are byte-identical to r1. That was wrong: judge.py changed as well as routine-cell.ts.
- Compared with r1, r2 changes routine-cell.ts and judge.py. acer-pulse.sh, cell-box.py, hub-status.sh and wall-probe.js are byte-identical to r1.
- SMALLFIX1 changes only routine-cell.ts on top of r2: a buffered partial line is flushed in a finally block, so a shell call that throws cannot lose it. judge.py and the other four helpers are byte-identical to r2.
- Partial-line test: partial-line.test.ts runs the cell with a stubbed shell whose record step returns a line with no newline and whose hub-status step throws. The fixed cell prints the partial line. The mutant without the finally block, and r2, lose it.
- IL-196: INSTALL.txt rolls back by restoring STEP 0a and STEP 0c from /workspace/wardos-pulserepoint/backup/STEP0a-0c-saved-20261224-0630.txt (sha256 d708bdb9...), not by pointing the routine back to r1.
- No UI surface, so no renders apply to this folder.
