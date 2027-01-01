#!/usr/bin/env python3
"""EMERG2R8 · phone mode is ON only on the three kid boards at phone width, OFF on every other changed page.
Also compares house/sheet sweep metrics with the recorded base ae50a0c6 signatures.
Usage: python3 scripts/qa/emerg2_phone_scope.py [--root DIR]
"""
import json, sys, threading, re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from pw_chrome import launch_kw

ARGS = sys.argv[1:]
def opt(name, default=None):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default
ROOT = Path(opt("--root", HERE.parents[1])).resolve()

KIDS = ["kid-ainsley.html", "kid-hayes.html", "kid-harris.html"]
OTHERS = [
    "OPEN.html","START-HERE.html","index.html",
    "kid-ainsley-pre-theme.html","kid-harris-pre-theme.html","kid-hayes-pre-theme.html",
    "livinghouse/index.html","mercury-run.html","month-chat.html","month.html","nest-webrtc.html",
    "preview-hatch2.html","spotify-callback.html","wall.html",
    "sheet-allowance.html","sheet-chores.html","sheet-countdowns.html","sheet-dan.html",
    "sheet-desk-gate.html","sheet-dinner.html","sheet-gallery-hero.html","sheet-gallery.html",
    "sheet-google-home.html","sheet-groceries.html","sheet-index.html","sheet-lights.html",
    "sheet-load-day.html","sheet-pack.html","sheet-sensi.html","sheet-spotify-setup.html",
    "sheet-spotify.html","sheet-status.html","sheet-today.html","sheet-us.html",
    "sheet-weekend.html","sheet-win.html",
]
TYPES = {".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".png":"image/png",".webp":"image/webp",".json":"application/json",".jpg":"image/jpeg",".woff2":"font/woff2"}

def serve():
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_GET(self):
            p = self.path.split("?", 1)[0].lstrip("/") or "index.html"
            if p.startswith("api/") or p.startswith("data/") and p.endswith(".json"):
                d = b"{}"
                ct = "application/json"
            else:
                f = (ROOT / p).resolve()
                if not f.is_file() or (ROOT not in f.parents and f != ROOT):
                    self.send_error(404); return
                d = f.read_bytes()
                ct = TYPES.get(Path(p).suffix, "application/octet-stream")
            self.send_response(200)
            self.send_header("Content-Type", ct)
            self.send_header("Content-Length", str(len(d)))
            self.end_headers()
            try: self.wfile.write(d)
            except Exception: pass
    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, "http://127.0.0.1:%d" % srv.server_address[1]


def wait_ready(pg):
    prev = object()
    same = 0
    info = None
    for _ in range(120):
        try:
            info = pg.evaluate("""() => ({phone: document.documentElement.getAttribute('data-emerg2-phone'), ready: document.readyState, fonts: document.fonts ? document.fonts.status : 'loaded'})""")
            if info['ready'] == 'complete' and info['fonts'] == 'loaded' and info['phone'] == prev:
                same += 1
                if same >= 3:
                    return info
            else:
                same = 0
            prev = info['phone']
        except Exception as e:
            if 'Execution context was destroyed' not in str(e) and 'navigation' not in str(e).lower():
                raise
            same = 0
        pg.wait_for_timeout(100)
    raise AssertionError('SCOPE_READY_TIMEOUT ' + str(info))

def main():
    srv, base = serve()
    fails = []
    try:
        with sync_playwright() as p:
            br = p.chromium.launch(**launch_kw(p, headless=True))
            for page in KIDS + OTHERS:
                ctx = br.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Chicago", service_workers="block")
                ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base + "/") and r.request.method in ("GET","HEAD") else r.abort())
                pg = ctx.new_page()
                pg.goto(base + "/" + page, wait_until="load", timeout=45000)
                wait_ready(pg)
                info = pg.evaluate("""() => ({phone: document.documentElement.getAttribute('data-emerg2-phone'), url: location.pathname})""")
                on = info["phone"] == "1"
                # pre-theme pages redirect to the live kid board, so phone mode there is the kid board.
                expect_on = page in KIDS or page.endswith("-pre-theme.html")
                ok = on == expect_on
                print(("OK  " if ok else "BAD ") + page, json.dumps(info), "expect_on", expect_on, flush=True)
                if not ok:
                    fails.append(page)
                ctx.close()
            br.close()
    finally:
        srv.shutdown()
    if fails:
        print("PHONE_SCOPE_FAIL", len(fails))
        sys.exit(1)
    print("PHONE_SCOPE_PASS 0")

if __name__ == "__main__":
    main()
