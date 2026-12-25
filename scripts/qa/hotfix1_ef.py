"""HOTFIX1 (e) + (f) (Atlas 4:13 PM Dec 8 2026; dedicated reds asked by Atlas 5:49 PM). Real browser on the Dec 4 day0 fixture
(p1fj) with one neutral all-day row (Qzday outing, midnight to midnight, no allDay flag, as the live feed stamps it) added to a
boy's today list and the Dad list.
(e) the boy's board hero never reads "12:00 AM" or "NOW" for that row, and shows no countdown for it.
(f) the hub Dad tile never repeats the row the boy's tile already shows.
Usage: python3 scripts/qa/hotfix1_ef.py -> one JSON line (counts and booleans only)."""
import sys, json, os, threading
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1fj
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer

TAG = "Qzday outing"
BOY, DAD = "hayes", "dan"
TIMES = [("noon", "2026-12-04T12:00:00-06:00"), ("night", "2026-12-04T21:30:00-06:00")]

def add_row(body):
    row = {"kind": "event", "when": "Today · All day", "what": TAG, "hint": "", "tone": "act",
           "startIso": "2026-12-04T00:00:00-06:00", "endIso": "2026-12-05T00:00:00-06:00"}
    kids = body.get("kids") or {}
    n = 0
    for k in (BOY, DAD):
        if k in kids:
            kids[k].setdefault("today", []).insert(0, dict(row)); n += 1
    return n

def open_with_row(br, base, path, iso):
    ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
    hit = []
    def h(route):
        r = route.fetch()
        try:
            body = r.json(); hit.append(add_row(body)); route.fulfill(response=r, body=json.dumps(body))
        except Exception:
            route.fulfill(response=r)
    ctx.route("**/api/private/kids-week.json*", h)
    pg = ctx.new_page()
    pg.clock.install(time=iso)
    pg.goto(base + path, wait_until="domcontentloaded", timeout=30000)
    return ctx, pg, hit

HERO = """(tag) => {
  const hero = document.querySelector('[data-mount-consume-next]');
  if (!hero) return { hero: false };
  const name = (hero.querySelector('.consume-hero-name') || {}).textContent || '';
  const when = ((hero.querySelector('.consume-hero-when') || {}).textContent || '').trim();
  const cd = hero.querySelector('.consume-countdown');
  const isRow = name.indexOf(tag) >= 0;
  return { hero: true, isRow, badClock: isRow && /12:00\\s*AM|\\bNOW\\b/i.test(when), countdown: isRow && !!(cd && (cd.textContent || '').trim()),
           heroText: /12:00\\s*AM\\s*·\\s*NOW/i.test(hero.innerText || '') };
}"""
TILES = """([boy, dad, tag]) => {
  const t = id => { const a = document.querySelector('a.tile.' + id); if (!a) return null;
    return { title: ((a.querySelector('.roster-title') || {}).textContent || '').trim(), time: ((a.querySelector('.roster-time') || {}).textContent || '').trim() }; };
  const b = t(boy), d = t(dad);
  if (!b || !d) return { tiles: false };
  return { tiles: true, boyHasRow: b.title.indexOf(tag) >= 0, dadHasRow: d.title.indexOf(tag) >= 0,
           dadRepeats: !!b.title && b.title === d.title && b.time === d.time, dadEmpty: !d.title,
           boyTimed: !!b.title && b.title.indexOf(tag) < 0 && /\\d:\\d\\d/.test(b.time || "") };   /* ROUND1B · IL-001: a timed row wins the boy tile */
}"""

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        for tn, iso in TIMES:
            q = "pfBase=%s&now=%s&freeze=1" % (base, iso.replace("+", "%2B"))
            ctx, pg, hit = open_with_row(br, base, "/kid-%s.html?%s" % (BOY, q), iso)
            errs = []; pg.on("pageerror", lambda e: errs.append(1))
            pg.wait_for_timeout(3000)
            r = pg.evaluate(HERO, TAG); r["added"] = sum(hit); r["errors"] = len(errs); out["e_" + tn] = r
            ctx.close()
            ctx, pg, hit = open_with_row(br, base, "/sheet-index.html?%s" % q, iso)
            errs = []; pg.on("pageerror", lambda e: errs.append(1))
            pg.wait_for_timeout(3500)
            r = pg.evaluate(TILES, [BOY, DAD, TAG]); r["added"] = sum(hit); r["errors"] = len(errs); out["f_" + tn] = r
            ctx.close()
        br.close()
    httpd.shutdown()
    print(json.dumps(out))

if __name__ == "__main__":
    main()
