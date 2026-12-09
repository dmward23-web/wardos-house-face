#!/usr/bin/env python3
"""WALLFIX1 · real-path replay. Serves a feeds dir (kids-week / cal-live / cal-months) through a loopback stand-in for
/api/private, pins the wall clock with ?now=&freeze=1 and reports MASKED facts only: per page and time, how many hub
roster plates read 'Nothing next', how many Day-layout stops are on, whether each cue (strings read from a private
cue file, never printed) is on the glass, '12:00a' / midnight chips, and services-class hits in the painted text.

  python3 scripts/qa/wallfix1_replay.py --feeds DIR --cues FILE --now ISO [--now ISO ...] [--pages a.html,b.html] --out FILE
"""
import argparse, json, threading
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fixture_clock import open_context, release_context, stop_httpd, restamp_bytes
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
ap = argparse.ArgumentParser()
ap.add_argument("--feeds", required=True)
ap.add_argument("--cues", default="")
ap.add_argument("--now", action="append", required=True)
ap.add_argument("--pages", default="sheet-index.html,kid-hayes.html,kid-harris.html")
ap.add_argument("--out", required=True)
ap.add_argument("--settle", type=int, default=2500)
ap.add_argument("--shot", default="", help="TILECUE1 · also save a 1920x1080 PNG per time and page into this dir (neutral fixtures only, never a live feed)")
ap.add_argument("--svc-law", default="", help="checker file for services on screen (default: scripts/qa/svc-indep-check.js, an independent counter that shares no code with house-face-law.js; a law file with HouseFaceLaw.isServices also works), the same checker on every glass")
a = ap.parse_args()
FEEDS = {}
for n in ("kids-week", "cal-live", "cal-months"):
    p = Path(a.feeds) / (n + ".json")
    if p.is_file():
        FEEDS["/api/private/%s.json" % n] = restamp_bytes(p.read_bytes())   # IL-037 · cache stamps on the real clock
FEEDS["/api/private/private-names.json"] = b'{"school":[]}'
CUES = json.loads(Path(a.cues).read_text()) if a.cues else []
SVC = None
law = Path(a.svc_law).read_text() if a.svc_law else (Path(__file__).resolve().parent / "svc-indep-check.js").read_text()   # r5 (Alfred 15:07 #4) · never the law under test

class H(BaseHTTPRequestHandler):
    def log_message(self, *x):
        pass
    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in FEEDS:
            body = FEEDS[path]
            self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body); return
        rel = path.lstrip("/") or "index.html"
        f = (ROOT / rel).resolve()
        if not str(f).startswith(str(ROOT)) or not f.is_file():
            self.send_error(404); return
        data = f.read_bytes()
        kind = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml"}.get(f.suffix, "application/octet-stream")
        self.send_response(200); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)

PROBE = r"""([cues, lawSrc]) => {
  /* r4b: the checker is a fixed law loaded in a sandbox (not the page's own law), so an old glass is counted with the new class */
  const box = {}; try { new Function("window", "document", lawSrc)(box, undefined); } catch (e) { box.err = String(e); }
  const CK = box.SvcIndep || box.HouseFaceLaw;   /* r5: the independent counter by default */
  const vis = (e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0 && r.width > 0 && r.height > 0; };
  const text = (document.body && document.body.innerText) || '';
  const plates = [...document.querySelectorAll('.roster-plate')].filter(vis);
  const empty = plates.filter((p) => /nothing next/i.test(p.textContent)).length;
  const stops = [...document.querySelectorAll('.lb-day-stop')].filter(vis).length;
  const svcRx = (CK && CK.SVC_SRC) ? (text.match(new RegExp('(?<![\\p{L}\\p{N}])(?:' + CK.SVC_SRC + ')(?![\\p{L}\\p{N}])', 'giu')) || []).length : 0;
  /* r4: the folded class too (fullwidth, look-alike, soft-hyphen spellings), per painted line */
  const svcFold = (CK && CK.isServices) ? text.split('\n').filter((l) => CK.isServices(l)).length : -1;
  const svc = Math.max(svcRx, svcFold);
  return { plates: plates.length, nothingNext: empty, dayStops: stops,
    midnight: (text.match(/12:00\s?(?:a|A|AM|am)(?![a-z])/g) || []).length,
    chipTimes: [...document.querySelectorAll('.lb-day-tchip strong, .lb-day-t')].filter(vis).map((e) => e.textContent.trim()).filter((t) => /^(?:\d{1,2}:\d{2}\s?[ap]?m?|Day|All day)$/i.test(t)),
    svc: svc, checker: CK && CK.isServices ? (CK.kind || 'law') : 'missing', probeRows: (text.match(/Qzala school day|school early out|Qzv(?:day|gym|loc)/g) || []).length, cues: cues.map((c) => text.indexOf(c) >= 0),
    /* r4: masked shape of each painted line that carries a cue word or a clock time (letters become x, digits kept) */
    hero: (() => { const h = document.querySelector('[data-mount-consume-next]'); if (!h) return null; const q = (c) => { const e = h.querySelector(c); return e ? e.textContent.trim() : ''; };
      return { when: q('.consume-hero-when'), countdown: q('.consume-countdown').replace(/[A-Za-z]{4,}/g, (w) => /^(?:NOW|LIVE|DONE)$/i.test(w) ? w : 'x'.repeat(w.length)), name: q('.consume-hero-name').replace(/\p{L}/gu, 'x'), empty: h.classList.contains('empty'), cue: cues.map((c) => h.textContent.indexOf(c) >= 0) }; })(),
    cueWhere: cues.map((c) => [...document.querySelectorAll('body *')].filter((e) => vis(e) && e.children.length === 0 && e.textContent.indexOf(c) >= 0).map((e) => (e.parentElement && e.parentElement.className ? String(e.parentElement.className).split(' ')[0] + '>' : '') + (String(e.className || e.tagName).split(' ')[0])).slice(0, 6)),
    times: [...new Set(text.match(/\b\d{1,2}:\d{2}\b/g) || [])].slice(0, 30),
    /* TILECUE1 · hub kid tiles: the painted roster-time per tile (a weekday and a clock, no title), and the Day layout's part labels */
    rosterTimes: Object.fromEntries([...document.querySelectorAll('a.tile')].filter((a) => a.querySelector('.roster-time')).map((a) => [String(a.className).split(' ').filter((c) => /^(ainsley|hayes|harris|dan)$/.test(c))[0] || 'x', a.querySelector('.roster-time').textContent.trim()])),
    /* DAYTIME1 P1m (Alfred r5 gate #4, main-based) · each Day card time: its text, and whether every glyph rect sits inside its own box
       and its row (4px vertical glyph-box tolerance), whether it clips, and whether its row title wraps */
    dayTimes: [...document.querySelectorAll('.lb-day-stop .lb-day-t')].filter(vis).map((e) => { const row = e.closest('.lb-day-stop'), rr = row.getBoundingClientRect(), er = e.getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(e);
      const rs = [...r.getClientRects()].filter((q) => q.width > 0); return { text: e.textContent.trim(), n: rs.length, inside: rs.length > 0 && rs.every((q) => q.left >= er.left - 1 && q.right <= er.right + 1 && q.left >= rr.left - 1 && q.right <= rr.right + 1 && q.top >= rr.top - 4 && q.bottom <= rr.bottom + 4), clip: e.scrollWidth > e.clientWidth + 1,
        wrapped: (() => { const w = row.querySelector('.lb-day-what'); return !!w && w.getClientRects().length > 0 && Math.round(w.getBoundingClientRect().height) > Math.round(parseFloat(getComputedStyle(w).lineHeight) || 30) + 4; })() }; }),
    dayParts: [...document.querySelectorAll('.lb-day-part')].filter(vis).map((e) => e.textContent.trim()),
    /* TILECUE1 r2 (Atlas) · the Today sheet day list: visible rows, and which cues sit inside that list */
    todayList: (() => { const u = [...document.querySelectorAll('ul.today-day-list')].filter(vis)[0]; if (!u) return null; const t = u.innerText || ''; return { rows: [...u.children].filter(vis).length, cues: cues.map((c) => t.indexOf(c) >= 0) }; })(),
    /* TILECUE1 r2 (Alfred 17:01 #2) · how many times the drawn All day part says "all day" (label plus any chip); 1 means no repeat */
    allDayWords: [...document.querySelectorAll('.lb-day-part')].filter(vis).filter((e) => /^all day$/i.test(e.textContent.trim())).map((e) => (((e.parentElement && e.parentElement.innerText) || '').match(/all\s*day/gi) || []).length),
    dayCols: (() => { const g = [...document.querySelectorAll('.lb-day-cols')].filter(vis)[0]; if (!g) return null; const r = g.getBoundingClientRect(); const cols = [...g.querySelectorAll('.lb-day-col')].filter(vis).map((c) => c.getBoundingClientRect()); return { n: cols.length, rows: new Set(cols.map((c) => Math.round(c.top))).size, inside: cols.every((c) => c.left >= r.left - 1 && c.right <= r.right + 1), bottom: Math.round(Math.max(0, ...cols.map((c) => c.bottom))), cardBottom: (() => { const u = g.closest('.hub-upper'); return u ? Math.round(u.getBoundingClientRect().bottom) : null; })() }; })() };
}"""

httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
PORT = httpd.server_address[1]
INIT = "localStorage.setItem('wardos-private-feed-token','wf1-fixture-key');"
out = {}
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(**launch_kw(p, headless=True))
        try:
            for now in a.now:
                for href in a.pages.split(","):
                    ctx, page = open_context(browser, init=INIT, viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
                    try:
                        page.goto("http://127.0.0.1:%d/%s?pfBase=http://127.0.0.1:%d&now=%s&freeze=1&spook=0" % (PORT, href, PORT, now), wait_until="load", timeout=15000)
                        page.wait_for_timeout(a.settle)
                        out.setdefault(now, {})[href] = page.evaluate(PROBE, [CUES, law])
                        if a.shot:
                            page.screenshot(path=str(Path(a.shot) / ("%s-%s.png" % (now[:16].replace(":", ""), href.replace(".html", "")))))
                    except Exception as e:
                        out.setdefault(now, {})[href] = {"error": str(e)[:160]}
                    finally:
                        release_context(page, ctx)
        finally:
            browser.close()
finally:
    stop_httpd(httpd)
Path(a.out).write_text(json.dumps(out, indent=1))
print(json.dumps(out))
