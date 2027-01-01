#!/usr/bin/env python3
"""EMERG2R8 mutant: remove the kid-only phone gate so phone mode turns on for every page.
The sweep delta against recorded base ae50a0c6 house-page metrics must go RED."""
import json, os, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]).resolve()
PY = "/workspace/pwenv/bin/python"
SWEEP = ROOT / "scripts/qa/emerg2_phone_sweep.py"
BASESIG = ROOT / "scripts/qa/fixtures/emerg2r8-base-sweep.json"
GATE = '''    if (!b || b.getAttribute("data-kid-world") !== "1") return false;
    var kid = b.getAttribute("data-kid");
    return kid === "ainsley" || kid === "hayes" || kid === "harris";'''
OPEN = '''    return true; /* mutant: phone mode on every page */'''


def copy_writable(src, dst):
    shutil.copytree(src, dst, ignore=shutil.ignore_patterns(".git", "node_modules", "__pycache__"))
    for root_d, dirs, files in os.walk(dst):
        os.chmod(root_d, 0o755)
        for f in files:
            p = os.path.join(root_d, f)
            if not os.path.islink(p):
                os.chmod(p, 0o644)

def main():
    src = (ROOT / "wardos-stage.js").read_text()
    if GATE not in src:
        print("MUTANT_SETUP_FAIL gate not found", file=sys.stderr)
        sys.exit(2)
    tmp_base = Path(os.environ.get("TMPDIR") or tempfile.gettempdir())
    with tempfile.TemporaryDirectory(prefix="emerg2r8-scope-", dir=tmp_base) as td:
        tmp = Path(td)
        work = tmp / "repo"
        copy_writable(ROOT, work)
        (work / "wardos-stage.js").write_text(src.replace(GATE, OPEN, 1))
        out = tmp / "out"
        pages = "sheet-dan.html,sheet-google-home.html,sheet-index.html,sheet-today.html"
        r = subprocess.run([PY, str(SWEEP), "--root", str(work), "--outdir", str(out), "--pages", pages], capture_output=True, text=True, timeout=400)
        if r.returncode != 0:
            print(r.stdout)
            print(r.stderr, file=sys.stderr)
            print("MUTANT_SETUP_FAIL sweep rc", r.returncode)
            sys.exit(2)
        got = json.loads((out / "sweep.json").read_text())["cases"]
        base = json.loads(BASESIG.read_text())
        deltas = []
        for k, a in got.items():
            if k not in base:
                continue
            b = base[k]
            if len(a["hits"]) != b["hits"] or len(a["ellipsis"]) != b["ellipsis"] or a["scrollW"] != b["scrollW"] or a["bodyScrollW"] != b["bodyScrollW"]:
                deltas.append(k)
                print("DELTA", k, "mut", len(a["hits"]), len(a["ellipsis"]), a["scrollW"], a["bodyScrollW"], "base", b["hits"], b["ellipsis"], b["scrollW"], b["bodyScrollW"])
        if not deltas:
            print("MUTANT_SURVIVED no sweep delta")
            sys.exit(1)
        print("EMERG2R8_SCOPE_MUTANT_RED_OK", len(deltas))

if __name__ == "__main__":
    main()
