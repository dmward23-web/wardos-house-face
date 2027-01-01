#!/usr/bin/env python3
"""IL-198 planted-bug mutants:
  (a) Remove the superseded guard in private-feed.js -> il198_pf_race.py must go RED.
  (b) Suppress real outage pf-off in private-feed.js -> HOLD1 T1b (hub-outage-hold.test.mjs) must go RED.
    T1b asserts the pf-off-kids-week flag directly. T3 cold boot has no data to hide.
Control (unmutated tree) must be GREEN first.
"""
import os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

SRC = os.path.realpath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", ".."))
PY = "/workspace/pwenv/bin/python3"
NODE = "/usr/local/bin/node"

def run_race(tree):
    p = subprocess.run([PY, os.path.join(tree, "scripts/qa/il198_pf_race.py"), tree], cwd=tree, capture_output=True, text=True, timeout=120)
    return p.returncode, (p.stdout.strip().splitlines()[-1] if p.stdout.strip() else p.stderr[-300:])

def require_filter(tree):
    qa = os.path.join(tree, "scripts", "qa")
    files = [os.path.join(qa, n) for n in ("hold1-shard-preload.mjs", "hold1-shard-loader.mjs")]
    missing = [f for f in files if not os.path.isfile(f)]
    if missing:
        raise RuntimeError("HOLD1 shard filter missing: " + ", ".join(missing) + "; refusing to run unfiltered")
    return files[0]

def run_hold_t3(tree):
    preload = require_filter(tree)
    env = {k: v for k, v in os.environ.items() if not k.startswith("HOLD1_")}
    env["NODE_PATH"] = "/workspace/wardos-ops/deps/node_modules"
    env["HOLD1_PY"] = "/workspace/pwenv/bin/python"
    env["HOLD1_GROUPS"] = "t1b"
    cmd = [NODE, "--import", Path(preload).as_uri(), "--test", "--test-reporter=spec", "--test-concurrency=1",
           "--test-name-pattern=^T1b ·", "scripts/qa/hub-outage-hold.test.mjs"]
    p = subprocess.run(cmd, cwd=tree, env=env, capture_output=True, text=True, timeout=180)
    out = p.stdout + p.stderr
    if p.returncode != 0:
        t3_failed = re.search(r"(?m)^\s*✖ T1b · ", out)
        valid_count = re.search(r"(?m)^ℹ tests 1$", out)
        assertion = ("ERR_ASSERTION" in out or "AssertionError" in out) and ("pf-off-kids-week" in out or "kid pf-off" in out)
        if not (t3_failed and valid_count and assertion):
            raise RuntimeError("HOLD1 T1b did not produce a filtered assertion failure; shard filter or test harness error:\n" + out[-2000:])
    return p.returncode, out[-400:]

def main():
    require_filter(SRC)
    rc, out = run_race(SRC)
    if rc != 0:
        print("CONTROL_FAIL", out)
        return 1
    print("CONTROL_GREEN", out)
    tmp = tempfile.mkdtemp(prefix="il198-mut-", dir=os.environ.get("TMPDIR") or "/tmp")
    try:
        # Mutant A: remove superseded guard in private-feed.js
        da = os.path.join(tmp, "ma")
        shutil.copytree(SRC, da, symlinks=True, ignore=shutil.ignore_patterns(".git"))
        pfa = os.path.join(da, "private-feed.js")
        sa = open(pfa).read()
        needle = 'if ((okN[name] || 0) > q && ms && ms.data && !revokedF && !droppedF[name] && state.feeds[name] && state.feeds[name].status === "live") {'
        if needle not in sa:
            print("MUTANT_A_ANCHOR_MISSING")
            return 1
        open(pfa, "w").write(sa.replace(needle, "if (false) {", 1))
        rca, outa = run_race(da)
        if rca == 0:
            print("MUTANT_A_NOT_RED", outa)
            return 1
        print("MUTANT_A_RED", outa)

        # Mutant B: wrongly suppress pf-off on real outage
        db = os.path.join(tmp, "mb")
        shutil.copytree(SRC, db, symlinks=True, ignore=shutil.ignore_patterns(".git"))
        pfb = os.path.join(db, "private-feed.js")
        sb = open(pfb).read()
        needleb = 'root.classList.toggle("pf-off-" + cf, !!(sf && sf.status === "offline"));'
        if needleb not in sb:
            print("MUTANT_B_ANCHOR_MISSING")
            return 1
        open(pfb, "w").write(sb.replace(needleb, 'root.classList.toggle("pf-off-" + cf, false);', 1))
        rcb, outb = run_hold_t3(db)
        if rcb == 0:
            print("MUTANT_B_NOT_RED", outb)
            return 1
        print("MUTANT_B_RED HOLD1 T1b assertion failed rc=" + str(rcb))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    print("IL198_MUTANTS_PASS 2")
    return 0

if __name__ == "__main__":
    try:
        sys.exit(main())
    except RuntimeError as e:
        print("IL198_MUTANTS_ERROR:", e, file=sys.stderr)
        sys.exit(2)
