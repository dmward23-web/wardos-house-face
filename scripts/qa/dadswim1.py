"""DADSWIM1 (Dan photo, Tue Dec 22 2026). The hub's Dad tile read "Wed 4:25 PM Swim" while today's 4:25 swim was still ahead:
HOTFIX1 (f) set today's row aside because Ainsley's tile showed it, so the tile fell through to tomorrow's. Real browser on
sheet-index.html at 1920x1080 with synthetic kids-week, cal-live and cal-months feeds. Usage: python3 scripts/qa/dadswim1.py"""
import sys, json, os, threading
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1fj
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer

SWIM = "Ainsley swim \u00b7 Coach Q"

def row(dow, day):
    return {"kind": "event", "when": dow + " \u00b7 4:25", "what": SWIM, "tone": "hot",
            "startIso": "2026-12-%sT22:25:00.000Z" % day, "endIso": "2026-12-%sT00:20:00.000Z" % (int(day) + 1)}

def ev(day):
    return {"id": "swim" + day, "summary": SWIM, "start": "2026-12-%sT16:25:00-06:00" % day, "end": "2026-12-%sT18:20:00-06:00" % day, "allDay": False}

def feeds(today):
    stamp = "2026-12-22T12:00:00-06:00"
    mine = ([row("Tue", "22")] if today else [])
    kids = {"ainsley": {"today": mine, "upcoming": [row("Wed", "23")]}, "hayes": {"today": []}, "harris": {"today": []},
            "dan": {"today": list(mine), "week": []}}
    leaves = ([ev("22")] if today else []) + [ev("23")]
    days = {"2026-12-%02d" % d: {"withDan": True, "items": []} for d in range(18, 32)}
    return {"kids-week": {"asOfIso": "2026-12-22", "asOf": "2026-12-22", "refreshedAt": stamp, "kids": kids, "boardStrip": {"queue": []}},
            "cal-live": {"status": "live", "fetchedAt": stamp, "asOfIso": "2026-12-22", "upcomingLeaves": leaves, "boardStrip": {"queue": []}},
            "cal-months": {"status": "live", "generatedAt": stamp, "tz": "America/Chicago", "days": days}}

def run(br, base, today):
    ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
    data = feeds(today)
    hit = []
    def serve(name):
        def h(route):
            hit.append(name)
            route.fulfill(status=200, content_type="application/json", body=json.dumps(data[name]))
        return h
    for name in data:
        ctx.route("**/api/private/%s.json*" % name, serve(name))
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    iso = "2026-12-22T13:15:00-06:00"
    pg.clock.install(time=iso)
    pg.goto(base + "/sheet-index.html?pfBase=%s&now=%s&freeze=1" % (base, iso), wait_until="domcontentloaded", timeout=30000)
    pg.wait_for_timeout(3500)
    out = pg.evaluate("""() => { const t = id => { const a = document.querySelector('a.tile.' + id); if (!a) return null;
        return { time: ((a.querySelector('.roster-time') || {}).textContent || '').trim(), title: ((a.querySelector('.roster-title') || {}).textContent || '').trim() }; };
        return { dad: t('dan'), ainsley: t('ainsley') }; }""")
    out["errors"] = len(errs)
    out["feeds"] = sorted(set(hit))
    shot = os.environ.get("DADSWIM1_SHOT")
    if shot and today:
        pg.screenshot(path=shot)
    ctx.close()
    return out

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        out = {"today": run(br, base, True), "tomorrow": run(br, base, False)}
        br.close()
    httpd.shutdown()
    print(json.dumps(out))

if __name__ == "__main__":
    main()
