#!/usr/bin/env python3
"""ROUND1A r1 round1a_kmutants.py <tree dir>: the K-mutants. Each mutant edits a scratch COPY of the head tree (copied once, edited in place,
restored byte for byte after the run) and must turn the named ROUND1A tests (scripts/qa/round1a.test.mjs, real files in a vm and real
pages in Chrome through scripts/qa/round1a_screen.py) RED. A control run of the unmutated copy on every test any mutant uses must be green
first. Prints one line per mutant and a summary; exit 0 only when the control is green and every mutant is RED. Writes only its mktemp
scratch (removed with rm --one-file-system after a mountinfo check)."""
import os, re, shutil, subprocess, sys, tempfile
SRC = os.path.realpath(sys.argv[1])
NODE = "/usr/local/bin/node"
T = "scripts/qa/round1a.test.mjs"
BS, KD, HFL = "house-board-strip.js", "kids-data.js", "house-face-law.js"
SKEW = ("return age < -STALE_SKEW_MS ? Infinity : age;", "return age;")
M = [
 ("K1", "IL-049 strip: a future stamp reads fresh again", [(BS,) + SKEW], "age", "IL-049 · a cache stamp"),
 ("K2", "IL-049 nest: a future stamp reads fresh again", [("house-nest.js",) + SKEW], "age", "IL-049 · a cache stamp"),
 ("K3", "IL-049 lights: a future stamp reads fresh again", [("house-lights.js",) + SKEW], "age", "IL-049 · a cache stamp"),
 ("K4", "IL-001: hub tile back to the soonest start (all-day row wins)", [("hub-compose.js", "var rank = timedToday ? 0 : 1;", "var rank = 0;")], "tile", "IL-001"),
 ("K5", "IL-016 hub: strip clocks back to 8:10a", [(BS, '    return clockTimeFromIso(iso) || "";\n',
   '    var t = clockTimeFromIso(iso) || "";\n    return t.replace(/\\s*([AP])M$/i, function (_, ap) { return ap.toLowerCase(); });\n')], "hub", "IL-016 · hub"),
 ("K6", "IL-016 hub: a later-day tile weekday back to caps", [("hub-compose.js", 'return sentenceDay(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short" }).format(new Date(view.startMs)));',
   'return new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short" }).format(new Date(view.startMs)).toUpperCase();')], "hub", "IL-016 · hub_eve"),
 ("K7", "IL-016 Dad: kid weekday clock back to caps", [("dad-seat.js", 'return d.charAt(0).toUpperCase() + d.slice(1, 3).toLowerCase() + " " + longTime(e);',
   'return d.toUpperCase() + " " + longTime(e);')], "hub", "IL-016 · dan"),
 ("K8", "IL-018: Tomorrow built with the old soft cap of 6 (rows dropped unseen)", [(BS, "var showT = tItems.slice().sort(byClock);", "var showT = capByClock(tItems, 6);")], "tmr", "IL-018"),
 ("K9", "IL-018: Tomorrow fold off (every row shown, list runs past the card)", [(BS, "tf < foldOrder.length && (anyPast() || chipCut());", "tf < 0;")], "tmr", "IL-018"),
 ("K10", "IL-020: wall clock drops AM/PM", [("wall.html", "te._ap.textContent=tp[2]", "te._ap.textContent=''")], "wall", "IL-020"),
 ("K11", "IL-024: Hayes page title back to caps", [("kid-hayes.html", "<title>Hayes</title>", "<title>HAYES</title>")], "titles", "IL-024"),
 ("K12", "IL-039: no strip-queue start carried (hours rule reads 8:30 AM)", [(KD, "iso = consumeQueueIso(queue, dayIso, m[1], m[2]) || iso;", "iso = iso;")], "kid", "IL-039"),
 ("K13", "IL-039: rows sort by the guessed clock", [(KD, "var ma = shownMin(a), mb = shownMin(b);", "var ma = consumeTimeMin(a.p.time), mb = consumeTimeMin(b.p.time);")], "kid", "IL-039"),
 ("K14", "IL-040: no day cue on a later day's first row", [(KD, 'var cue = (r.iso !== DAY_ISO && r.iso !== prevIso) ? dow : "";', 'var cue = "";')], "kid", "IL-040"),
 ("K15", "IL-040: cue repeats on every later-day row", [(KD, 'var cue = (r.iso !== DAY_ISO && r.iso !== prevIso) ? dow : "";', 'var cue = r.iso !== DAY_ISO ? dow : "";')], "kid", "IL-040"),
 ("K16", "IL-040: kid-world CSS keeps the cue hidden", [("prism-face.css", "#sec-days .consume-ahead-cue { display: inline !important; }", "#sec-days .consume-ahead-cue { display: none !important; }")], "kid", "IL-040"),
 ("K17", "IL-050: countdown drops its AM/PM", [(KD, '(p.minute || "") + (p.dayPeriod ? " " + p.dayPeriod : "");', '(p.minute || "");')], "kid", "IL-050"),
 ("K18", "IL-061: fetched-row path skips the law (cal-live rows keep 'to (')", [(HFL, '    label = possTidy(label, "summary");', '    label = label;')], "", "IL-061 · cleanFeed"),
 ("K19", "IL-061: orphan preposition rule off", [(HFL, "var ORPHAN_PREP = /\\s+\\b(?:to|for|at)\\b", "var ORPHAN_PREP = /(?!)\\s+\\b(?:to|for|at)\\b")], "", "IL-061 · the render-time law"),
 ("K20", "IL-061: location separators kept", [(HFL, 'if (key === "location" || key === "where") u = ', 'if (false) u = ')], "", "IL-061 · a location"),
]
def env(scen):
    return {"PATH": "/workspace/pwenv/bin:/usr/bin:/bin", "HOME": os.environ.get("HOME", "/home/box"), "NODE_PATH": "/workspace/wardos-ops/deps/node_modules",
            "TMPDIR": os.environ["TMPDIR"], "LANG": "C.UTF-8", "PYTHONDONTWRITEBYTECODE": "1", "HOLD1_PY": "/workspace/pwenv/bin/python", "R1A_SCEN": scen}  # TMPDIR is always set by the caller
def run(root, scen, pattern):
    r = subprocess.run([NODE, "--test", "--test-reporter=tap", "--test-name-pattern=" + pattern, os.path.join(root, T)],
                       env=env(scen), capture_output=True, text=True, timeout=1800, cwd=root)
    out = r.stdout
    n_ok = len(re.findall(r"^ok \d+ - (?!.*# SKIP)", out, re.M))
    n_bad = len(re.findall(r"^not ok \d+", out, re.M))
    n_skip = len(re.findall(r"# SKIP", out))
    first = (re.findall(r"^not ok \d+ - (.*)$", out, re.M) or [""])[0]
    return r.returncode, n_ok, n_bad, n_skip, first
def main():
    scratch = tempfile.mkdtemp(prefix="r1k.", dir=os.environ.get("R1K_SCRATCH") or os.environ["TMPDIR"])
    root = os.path.join(scratch, "t")
    try:
        shutil.copytree(SRC, root, symlinks=True)
        pats = sorted({m[4] for m in M})
        scen = ",".join(sorted({m[3] for m in M if m[3]}))
        rc, ok, bad, skip, first = run(root, scen, "(" + "|".join(re.escape(p) for p in pats) + ")")
        ctl = rc == 0 and bad == 0 and skip == 0 and ok >= len(pats)
        print("control: rc %d, %d ok, %d not ok, %d skip on %d patterns -> %s" % (rc, ok, bad, skip, len(pats), "GREEN" if ctl else "NOT GREEN"), flush=True)
        if not ctl:
            print("  ", first); return 1
        red = 0
        for kid, desc, edits, sc, pat in M:
            saved = {}
            try:
                for f, old, new in edits:
                    p = os.path.join(root, f)
                    cur = open(p, encoding="utf-8").read()
                    if cur.count(old) != 1: raise SystemExit("mutant %s: anchor not found exactly once in %s" % (kid, f))
                    saved.setdefault(p, cur)
                    open(p, "w", encoding="utf-8").write(cur.replace(old, new))
                rc, ok, bad, skip, first = run(root, sc, re.escape(pat))
                if rc != 0 and bad > 0 and skip == 0:
                    red += 1; print("%-3s RED      %s :: %s" % (kid, desc, first[:120]), flush=True)
                else:
                    print("%-3s SURVIVED %s (rc %d, %d ok, %d not ok, %d skip)" % (kid, desc, rc, ok, bad, skip), flush=True)
            finally:
                for p, s in saved.items(): open(p, "w", encoding="utf-8").write(s)
        print("K-mutants: %d/%d RED" % (red, len(M)), flush=True)
        return 0 if red == len(M) else 1
    finally:
        # harness law: nothing mounted under the scratch dir, then rm --one-file-system (never a recursive delete that can cross a mount)
        with open("/proc/self/mountinfo") as mi:
            mounted = [l for l in mi if len(l.split()) > 4 and (l.split()[4] == scratch or l.split()[4].startswith(scratch + "/"))]
        if mounted:
            print("a mount sits under %s: left in place" % scratch, flush=True)
        else:
            subprocess.run(["/usr/bin/rm", "-rf", "--one-file-system", "--", scratch], check=True)
if __name__ == "__main__":
    sys.exit(main())
