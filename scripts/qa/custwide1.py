#!/usr/bin/env python3
"""CUSTWIDE1 · Alfred PR24 #1 (Dec 5): 13 of 18 custody phrasings in a kid's today list painted on the hub kid tile
(KIDNEXT1 lifts today rows) and on kid-hayes.html. Real browser, paired hub, neutral fixture, frozen Saturday 7:04 AM.
Every custody row sits at 9:00, before the 1:05 game, so any one that survives the law becomes the tile's next.
Must-keep rows (Mother's Day, a parent's birthday, swaps and exchanges that are not about the kids) must still paint.
One JSON line."""
import json, os, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(os.environ.get("WARDOS_ROOT") or Path(__file__).resolve().parents[2])
PIN = "now=2026-12-05T07:04:00-06:00&freeze=1"
GAME = "Hayes basketball · Team Blue @ Northside (away)"
CUSTODY = ["Hayes to Mom's for the weekend", "Hayes at Mom's", "Drop Hayes at mom's", "Hayes back from Mom's",
           "Hayes overnight at Mom's", "Hayes to Dad's", "Kids to Mom's 5pm", "Hayes handoff", "Exchange kids at school",
           "Hayes pickup from Mom", "Hayes w/ Mom", "Hayes Mom weekend", "Hayes to mother's", "Hayes swap weekend",
           "Hayes court date", "Hayes mediation", "Hayes GAL visit", "Hayes parenting time"]
KEEP = ["Hayes Mother's Day card craft", "Hayes Mom's birthday dinner", "Hayes Father's Day breakfast",
        "Hayes swap shoes for cleats", "Hayes exchange library books", "Hayes weekend Lego build"]
SENT_C = ["Qc%02d" % i for i in range(len(CUSTODY))]
SENT_K = ["Qk%02d" % i for i in range(len(KEEP))]


def week(rows):
    today = rows + [{"kind": "event", "when": "Sat · 1:05", "what": GAME, "where": "Northside", "tone": "hot"}]
    return {"asOfIso": "2026-12-05", "kids": {"hayes": {"today": today, "upcoming": [{"when": "Sat 5 · 1:05", "what": GAME, "tone": "hot"}]},
                                              "harris": {"today": []}, "ainsley": {"today": []}}}


SCEN = {
    # every custody phrasing at once, all at 9:00 and before the game; one survivor takes the tile
    "custody": week([{"kind": "event", "when": "Sat · 9:00", "what": t + " " + s} for t, s in zip(CUSTODY, SENT_C)]),
    # the same phrasings in other fields of the row (the title is neutral): notes, where, hint
    "fields": week([{"kind": "event", "when": "Sat · 8:%02d" % (10 + i), "what": "Hayes plan " + s, k: t}
                    for i, (t, s, k) in enumerate(zip(CUSTODY, SENT_C, ["notes", "where", "hint"] * 6))]),
    # must-keep rows: the soonest one is the tile's next, and kid-hayes shows them
    "keep": week([{"kind": "event", "when": "Sat · 9:%02d" % (10 + i), "what": t + " " + s} for i, (t, s) in enumerate(zip(KEEP[:3], SENT_K[:3]))]),
    "keep2": week([{"kind": "event", "when": "Sat · 9:%02d" % (10 + i), "what": t + " " + s} for i, (t, s) in enumerate(zip(KEEP[3:], SENT_K[3:]))]),
}
CAL = {"status": "live", "fetchedAt": "2026-12-05T07:00:00-06:00", "asOfIso": "2026-12-05", "upcomingLeaves": []}
MODE = {"week": SCEN["custody"]}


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
            b = json.dumps(MODE["week"]).encode()
        elif p.endswith("/cal-live.json") or p.endswith("/cal-months.json"):
            b = json.dumps(CAL).encode()
        elif p.endswith("/private-names.json"):
            b = b"{}"
        else:
            return super().do_GET()
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)


INIT = "try { localStorage.setItem('wardos-private-feed-token', 'custwide1-fixture-key'); } catch (e) {}"
JS = r"""() => {
  const t = document.querySelector('a.tile.hayes .roster-title'), tm = document.querySelector('a.tile.hayes .roster-time');
  return { fed: !!(window.WardKids && window.WardKids._data), hayes: t ? { title: t.textContent.trim(), time: tm ? tm.textContent.trim() : '' } : null,
           body: (document.body.innerText || '').replace(/\s+/g, ' '),
           attrs: [...document.querySelectorAll('[aria-label],[title],[alt]')].map(e => (e.getAttribute('aria-label') || '') + ' ' + (e.getAttribute('title') || '') + ' ' + (e.getAttribute('alt') || '')).join(' ') };
}"""


def main():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = srv.server_address[1]
    out = {}
    with sync_playwright() as pw:
        b = pw.chromium.launch(**launch_kw(pw, headless=True))
        for sc in SCEN:
            MODE["week"] = SCEN[sc]
            for page in ("sheet-index.html", "kid-hayes.html"):
                ctx = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
                ctx.add_init_script(INIT)
                pg = ctx.new_page()
                errs = []
                pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
                pg.goto("http://127.0.0.1:%d/%s?%s&pfBase=http://127.0.0.1:%d" % (port, page, PIN, port), wait_until="domcontentloaded", timeout=60000)
                o = None
                for _ in range(24):
                    pg.wait_for_timeout(500)
                    o = pg.evaluate(JS)
                    if "Northside" in o["body"] or (o["hayes"] and o["hayes"]["title"] not in ("", "Nothing next")):
                        break
                pg.wait_for_timeout(1200)
                o = pg.evaluate(JS)
                txt = o["body"] + " " + o["attrs"]
                o = {"fed": o["fed"], "hayes": o["hayes"], "game": "Northside" in o["body"],
                     "leaks": [s for s in SENT_C if s in txt], "kept": [s for s in SENT_K if s in o["body"]], "errors": errs}
                out["%s|%s" % (sc, page)] = o
                ctx.close()
        b.close()
    srv.shutdown()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
