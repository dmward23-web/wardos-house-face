"""STALEOK1 · stale-nobreak: an old, stale, day-lagged, failed or ended-out calendar feed never blanks the hub calendar
(leave-by strip + hub tiles) and never shows an ended event. Small grey "updated h:mm" note past 6 h, weekday past 24 h,
nothing under 6 h, no STALE/offline words, no red. 1920x1080 DPR 1. Synthetic neutral fixtures only. One JSON line."""
import json, os, re, shutil, tempfile, threading
from datetime import datetime, timedelta
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(os.environ.get("WARDOS_ROOT") or Path(__file__).resolve().parents[2])
FX = ROOT / "scripts/qa/fixtures/private"
MUT = os.environ.get("STALENOBREAK_RED", "")
# red controls put back each way the calendar used to break
SRC_MUT = {
  "failclosed": ("house-board-strip.js", "  function calIsFresh(cal, clock) {\n    if (!calUsable(cal)) {",
                 "  function calIsFresh(cal, clock) {\n    if (cal && ageMs(cal) >= CAL_FRESH_MS) return { ok: false, reason: \"red\" };\n    if (!calUsable(cal)) {"),
  # every last-good layer off (the strip's page copy, private-feed's in-memory copy and, since CALX1, the stored
  # money-free extract): failed pulls must then break
  "dropgood": [("house-board-strip.js", "    var use = (!err && calUsable(cal)) ? cal : _lastGoodCal;", "    var use = cal;"),
               ("private-feed.js", "      if (mg && Date.now() - mg.at < MEM_MAX_AGE) {", "      if (false) {"),
               ("private-feed.js", '    lsSet(CALX_KEY, json); return "ok";', '    return "ok";')],
  "ended": ("house-board-strip.js", "      if (ms > nowMs) future.push(ev);\n    }\n    future.sort", "      future.push(ev);\n    }\n    future.sort"),
  # CALX1 (Q1 hardened): the stored money-free extract off, so a reload during a hub outage must break
  "nocalx": ("private-feed.js", '    lsSet(CALX_KEY, json); return "ok";', '    return "ok";'),
  "loudnote": ("house-board-strip.js", "    return \"updated \" + dow + tl;", "    return \"STALE \" + dow + tl;"),
}
FAIL = [False]
CT = lambda s: datetime.fromisoformat(s)
ISO = lambda d: d.isoformat()

def build(now, age_min, ended_only=False, status="live"):
    d = Path(tempfile.mkdtemp(prefix="stalenb-"))
    for f in FX.iterdir():
        m = re.match(r"^([a-z-]+)\.synthetic\.json$", f.name)
        if m: shutil.copy(f, d / ("feed-%s.json" % m.group(1)))
    n = CT(now); f = n - timedelta(minutes=age_min)
    ev = lambda i, title, place, s, mins: {"id": "snb%d" % i, "summary": title, "start": ISO(s), "end": ISO(s + timedelta(minutes=mins)),
                                            "location": place, "busy": True, "allDay": False, "us": False}
    rows = [ev(1, "Ainsley · Team Blue practice", "Bluefield Gym", n - timedelta(hours=2), 60)]
    if not ended_only:
        rows += [ev(2, "Ainsley · Northside Pool swim", "Northside Pool", n + timedelta(hours=2), 60),
                 ev(3, "Ainsley · Bluefield library", "Bluefield Library", n + timedelta(days=1, hours=1), 60),
                 ev(4, "Ainsley · Team Blue game", "Bluefield Gym", n + timedelta(days=3), 90)]
    cal = {"status": status, "tz": "America/Chicago", "source": "synthetic", "error": None, "fetchedAt": ISO(f), "asOfIso": ISO(f)[:10],
           "windowStart": ISO(f), "windowEnd": ISO(f + timedelta(days=2)), "upcomingLeaves": rows, "nextLeave": None, "boardStrip": None}
    (d / "feed-cal-live.json").write_text(json.dumps(cal))
    cm = json.loads((d / "feed-cal-months.json").read_text())   # a kids-home stretch, so the away filter keeps kid rows
    for k in cm["days"]:
        if "2026-11-28" <= k <= "2026-12-20": cm["days"][k]["withDan"] = True
    (d / "feed-cal-months.json").write_text(json.dumps(cm))
    kw = json.loads((d / "feed-kids-week.json").read_text())
    kw["asOfIso"] = ISO(f)[:10]; kw["refreshedAt"] = ISO(f)
    q = [{"summary": r["summary"], "place": r["location"], "startIso": r["start"], "endIso": r["end"], "time": CT(r["start"]).strftime("%-I:%M"),
          "badge": CT(r["start"]).strftime("%a")} for r in rows]
    kw.setdefault("boardStrip", {})
    if not isinstance(kw["boardStrip"], dict): kw["boardStrip"] = {}
    kw["boardStrip"]["queue"] = q
    wk = []
    for i in range(-2, 5):
        day = n + timedelta(days=i)
        wk.append({"when": day.strftime("%a ") + str(day.day) + " · 10:00", "what": ("Past day row" if i < 0 else "Week row " + day.strftime("%a")), "tone": ""})
    kw.setdefault("kids", {}).setdefault("dan", {})["week"] = wk
    (d / "feed-kids-week.json").write_text(json.dumps(kw))
    return d, f

READ = r"""() => {
  const vis = (e) => { if (!e) return false; const c = getComputedStyle(e); return c.visibility !== 'hidden' && c.display !== 'none' && e.getClientRects().length > 0 && !e.closest('[hidden]'); };
  const tx = (e) => e ? (e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim() : '';
  const lb = document.querySelector('.leaveby');
  const notes = [...document.querySelectorAll('[data-cal-updated]')].filter(vis).map((e) => ({ t: tx(e), color: getComputedStyle(e).color }));
  const tile = (s) => tx(document.querySelector(s + ' .hub-tile-micro') || document.querySelector(s));
  return { strip: tx(lb), notes, body: tx(document.body),
           tiles: { ainsley: tile(".tile[data-kid-seed='ainsley']") },
           micro: Object.fromEntries(['ainsley', 'dan'].map((k) => { const m = document.querySelector((k === 'dan' ? '.tile.dan' : ".tile[data-kid-seed='" + k + "']") + ' .tile-micro');
             return [k, m ? (m.textContent || '').replace(/\s+/g, ' ').trim() : null]; })) };
}"""

CASES = [  # name, pin (Chicago), feed age minutes, options
  ("fresh10m", "2026-12-05T09:40:00-06:00", 10, {}),
  ("age6h1m", "2026-12-05T09:40:00-06:00", 361, {}),
  ("age30h", "2026-12-05T09:40:00-06:00", 30 * 60, {}),
  ("age3d", "2026-12-05T09:40:00-06:00", 72 * 60, {}),
  ("statusStale", "2026-12-05T09:40:00-06:00", 45, {"status": "stale"}),
  ("midnightGap", "2026-12-06T00:10:00-06:00", 20, {}),
  ("windowEnd", "2026-12-05T09:40:00-06:00", 30 * 60, {"ended_only": True}),
  ("cacheOnly4h", "2026-12-05T09:40:00-06:00", 10, {"fail_after": 4}),
  ("reloadOutage7h", "2026-12-05T09:40:00-06:00", 10, {"reload_after": 7}),   # CALX1: hub down, page reloaded 7 h later
]

def main():
    res = {}
    only = [x for x in os.environ.get("STALENOBREAK_CASES", "").split(",") if x]
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        for name, now, age, opt in CASES:
            if only and name not in only: continue
            fx, fetched = build(now, age, opt.get("ended_only", False), opt.get("status", "live")); FAIL[0] = False
            class H(SimpleHTTPRequestHandler):
                def log_message(self, *x): pass
                def do_GET(self):
                    pth = self.path.split("?", 1)[0].lstrip("/")
                    if FAIL[0] and re.match(r"api/private/(cal-live|kids-week|cal-months)\.json$", pth): self.send_error(503); return
                    muts = SRC_MUT.get(MUT, []); muts = muts if isinstance(muts, list) else [muts]
                    mine = [m for m in muts if m[0] == pth]
                    if mine:
                        src = (ROOT / pth).read_text()
                        for _, a, b in mine:
                            assert src.count(a) == 1, "red anchor missing: " + MUT; src = src.replace(a, b)
                        body = src.encode(); self.send_response(200); self.send_header("Content-Type", "text/javascript")
                        self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body); return
                    return SimpleHTTPRequestHandler.do_GET(self)
                def translate_path(self, path):
                    path = path.split("?", 1)[0].lstrip("/")
                    m = re.match(r"api/private/([a-z-]+)\.json$", path)
                    return str(fx / ("feed-%s.json" % m.group(1))) if m else str(ROOT / path)
            srv = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
            base = "http://127.0.0.1:%d" % srv.server_address[1]
            c = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, reduced_motion="reduce")
            c.add_init_script("try{localStorage.setItem('wardos-private-feed-token','stalenb-fixture-key')}catch(e){}")
            pg = c.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
            start = now
            if opt.get("fail_after"):  # page loads a fresh feed, then every pull fails for 30 h of wall time
                pg.clock.install(time=start)
            else:
                pg.clock.install(time=start)
            url = "%s/sheet-index.html?hub=classic&pfBase=%s" % (base, base)
            pg.goto(url, wait_until="domcontentloaded")
            try: pg.wait_for_function("() => { const l = document.querySelector('.leaveby'); return l && /\\S/.test(l.textContent); }", timeout=30000)
            except Exception as e: res[name] = {"error": "strip never painted " + str(e)[:120], "errs": errs}; c.close(); srv.shutdown(); continue
            pg.wait_for_timeout(2500)
            if opt.get("fail_after"):
                pg.evaluate("() => { for (const k of Object.keys(localStorage)) if (k.indexOf('wardos-private:') === 0) localStorage.removeItem(k); }")
                FAIL[0] = True
                pg.clock.fast_forward(opt["fail_after"] * 3600000); pg.clock.run_for(70000)
                pg.wait_for_timeout(1500)
            if opt.get("reload_after"):  # CALX1 · in-memory copy gone; only the stored money-free extract can keep the calendar up
                FAIL[0] = True
                pg.clock.fast_forward(opt["reload_after"] * 3600000)
                pg.reload(wait_until="domcontentloaded")
                try: pg.wait_for_function("() => { const l = document.querySelector('.leaveby'); return l && /\\S/.test(l.textContent); }", timeout=30000)
                except Exception: pass
                pg.wait_for_timeout(2500)
            r = pg.evaluate(READ); r["errs"] = errs; r["fetched"] = ISO(fetched)
            if os.environ.get("STALENOBREAK_SHOTS"): pg.screenshot(path=str(Path(os.environ["STALENOBREAK_SHOTS"]) / ("stalenb-%s.png" % name)))
            res[name] = r; c.close(); srv.shutdown(); shutil.rmtree(fx, ignore_errors=True)
        br.close()
    print(json.dumps(res))

main()
