#!/usr/bin/env python3
"""
KIDCASH1a (slice 1a-1) mutant harness.
Runs every mutant in an isolated copy under $TMPDIR (never touches live repo or /tmp).
Clean control must PASS; every mutant C01..C36 must FAIL (RED).
"""
import os, re, sys, shutil, subprocess, tempfile, time

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TMP_BASE = os.environ.get("TMPDIR") or "/workspace/wright-scratch2/round1b2-r1-build/tmp"
os.makedirs(TMP_BASE, exist_ok=True)

# the kid pages' current cache tag, read from the tree (it moves with every release)
STAMP = re.search(r"kid-bank\.js\?v=([A-Za-z0-9._-]+)", open(os.path.join(REPO, "kid-hayes.html"), encoding="utf-8").read()).group(1)

def copy_repo(dst):
    def ignore(d, names):
        return [n for n in names if n in (".git", "node_modules", "__pycache__")]
    shutil.copytree(REPO, dst, ignore=ignore)

def patch_once(root, rel, old, new):
    p = os.path.join(root, rel)
    with open(p, "r", encoding="utf-8") as f:
        src = f.read()
    if old not in src:
        raise RuntimeError(f"Pattern not found in {rel}: {old!r}")
    src2 = src.replace(old, new, 1)
    with open(p, "w", encoding="utf-8") as f:
        f.write(src2)

def run_suite(root, browser=False):
    env = dict(os.environ)
    env["TMPDIR"] = TMP_BASE
    env["NODE_PATH"] = "/workspace/wardos-ops/deps/node_modules:/workspace/node_modules"
    if browser:
        env.pop("QA_NO_BROWSER", None)
    else:
        env["QA_NO_BROWSER"] = "1"
    r = subprocess.run(
        ["node", "--test", "scripts/qa/kidcash1a.test.mjs"],
        cwd=root, env=env, capture_output=True, text=True, timeout=120
    )
    return r.returncode, r.stdout, r.stderr

MUTANTS = [
    ("C01", "A1/A2 computeInterest half-up rounding", "kid-bank.js",
     "return Math.floor((Math.floor(baseCents) * Math.floor(rateBp) + 5000) / 10000);",
     "return Math.floor((Math.floor(baseCents) * Math.floor(rateBp)) / 10000);", False),
    ("C02", "A1/A3 computeInterest <=0 guard", "kid-bank.js",
     'if (typeof baseCents !== "number" || !isFinite(baseCents) || baseCents <= 0) return 0;',
     'if (typeof baseCents !== "number" || !isFinite(baseCents)) return 0;', False),
    ("C03", "A6/A8 computeNextKcpay first-payday-of-month gate", "kid-bank.js",
     "var intCents = alreadyCredited ? 0 : computeInterest(baseCents, rateBp);",
     "var intCents = computeInterest(baseCents, rateBp);", False),
    ("C04", "A9 OPEN_WEEK floor", "kid-chore-law.js",
     'var OPEN_WEEK = "2026-12-18";',
     'var OPEN_WEEK = "2026-12-11";', False),
    ("C05", "A10/A10b BANK_RATE_TABLE bp", "kid-chore-law.js",
     'var BANK_RATE_TABLE = Object.freeze([Object.freeze({ from: "2026-12-11", bp: 500 })]);',
     'var BANK_RATE_TABLE = Object.freeze([Object.freeze({ from: "2026-12-11", bp: 400 })]);', False),
    ("C06", "A10 rateForDate effective-date lookup", "kid-bank.js",
     "if (row.from <= dateIso && row.from >= bestFrom) {",
     "if (row.from >= dateIso && row.from >= bestFrom) {", False),
    ("C07", "A13/A23 reduceBalance saveCents accumulation", "kid-bank.js",
     "bal += e.saveCents;",
     "bal += 0;", False),
    ("C08", "A19 reduceBalance interest accumulation", "kid-bank.js",
     "if (e.intCents > 0) {",
     "if (false && e.intCents > 0) {", False),
    ("C09", "A28 reduceBalance past-kcpay immutability", "kid-bank.js",
     "bal += e.intCents;",
     "bal += computeInterest(bal, rateForDate(e.dateCompact.slice(0,4)+'-'+e.dateCompact.slice(4,6)+'-'+e.dateCompact.slice(6,8), opts && opts.rateTable));", False),
    ("C10", "A4 reduceBalance per-kid isolation", "kid-bank.js",
     'var prefix = "house-checkoffs:" + kid + ":week:";',
     'var prefix = "house-checkoffs:";', False),
    ("C11", "A34/A65 buildKcpayId 13-hex mask validation", "kid-bank.js",
     'var id = "kcpay-" + d8 + "-" + saveCents + "-" + intCents + "-" + winner.maskHex + "-" + winner.fp + "-" + winner.earned + "-" + winner.possible;',
     'var id = "kcpay-" + d8 + "-" + saveCents + "-" + intCents + "-" + String(winner.maskHex).slice(0, 12) + "-" + winner.fp + "-" + winner.earned + "-" + winner.possible;', False),
    ("C12", "A34/A71 buildKcpayId real-calendar-date gate", "kid-bank.js",
     "if (!isRealDateCompact(d8)) return null;",
     "if (false && !isRealDateCompact(d8)) return null;", False),
    ("C13", "A25b/A29 SETTLE_MIN constant", "kid-chore-law.js",
     "var SETTLE_MIN = 10;",
     "var SETTLE_MIN = 0;", False),
    ("C14", "A30/A69 KCPAY_CAP_MIN constant", "kid-chore-law.js",
     "var KCPAY_CAP_MIN = 60;",
     "var KCPAY_CAP_MIN = 10;", False),
    ("C15", "A29/A56 canWriteKcpay queue-empty gate", "kid-bank.js",
     "if (q.length > 0) return false;",
     "if (false && q.length > 0) return false;", False),
    ("C16", "A29 canWriteKcpay lastPullHubMs >= settleMs", "kid-bank.js",
     'if (typeof lastPull !== "number" || !isFinite(lastPull) || lastPull < settleMs) return false;',
     'if (typeof lastPull !== "number" || !isFinite(lastPull)) return false;', False),
    ("C17", "A33/A33b canWriteKcpay weekUnitless gate", "kid-bank.js",
     "if (L.weekUnitless(kid, weekStartIso, opts)) return false;",
     "if (false && L.weekUnitless(kid, weekStartIso, opts)) return false;", False),
    ("C18", "A38 buildKcpayId valid kcfz winner gate", "kid-bank.js",
     'if (!winner || winner.state !== "valid") return null;',
     'if (!winner) return null;', False),
    ("C19", "A39/A70b canWriteKcpay no-existing-kcpay gate", "kid-bank.js",
     'if (wkObj[ks[i]] === true && ks[i].indexOf("kcpay-") === 0) return false;',
     'if (false && wkObj[ks[i]] === true && ks[i].indexOf("kcpay-") === 0) return false;', False),
    ("C20", "A64/A72 comparePayRank earliest hubst wins", "kid-bank.js",
     "if (aNum && bNum && a.stamp !== b.stamp) return a.stamp - b.stamp;",
     "if (aNum && bNum && a.stamp !== b.stamp) return b.stamp - a.stamp;", False),
    ("C21", "A64/A72 comparePayRank lexical tie-break", "kid-bank.js",
     "return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;",
     "return a.id > b.id ? -1 : a.id < b.id ? 1 : 0;", False),
    ("C22", "A64 winningKcpay unpaired conflict -> unrankable", "kid-bank.js",
     'if (!isPaired(opts) || isHubstBroken(opts)) {\n      return { state: "unrankable", pay: null, conflict: true };\n    }',
     'if (false && (!isPaired(opts) || isHubstBroken(opts))) {\n      return { state: "unrankable", pay: null, conflict: true };\n    }', False),
    ("C23", "A73 reduceBalance paid-stays vs CAP+60 unknown", "kid-bank.js",
     'if (hn >= revAt + L.KCPAY_CAP_MIN * 60000) { status = "unknown"; reason = "cap-60"; break; }',
     'if (false && hn >= revAt + L.KCPAY_CAP_MIN * 60000) { status = "unknown"; reason = "cap-60"; break; }', False),
    ("C24", "A40/A41 lateChecks unlocked-week return", "kid-bank.js",
     'if (!locked) {\n      return { status: "unlocked", count: null, text: "" };\n    }',
     'if (!locked) {\n      return { status: "unknown", count: null, text: UNKNOWN_LATE_COPY };\n    }', False),
    ("C25", "A45/A50 lateChecks only counts true slots", "kid-bank.js",
     "if (obj[sl.id] !== true) continue;",
     "if (false && obj[sl.id] !== true) continue;", False),
    ("C26", "A47/A60 lateChecks kcfz bit exclusion", "kid-bank.js",
     "if (winner.bits[s]) continue;",
     "if (false && winner.bits[s]) continue;", False),
    ("C27", "A49/A51 lateChecks queue-nonempty unknown guard", "kid-bank.js",
     'if (getQueue(opts).length > 0) return { status: "unknown", count: null, text: UNKNOWN_LATE_COPY };',
     'if (false && getQueue(opts).length > 0) return { status: "unknown", count: null, text: UNKNOWN_LATE_COPY };', False),
    ("C28", "A52/A53 lateChecks paired+hubNow+hubstBroken unknown guard", "kid-bank.js",
     'if (!isPaired(opts) || hn === null || isHubstBroken(opts)) return { status: "unknown", count: null, text: UNKNOWN_LATE_COPY };',
     'if (false) return { status: "unknown", count: null, text: UNKNOWN_LATE_COPY };', False),
    ("C29", "A54/A55 lateChecks weekUnitless unknown guard", "kid-bank.js",
     'if (L.weekUnitless(kid, weekStartIso, opts)) return { status: "unknown", count: null, text: UNKNOWN_LATE_COPY };',
     'if (false && L.weekUnitless(kid, weekStartIso, opts)) return { status: "unknown", count: null, text: UNKNOWN_LATE_COPY };', False),
    ("C30", "A57/A58 lateChecks singular copy", "kid-bank.js",
     'var txt = lateCount === 0 ? "" : (lateCount === 1 ? "1 late check not counted" : lateCount + " late checks not counted");',
     'var txt = lateCount === 0 ? "" : (lateCount + " late checks not counted");', False),
    ("C31", "A59/A60 lateChecks zero-late empty text", "kid-bank.js",
     'var txt = lateCount === 0 ? "" : (lateCount === 1 ? "1 late check not counted" : lateCount + " late checks not counted");',
     'var txt = lateCount === 0 ? "0 late checks" : (lateCount === 1 ? "1 late check not counted" : lateCount + " late checks not counted");', False),
    ("C32", "A62/A63 lateChecks unknown copy", "kid-bank.js",
     'var UNKNOWN_LATE_COPY = L.DAD_UNITLESS_COPY || "Late checks: can\'t tell yet.";',
     'var UNKNOWN_LATE_COPY = "";', False),
    ("C33", "A74 house-tapsync fwGate form regex", "house-tapsync.js",
     'if (!f[2].test(String(c.id))) { fwDead(f[0], c.id, "form"); return false; }',
     'if (false && !f[2].test(String(c.id))) { fwDead(f[0], c.id, "form"); return false; }', False),
    ("C34", "A75 house-tapsync 24h retry end", "house-tapsync.js",
     "if (sentAt - first > DAY) { dead.push(c); return; }",
     "if (false && sentAt - first > DAY) { dead.push(c); return; }", False),
    ("C35", "A35/A37/A42 kid-hayes.html kid-bank script wiring (browser)", "kid-hayes.html",
     '<script src="kid-bank.js?v=%s"></script>' % STAMP,
     '<!-- stripped kid-bank -->', True),
    ("C36", "A35/A40 sheet-allowance.html kid-bank script wiring (browser)", "sheet-allowance.html",
     '<script src="kid-bank.js?v=%s"></script>' % STAMP,
     '<!-- stripped kid-bank -->', True),
]

def main():
    t0 = time.time()
    work = tempfile.mkdtemp(prefix="kcmut-", dir=TMP_BASE)
    try:
        ctrl = os.path.join(work, "ctrl")
        copy_repo(ctrl)
        rc, out, err = run_suite(ctrl, browser=True)
        if rc != 0:
            print("CONTROL FAILED!\n", out, err)
            sys.exit(1)
        print(f"CLEAN CONTROL: GREEN ({time.time() - t0:.2f}s)")

        red = 0
        survivors = []
        for mid, desc, rel, old, new, need_browser in MUTANTS:
            mdir = os.path.join(work, mid)
            copy_repo(mdir)
            patch_once(mdir, rel, old, new)
            rc, out, err = run_suite(mdir, browser=need_browser)
            if rc != 0:
                red += 1
                print(f"  {mid} RED   ({desc})")
            else:
                survivors.append((mid, desc))
                print(f"  {mid} SURVIVED! ({desc})")
            shutil.rmtree(mdir, ignore_errors=True)

        elapsed = time.time() - t0
        print(f"\nSUMMARY: {red}/{len(MUTANTS)} RED, {len(survivors)} survived, elapsed {elapsed:.2f}s")
        if survivors:
            print("SURVIVORS:", survivors)
            sys.exit(1)
    finally:
        shutil.rmtree(work, ignore_errors=True)

if __name__ == "__main__":
    main()
