#!/usr/bin/env python3
"""DANTRUNC1 · Dad's 4-day cards at 1920x1080. Titles must be readable, not a 35px ellipsis."""
import json, re, sys, threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[2]
FEED = ROOT / "scripts/qa/fixtures/dantrunc-long"
sys.path.insert(0, str(ROOT / "scripts/qa"))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
import fixture_clock  # IL-037 · cache stamps on the real clock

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

srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d" % srv.server_address[1]
now = "2026-12-04T07:30:00-06:00"
PROBE = r"""() => {
  const cards = [...document.querySelectorAll('.ds-day:not(.is-first)')];
  const rows = cards.flatMap(card => [...card.querySelectorAll('.ds-rw')].map(e => {
    const c = getComputedStyle(e);
    const time = e.parentElement && e.parentElement.querySelector('.ds-rt');
    const tr = time ? time.getBoundingClientRect() : null;
    const rr = e.getBoundingClientRect();
    return {
      t: (e.textContent || '').trim().slice(0, 40),
      cw: e.clientWidth,
      sw: e.scrollWidth,
      cut: c.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1,
      timeAbove: !!(tr && tr.bottom <= rr.top + 2)
    };
  }));
  const moreEl = document.querySelector('.ds-day:not(.is-first) .ds-more');
  return {
    rows: rows.length,
    cut: rows.filter(r => r.cut).length,
    narrow: rows.filter(r => r.cw < 80).length,
    timeAbove: rows.length > 0 && rows.every(r => r.timeAbove),
    more: moreEl ? (moreEl.textContent || '').replace(/\s+/g, ' ').trim() : ''
  };
}"""
with sync_playwright() as p:
    br = p.chromium.launch(**launch_kw(p, headless=True))
    c = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, screen={"width": 1920, "height": 1080})
    c.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
    pg = c.new_page()
    pg.goto("%s/sheet-dan.html?pfBase=%s&now=%s&freeze=1" % (base, base, now.replace("+", "%2B")), wait_until="domcontentloaded", timeout=30000)
    pg.wait_for_function("() => document.querySelectorAll('.ds-day:not(.is-first) .ds-rw').length >= 1", timeout=15000)
    closed = pg.evaluate(PROBE)
    opened = pg.evaluate("""() => {
      const hit = [...document.querySelectorAll('.ds-rw')].find(e => (e.textContent || '').indexOf('WIDETITLE') >= 0);
      const card = hit && hit.closest('.ds-day');
      if (!card) return {opened: false, cut: 0, clipped: 0, more: '', n: 0, long: false};
      const iso = card.getAttribute('data-ds-day');
      card.click();
      const now = document.querySelector('[data-ds-day="' + iso + '"]');
      if (!now) return {opened: false, cut: 0, clipped: 0, more: '', n: 0, long: false};
      const rows = [...now.querySelectorAll('.ds-rw')];
      const cut = rows.filter(e => getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1).length;
      const clipped = rows.filter(e => e.scrollHeight > e.clientHeight + 1).length;
      const more = ((now.querySelector('.ds-more') || {}).textContent || '').replace(/\\s+/g, ' ').trim();
      const long = rows.some(e => (e.textContent || '').indexOf('WIDETITLE') >= 0);
      return {opened: now.classList.contains('is-open'), cut: cut, clipped: clipped, more: more, n: rows.length, long: long};
    }""")
    br.close()
srv.shutdown()
print(json.dumps({"closed": closed, "opened": opened}))
