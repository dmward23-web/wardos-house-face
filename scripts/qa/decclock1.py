#!/usr/bin/env python3
"""DECCLOCK1 · vistap's --now must also install the browser clock.
Prints one JSON line from Dad's Up next kicker and the first week-grid day."""
import json, re, threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
import fixture_clock  # IL-037 · cache stamps on the real clock

ROOT = Path(__file__).resolve().parents[2]
FEED = ROOT / "scripts/qa/fixtures/day0-dec4"
NOW = "2026-12-04T07:30:00-06:00"
HARNESS = (ROOT / "scripts/qa/vistap_gate.py").read_text()
USES_CLOCK = "clock.install" in HARNESS
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
         ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".jpg": "image/jpeg", ".woff2": "font/woff2"}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def do_GET(self):
        p = self.path.split("?", 1)[0].lstrip("/") or "index.html"
        m = re.match(r"api/private/([a-z-]+)\.json$", p)
        f = (FEED / ("feed-%s.json" % m.group(1))) if m else (ROOT / p).resolve()
        if not f.is_file() or (not m and ROOT not in f.parents and f != ROOT):
            self.send_error(404)
            return
        d = f.read_bytes()
        if m:
            d = fixture_clock.restamp_bytes(d)  # IL-037 · cache stamps on the real clock
        self.send_response(200)
        self.send_header("Content-Type", TYPES.get(f.suffix, "application/octet-stream"))
        self.send_header("Content-Length", str(len(d)))
        self.end_headers()
        try:
            self.wfile.write(d)
        except Exception:
            pass


httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d" % httpd.server_address[1]
out = {"clock": USES_CLOCK}
with sync_playwright() as p:
    br = p.chromium.launch(**launch_kw(p, headless=True))
    c = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    c.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
    pg = c.new_page()
    if USES_CLOCK:
        pg.clock.install(time=NOW)
    pg.goto("%s/sheet-dan.html?pfBase=%s&now=%s&freeze=1" % (base, base, NOW.replace("+", "%2B")), wait_until="domcontentloaded", timeout=30000)
    pg.wait_for_function("() => document.querySelector('.ds-day .ds-dd')", timeout=15000)
    pg.wait_for_timeout(500)
    out.update(pg.evaluate("""() => {
      const day = document.querySelector('.ds-day');
      return {
        kick: ((document.querySelector('.ds-kick') || {}).textContent || '').replace(/\\s+/g, ' ').trim(),
        name: ((day && day.querySelector('.ds-dn') || {}).textContent || '').replace(/\\s+/g, ' ').trim(),
        num: ((day && day.querySelector('.ds-dd') || {}).textContent || '').replace(/\\s+/g, ' ').trim()
      };
    }"""))
    br.close()
httpd.shutdown()
print(json.dumps(out))
