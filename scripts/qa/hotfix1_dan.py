"""HOTFIX1 (a) (Atlas 4:13 PM Dec 8 2026) · the wall Dad seat shows every row: no "+N more" cut in This week, no "..." cut in
Next 24 hours, every week card draws each of its rows, and no seat text drops under the 16 px wall floor.
Real browser on the Dec 4 day0 fixture (p1fj), day and night, 1920x1080. Usage: python3 scripts/qa/hotfix1_dan.py -> one JSON line."""
import sys, json, os, threading
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1fj
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer
from datetime import datetime, timedelta

# torture row (neutral Qz title): a long, many-word title on the next timed stop, so a "..." cut in Next 24 hours shows up
LONG = "Qzrow practice block at Northside with the long gear bag, the water jug, the spare shoes, the warm coat and the snack box for the ride back home \u00b7 7:05-8:05"

def stretch(body, iso):
    now = datetime.fromisoformat(iso)
    found = []
    def walk(o):
        if isinstance(o, dict):
            st = o.get("start")
            if isinstance(st, str) and "T" in st and not o.get("allDay") and isinstance(o.get("summary"), str):
                try:
                    t = datetime.fromisoformat(st.replace("Z", "+00:00"))
                    if now < t <= now + timedelta(hours=24): found.append((t, id(o), o))
                except ValueError: pass
            for v in o.values(): walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    walk(body)
    found.sort(key=lambda x: (x[0], x[1]))
    # the earliest stop is the Up next card; Next 24 hours starts after it, so stretch the second stop
    if len(found) < 2: return False
    found[1][2]["summary"] = LONG
    return True

def open_long(br, base, path, iso):
    ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
    hit = []
    def h(route):
        r = route.fetch()
        try:
            body = r.json(); hit.append(stretch(body, iso)); route.fulfill(response=r, body=json.dumps(body))
        except Exception:
            route.fulfill(response=r)
    ctx.route("**/*cal-live*", h)
    pg = ctx.new_page()
    pg.clock.install(time=iso)
    pg.goto(base + path, wait_until="domcontentloaded", timeout=30000)
    return ctx, pg, hit

TIMES = [("day", "2026-12-04T12:00:00-06:00"), ("night", "2026-12-04T21:30:00-06:00")]
PROBE = """() => {
  const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) === 0 || a.hidden) return false; }
    const r = e.getBoundingClientRect(); return r.width >= 1 && r.height >= 1; };
  const seat = document.querySelector('[data-dad-seat]');
  if (!seat) return { seat: false };
  const txt = seat.innerText || '';
  const more = [...seat.querySelectorAll('.ds-more')].filter(vis).length + (txt.match(/\\+\\s?\\d+\\s+more/g) || []).length;
  const cutTitle = [...seat.querySelectorAll('.ds-sw, .ds-rw')].filter(vis).filter(e => { const c = getComputedStyle(e);
    const clamp = c.webkitLineClamp && c.webkitLineClamp !== 'none' && c.webkitLineClamp !== 'unset';
    return (clamp && e.scrollHeight > e.clientHeight + 1) || (c.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1); }).length;
  const days = [...seat.querySelectorAll('.ds-day')].filter(vis);
  const shortDays = days.filter(d => [...d.querySelectorAll('.ds-row')].filter(vis).length < Math.min(Number(d.dataset.dsN || 0), 9)).length;
  const small = [...seat.querySelectorAll('.ds-rt, .ds-rw, .ds-st, .ds-sw')].filter(vis).filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).length;
  return { seat: true, days: days.length, rows: days.reduce((n, d) => n + d.querySelectorAll('.ds-row').length, 0), more, cutTitle, shortDays, small };
}"""

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        for tn, iso in TIMES:
            ctx, pg = p1fj.open_page(br, base, "/sheet-dan.html?pfBase=%s&now=%s&freeze=1" % (base, iso.replace("+", "%2B")), iso)
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
            pg.wait_for_timeout(3500)
            r = pg.evaluate(PROBE); r["errors"] = len(errs); out[tn] = r
            ctx.close()
        tn, iso = TIMES[0]
        ctx, pg, hit = open_long(br, base, "/sheet-dan.html?pfBase=%s&now=%s&freeze=1" % (base, iso.replace("+", "%2B")), iso)
        pg.wait_for_timeout(3500)
        r = pg.evaluate(PROBE); r["stretched"] = any(hit); r["shown"] = pg.evaluate("() => [...document.querySelectorAll('[data-ds-tl] .ds-sw')].some(e => (e.textContent || '').indexOf('Qzrow practice block') === 0)"); out["long"] = r
        ctx.close()
        br.close()
    httpd.shutdown()
    print(json.dumps(out))

if __name__ == "__main__":
    main()
