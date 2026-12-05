"""KWWEEK1 (0007 v2, Dec 3 2026) · the 1920 kid stage keeps My Week and the 7-day strip (Atlas 1:19 PM rule: a hidden
control is a product gap unless a Dan lock removed it). Real browser, the Dec 4 fixture (p1fj), all three kids.
Measures the strip, My Week, each control's centre hit, and the week drawer after a real tap on My Week.
Usage: python3 scripts/qa/kwweek1.py [shot_dir]   -> one JSON line."""
import sys, json, os, threading
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1fj
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer

SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
RUNS = [("harris", "2026-12-04T12:00:00-06:00"), ("ainsley", "2026-12-04T21:30:00-06:00"), ("hayes", "2026-12-04T17:00:00-06:00")]
# Atlas 1:45 PM: day and night eye pass for all three kids (ids "<kid>-day" / "<kid>-night").
EYE = [(k, t, "2026-12-04T%s:00-06:00" % hm) for k in ("harris", "hayes", "ainsley") for t, hm in (("day", "10:00"), ("night", "21:30"))]
# Things My Week and the strip must never overlap (Atlas 1:45 PM): the schedule band, the rocker / light pads, the jar.
KEEP_CLEAR = ["#sec-days", "#sec-jar", ".kw-jar", ".jar-host", ".kw-light", ".kid-light-pad", ".kid-light-rocker", ".kw-rocker"]
PROBE_T = """() => {
  const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) === 0 || a.hidden) return false; }
    const r = e.getBoundingClientRect(); return r.width >= 1 && r.height >= 1; };
  const st = document.querySelector('.wardos-stage'), k = st ? st.getBoundingClientRect().width / 1920 : 1;
  const box = e => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left / k), t: Math.round(r.top / k), r: Math.round(r.right / k), b: Math.round(r.bottom / k) }; };
  const hit = e => { const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(t && (t === e || e.contains(t))); };
  const days = [...document.querySelectorAll('.kw-week .kw-day')].filter(vis);
  const path = document.querySelector('.kw-path'), pad = document.querySelector('.kw-light .kid-light-pad');
  const font = e => parseFloat(getComputedStyle(e).fontSize);
  const small = days.flatMap(d => [...d.querySelectorAll('*')]).filter(e => vis(e) && font(e) < 24).map(e => e.tagName + ':' + font(e));
  return { days: days.map(d => d.textContent.trim()), dayBoxes: days.map(box), dayHit: days.map(hit), dayMinH: Math.min(...days.map(d => box(d).b - box(d).t)),
    pathShown: !!path && vis(path), path: path && vis(path) ? box(path) : null, pathHit: !!path && vis(path) && hit(path), pathFont: path ? font(path) : null,
    padGap: pad && vis(pad) && path && vis(path) ? Math.round(box(path).l - box(pad).r) : null, smallDayText: small,
    clear: (() => { const mine = [...days, ...(path && vis(path) ? [path] : [])]; const o = []; const seen = new Set();
      for (const sel of __KEEP__) for (const e of document.querySelectorAll(sel)) { if (!vis(e) || seen.has(e) || mine.some(m => m.contains(e) || e.contains(m))) continue; seen.add(e);
        const b = box(e); for (const m of mine) { const a = box(m); if (a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b) o.push(sel + ' x ' + m.textContent.trim().slice(0, 12)); } }
      return { checked: seen.size, overlaps: o }; })(),
    cut: [...days, ...(path ? [path] : [])].filter(e => vis(e) && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)).map(e => e.textContent.trim().slice(0, 12)),
    offCanvas: [...days, ...(path ? [path] : [])].filter(vis).map(box).filter(b => b.l < 0 || b.t < 0 || b.r > 1920 || b.b > 1080).length };
}"""
PROBE = PROBE_T.replace("__KEEP__", json.dumps(KEEP_CLEAR))
DRAWER = """() => {
  const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) === 0 || a.hidden) return false; }
    const r = e.getBoundingClientRect(); return r.width >= 1 && r.height >= 1; };
  const d = document.getElementById('kw-cal'); if (!d) return null; const r = d.getBoundingClientRect();
  const txt = [...d.querySelectorAll('*')].filter(e => vis(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()));
  return { shown: vis(d), box: { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }, items: txt.length,
    small: txt.map(e => e.tagName + '.' + String(e.className).slice(0, 16) + ':' + parseFloat(getComputedStyle(e).fontSize)).filter(x => parseFloat(x.split(':').pop()) < 24).slice(0, 8),
    /* KWX64: the close x in canvas px and on top at its centre; KWMORE1: an overflowing list shows the cue, a list at its end does not */
    x: (() => { const x = d.querySelector('.cw-x'); if (!x || !vis(x)) return null; const st = document.querySelector('.wardos-stage'), k = st ? st.getBoundingClientRect().width / 1920 : 1;
      const b = x.getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return { w: Math.round(b.width / k), h: Math.round(b.height / k), hit: !!(t && (t === x || x.contains(t))) }; })(),
    overflow: d.scrollHeight > d.clientHeight + 1, cue: d.getAttribute('data-more') === '1' && getComputedStyle(d, '::after').content.indexOf('More below') >= 0 };
}"""

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        for kid, iso in RUNS:
            ctx, pg = p1fj.open_page(br, base, "/kid-%s.html?pfBase=%s&now=%s&freeze=1" % (kid, base, iso.replace("+", "%2B")), iso)
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
            pg.wait_for_timeout(3500)
            r = pg.evaluate(PROBE); r["errors"] = errs
            r["drawerBefore"] = pg.evaluate(DRAWER)
            if r["pathShown"]:
                pg.click(".kw-path"); pg.wait_for_timeout(1200)
            r["drawer"] = pg.evaluate(DRAWER)
            if r["drawer"] and r["drawer"].get("overflow"):
                pg.evaluate("() => { const d = document.getElementById('kw-cal'); d.scrollTop = d.scrollHeight; }"); pg.wait_for_timeout(300)
                r["drawerEnd"] = pg.evaluate(DRAWER)
            if SHOTS: pg.screenshot(path=os.path.join(SHOTS, "kwweek1-%s.png" % kid))
            out[kid] = r
            ctx.close()
        for kid, tod, iso in EYE:
            ctx, pg = p1fj.open_page(br, base, "/kid-%s.html?pfBase=%s&now=%s&freeze=1" % (kid, base, iso.replace("+", "%2B")), iso)
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
            pg.wait_for_timeout(3500)
            r = pg.evaluate(PROBE); r["errors"] = errs
            if SHOTS: pg.screenshot(path=os.path.join(SHOTS, "eye-%s-%s-1920.png" % (kid, tod)))
            out["%s-%s" % (kid, tod)] = r
            ctx.close()
        br.close()
    httpd.shutdown()
    print(json.dumps(out))

if __name__ == "__main__":
    main()
