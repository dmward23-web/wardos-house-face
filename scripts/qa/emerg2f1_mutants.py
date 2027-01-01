#!/usr/bin/env python3
"""EMERG2R7: control green, then one planted bug per change; every mutant must fail its own check. No browser."""
import os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MUTANTS = [
    ("IL-198 python exits 0", "IL-198", "scripts/qa/hotfix1_r7.py",
     "    if strip_failures(out):\n        return 1", "    if strip_failures(out):\n        return 0"),
    ("IL-198 wrapper hides dump", "IL-198", "scripts/qa/hotfix1-r7.test.mjs",
     "for (const d of dumps) console.error(d);", "for (const d of []) console.error(d);"),
    ("IL-198 wrapper accepts blank strip", "IL-198", "scripts/qa/hotfix1-r7.test.mjs",
     "!(parsed[k].shown >= 3)", "false"),
    ("shard 8 still runs janroll1", "shards", "scripts/qa/emerg2f1/test.sh",
     'shard8) SU="scripts/qa/emerg2_static.test.mjs', 'shard8) SU="scripts/qa/janroll1.test.mjs scripts/qa/emerg2_static.test.mjs'),
    ("test.sh omits exit result", "shards", "scripts/qa/emerg2f1/test.sh",
     '  echo "FROZEN_TEST_RC=$rc"', '  : # result omitted'),
    ("IL-203 stale kid-chores tag", "IL-203", "kid-hayes.html",
     "kid-chores.js?v=EMERG2R7", "kid-chores.js?v=EMERG1B3"),
    ("IL-203 stale house-fresh tag", "IL-203", "sheet-dan.html",
     "house-fresh.js?v=EMERG2R7", "house-fresh.js?v=HOTFIX1"),
    ("IL-203 stale dynamic stage tag", "IL-203", "house-links.js",
     "wardos-stage.js?v=EMERG2R7", "wardos-stage.js?v=HOTFIX1"),
    ("house-fresh mutant ignores TMPDIR", "house-fresh mutant uses TMPDIR", "scripts/qa/housefresh_stamp_mutant.py",
     'base = os.path.realpath(os.environ.get("TMPDIR") or tempfile.gettempdir())',
     'base = os.path.realpath(os.path.join(os.environ.get("TMPDIR") or tempfile.gettempdir(), ".."))'),
]
FILES = [
    "scripts/qa/emerg2f1.test.mjs", "scripts/qa/hotfix1_r7.py", "scripts/qa/hotfix1-r7.test.mjs",
    "scripts/qa/emerg2f1/test.sh", "scripts/qa/janroll1_split.py", "scripts/qa/janroll1_render.py",
    "scripts/qa/housefresh_stamp_mutant.py", "scripts/release-manifest.json",
]

def run(root, pattern=None):
    env = dict(os.environ, PYTHONDONTWRITEBYTECODE="1")
    env.pop("NODE_TEST_CONTEXT", None)
    args = ["node", "--test", "--test-reporter=spec", "--test-concurrency=1"]
    if pattern:
        args.append("--test-name-pattern=" + pattern)
    args.append("scripts/qa/emerg2f1.test.mjs")
    return subprocess.run(args, cwd=root, env=env, capture_output=True, text=True, timeout=120)

def main():
    base = Path(os.environ.get("TMPDIR") or tempfile.gettempdir()).resolve()
    forbidden = {"dist", "build", "out", "target", "coverage", ".cache"}
    if not base.is_relative_to("/workspace") or forbidden.intersection(base.parts):
        print("MUTANT_SETUP_FAIL TMPDIR must be an allowed directory under /workspace")
        return 1
    with tempfile.TemporaryDirectory(prefix="e2f1-m-", dir=base) as d:
        root = Path(d) / "tree"
        root.mkdir()
        files = set(FILES)
        for dp, dn, fn in os.walk(ROOT):
            rel = Path(dp).relative_to(ROOT)
            dn[:] = [x for x in dn if not re.fullmatch(r"scripts|tests?|docs|plates|plates-receipt|vendor|node_modules|.git", x)]
            for name in fn:
                if Path(name).suffix in (".html", ".js", ".mjs", ".css"):
                    p = Path(dp) / name
                    try:
                        s = p.read_text()
                    except (UnicodeDecodeError, OSError):
                        continue
                    if any(a in s for a in ("kid-chores.js", "house-fresh.js", "house-links.js", "kid-world.js", "wardos-stage.js", "private-feed.js", "prism-face.js", "wardos-deck.js")):
                        files.add(str(rel / name))
        for f in sorted(files):
            dest = root / f
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / f, dest)
        control = run(root)
        if control.returncode or "ℹ pass 4" not in control.stdout:
            print(control.stdout, control.stderr)
            print("CONTROL_RED")
            return 1
        print("CONTROL_GREEN")
        failed = 0
        for name, pattern, f, old, new in MUTANTS:
            p = root / f
            original = p.read_text()
            if original.count(old) < 1:
                print("MUTANT_SETUP_FAIL", name)
                return 1
            try:
                p.write_text(original.replace(old, new, 1))
                r = run(root, pattern)
            finally:
                p.write_text(original)
            if r.returncode != 0 and re.search(r"(?m)^ℹ fail [1-9]", r.stdout):
                print("MUTANT_RED", name)
            else:
                print("MUTANT_GREEN unexpected", name)
                print(r.stdout, r.stderr)
                failed += 1
        if failed:
            return 1
        print(f"EMERG2R7_MUTANTS_PASS {len(MUTANTS)}")
        return 0

if __name__ == "__main__":
    sys.exit(main())
