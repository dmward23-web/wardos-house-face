#!/usr/bin/env python3
"""IL-199 mutant. The kid bank must be present immediately after KidChores.refresh().
Control: the fixed tree restores .kb-bank in the same turn.
Mutant: remove that restore. The bank is then missing until kid-bank.js restores it later, so the check is RED.
Usage: il199_mutant.py [repo]
"""
import os, shutil, subprocess, sys, tempfile, threading, json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]
ANCHOR = "    restoreBank();\n"

def serve(root):
    class H(SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=str(root), **k)
        def log_message(self, *a):
            pass
    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, "http://127.0.0.1:%d" % srv.server_address[1]

def check(root):
    srv, base = serve(root)
    bad = []
    try:
        with sync_playwright() as p:
            br = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
            for name, vp, dpr in (("wall", {"width": 1920, "height": 1080}, 1), ("phone", {"width": 390, "height": 844}, 3)):
                ctx = br.new_context(viewport=vp, device_scale_factor=dpr)
                pg = ctx.new_page()
                pg.goto(base + "/kid-hayes.html", wait_until="load")
                pg.wait_for_selector(".kb-bank", timeout=8000)
                got = pg.evaluate("""() => {
                  KidChores.refresh();
                  const b = document.querySelector('.kb-bank');
                  return {has: !!b, text: b ? (b.textContent || '').trim() : ''};
                }""")
                if not got["has"] or "Bank of Dad" not in got["text"]:
                    bad.append(name)
                ctx.close()
            br.close()
    finally:
        srv.shutdown()
    return bad

def main():
    control = check(ROOT)
    if control:
        print("CONTROL_RED", control)
        return 1
    print("CONTROL_GREEN")
    tmp = Path(tempfile.mkdtemp(prefix="il199-mut-", dir=os.environ.get("TMPDIR") or "/workspace/wardos-work/EMERG2/tmp"))
    try:
        dst = tmp / "tree"
        shutil.copytree(ROOT, dst, symlinks=True, ignore=shutil.ignore_patterns(".git"))
        src = (dst / "kid-chores.js").read_text()
        if src.count(ANCHOR) != 1:
            print("MUTANT_SETUP_FAIL restoreBank call not found once")
            return 1
        (dst / "kid-chores.js").write_text(src.replace(ANCHOR, "", 1))
        bad = check(dst)
        if not bad:
            print("MUTANT_GREEN unexpected")
            return 1
        print("MUTANT_RED", ",".join(bad))
        print("IL199_MUTANT_PASS")
        return 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

if __name__ == "__main__":
    sys.exit(main())
