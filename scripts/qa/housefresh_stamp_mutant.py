#!/usr/bin/env python3
"""Disable the house-fresh stamp reload. The positive new-build test must fail (RED)."""
import os, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ANCHOR = "if (newer) reloadFresh();"

def run_positive(root):
    env = {k: v for k, v in os.environ.items() if not k.startswith("HOLD1_")}
    return subprocess.run(
        ["node", "--test", "--test-name-pattern=served file with a stamp", "scripts/qa/housefresh-stamp.test.mjs"],
        cwd=root, env=env, capture_output=True, text=True,
    )

def main():
    control = run_positive(ROOT)
    if control.returncode != 0 or "fail 0" not in control.stdout:
        print(control.stdout)
        print("CONTROL_RED")
        return 1
    print("CONTROL_GREEN")
    base = os.path.realpath(os.environ.get("TMPDIR") or tempfile.gettempdir())
    forbidden = {"dist", "build", "out", "target", "coverage", ".cache"}
    if not Path(base).is_relative_to("/workspace") or forbidden.intersection(Path(base).parts):
        print("MUTANT_SETUP_FAIL TMPDIR must be an allowed directory under /workspace")
        return 1
    tmp = Path(tempfile.mkdtemp(prefix="hf-stamp-", dir=base))
    try:
        dst = tmp / "tree"
        (dst / "scripts/qa").mkdir(parents=True)
        shutil.copyfile(ROOT / "house-fresh.js", dst / "house-fresh.js")
        shutil.copyfile(ROOT / "scripts/qa/housefresh-stamp.test.mjs", dst / "scripts/qa/housefresh-stamp.test.mjs")
        src = (dst / "house-fresh.js").read_text()
        if src.count(ANCHOR) != 1:
            print("MUTANT_SETUP_FAIL")
            return 1
        (dst / "house-fresh.js").write_text(src.replace(ANCHOR, "if (false) reloadFresh();", 1))
        bad = run_positive(dst)
        if bad.returncode == 0:
            print("MUTANT_GREEN unexpected")
            return 1
        print("MUTANT_RED")
        print("HOUSEFRESH_STAMP_MUTANT_PASS")
        return 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

if __name__ == "__main__":
    sys.exit(main())
