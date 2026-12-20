#!/usr/bin/env python3
"""ROUND1B-1 r1 round1b1_kmutants.py <tree dir>: the B-mutants (B1-B12). Each mutant edits a scratch COPY of the head tree (copied once,
edited in place, restored byte for byte after the run) and must turn its named test suite RED. A control run of the unmutated copy on
every test any mutant uses must be green first. Prints one line per mutant and a summary; exit 0 only when the control is green and
every mutant is RED. Writes only its mktemp scratch (removed with rm --one-file-system after a mountinfo check)."""
import os, re, shutil, subprocess, sys, tempfile
SRC = os.path.realpath(sys.argv[1])
NODE = "/usr/local/bin/node"
CR = "scripts/calendar-refresh.mjs"
CM = "scripts/cal-months.py"
HFL = "house-face-law.js"
WT = "scripts/qa/walltravel1.test.mjs"
R1B = "scripts/qa/round1b.test.mjs"
LF1 = "scripts/qa/livefix1.test.mjs"
ANL = "scripts/qa/allday-nextleave.test.mjs"
M = [
 ("B1", "IL-148: order/gift/present/donation veto off in kidRideTarget",
  [(CR, "  if (RIDE_VETO.test(s)) return false;\n", "  /* mutant */\n")], WT, "IL-148 / IL-149 table"),
 ("B2", "IL-148: place words match without at/from/to",
  [(CR, 'return places.some((w) => new RegExp("\\\\b(?:at|from|to)\\\\s+(?:the\\\\s+)?" + esc(w) + "\\\\b", "i").test(t));',
        'return places.some((w) => new RegExp("\\\\b" + esc(w) + "\\\\b", "i").test(t));')], WT, "IL-148 / IL-149 table"),
 ("B3", "IL-148: 'the <kid>' business name strip off",
  [(CR, '.replace(/\\bthe\\s+(?:ainsley|hayes|harris)\\b/gi, " ");', ";")], WT, "IL-148 / IL-149 table"),
 ("B4", "IL-149: nicknames/group words (kiddos) dropped from kidRideTarget",
  [(CR, 'const KID_GROUP_WORDS = ["kiddos", "kids", "the boys", "boys"];',
        'const KID_GROUP_WORDS = ["kids", "the boys", "boys"];')], WT, "IL-148 / IL-149 table"),
 ("B5", "IL-149: standalone capital initials (A, H, A + H) dropped from kidRideTarget",
  [(CR, "  if (KID_INITIAL_RE.test(t)) return true;\n", "  /* mutant */\n")], WT, "IL-148 / IL-149 table"),
 ("B6", "IL-150: cal-months.py errand veto off",
  [(CM, "    if errand_pickup(summ): continue", "    pass")], WT, "IL-150 cal-months"),
 ("B7", "IL-152: SPECIALSLAW1 queue filter off in calendar-refresh.mjs",
  [(CR, ".filter((it) => mayLead(it.raw)) // SPECIALSLAW1", ".filter(() => true) // mutant")], ANL, "generator nextLeave skips specials"),
 ("B8", "IL-152: APPT1 neutral label dropped at ingest",
  [("scripts/private-dir.mjs", 'export const APPT_TITLE = "Ainsley · appt";', 'export const APPT_TITLE = "Ainsley · therapy";')], LF1, "builders drop therapy rows"),
 ("B9", "IL-154: possTidy folds newlines via \\s{2,}",
  [(HFL, '.replace(/[^\\S\\n]{2,}/g, " ")', '.replace(/\\s{2,}/g, " ")')], R1B, "IL-154 possTidy keeps newlines"),
 ("B10", "IL-154 (c): end-of-string to/for/at trim runs on unscrubbed strings",
  [(HFL, 'if (scrubbed !== false || !eosOwn) u = u.replace(EOS_PREP, "");', 'u = u.replace(EOS_PREP, "");')], R1B, "IL-154 (c) an unscrubbed title"),
 ("B11", "IL-154 (c): IL-061 orphan prep before ( disabled",
  [(HFL, 'var ORPHAN_PREP = /[^\\S\\n]+\\b(?:to|for|at)\\b', 'var ORPHAN_PREP = /(?!)[^\\S\\n]+\\b(?:to|for|at)\\b')], R1B, "IL-154 possTidy keeps newlines"),
 ("B12", "IL-154 (c): cleanFeed walk stops passing scrubbed flag to possTidy",
  [(HFL, 'possTidy(faceText(v), key, faceText(v) !== v);', 'possTidy(faceText(v), key);')], R1B, "IL-154 (c) an unscrubbed title"),
]
def env():
    return {"PATH": "/workspace/pwenv/bin:/usr/bin:/bin", "HOME": os.environ.get("HOME", "/home/box"), "NODE_PATH": "/workspace/wardos-ops/deps/node_modules",
            "TMPDIR": os.environ["TMPDIR"], "LANG": "C.UTF-8", "PYTHONDONTWRITEBYTECODE": "1", "HOLD1_PY": "/workspace/pwenv/bin/python"}
def run(root, suite, pattern):
    r = subprocess.run([NODE, "--test", "--test-reporter=tap", "--test-name-pattern=" + pattern, os.path.join(root, suite)],
                       env=env(), capture_output=True, text=True, timeout=600, cwd=root)
    out = r.stdout
    n_ok = len(re.findall(r"^ok \d+ - (?!.*# SKIP)", out, re.M))
    n_bad = len(re.findall(r"^not ok \d+", out, re.M))
    n_skip = len(re.findall(r"# SKIP", out))
    first = (re.findall(r"^not ok \d+ - (.*)$", out, re.M) or [""])[0]
    return r.returncode, n_ok, n_bad, n_skip, first
def main():
    scratch = tempfile.mkdtemp(prefix="r1b1k.", dir=os.environ.get("R1B1K_SCRATCH") or os.environ["TMPDIR"])
    root = os.path.join(scratch, "t")
    try:
        shutil.copytree(SRC, root, symlinks=True)
        by_suite = {}
        for _, _, _, su, pat in M:
            by_suite.setdefault(su, set()).add(pat)
        tot_ok = tot_bad = tot_skip = 0
        ctl = True
        for su, pats in sorted(by_suite.items()):
            rc, ok, bad, skip, first = run(root, su, "(" + "|".join(re.escape(p) for p in sorted(pats)) + ")")
            tot_ok += ok; tot_bad += bad; tot_skip += skip
            if not (rc == 0 and bad == 0 and skip == 0 and ok >= len(pats)):
                ctl = False
                print("control FAIL %s: rc %d, %d ok, %d not ok, %d skip :: %s" % (su, rc, ok, bad, skip, first[:120]), flush=True)
        print("control: %d ok, %d not ok, %d skip across %d suites -> %s" % (tot_ok, tot_bad, tot_skip, len(by_suite), "GREEN" if ctl else "NOT GREEN"), flush=True)
        if not ctl:
            return 1
        red = 0
        for kid, desc, edits, su, pat in M:
            saved = {}
            try:
                for f, old, new in edits:
                    p = os.path.join(root, f)
                    cur = open(p, encoding="utf-8").read()
                    if cur.count(old) != 1:
                        raise SystemExit("mutant %s: anchor not found exactly once in %s" % (kid, f))
                    saved.setdefault(p, cur)
                    open(p, "w", encoding="utf-8").write(cur.replace(old, new))
                rc, ok, bad, skip, first = run(root, su, re.escape(pat))
                if rc != 0 and bad > 0 and skip == 0:
                    red += 1; print("%-3s RED      %s :: %s" % (kid, desc, first[:120]), flush=True)
                else:
                    print("%-3s SURVIVED %s (rc %d, %d ok, %d not ok, %d skip)" % (kid, desc, rc, ok, bad, skip), flush=True)
            finally:
                for p, s in saved.items():
                    open(p, "w", encoding="utf-8").write(s)
        print("K-mutants: %d/%d RED" % (red, len(M)), flush=True)
        return 0 if red == len(M) else 1
    finally:
        with open("/proc/self/mountinfo") as mi:
            mounted = [l for l in mi if len(l.split()) > 4 and (l.split()[4] == scratch or l.split()[4].startswith(scratch + "/"))]
        if mounted:
            print("a mount sits under %s: left in place" % scratch, flush=True)
        else:
            subprocess.run(["/usr/bin/rm", "-rf", "--one-file-system", "--", scratch], check=True)
if __name__ == "__main__":
    sys.exit(main())
