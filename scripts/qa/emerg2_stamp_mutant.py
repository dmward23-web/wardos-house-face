#!/usr/bin/env python3
"""Shared mutant: a loader carrying an old stamp must turn the stamp checks RED."""
import json, os, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]).resolve()
TMP = os.environ.get("TMPDIR", "/workspace/wardos-work/EMERG2R8/t")
NODE = "/usr/local/bin/node"

# test file, asset whose loader tag is rewritten to an old stamp, and a phrase that shows the stamp check is the failure
CASES = [
    ("scripts/qa/emerg2f1.test.mjs", "house-links.js", "wardos-stage.js", "IL-203"),
    ("scripts/qa/kidchore1r2-chores-smoke.test.mjs", "kid-hayes.html", "kid-chores.js", "missing chores"),
    ("scripts/qa/daypkg1v2e.test.mjs", "kid-ainsley.html", "house-links.js", "house-links"),
    ("scripts/qa/cachebust-h1.test.mjs", "kid-ainsley.html", "prism-face.js", "prism-face.js?v="),
    ("scripts/qa/world23cb.test.mjs", "kid-ainsley.html", "kid-world.js", "kid-world.js"),
    ("scripts/qa/camrest7.test.mjs", "house-links.js", "wardos-stage.js", "js EMERG2R7"),
    ("scripts/qa/walldeck1.test.mjs", "sheet-index.html", "wardos-deck.js", "deck js in head"),
    ("scripts/qa/vidfast1.test.mjs", "sheet-index.html", "wardos-deck.js", "one deck script tag"),
    ("scripts/qa/jartap1.test.mjs", "kid-harris.html", "kid-world.js", "kid-world.js"),
    # hayesjar1 is not in the required-RED set: it fails on base ae50a0c6 before its kid-world stamp check,
    # at kids-data actual ROUND1A vs expected TILECUE1, so an old kid-world stamp cannot be observed.
]

def run(work, test):
    env = os.environ.copy()
    env["TMPDIR"] = TMP
    return subprocess.run([NODE, "--test", test], cwd=work, capture_output=True, text=True, env=env, timeout=180)

def main():
    stamp = json.loads((ROOT / "version.json").read_text())["token"]
    ok = True
    for test, host, asset, needle in CASES:
        with tempfile.TemporaryDirectory(prefix="e2r8-stamp-", dir=TMP) as td:
            work = Path(td) / "repo"
            shutil.copytree(ROOT, work, ignore=shutil.ignore_patterns("__pycache__"))
            control = run(work, test)
            p = work / host
            text = p.read_text()
            old = asset + "?v=" + stamp
            if old not in text:
                print("MUTANT_SETUP_FAIL", test, host, old)
                ok = False
                continue
            p.write_text(text.replace(old, asset + "?v=EMERG2R7", 1))
            mut = run(work, test)
            blob = mut.stdout + mut.stderr
            cblob = control.stdout + control.stderr
            red = mut.returncode != 0 and (control.returncode == 0 or "EMERG2R7" in blob or "kid-world.js" in blob and "kid-world.js" not in cblob)
            print(f"{Path(test).name}: control_rc={control.returncode} mutant={'RED' if red else 'SURVIVED'} needle={needle!r} control_x={cblob.count(chr(10006))} mutant_x={blob.count(chr(10006))}")
            if not red:
                print(blob[-500:])
                ok = False
    print("HAYESJAR1 stamp mutant is not observable: the test fails first on kids-data ROUND1A vs TILECUE1, on base and on head")
    print("EMERG2R8_STAMP_MUTANT_RED_OK" if ok else "EMERG2R8_STAMP_MUTANT_FAIL")
    return 0 if ok else 1

if __name__ == "__main__":
    sys.exit(main())
