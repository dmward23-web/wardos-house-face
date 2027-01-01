#!/usr/bin/env python3
"""EMERG2 r7 planted-bug mutant: revert the phone kid-strip CSS fix in a temp copy
and verify emerg2_phone_strip.py goes RED showing overlap/clipping."""
import os, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PY = os.environ.get("HOLD1_PY", "/workspace/pwenv/bin/python")
TMP = os.environ.get("TMPDIR", "/workspace/wardos-work/EMERG2R7/t")
MARKER = "/* EMERG2 r7 · phone kid schedule strip:"

def main():
    with tempfile.TemporaryDirectory(prefix="e2r7-mut-", dir=TMP) as td:
        work = Path(td) / "repo"
        shutil.copytree(ROOT, work, ignore=shutil.ignore_patterns(".git", "__pycache__"))
        css_p = work / "emerg2-phone.css"
        css = css_p.read_text()
        idx = css.find(MARKER)
        if idx < 0:
            print("MUTANT_SETUP_FAIL: marker not found", file=sys.stderr)
            return 2
        # Revert to r6 state (remove r7 block, restore old line 141)
        reverted = css[:idx].rstrip() + '\nhtml[data-emerg2-phone="1"]:not(#emerg2-a):not(#emerg2-b):not(#emerg2-c):not(#emerg2-d) .consume-hero-name { overflow: visible !important; white-space: normal !important; }\n'
        css_p.write_text(reverted)
        p = subprocess.run([PY, str(work / "scripts/qa/emerg2_phone_strip.py"), "--root", str(work)],
                           cwd=work, capture_output=True, text=True, timeout=240)
        out = (p.stdout or "") + (p.stderr or "")
        red = (p.returncode != 0) and ("PHONE_STRIP_FAIL" in out) and ("overlaps" in out or "width" in out or "clips" in out)
        print("MUTANT_RC", p.returncode)
        for line in out.splitlines():
            if "PHONE_STRIP_" in line or "overlaps" in line or "width" in line or "clips" in line:
                print(" ", line[:220])
        if not red:
            print("EMERG2R7_STRIP_MUTANT_FAIL")
            return 1
        print("EMERG2R7_STRIP_MUTANT_RED_OK")
        return 0

if __name__ == "__main__":
    sys.exit(main())
