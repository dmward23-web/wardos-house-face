"""RPFCAM1 · Alfred 0009 new P2: prism-face.js reads the 1920x1080 canvas (not the device window) on a staged board when
it decides the hub camera deck is a resting wall (cams-resting). Real browser, Dec 4 fixture, hub at 1920x1080,
1180x820 (iPad, touch, DPR 2) and 430x932 (phone, touch, DPR 3).
Usage: python3 scripts/qa/rpfcam1.py   -> one JSON line."""
import sys, json, os, threading
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1fj
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer

ISO = "2026-12-04T12:00:00-06:00"
SIZES = [("1920", 1920, 1080, 1, False), ("ipad1180", 1180, 820, 2, True), ("p430", 430, 932, 3, True)]
DECK = """() => { const d = document.getElementById('hub-cam-deck'); if (!d) return null;
  return { stageAttr: document.documentElement.getAttribute('data-wardos-stage'), resting: d.classList.contains('cams-resting'),
    cams: d.querySelectorAll('.hub-cam').length }; }"""

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        for name, w, h, d, mob in SIZES:
            ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=d, is_mobile=mob, has_touch=mob)
            ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
            pg = ctx.new_page(); pg.clock.install(time=ISO)
            errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
            pg.goto(base + "/sheet-index.html?pfBase=%s&now=%s&freeze=1" % (base, ISO), wait_until="domcontentloaded", timeout=60000)
            pg.wait_for_timeout(5000)
            # HUBNOCAM1 (Dan, Nov 14 + Dec 5): the home face carries no camera deck at any size
            out["hub@" + name] = {"deck": pg.evaluate(DECK), "tiles": pg.evaluate("() => document.querySelectorAll('.hub-cam').length"), "errors": list(errs)}
            # the deck lives on the camera board, which loads the same staged guard (prism-face.js)
            errs.clear()
            pg.goto(base + "/sheet-google-home.html?pfBase=%s&now=%s&freeze=1" % (base, ISO), wait_until="domcontentloaded", timeout=60000)
            pg.wait_for_timeout(5000)
            o = pg.evaluate(DECK) or {}; o["errors"] = errs
            out["board@" + name] = o
            ctx.close()
        br.close()
    httpd.shutdown()
    print(json.dumps(out))

if __name__ == "__main__":
    main()
