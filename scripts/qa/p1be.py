#!/usr/bin/env python3
"""P1-B through P1-E probes. One JSON line."""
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
EMPTY = {"kids": {"ainsley": {"id": "ainsley", "today": [], "sports": [], "school": []},
                  "hayes": {"id": "hayes", "today": [], "sports": [], "school": []},
                  "harris": {"id": "harris", "today": [], "sports": [], "school": []}}}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def do_GET(self):
        p = self.path.split("?", 1)[0].lstrip("/") or "index.html"
        m = re.match(r"api/private/([a-z-]+)\.json$", p)
        if m and m.group(1) == "kids-week" and "empty=1" in self.path:
            d = json.dumps(EMPTY).encode()
        elif m and m.group(1) == "cal-live":
            cal = json.loads((FEED / "feed-cal-live.json").read_text())
            cal["fetchedAt"] = fixture_clock.fresh_iso()
            cal["status"] = "live"
            d = json.dumps(cal).encode()
        else:
            f = (FEED / ("feed-%s.json" % m.group(1))) if m else (ROOT / p).resolve()
            if not f.is_file() or (not m and ROOT not in f.parents and f != ROOT):
                self.send_error(404)
                return
            d = f.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "application/json" if m else TYPES.get(Path(p).suffix, "application/octet-stream"))
        self.send_header("Content-Length", str(len(d)))
        self.end_headers()
        try:
            self.wfile.write(d)
        except Exception:
            pass


def page(browser, base, path, iso):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
    pg = ctx.new_page()
    pg.clock.install(time=iso)
    pg.goto(base + path, wait_until="domcontentloaded", timeout=30000)
    return ctx, pg


def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        ctx, pg = page(br, base, "/kid-hayes.html?pfBase=%s&now=2026-12-04T15:30:00-06:00&freeze=1" % base, "2026-12-04T15:30:00-06:00")
        pg.wait_for_timeout(2500)
        out["pastLate"] = pg.evaluate("""() => {
          const hero = ((document.querySelector('[data-mount-consume-next]') || {}).innerText || '').replace(/\\s+/g, ' ');
          const ahead = [...document.querySelectorAll('.consume-ahead-row')].map(e => (e.innerText || '').replace(/\\s+/g, ' '));
          const chip = ((document.querySelector('.consume-countdown') || {}).innerText || '').replace(/\\s+/g, ' ');
          return { hero, ahead, chip };
        }""")
        ctx.close()
        ctx, pg = page(br, base, "/kid-hayes.html?pfBase=%s&now=2026-12-04T07:30:00-06:00&freeze=1" % base, "2026-12-04T07:30:00-06:00")
        pg.wait_for_timeout(2500)
        out["pastEarly"] = pg.evaluate("() => (document.body.innerText || '').replace(/\\s+/g, ' ')")
        ctx.close()
        ctx, pg = page(br, base, "/sheet-index.html?pfBase=%s&now=2026-12-04T07:30:00-06:00&freeze=1" % base, "2026-12-04T07:30:00-06:00")
        pg.wait_for_selector(".roster-title", timeout=15000)
        out["tiles"] = pg.evaluate("""() => ['ainsley','hayes','harris'].map(id => {
          const t = document.querySelector('a.tile.' + id);
          return { id, time: ((t && t.querySelector('.roster-time') || {}).textContent || '').trim(), title: ((t && t.querySelector('.roster-title') || {}).textContent || '').trim() };
        })""")
        ctx.close()
        ctx, pg = page(br, base, "/sheet-index.html?pfBase=%s&empty=1&now=2026-12-04T07:30:00-06:00&freeze=1" % base, "2026-12-04T07:30:00-06:00")
        pg.wait_for_timeout(2000)
        out["empty"] = pg.evaluate("""() => [...document.querySelectorAll('.roster-title')].map(e => (e.textContent || '').trim())""")
        ctx.close()
        for iso, key in (("2026-12-04T15:30:00-06:00", "day1530"), ("2026-12-04T20:30:00-06:00", "day2030")):
            ctx, pg = page(br, base, "/sheet-index.html?pfBase=%s&now=%s&freeze=1" % (base, iso.replace("+", "%2B")), iso)
            pg.wait_for_timeout(3000)
            out[key] = pg.evaluate("""() => {
              const host = document.querySelector('.leaveby, [data-live=\"leaveby-layouts\"]') || document.body;
              return (host.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 400);
            }""")
            ctx.close()
        ctx, pg = page(br, base, "/sheet-index.html?pfBase=%s&pfOffline=1&now=2026-12-04T15:30:00-06:00&freeze=1" % base, "2026-12-04T15:30:00-06:00")
        pg.wait_for_timeout(2000)
        out["offline"] = pg.evaluate("""() => {
          const line = document.getElementById('hub-offline-line');
          const shown = !!(line && !line.hidden && getComputedStyle(line).display !== 'none' && line.getBoundingClientRect().height > 1);
          const text = line ? (line.innerText || '') : '';
          let cover = 0;
          document.querySelectorAll('a[href],button,[role=button]').forEach(el => {
            const r = el.getBoundingClientRect();
            if (r.width < 2 || r.height < 2) return;
            const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            if (h && line && (h === line || line.contains(h)) && h !== el && !el.contains(h)) cover += 1;
          });
          return { shown, text, cover };
        }""")
        ctx.close()
        br.close()
    httpd.shutdown()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
