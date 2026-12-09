#!/usr/bin/env python3
"""COVER1 · the Day card switch must not cover tile time or title text."""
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
PROBE = r"""() => {
  const sw = document.querySelector('.leaveby-switch');
  if (!sw) return { missing: true };
  const sr = sw.getBoundingClientRect();
  const hits = [];
  document.querySelectorAll('.roster-time, .roster-title').forEach((el) => {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || r.width < 2 || r.height < 2) return;
    const ix = Math.min(sr.right, r.right) - Math.max(sr.left, r.left);
    const iy = Math.min(sr.bottom, r.bottom) - Math.max(sr.top, r.top);
    const midX = r.left + r.width / 2, midY = r.top + r.height / 2;
    const top = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, midX)), Math.min(innerHeight - 1, Math.max(0, midY)));
    const covered = !!(top && (top === sw || sw.contains(top)));
    if (ix > 0 && iy > 0 || covered) hits.push((el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40));
  });
  const more = document.querySelector('.lb-more');
  const mr = more ? more.getBoundingClientRect() : null;
  document.querySelectorAll('.leaveby-chip').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const midX = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
    const midY = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
    const top = document.elementFromPoint(midX, midY);
    const over = mr && Math.min(mr.right, r.right) - Math.max(mr.left, r.left) > 0 && Math.min(mr.bottom, r.bottom) - Math.max(mr.top, r.top) > 0;
    if (over || (top && more && (top === more || more.contains(top)))) hits.push('chip ' + (el.textContent || '').trim());
  });
  return { hits, sw: [Math.round(sr.left), Math.round(sr.top), Math.round(sr.right), Math.round(sr.bottom)] };
}"""


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def do_GET(self):
        p = self.path.split("?", 1)[0].lstrip("/") or "index.html"
        m = re.match(r"api/private/([a-z-]+)\.json$", p)
        if m and m.group(1) == "cal-live":
            cal = json.loads((FEED / "feed-cal-live.json").read_text())
            cal["fetchedAt"] = fixture_clock.fresh_iso()
            cal["status"] = "live"
            d = json.dumps(cal).encode()
        elif m:
            f = FEED / ("feed-%s.json" % m.group(1))
            if not f.is_file():
                self.send_error(404)
                return
            d = f.read_bytes()
        else:
            f = (ROOT / p).resolve()
            if not f.is_file() or (ROOT not in f.parents and f != ROOT):
                self.send_error(404)
                return
            d = f.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", TYPES.get(Path(p).suffix, "application/json" if m else "application/octet-stream"))
        self.send_header("Content-Length", str(len(d)))
        self.end_headers()
        try:
            self.wfile.write(d)
        except Exception:
            pass


def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        for w, h in ((1920, 1080), (1280, 800)):
            ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
            ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
            pg = ctx.new_page()
            pg.clock.install(time="2026-12-04T15:30:00-06:00")
            pg.goto(base + "/sheet-index.html?pfBase=%s&now=2026-12-04T15:30:00-06:00&freeze=1" % base, wait_until="domcontentloaded", timeout=30000)
            pg.wait_for_timeout(3000)
            out["%dx%d" % (w, h)] = pg.evaluate(PROBE)
            ctx.close()
        br.close()
    httpd.shutdown()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
