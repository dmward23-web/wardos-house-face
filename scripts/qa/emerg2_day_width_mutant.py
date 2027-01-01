#!/usr/bin/env python3
"""EMERG2R7F1 planted-bug mutant: restore the 44px day-button minimum on narrow phones.
The phone strip test must fail at 360 px for all three kids because the page is too wide."""
import json, os, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PY = os.environ.get("HOLD1_PY", "/workspace/pwenv/bin/python")
TMP = os.environ.get("TMPDIR", "/workspace/wardos-work/EMERG2R7F1/t")
SEL = 'html[data-emerg2-phone="1"]:not(#emerg2-a):not(#emerg2-b):not(#emerg2-c):not(#emerg2-d) button.consume-day'

def main():
    with tempfile.TemporaryDirectory(prefix="e2r7f1-mut-", dir=TMP) as td:
        work = Path(td) / "repo"
        shutil.copytree(ROOT, work, ignore=shutil.ignore_patterns(".git", "__pycache__"))
        p = work / "emerg2-phone.css"
        css = p.read_text()
        old = "  " + SEL + " { min-width: 40px !important; }"
        if css.count(old) != 1:
            print("MUTANT_SETUP_FAIL: narrow-phone day rule not found", file=sys.stderr)
            return 2
        p.write_text(css.replace(old, old.replace("40px", "44px")))
        outdir = Path(td) / "report"
        r = subprocess.run([PY, str(work / "scripts/qa/emerg2_phone_strip.py"), "--root", str(work), "--outdir", str(outdir)],
                           cwd=work, capture_output=True, text=True, timeout=300)
        if r.stderr:
            print(r.stderr, file=sys.stderr)
        report = outdir / "strip-geom.json"
        cases = json.loads(report.read_text()).get("cases", {}) if report.exists() else {}
        ok = r.returncode != 0
        for kid in ("ainsley", "hayes", "harris"):
            c = cases.get(f"{kid}@360x780", {})
            red = any(x.startswith("body.scrollWidth ") or x.startswith("documentElement.scrollWidth ") for x in c.get("issues", []))
            print(f"{kid}@360x780 body={c.get('bodyScrollW')} document={c.get('scrollW')} innerWidth={c.get('vw')} red={red}")
            ok = ok and red
        print("EMERG2R7F1_DAY_MUTANT_RED_OK" if ok else "EMERG2R7F1_DAY_MUTANT_FAIL")
        return 0 if ok else 1

if __name__ == "__main__":
    sys.exit(main())
