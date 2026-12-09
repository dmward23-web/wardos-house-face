#!/usr/bin/env python3
"""STRIPCLIP1 · a coming-up title must sit inside its row, whole words only."""
import json, re, shutil, tempfile, threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
import fixture_clock  # IL-037 · cache stamps on the real clock

ROOT = Path(__file__).resolve().parents[2]
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
         ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".jpg": "image/jpeg", ".woff2": "font/woff2"}
READ = r"""() => [...document.querySelectorAll('.consume-ahead-what')].map(e => {
  const row = e.closest('.consume-ahead-row') || e.parentElement;
  return {
    t: (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
    sw: e.scrollWidth,
    row: row ? row.clientWidth : 0,
    over: row ? e.scrollWidth > row.clientWidth + 1 : true
  };
})"""


class H(BaseHTTPRequestHandler):
    def __init__(self, feed, *a, **k):
        self.feed = feed
        super().__init__(*a, **k)
    def log_message(self, *a):
        pass
    def do_GET(self):
        p = self.path.split("?", 1)[0].lstrip("/") or "index.html"
        m = re.match(r"api/private/([a-z-]+)\.json$", p)
        f = (self.feed / ("feed-%s.json" % m.group(1))) if m else (ROOT / p).resolve()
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


LONG = "Shoes on the rack by the front door before the bus and the coat on the hook and the lunchbox in the sink"
def widen(src):
    dest = Path(tempfile.mkdtemp(prefix="stripclip-"))
    shutil.copytree(src, dest, dirs_exist_ok=True)
    week = dest / "feed-kids-week.json"
    raw = week.read_text().replace("Shoes on the rack", LONG)
    week.write_text(raw)
    return dest


def shoot(browser, feed, route):
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), lambda *a, **k: H(feed, *a, **k))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
    page = ctx.new_page()
    page.clock.install(time="2026-12-04T15:30:00-06:00")
    page.goto("%s/%s.html?pfBase=%s&now=2026-12-04T15:30:00-06:00&freeze=1" % (base, route, base), wait_until="domcontentloaded", timeout=30000)
    try:
        page.wait_for_function("() => document.querySelector('.consume-ahead-what')", timeout=12000)
    except Exception:
        pass
    page.wait_for_timeout(600)
    rows = page.evaluate(READ)
    ctx.close()
    httpd.shutdown()
    return rows


def main():
    out = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(**launch_kw(p, headless=True))
        for name in ("day0-dec4", "overflow-r3"):
            feed = widen(ROOT / "scripts/qa/fixtures" / name)
            out[name] = {}
            for route in ("kid-hayes", "kid-harris"):
                out[name][route] = shoot(browser, feed, route)
        browser.close()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
