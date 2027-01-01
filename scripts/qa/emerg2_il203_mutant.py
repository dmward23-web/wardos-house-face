#!/usr/bin/env python3
"""EMERG2R8 IL-203 mutants. An old stamp on a loader, or a loader with no tag, must fail the IL-203 check."""
import os, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]).resolve()
TMP = os.environ.get("TMPDIR", "/workspace/wardos-work/EMERG2R8/t")
NODE = "/usr/local/bin/node"

def run_test(work):
    env = os.environ.copy()
    env["TMPDIR"] = TMP
    return subprocess.run(
        [NODE, "--test", "--test-name-pattern=IL-203", "scripts/qa/emerg2f1.test.mjs"],
        cwd=work, capture_output=True, text=True, env=env, timeout=60,
    )

def copy_tree(td):
    work = Path(td) / "repo"
    shutil.copytree(ROOT, work, ignore=shutil.ignore_patterns(".git", "__pycache__"))
    return work

def main():
    stamp = __import__("json").loads((ROOT / "version.json").read_text())["token"]
    ok = True
    with tempfile.TemporaryDirectory(prefix="e2r8-il203-", dir=TMP) as td:
        work = copy_tree(td)
        control = run_test(work)
        print("CONTROL", "GREEN" if control.returncode == 0 else "RED")
        if control.returncode != 0:
            print(control.stdout[-800:])
            ok = False

    with tempfile.TemporaryDirectory(prefix="e2r8-il203-", dir=TMP) as td:
        work = copy_tree(td)
        p = work / "house-links.js"
        text = p.read_text()
        old = "wardos-stage.js?v=" + stamp
        if text.count(old) < 1:
            print("MUTANT_SETUP_FAIL old-stamp target missing")
            return 2
        p.write_text(text.replace(old, "wardos-stage.js?v=EMERG2R7", 1))
        r = run_test(work)
        red = r.returncode != 0 and "stale" in (r.stdout + r.stderr)
        print("OLD_STAMP", "RED" if red else "SURVIVED")
        if not red:
            print((r.stdout + r.stderr)[-600:])
            ok = False

    with tempfile.TemporaryDirectory(prefix="e2r8-il203-", dir=TMP) as td:
        work = copy_tree(td)
        p = work / "house-links.js"
        text = p.read_text()
        old = "wardos-stage.js?v=" + stamp
        if text.count(old) < 1:
            print("MUTANT_SETUP_FAIL no-tag target missing")
            return 2
        p.write_text(text.replace(old, "wardos-stage.js", 1))
        r = run_test(work)
        red = r.returncode != 0 and "untagged loader" in (r.stdout + r.stderr)
        print("NO_TAG", "RED" if red else "SURVIVED")
        if not red:
            print((r.stdout + r.stderr)[-800:])
            ok = False

    print("EMERG2R8_IL203_MUTANT_RED_OK" if ok else "EMERG2R8_IL203_MUTANT_FAIL")
    return 0 if ok else 1

if __name__ == "__main__":
    sys.exit(main())
