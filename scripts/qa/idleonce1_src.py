# IDLEONCE1 source (Dec 3): every page must load exactly one house-home.js (house-links + wardos-stage document.write raced and loaded two).
import sys, json, threading, functools, glob, os
sys.path.insert(0, "/workspace/wt-p2-r15b/scripts/qa")
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
from pw_chrome import launch_kw
ROOT=sys.argv[1] if len(sys.argv)>1 else os.path.abspath(os.path.join(os.path.dirname(__file__),"../.."))
H = functools.partial(SimpleHTTPRequestHandler, directory=ROOT); H.log_message = lambda *a: None
s = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=s.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d/" % s.server_address[1]
pages = sorted(os.path.basename(p) for p in glob.glob(ROOT+"/*.html"))
bad = {}; ok = 0
with sync_playwright() as p:
    b = p.chromium.launch(**launch_kw(p, headless=True))
    ctx = b.new_context(viewport={"width":1920,"height":1080})
    for name in pages:
        pg = ctx.new_page()
        try:
            pg.goto(base+name, wait_until="domcontentloaded", timeout=15000); pg.wait_for_timeout(300)
            n = pg.evaluate("() => [...document.scripts].filter(s=>/house-home\\.js/.test(s.src)).length")
            if n > 1: bad[name]=n
            else: ok += 1
        except Exception as e:
            bad[name]="err "+type(e).__name__
        pg.close()
    b.close()
print(json.dumps({"pages": len(pages), "ok": ok, "multi": bad}))
