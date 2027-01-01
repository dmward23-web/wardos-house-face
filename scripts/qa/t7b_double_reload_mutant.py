#!/usr/bin/env python3
"""Double-reload mutant for the extra midnight document.
Control: fixed house-fresh.js compares build stamps with the current DOM.
Mutant: the stamp check treats the unchanged file as newer and calls reloadFresh().
The t7b group must then show an extra fresh document (navs 203 or more documents than one reload).
"""
import json, os, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]
PY = "/workspace/pwenv/bin/python3"

def nav_extras(data):
    extras = []
    for key, value in data.items():
        if not (isinstance(value, dict) and key.startswith("t7b")):
            continue
        surf = key.split(".")[1]
        for point in ("mid", "mid2", "back"):
            snap = value.get(point)
            if not isinstance(snap, dict) or "live" in key:
                continue
            navs = snap.get("navs")
            if not isinstance(navs, int):
                continue
            if surf == "wall":
                if navs != 1:
                    extras.append((key, point, navs))
            elif not (navs % 100 == 2 and navs >= 102):
                extras.append((key, point, navs))
    return extras

def run_t7b(root):
    env = {k: v for k, v in os.environ.items() if not k.startswith("HOLD1_")}
    env["TMPDIR"] = "/workspace/wardos-work/EMERG2/tmp"
    p = subprocess.run([PY, str(root / "scripts/qa/hub_outage_hold.py"), str(root), "t7b"], cwd=root, env=env, capture_output=True, text=True, timeout=1500)
    lines = [l for l in (p.stdout or "").splitlines() if l.startswith("{")]
    if not lines:
        raise SystemExit("no json rc=%s %s" % (p.returncode, (p.stderr or "")[-400:]))
    return json.loads(lines[-1])

def main():
    control = nav_extras(run_t7b(ROOT))
    if control:
        print("CONTROL_EXTRA", control)
        return 1
    print("CONTROL_GREEN")
    tmp = Path(tempfile.mkdtemp(prefix="t7b-dbl-", dir="/workspace/wardos-work/EMERG2/tmp"))
    try:
        dst = tmp / "tree"
        shutil.copytree(ROOT, dst, symlinks=True, ignore=shutil.ignore_patterns(".git"))
        src = (dst / "house-fresh.js").read_text()
        old = "      if (!live || live === running) return;\n"
        new = "      if (!live) return;\n"
        if src.count(old) != 1:
            print("MUTANT_SETUP_FAIL equality")
            return 1
        src = src.replace(old, new, 1)
        old2 = "      var newer = String(live).split(\",\").some(function (t) { return t && !have[t]; });"
        new2 = "      var newer = true;"
        if src.count(old2) != 1:
            print("MUTANT_SETUP_FAIL newer")
            return 1
        (dst / "house-fresh.js").write_text(src.replace(old2, new2, 1))
        extras = nav_extras(run_t7b(dst))
        if not extras:
            print("MUTANT_GREEN unexpected")
            return 1
        print("MUTANT_RED", extras)
        print("T7B_DOUBLE_RELOAD_MUTANT_PASS")
        return 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

if __name__ == "__main__":
    sys.exit(main())
