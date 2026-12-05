#!/usr/bin/env python3
"""KIDNEXT1 · Atlas 7:13 AM Dec 5 (Dan: a kid had basketball that day and the hub tile said "Nothing next").
The feed was right: the kid's today/hottest/upcoming rows carried when "Sat · 1:05" and the full title. hub-compose.js
whenMs() only took startIso or an am/pm time and threw out any row naming a weekday, so every feed row parsed to NaN.
Real browser, paired hub, frozen Saturday 7:04 AM Chicago, neutral fixture in the feed's own row shapes, plus a
day-old feed (asOf yesterday) whose today list must not paint as today. One JSON line."""
import json, os, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(os.environ.get("WARDOS_ROOT") or Path(__file__).resolve().parents[2])
PIN = "now=2026-12-05T07:04:00-06:00&freeze=1"
GAME = "Hayes basketball · Team Blue @ Northside (away)"
WEEK = {"asOfIso": "2026-12-05", "boardStrip": {"time": "1:05", "title": GAME}, "kids": {
    "hayes": {"hottest": {"when": "SAT · 1:05", "what": GAME, "where": "Northside", "badges": []},
              "today": [{"kind": "event", "when": "Sat · 1:05", "what": GAME, "hint": "", "tone": "hot"}],
              "upcoming": [{"when": "Sat 5 · 1:05", "what": GAME, "tone": "hot"}]},
    "ainsley": {"today": [{"kind": "event", "when": "Sat · 10:30", "what": "Ainsley swim · Practice", "tone": "warm"}]},
    "harris": {"upcoming": [{"when": "Fri 4 · 4:00", "what": "Harris reading · Library"},
                            {"when": "Fri · 4:00", "what": "Harris art club · Studio"}]}}}   # KIDNEXT1 MN2 (Alfred): weekday only, no date
# KIDNEXT1 PM (Alfred PR24 #4, Atlas ruling Dec 5): an evening row with no am/pm in today's list
PMWEEK = {"asOfIso": "2026-12-05", "kids": {"hayes": {"today": [{"kind": "event", "when": "Sat · 7:30", "what": "Hayes basketball practice"}]},
                                            "ainsley": {"today": [{"kind": "event", "when": "Sat · 10:30", "what": "Ainsley swim · Practice"}]}}}
CAL = {"status": "live", "fetchedAt": "2026-12-05T07:00:00-06:00", "asOfIso": "2026-12-05",
       "upcomingLeaves": [{"summary": GAME, "title": GAME, "start": "2026-12-05T13:05:00-06:00", "end": "2026-12-05T14:00:00-06:00", "allDay": False}]}


MODE = {"asOf": "2026-12-05", "week": WEEK}


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def log_message(self, *a):
        pass

    def do_GET(self):
        p = self.path.split("?", 1)[0]
        if p.startswith("/api/private/nest"):
            self.send_response(404); self.send_header("Content-Length", "0"); self.end_headers(); return
        if p.endswith("/kids-week.json"):
            b = json.dumps(dict(MODE["week"], asOfIso=MODE["asOf"])).encode()
        elif p.endswith("/cal-live.json") or p.endswith("/cal-months.json"):
            b = json.dumps(CAL).encode()
        elif p.endswith("/private-names.json"):
            b = b"{}"
        else:
            return super().do_GET()
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)


INIT = "try { localStorage.setItem('wardos-private-feed-token', 'kidnext1-fixture-key'); } catch (e) {}"
JS = r"""() => {
  const vis = (el) => { const cs = getComputedStyle(el), r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 1 && r.height > 1; };
  const tiles = {};
  for (const id of ['ainsley', 'hayes', 'harris', 'dan']) {
    const a = document.querySelector('a.tile.' + id);
    if (!a) { tiles[id] = null; continue; }
    const t = a.querySelector('.roster-title'), tm = a.querySelector('.roster-time');
    tiles[id] = { title: t ? t.textContent.trim() : null, time: tm ? tm.textContent.trim() : null, shown: !!(t && vis(t)) };
  }
  const card = document.querySelector('.leaveby.leaveby--hot');
  return { fed: !!(window.WardKids && window.WardKids._data), tiles, day: card && vis(card) ? (card.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200) : null };
}"""


def main():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = srv.server_address[1]
    out = {}
    with sync_playwright() as pw:
        b = pw.chromium.launch(**launch_kw(pw, headless=True))
        for key, look, asof, wk, pin in (("default", "", "2026-12-05", WEEK, PIN), ("classic", "classic", "2026-12-05", WEEK, PIN),
                                          ("stale", "", "2026-12-04", WEEK, PIN),
                                          ("pm0704", "", "2026-12-05", PMWEEK, PIN),
                                          ("pm0900", "", "2026-12-05", PMWEEK, "now=2026-12-05T09:00:00-06:00&freeze=1"),
                                          ("pm1600", "", "2026-12-05", PMWEEK, "now=2026-12-05T16:00:00-06:00&freeze=1"),
                                          ("pm1950", "", "2026-12-05", PMWEEK, "now=2026-12-05T19:50:00-06:00&freeze=1")):
            MODE["asOf"] = asof; MODE["week"] = wk
            ctx = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            ctx.add_init_script(INIT)
            pg = ctx.new_page()
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
            pg.goto("http://127.0.0.1:%d/sheet-index.html?%s&pfBase=http://127.0.0.1:%d%s" % (port, pin, port, "&look=" + look if look else ""),
                    wait_until="domcontentloaded", timeout=60000)
            o = None
            for _ in range(30):
                pg.wait_for_timeout(500)
                o = pg.evaluate(JS)
                if o["fed"] and o["tiles"].get("hayes") and o["tiles"]["hayes"]["title"]:
                    break
            pg.wait_for_timeout(1500)
            o = pg.evaluate(JS)
            o["errors"] = errs
            out[key] = o
            ctx.close()
        b.close()
    srv.shutdown()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
