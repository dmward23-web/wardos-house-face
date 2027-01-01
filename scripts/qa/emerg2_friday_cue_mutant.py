#!/usr/bin/env python3
"""EMERG2 r8d · planted-bug mutant: removes the EMERG2R8D .week-ahead phone fix from emerg2-phone.css.
Must go RED on all 3 kids (ainsley, hayes, harris) at 360x780, 390x844, 430x932, 480x854 on Friday
with .week-ahead reported offscreen."""
import json, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]).resolve()
PY = "/workspace/pwenv/bin/python"


def copy_writable(src, dst):
    shutil.copytree(src, dst, ignore=shutil.ignore_patterns(".git", "node_modules", "__pycache__"))
    for root_d, dirs, files in os.walk(dst):
        os.chmod(root_d, 0o755)
        for f in files:
            p = os.path.join(root_d, f)
            if not os.path.islink(p):
                os.chmod(p, 0o644)

def main():
    tmp_base = Path(os.environ.get("TMPDIR") or tempfile.gettempdir())
    with tempfile.TemporaryDirectory(prefix="emerg2r8d-fri-mut-", dir=tmp_base) as td:
        work = Path(td) / "repo"
        copy_writable(ROOT, work)
        css_p = work / "emerg2-phone.css"
        src = css_p.read_text()
        mut, n = re.subn(r"/\* EMERG2R8D · phone kid-world Friday \.week-ahead.*?/\* EMERG2R8D-END \*/", "", src, flags=re.S)
        if n != 1:
            print("MUTANT_SETUP_FAIL expected 1 EMERG2R8D block, found", n, file=sys.stderr)
            sys.exit(2)
        css_p.write_text(mut)
        # The placement fix is also in wardos-stage.js, which moves the Friday cue under the kid header on phone.
        st = work / "wardos-stage.js"
        ss = st.read_text()
        ss2 = ss.replace("seatWeekCue();", "void 0;")
        if ss2 == ss or "function seatWeekCue()" not in ss:
            print("MUTANT_SETUP_FAIL wardos-stage seatWeekCue calls missing", file=sys.stderr)
            sys.exit(2)
        st.write_text(ss2)
        outdir = Path(td) / "out"
        r = subprocess.run(
            [PY, str(work / "scripts/qa/emerg2_phone_allpairs.py"), "--root", str(work), "--outdir", str(outdir), "--cases", "fri-day"],
            cwd=work, capture_output=True, text=True, timeout=300,
        )
        if r.returncode == 0:
            print("MUTANT_SURVIVED: Friday allpairs stayed green without EMERG2R8D fix!", file=sys.stderr)
            sys.exit(1)
        rep = json.loads((outdir / "allpairs.json").read_text())
        for kid in ("ainsley", "hayes", "harris"):
            for sz in ("360x780", "390x844", "430x932", "480x854"):
                k = f"{kid}-{sz}"
                offs = [o for o in rep["cases"][k]["offscreen"] if "week-ahead" in o.get("cls", "")]
                if not offs:
                    print(f"MUTANT_MISS: {k} did not report .week-ahead offscreen", file=sys.stderr)
                    sys.exit(1)
        print("EMERG2R8D_FRIDAY_MUTANT_RED_OK 12/12")

if __name__ == "__main__":
    main()
