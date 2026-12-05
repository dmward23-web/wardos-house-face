"""MONTHFIT1: month.html on the 1920x1080 wall early in a month (no past weeks hidden yet).
   Dense neutral fixture. Prints one JSON object."""
import functools, json, os, sys, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw_chrome import launch_kw
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
class Q(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d/" % srv.server_address[1]
CASES = [("dec1", "2026-12-01T09:00:00-06:00", 2026, 12), ("dec4", "2026-12-04T20:30:00-06:00", 2026, 12), ("aug1-6wk", "2026-08-01T09:00:00-05:00", 2026, 8)]
def fixture(y, m):
    import calendar
    days = {}
    kinds = ["ainsley", "hayes", "harris", "shared"]
    for d in range(1, calendar.monthrange(y, m)[1] + 1):
        n = d % 6  # 0..5 items, so some days carry "+N more" from the render cap and some only from the fit
        days["%04d-%02d-%02d" % (y, m, d)] = {"items": [{"c": kinds[i % 4], "l": "Sample block %d" % (i + 1)} for i in range(n)]}
    return {"days": days}
PROBE = """() => {
  const days = [...document.querySelectorAll('.month-grid .day')].filter(d => getComputedStyle(d).display !== 'none');
  const out = days.map(d => { const r = d.getBoundingClientRect(); const cs = getComputedStyle(d); const top = d.querySelector('.day-top'); const b0 = d.querySelector('.blk'); const shown = [...d.querySelectorAll('.blk:not(.more)')].filter(b => getComputedStyle(b).display !== 'none').length;
    const all = d.querySelectorAll('.blk:not(.more)').length; const more = d.querySelector('.blk.more'); const mn = more && getComputedStyle(more).display !== 'none' ? parseInt(more.textContent.replace(/[^0-9]/g, ''), 10) : 0;
    return {k: d.getAttribute('data-away-day') || 'out', top: r.top, bottom: r.bottom, sh: d.scrollHeight, ch: d.clientHeight, shown, all, mn, pad: [cs.paddingTop, cs.paddingBottom, cs.rowGap], topH: top ? top.getBoundingClientRect().height : 0, blkH: b0 ? b0.getBoundingClientRect().height : 0}; });
  return {n: days.length, sw: document.documentElement.scrollWidth, shH: document.documentElement.scrollHeight, days: out};
}"""
res = {}
with sync_playwright() as p:
    br = p.chromium.launch(**launch_kw(p, headless=True))
    for name, iso, y, m in CASES:
        ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        ctx.add_init_script("window.__wardosFixture = %s;" % json.dumps(fixture(y, m)))
        ctx.clock.install(time=iso)
        pg = ctx.new_page()
        pg.goto(BASE + "month.html?wardos-test=1&now=" + iso.replace("+", "%2B"), wait_until="load", timeout=60000)
        pg.wait_for_timeout(3800)
        res[name] = pg.evaluate(PROBE)
        if os.environ.get("MONTHFIT1_SHOTS"): pg.screenshot(path=os.path.join(os.environ["MONTHFIT1_SHOTS"], "monthfit1-%s.png" % name))
        fx = fixture(y, m)["days"]
        res[name]["total"] = sum(len(v["items"]) for v in fx.values())
        for d in res[name]["days"]:
            d["fx"] = len(fx.get(d["k"], {"items": []})["items"])
        ctx.close()
    br.close()
print(json.dumps(res))
