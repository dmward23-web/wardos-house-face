#!/usr/bin/env python3
"""CALFILTER1 calfilter1_mutants.py <tree dir>: the F-mutants for IL-160 (store-prefixed errand pickups in calendar-refresh.mjs,\ncal-from-events.mjs, cal-months.py) and IL-162 (leaf removal / landscaping / yard work / lawn care / LawnStarter contractor class and\nits word-boundary guards). Each mutant edits a scratch COPY of the head tree and must turn its named test RED. A control run of the\nunmutated copy on every test any mutant uses must be green first. Exit 0 only when the control is green and every mutant is RED.\nWrites only its mktemp scratch (removed with rm --one-file-system after a mountinfo check)."""
import os, re, shutil, subprocess, sys, tempfile
SRC = os.path.realpath(sys.argv[1]) if len(sys.argv) > 1 else os.path.realpath(os.path.join(os.path.dirname(__file__), "..", ".."))
NODE = "/usr/local/bin/node"
CR = "scripts/calendar-refresh.mjs"
CE = "scripts/cal-from-events.mjs"
CM = "scripts/cal-months.py"
CF = "scripts/qa/calfilter1.test.mjs"
JN = "scripts/qa/jessynext1-hero.test.mjs"
M = [
 ("F1", "IL-160: calendar-refresh.mjs classify no longer drops store-prefixed errand pickups",
  [(CR, "  if (storePrefixedErrandPickup(summary)) return null;", "  /* mutant */")], CF, "IL-160 table"),
 ("F2", "IL-160: cal-from-events.mjs danErrandPickup no longer drops store-prefixed errand pickups",
  [(CE, "  if (storePrefixedErrandPickup(t)) return true;", "  /* mutant */")], CF, "IL-160 feeds"),
 ("F3", "IL-160: cal-months.py errand_pickup no longer drops store-prefixed errand pickups",
  [(CM, "    if store_prefixed_errand_pickup(summ): return True\n", "    pass\n")], CF, "IL-160 cal-months"),
 ("F4", "IL-160: JS kid / kid-activity guard (STORE_KID_KEEP) off",
  [(CR, "  if (kidPickupWords(t)) return false;\n", "  /* mutant */\n")], CF, "IL-160 negative controls"),
 ("F5", "IL-160: JS errand-word requirement (STORE_ERRAND_WORD) off",
  [(CR, "  return STORE_ERRAND_WORD.test(t) || STORE_NAME.test(t);\n}", "  return true;\n}")], CF, "IL-160 negative controls"),
 ("F6", "IL-160: JS 'word before pickup' requirement off",
  [(CR, '  if (!m || !/[A-Za-z0-9]/.test(t.slice(0, m.index))) return false;\n', "  if (!m) return false;\n")], CF, "IL-160 negative controls"),
 ("F7", "IL-160: JS shared kid-ride rule check off",
  [(CR, '  if (kidRideTarget("Pick up " + t)) return false;\n', "  /* mutant */\n")], CF, "IL-160 negative controls"),
 ("F8", "IL-160: PY kid / kid-activity guard (_STORE_KID) off",
  [(CM, "    if kid_pickup_words(t): return False\n", "    pass\n")], CF, "IL-160 cal-months"),
 ("F9", "IL-160: PY errand-word requirement (_STORE_ERRAND) off",
  [(CM, "    return bool(_STORE_ERRAND.search(t) or _STORE_NAME.search(t))\n", "    return True\n")], CF, "IL-160 cal-months"),
 ("F10", "IL-160: PY 'word before pickup' requirement off",
  [(CM, '    if not m or not re.search(r"[A-Za-z0-9]", t[:m.start()]): return False\n', "    if not m: return False\n")], CF, "IL-160 cal-months"),
 ("F11", "IL-160: PY shared kid-ride rule check off",
  [(CM, '    if kid_ride_target("Pick up " + t): return False\n', "    pass\n")], CF, "IL-160 cal-months"),
 ("F12", "IL-162: leaf removal branch removed",
  [(CE, r"|\bleaf[\s-]*removal\b", r"")], JN, "7 "),
 ("F13", "IL-162: landscaping branch removed",
  [(CE, r"|\blandscap(?:e|es|ed|ing|ers?)\b", r"")], JN, "7 "),
 ("F14", "IL-162: yard work branch removed",
  [(CE, r"|\byard[\s-]*work\b", r"")], JN, "7 "),
 ("F15", "IL-162: LawnStarter branch removed",
  [(CE, r"|\blawnstarter\b", r"")], JN, "7 "),
 ("F16", "IL-162: LawnStarter trailing word boundary removed (LawnStartery... would match)",
  [(CE, r"|\blawnstarter\b", r"|\blawnstarter")], JN, "8 "),
 ("F17", "IL-162: landscaping trailing word boundary removed (Landscapesque... )",
  [(CE, r"|\blandscap(?:e|es|ed|ing|ers?)\b", r"|\blandscap(?:e|es|ed|ing|ers?)")], JN, "8 "),
 ("F18", "IL-162: leaf-removal row allowed to lead Next Up (class check off entirely)",
  [(CE, "  return CONTRACTOR_TRADE.test(title);\n", "  return false;\n")], JN, "9 "),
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
    scratch = tempfile.mkdtemp(prefix="cf1m.", dir=os.environ.get("CF1M_SCRATCH") or os.environ["TMPDIR"])
    root = os.path.join(scratch, "t")
    try:
        shutil.copytree(SRC, root, symlinks=True, ignore=shutil.ignore_patterns(".git"))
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
                        print("%-3s ANCHOR-MISS %s in %s (count %d)" % (kid, desc, f, cur.count(old)), flush=True)
                        raise LookupError(kid)
                    saved.setdefault(p, cur)
                    open(p, "w", encoding="utf-8").write(cur.replace(old, new))
                rc, ok, bad, skip, first = run(root, su, re.escape(pat))
                if rc != 0 and bad > 0 and skip == 0:
                    red += 1; print("%-3s RED      %s :: %s" % (kid, desc, first[:120]), flush=True)
                else:
                    print("%-3s SURVIVED %s (rc %d, %d ok, %d not ok, %d skip)" % (kid, desc, rc, ok, bad, skip), flush=True)
            except LookupError:
                pass
            finally:
                for p, s in saved.items():
                    open(p, "w", encoding="utf-8").write(s)
        print("CALFILTER1 mutants: %d/%d RED" % (red, len(M)), flush=True)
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
