#!/usr/bin/env python3
"""TUTORFIX1 planted bugs: each mutant of the two changed files must turn scripts/qa/tutorfix1.test.mjs red; the control stays green.
Usage: tutorfix1_mutants.py <repo root> <empty work dir>"""
import os, shutil, subprocess, sys
root, work = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
M = [
    ("M1 feed drops tutoring", "scripts/cal-months.py", "const TUTOR = titles.every((t) => TUTOR_RE.test(t));", "const TUTOR = false;"),
    ("M2 feed admits a non-tutoring Dad row", "scripts/cal-months.py", "const TUTOR = titles.every((t) => TUTOR_RE.test(t));", "const TUTOR = true;"),
    ("M3 Month page drops tutoring", "month.html", 'if (extra && extra.c === "ain" && tutorRow(s)', 'if (false && tutorRow(s)'),
    ("M4 Month page paints any row", "month.html", 'if (extra && extra.c === "ain" && tutorRow(s)', 'if (extra'),
]
def run(d):
    return subprocess.run(["node", "--test", "scripts/qa/tutorfix1.test.mjs"], cwd=d, capture_output=True, text=True, timeout=600).returncode
def tree(name):
    d = os.path.join(work, name)
    shutil.copytree(root, d, ignore=shutil.ignore_patterns(".git", "art", "assets", "plates", "node_modules"))
    return d
bad = 0
ctl = run(tree("control"))
print("control", "green" if ctl == 0 else "RED")
bad += ctl != 0
red = 0
for name, f, a, b in M:
    d = tree(name.split()[0])
    p = os.path.join(d, f)
    s = open(p, encoding="utf-8").read()
    if s.count(a) != 1:
        print(name, "ANCHOR MISSING"); bad += 1; continue
    open(p, "w", encoding="utf-8").write(s.replace(a, b))
    r = run(d) != 0
    red += r
    print(name, "RED" if r else "SURVIVED")
    bad += not r
print("tutorfix1 mutants: %d/%d RED" % (red, len(M)))
sys.exit(1 if bad else 0)
