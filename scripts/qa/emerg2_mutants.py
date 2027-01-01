#!/usr/bin/env python3
"""EMERG2 mutant harness. Each mutant is applied to an isolated copy under the work folder, never the repo.
Clean control must PASS the static suite; every mutant must FAIL (RED).
Usage: emerg2_mutants.py"""
import os, shutil, subprocess, sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
WORK = Path("/workspace/wardos-work/EMERG2/mutants")

MUTANTS = [
    ("M1-phone-width-gate-removed", "wardos-stage.js", "w <= 500 && h > w", "h > w"),
    ("M2-wall-media-not-restored", "wardos-stage.js", "wallMediaRestore();\n    if (!document.getElementById(\"emerg2-phone-css\"))", "if (!document.getElementById(\"emerg2-phone-css\"))"),
    ("M3-pins-not-lifted", "wardos-stage.js", "ensureHome(node);\n    liftPins();", "ensureHome(node);"),
    ("M4-home-stays-wall-size", "wardos-stage.js", "phoneHome(true);", "phoneHome(false);"),
    ("M5-css-not-scoped", "emerg2-phone.css", "html[data-emerg2-phone=\"1\"]:not(#emerg2-a):not(#emerg2-b):not(#emerg2-c):not(#emerg2-d) body {", "body {"),
    ("M6-jars-hidden", "emerg2-phone.css", ".kw-jar-host { position: relative !important; inset: auto !important; display: block !important;", ".kw-jar-host { position: relative !important; inset: auto !important; display: none !important;"),
    ("M7-wall-phone-floor-removed", "wall.html", "body.phone #date{font-size:16px !important}", "body.phone #date{font-size:11px !important}"),
    ("M8-stage-scale-none-breaks-kid-staged", "wardos-stage.js", "node.style.transform = \"scale(1)\";", "node.style.transform = \"none\";"),
    ("M9-hub-shortcuts-two-across", "emerg2-phone.css", "nav.hub-launch {\n  display: grid !important; grid-template-columns: minmax(0, 1fr) !important;", "nav.hub-launch {\n  display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important;"),
    ("M10-phone-liftType-skipped", "wardos-stage.js", "    liftType();\n    [300, 800, 1600, 3000].forEach(function (t) { setTimeout(function () { if (phoneMode()) liftPins(); if (phoneMode()) liftType(); }, t); });", "    [300, 800, 1600, 3000].forEach(function (t) { setTimeout(function () { if (phoneMode()) liftPins(); }, t); });"),
    ("M11-phone-schedule-list-shrinks", "emerg2-phone.css", "flex: none !important; height: auto !important; max-height: none !important; min-height: min-content !important; overflow: visible !important;", "flex: 1 1 auto !important; height: auto !important; max-height: none !important; min-height: 0 !important; overflow: visible !important;"),
]

def run_static(root):
    r = subprocess.run(["node", "scripts/qa/emerg2_static.test.mjs"], cwd=root, capture_output=True, text=True)
    return r.returncode, (r.stdout + r.stderr)

def copy_repo(dst):
    if dst.exists():
        shutil.rmtree(dst)
    subprocess.run(["git", "-c", "core.hooksPath=/dev/null", "clone", "-q", "--no-hardlinks", str(REPO), str(dst)], check=True)
    # include uncommitted working tree files
    for rel in ["wardos-stage.js", "wardos-deck.js", "prism-face.js", "wall.html", "emerg2-phone.css", "emerg2-phone.js", "scripts/qa/emerg2_static.test.mjs"]:
        src = REPO / rel
        if src.exists():
            (dst / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst / rel)

def main():
    WORK.mkdir(parents=True, exist_ok=True)
    control = WORK / "control"
    copy_repo(control)
    rc, out = run_static(control)
    print(("CONTROL_GREEN " if rc == 0 else "CONTROL_RED ") + out.strip().splitlines()[-1])
    bad = 0 if rc == 0 else 1
    for mid, rel, old, new in MUTANTS:
        d = WORK / mid
        copy_repo(d)
        p = d / rel
        s = p.read_text()
        if old not in s:
            print("MUTANT_NOT_APPLIED " + mid)
            bad += 1
            continue
        p.write_text(s.replace(old, new, 1))
        rc, out = run_static(d)
        red = rc != 0
        if not red:
            bad += 1
        fails = [ln for ln in out.splitlines() if ln.startswith("FAIL")]
        print(("RED   " if red else "GREEN ") + mid + " :: " + "; ".join(fails)[:220])
    print("EMERG2_MUTANTS_" + ("FAIL " if bad else "PASS ") + str(len(MUTANTS)))
    return 1 if bad else 0

if __name__ == "__main__":
    sys.exit(main())

