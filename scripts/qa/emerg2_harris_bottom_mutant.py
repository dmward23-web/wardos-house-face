#!/usr/bin/env python3
"""EMERG2 r8 · planted-bug mutant: reverts the EMERG2R8 .kw-light/.kw-hud phone fix.
Must go RED on Harris at 360x780, 390x844, and 430x932 with pairwise text overlaps."""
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
    with tempfile.TemporaryDirectory(prefix="emerg2r8-harris-mut-", dir=tmp_base) as td:
        work = Path(td) / "repo"
        copy_writable(ROOT, work)
        css_p = work / "emerg2-phone.css"
        src = css_p.read_text()
        mut, n = re.subn(r"/\* EMERG2R8 · phone kid-world room light.*?/\* EMERG2R8-END \*/", "", src, flags=re.S)
        if n != 1:
            print("MUTANT_SETUP_FAIL expected 1 EMERG2R8 block, found", n, file=sys.stderr)
            sys.exit(2)
        css_p.write_text(mut)
        outdir = Path(td) / "out"
        r = subprocess.run(
            [PY, str(work / "scripts/qa/emerg2_phone_allpairs.py"), "--root", str(work), "--outdir", str(outdir)],
            cwd=work, capture_output=True, text=True, timeout=300,
        )
        if r.returncode == 0:
            print("MUTANT_SURVIVED: allpairs stayed green without EMERG2R8 fix!", file=sys.stderr)
            sys.exit(1)
        rep = json.loads((outdir / "allpairs.json").read_text())
        for sz in ("360x780", "390x844", "430x932"):
            hits = rep["cases"][f"harris-{sz}"]["hits"]
            if not hits:
                print(f"MUTANT_MISS: harris-{sz} had 0 overlap hits", file=sys.stderr)
                sys.exit(1)
            print(f"MUTANT_RED harris-{sz} hits={len(hits)} first={hits[0]['a']}x{hits[0]['b']} ({hits[0]['ox']}x{hits[0]['oy']})")
        print("EMERG2R8_HARRIS_MUTANT_RED_OK")

if __name__ == "__main__":
    main()
