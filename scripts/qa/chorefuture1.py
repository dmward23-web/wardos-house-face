#!/usr/bin/env python3
"""CHOREFUTURE1 · future days stay blocked, Friday evening still marks Friday, and the chores sheet matches."""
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
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
         ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".jpg": "image/jpeg", ".woff2": "font/woff2"}
READ = r"""() => ({
  line: (document.body.innerText || '').includes('New week at midnight'),
  taps: [...document.querySelectorAll('.day-tap')].map(b => ({
    iso: b.getAttribute('data-day-iso') || '',
    cls: b.className,
    dis: b.getAttribute('aria-disabled') || '',
    off: !!b.disabled,
    grey: parseFloat(getComputedStyle(b).opacity) < 0.7
  })),
  store: JSON.stringify(localStorage)
})"""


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


def load(page, base, path, iso):
    page.clock.install(time=iso)
    page.goto(base + path + "?pfBase=" + base + "&freeze=1", wait_until="domcontentloaded", timeout=30000)
    page.wait_for_timeout(2500)
    try:
        page.wait_for_function("() => document.querySelector('.day-tap, .week-ahead')", timeout=12000)
    except Exception:
        pass


def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
        page = ctx.new_page()
        load(page, base, "/kid-hayes.html", "2026-12-04T15:30:00-06:00")
        before = page.evaluate(READ)
        page.evaluate("""() => {
          document.querySelectorAll('.day-tap').forEach(b => {
            if ((b.getAttribute('data-day-iso') || '') > '2026-12-04') b.click();
          });
        }""")
        page.wait_for_timeout(300)
        after = page.evaluate(READ)
        out["fri"] = {"before": before, "after": after}
        ctx.close()
        ctx2 = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        ctx2.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
        page2 = ctx2.new_page()
        load(page2, base, "/kid-hayes.html", "2026-12-03T10:00:00-06:00")
        page2.evaluate("""() => {
          const b = [...document.querySelectorAll('.day-tap')].find(el => el.getAttribute('data-day-iso') === '2026-12-03');
          if (b) b.click();
        }""")
        page2.wait_for_timeout(300)
        out["thu"] = page2.evaluate(READ)
        ctx2.close()
        for label, path, iso in (
            ("sheetFri", "/sheet-chores.html", "2026-12-04T15:30:00-06:00"),
            ("friEve", "/kid-hayes.html", "2026-12-04T19:30:00-06:00"),
            ("sheetEve", "/sheet-chores.html", "2026-12-04T19:30:00-06:00"),
            ("satKid", "/kid-hayes.html", "2026-12-05T00:05:00-06:00"),
            ("satSheet", "/sheet-chores.html", "2026-12-05T00:05:00-06:00"),
        ):
            ctxN = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            ctxN.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
            pg = ctxN.new_page()
            load(pg, base, path, iso)
            snap = pg.evaluate(READ)
            if label in ("friEve", "sheetEve"):
                pg.evaluate("""() => {
                  const b = [...document.querySelectorAll('.day-tap')].find(el => el.getAttribute('data-day-iso') === '2026-12-04');
                  if (b) b.click();
                }""")
                pg.wait_for_timeout(300)
                snap = {"before": snap, "after": pg.evaluate(READ)}
            if label in ("satKid", "satSheet"):
                pg.evaluate("""() => {
                  const b = [...document.querySelectorAll('.day-tap')].find(el => (el.getAttribute('data-day-iso') || '') > '2026-12-05');
                  if (b) b.click();
                }""")
                pg.wait_for_timeout(300)
                snap = {"before": snap, "after": pg.evaluate(READ)}
            out[label] = snap
            ctxN.close()
        br.close()
    httpd.shutdown()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
