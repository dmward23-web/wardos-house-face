#!/usr/bin/env python3
"""P1-F through P1-J. One JSON line."""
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
LONG = ("Tree farm trip and cocoa blankets " * 12).strip()


def cal(events):
    return {"status": "live", "fetchedAt": fixture_clock.fresh_iso(), "asOfIso": "2026-12-04", "upcomingLeaves": events}


def week():
    data = json.loads((FEED / "feed-kids-week.json").read_text())
    for kid in data.get("kids", {}).values():
        for q in kid.get("quests") or []:
            if str(q.get("id", "")).endswith("empty"):
                q["what"] = "Empty the dishwasher"
            if str(q.get("id", "")).endswith("postgame"):
                q["what"] = "Put sports gear away"
    return data


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def do_GET(self):
        p = self.path.split("?", 1)[0].lstrip("/") or "index.html"
        m = re.match(r"api/private/([a-z-]+)\.json$", p)
        d = None
        if m and m.group(1) == "kids-week":
            payload = week()
            if "empty=1" in self.path or "stress=1" in self.path:
                payload["leaveBys"] = []
                payload.setdefault("kids", {}).pop("dan", None)
            d = json.dumps(payload).encode()
        elif m and m.group(1) == "cal-live":
            if "empty=1" in self.path:
                d = json.dumps(cal([])).encode()
            elif "stress=1" in self.path:
                d = json.dumps(cal([{"summary": LONG, "start": "2026-12-04T16:00:00-06:00"}])).encode()
            else:
                payload = json.loads((FEED / "feed-cal-live.json").read_text())
                payload["fetchedAt"] = fixture_clock.fresh_iso()
                payload["status"] = "live"
                d = json.dumps(payload).encode()
        else:
            f = (ROOT / p).resolve()
            if not f.is_file() or ROOT not in f.parents and f != ROOT:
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


def open_page(browser, base, path, iso):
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
    q = "pfBase=%s&now=2026-12-04T07:30:00-06:00&freeze=1" % base
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        labels = {}
        for route in ("sheet-chores", "kid-hayes"):
            ctx, pg = open_page(br, base, "/%s.html?%s" % (route, q), "2026-12-04T07:30:00-06:00")
            pg.wait_for_timeout(2500)
            labels[route] = pg.evaluate("""() => [...document.querySelectorAll('.what')].map(e => (e.textContent || '').replace(/\\s+/g, ' ').trim()).filter(Boolean)""")
            ctx.close()
        out["labels"] = labels
        orders = {}
        for iso, key in (("2026-12-04T07:30:00-06:00", "am"), ("2026-12-04T15:30:00-06:00", "pm")):
            ctx, pg = open_page(br, base, "/kid-hayes.html?pfBase=%s&now=%s&freeze=1" % (base, iso.replace("+", "%2B")), iso)
            pg.wait_for_timeout(2500)
            orders[key] = pg.evaluate("""() => [...document.querySelectorAll('.quest-days, .chore')].map(row => [...row.querySelectorAll('.day-tap')].map(b => b.getAttribute('data-day-iso'))).filter(a => a.length)""")
            ctx.close()
        out["order"] = orders
        ctx, pg = open_page(br, base, "/sheet-dan.html?%s" % q, "2026-12-04T07:30:00-06:00")
        pg.wait_for_selector("a.ds-pair-btn", timeout=15000)
        out["spotify"] = pg.evaluate("""() => {
          const el = document.querySelector('a.ds-pair-btn');
          const c = getComputedStyle(el).color;
          const m = c.match(/\\d+/g).map(Number);
          function lin(v){ v/=255; return v<=0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); }
          function L(rgb){ return 0.2126*lin(rgb[0]) + 0.7152*lin(rgb[1]) + 0.0722*lin(rgb[2]); }
          const paper = [0xff, 0xd3, 0x6b];
          const a = L(m), b = L(paper);
          return { color: c, ratio: (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05) };
        }""")
        ctx.close()
        for flag, key, events in (
            ("empty", "empty", []),
            ("stress", "stress", [{"summary": LONG, "start": "2026-12-04T16:00:00-06:00"}]),
        ):
            ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            fixture = json.dumps(cal(events))
            ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}\nwindow.__wardosFixture = %s;" % fixture)
            pg = ctx.new_page()
            pg.clock.install(time="2026-12-04T15:30:00-06:00")
            pg.goto(base + "/sheet-dan.html?pfBase=%s&wardos-test=1&now=2026-12-04T15:30:00-06:00&freeze=1" % base, wait_until="domcontentloaded", timeout=30000)
            pg.wait_for_timeout(2500)
            out[key] = pg.evaluate("""() => {
              const panel = document.querySelector('.panel');
              const days = [...document.querySelectorAll('.ds-day')].map(el => {
                const r = el.getBoundingClientRect();
                return { iso: el.getAttribute('data-ds-day'), top: Math.round(r.top), left: Math.round(r.left) };
              });
              const foot = document.querySelector('[data-ds-foot]');
              const fs = foot ? getComputedStyle(foot) : null;
              return {
                clip: panel ? panel.scrollWidth > panel.clientWidth + 1 : true,
                sw: panel ? panel.scrollWidth : 0,
                cw: panel ? panel.clientWidth : 0,
                days: days,
                foot: !foot || !!foot.textContent.trim() || foot.hidden || (fs && (fs.display === 'none' || foot.getBoundingClientRect().height < 1))
              };
            }""")
            ctx.close()
        jars = {}
        for route in ("kid-hayes", "kid-harris"):
            ctx, pg = open_page(br, base, "/%s.html?%s" % (route, q), "2026-12-04T07:30:00-06:00")
            pg.wait_for_timeout(2500)
            jars[route] = pg.evaluate("""() => {
              const cue = document.querySelector('.prism-jar-cue');
              const plus = [...document.querySelectorAll('.prism-jar-plus, .saves-plus')].filter(el => {
                const s = getComputedStyle(el);
                const r = el.getBoundingClientRect();
                return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 1 && r.height > 1;
              }).map(el => el.className);
              return { cue: cue ? (cue.textContent || '') : '', plus: plus, stage: document.documentElement.getAttribute('data-wardos-stage') };
            }""")
            ctx.close()
        out["jars"] = jars
        br.close()
    httpd.shutdown()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
