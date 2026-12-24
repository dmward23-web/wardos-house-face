#!/usr/bin/env python3
"""PACKLIST1 packlist1_render.py <tree> <shots dir or -> : the three kid boards at 1920x1080, pinned clock, fixture pack feed.
Optional (box screenshots only, read-only): PACKLIST1_PRIV=<dir with cal-live/cal-months/kids-week.json>, PACKLIST1_PACK=<pack json>.
Prints one JSON object."""
import json, os, sys, threading
sys.dont_write_bytecode = True
REPO = os.path.realpath(sys.argv[1]); OUT = sys.argv[2] if len(sys.argv) > 2 else "-"
sys.path.insert(0, REPO + "/scripts/qa")
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial

TOKEN = "packlist1-qa-token-1234567890"
DROP = "2026-12-25T09:00:00-06:00"
PRIV = os.environ.get("PACKLIST1_PRIV", "")
FIX = {"dropoff": DROP, "kids": {
    "ainsley": ["Phone + charger", "Clothes and PJs", "Toothbrush + hair stuff", "Coat, hat, gloves", "Shoes and boots", "Water bottle", "Favorite new present"],
    "hayes": ["Tablet + charger", "Clothes and PJs", "Coat, hat, gloves", "Shoes and boots", "Water bottle", "Favorite new present"],
    "harris": ["Tablet + charger", "Clothes and PJs", "Coat, hat, gloves", "Shoes and boots", "Water bottle", "Favorite new present"]}}
if os.environ.get("PACKLIST1_PACK"): FIX = json.load(open(os.environ["PACKLIST1_PACK"]))
LONG = ["Library books for the winter reading log", "Swim bag, goggles, towel and water shoes", "Signed school form in the red folder",
        "Indoor soccer shoes, shin guards, socks", "Tablet, headphones and both chargers", "Gym shoes for PE and spare socks",
        "Winter coat, snow pants, hat and gloves", "Favorite new present and stuffed dog"]
assert len(LONG) == 8 and max(map(len, LONG)) <= 40
STATE = {"pack": FIX, "now": 0}

def restamp_at(o, now_ms):
    from fixture_clock import STAMP_KEYS, fresh_iso
    from datetime import datetime, timezone
    pin = datetime.fromtimestamp(now_ms / 1000, timezone.utc).isoformat()
    for k in STAMP_KEYS:
        if isinstance(o, dict) and o.get(k): o[k] = fresh_iso(pin=pin)
    return o

class H(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def _j(self, o, code=200):
        b = json.dumps(o).encode(); self.send_response(code); self.send_header("content-type", "application/json"); self.send_header("cache-control", "no-store"); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        p = self.path.split("?")[0]
        if p == "/health": return self._j({"ok": True, "writeSupported": True, "service": "lights-write-proxy"})
        if p == "/api/lights": return self._j({"status": "live", "writeSupported": True, "fetchedAt": DROP, "lights": [{"id": i, "name": n, "where": "", "kind": "switch", "on": False, "brightness": None, "online": True}
            for i, n in (("ainsley-room", "Ainsley's Room"), ("hayes-room", "Hayes's Room"), ("harris-room", "Harris's Room"))]})
        if p == "/api/taps": return self._j({"ok": True, "now": STATE["now"], "taps": {}})
        if p.startswith("/api/private/"):
            n = p.rsplit("/", 1)[1]
            if n == "kids-pack.json":
                if STATE["pack"] is None or self.headers.get("X-Private-Feed-Token") != TOKEN: return self._j({}, 404)
                return self._j(STATE["pack"])
            if n == "private-names.json": return self._j({"school": []})
            if PRIV and n in ("cal-months.json", "cal-live.json", "kids-week.json"): return self._j(restamp_at(json.load(open(PRIV + "/" + n)), STATE["now"]))   # in memory only, never written
            return self._j({}, 404)
        return super().do_GET()
    def do_POST(self):
        self.rfile.read(int(self.headers.get("content-length") or 0))
        return self._j({"ok": True, "applied": 0, "now": STATE["now"], "taps": {}})

httpd = ThreadingHTTPServer(("127.0.0.1", 0), partial(H, directory=REPO))
threading.Thread(target=httpd.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d" % httpd.server_address[1]
INIT = ("window.HouseHub={lights:function(){return %s;},okForKey:function(){return true;}};localStorage.setItem('wardos-lights-proxy',%s);"
        "localStorage.setItem('wardos-lights-proxy-token',%s);") % (json.dumps(BASE), json.dumps(BASE), json.dumps(TOKEN))

PROBE = r"""() => {
 const c = document.getElementById('wg-pack');
 const R = e => e.getBoundingClientRect();
 const vis = e => { const s = getComputedStyle(e), r = R(e); if (!(r.width > 0 && r.height > 0)) return false; for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const t = getComputedStyle(n); if (t.display === 'none' || t.visibility === 'hidden' || +t.opacity === 0) return false; } return s.visibility !== 'hidden'; };
 const am = [...document.querySelectorAll('#sec-kc .kc-block-title')].filter(e => /morning|evening/i.test(e.textContent)).map(e => [e.textContent, Math.round(R(e).y)]);
 if (!c || !vis(c)) return { shown: false, am };
 const r = R(c), items = [...c.querySelectorAll('.pk-item')];
 const clipped = [...c.querySelectorAll('.pk-lbl,.pk-title,.pk-count,.pk-item,.pk-list')].concat([c]).filter(e => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 || e.scrollHeight > e.clientHeight + 2 && e.clientHeight > 0).map(e => e.className);
 const hit = [];
 for (const e of document.body.querySelectorAll('*')) {
   if (c.contains(e) || e.contains(c) || !vis(e)) continue;
   const own = [...e.childNodes].some(n => n.nodeType === 3 && /\S/.test(n.textContent)) || /^(BUTTON|IMG|A)$/.test(e.tagName) || e.classList.contains('kw-light');
   if (!own) continue;
   if (e.tagName === 'IMG' && R(e).width > 600) continue;
   const b = R(e);
   if (r.left < b.right - 1 && r.right > b.left + 1 && r.top < b.bottom - 1 && r.bottom > b.top + 1) hit.push((e.className && e.className.baseVal === undefined ? e.className : e.tagName) + ':' + (e.textContent || e.getAttribute('src') || '').trim().slice(0, 30));
 }
 return { shown: true, am, rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
   items: items.map(b => b.querySelector('.pk-lbl').textContent), checked: items.filter(b => b.getAttribute('aria-checked') === 'true').length,
   minH: Math.min(...items.map(b => R(b).height)), minFont: Math.min(...[...c.querySelectorAll('.pk-lbl,.pk-title,.pk-count')].map(e => parseFloat(getComputedStyle(e).fontSize))),
   color: getComputedStyle(c).borderTopColor, count: c.querySelector('.pk-count').textContent, two: c.classList.contains('pk-two'), boxW: Math.max(...[...c.querySelectorAll('.pk-box')].map(e => R(e).width)), clipped, hit,
   onTop: items.every(b => { const q = R(b), e = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); return b.contains(e); }),
   imgs: c.querySelectorAll('img,svg').length, text: c.textContent };
}"""

from datetime import datetime
def ms(iso): return int(datetime.fromisoformat(iso).timestamp() * 1000)
out = {"feed": FIX, "boards": {}}
with sync_playwright() as p:
    br = p.chromium.launch(**launch_kw(p, headless=True))
    def open_page(kid, iso, pack):
        STATE["pack"] = pack; STATE["now"] = ms(iso)
        ctx = br.new_context(viewport={"width": 1920, "height": 1080}, timezone_id="America/Chicago")
        ctx.add_init_script(INIT)
        pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        pg.clock.install(time=iso)
        pg.goto(BASE + "/kid-%s.html?pfBase=%s" % (kid, BASE), wait_until="load", timeout=60000)
        pg.wait_for_timeout(5000)
        try: pg.evaluate("() => window.HouseLights && new Promise(r => HouseLights.probeProxy(() => HouseLights.fetchLive(() => r())))")
        except Exception: pass
        pg.clock.run_for(12000); pg.wait_for_timeout(1500)
        return ctx, pg, errs
    for kid in ("ainsley", "hayes", "harris"):
        ctx, pg, errs = open_page(kid, "2026-12-24T18:00:00-06:00", FIX)
        b = {"open": pg.evaluate(PROBE)}
        if OUT != "-": pg.screenshot(path=os.path.join(OUT, "kid-%s-pack.png" % kid))
        pg.evaluate("() => { window.__party = 0; if (window.HouseSfx) HouseSfx.celebrateClear = () => { window.__party++; }; }")
        n = pg.locator("#wg-pack .pk-item").count()
        for i in range(n):
            pg.locator("#wg-pack .pk-item").nth(i).click(timeout=5000)
        b["done"] = pg.evaluate(PROBE); b["party"] = pg.evaluate("() => window.__party")
        if n:
            pg.locator("#wg-pack .pk-item").nth(0).click(); pg.locator("#wg-pack .pk-item").nth(0).click()
        b["partyAgain"] = pg.evaluate("() => window.__party")
        if OUT != "-": pg.screenshot(path=os.path.join(OUT, "kid-%s-packed.png" % kid))
        pg.reload(wait_until="load"); pg.wait_for_timeout(4000); pg.clock.run_for(12000); pg.wait_for_timeout(1000)
        b["reload"] = pg.evaluate(PROBE)
        b["keys"] = pg.evaluate("() => Object.keys(localStorage).filter(k => k.indexOf('wardos-packlist') === 0 || k.indexOf('wardos-private:kids-pack') === 0)")
        b["errors"] = errs; ctx.close()
        out["boards"][kid] = b
    ctx, pg, errs = open_page("hayes", "2026-12-24T16:59:00-06:00", FIX)
    out["before"] = pg.evaluate(PROBE)
    STATE["now"] = ms("2026-12-24T17:00:30-06:00")   # the hub clock moves on with the wall clock
    try: pg.evaluate("() => window.HouseTapSync && HouseTapSync.pull && HouseTapSync.pull()")
    except Exception: pass
    # house-home.js sends an untouched kid board back to the hub after 120 s idle (R58), so a single 130 s jump
    # left kid-hayes.html before the check. Advance 130 s in 50 s steps, resetting the idle timer between (a pointerdown
    # on the page body, which kicks house-home without tapping any control).
    for _ in range(2):
        pg.clock.run_for(50000); pg.evaluate("() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))"); pg.wait_for_timeout(300)
    pg.clock.run_for(30000); pg.wait_for_timeout(2500)
    out["at1700url"] = pg.url
    out["at1700"] = pg.evaluate(PROBE); ctx.close()
    ctx, pg, errs = open_page("hayes", DROP, FIX); out["atDropoff"] = pg.evaluate(PROBE); ctx.close()
    ctx, pg, errs = open_page("hayes", "2026-12-24T18:00:00-06:00", None); out["missing"] = pg.evaluate(PROBE); ctx.close()
    worst = {"dropoff": DROP, "kids": {"ainsley": LONG, "hayes": LONG, "harris": LONG}}
    out["worst"] = {}
    for kid in ("ainsley", "hayes", "harris"):
        ctx, pg, errs = open_page(kid, "2026-12-24T18:00:00-06:00", worst)
        out["worst"][kid] = pg.evaluate(PROBE)
        if OUT != "-": pg.screenshot(path=os.path.join(OUT, "kid-%s-worst8x40.png" % kid))
        ctx.close()
    br.close()
httpd.shutdown()
print(json.dumps(out))
