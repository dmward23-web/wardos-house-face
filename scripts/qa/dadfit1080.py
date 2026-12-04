"""DADFIT1080 · Atlas ruling Dec 3 2026 1:19 PM CT: at 1920x1080 the Dad page (sheet-dan) fits with no scroll, because the
wall can't be scrolled, and the This week list is fully visible. Real browser, the Dec 4 day0 fixture (p1fj), day and night.
Usage: python3 scripts/qa/dadfit1080.py [shot_dir]   -> one JSON line."""
import sys, json, os, threading
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1fj
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer

SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
TIMES = [("day", "2026-12-04T12:00:00-06:00"), ("night", "2026-12-04T21:30:00-06:00")]
PROBE = """() => {
  const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) === 0 || a.hidden) return false; }
    const r = e.getBoundingClientRect(); return r.width >= 1 && r.height >= 1; };
  const st = document.querySelector('.wardos-stage'), k = st ? st.getBoundingClientRect().width / 1920 : 1;
  const box = e => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left / k), t: Math.round(r.top / k), r: Math.round(r.right / k), b: Math.round(r.bottom / k) }; };
  const se = document.scrollingElement || document.documentElement;
  const sec = [...document.querySelectorAll('[data-dad-seat] .ds-sec')].find(s => s.querySelector('.ds-grid'));
  const days = sec ? [...sec.querySelectorAll('.ds-day')] : [];
  const rows = sec ? [...sec.querySelectorAll('.ds-row')] : [];
  const cut = [];
  for (const e of [sec, ...days, ...rows].filter(Boolean)) { const b = box(e);
    if (!vis(e) || b.t < 0 || b.l < 0 || b.b > 1080 || b.r > 1920) cut.push({ c: String(e.className).slice(0, 30), t: (e.innerText || '').trim().slice(0, 24), vis: vis(e), ...b }); }
  /* clipped by an ancestor: a row whose box runs past a hidden-overflow ancestor */
  for (const e of [...days, ...rows]) { const b = box(e);
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const c = getComputedStyle(a);
      if (c.overflowY !== 'visible' || c.overflowX !== 'visible') { const ab = box(a);
        if (b.b > ab.b + 1 || b.t < ab.t - 1) { cut.push({ c: String(e.className).slice(0, 30), by: String(a.className).slice(0, 30), ...b, ab }); break; } } } }
  const allTxt = [...document.querySelectorAll('[data-dad-seat] *')].filter(e => vis(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
    .map(e => ({ t: e.textContent.trim().slice(0, 24), ...box(e) })).filter(o => o.b > 1080 || o.r > 1920 || o.t < 0 || o.l < 0);
  /* DADTYPE24 / DADX0 (Alfred final-aa23 #4): every Dad-seat text node at >= 24 canvas px, no clipped text, no side scroll */
  const txtEls = [...document.querySelectorAll('[data-dad-seat] *')].filter(e => vis(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()));
  const small = txtEls.filter(e => parseFloat(getComputedStyle(e).fontSize) < 24).map(e => ({ c: String(e.className).slice(0, 24), f: getComputedStyle(e).fontSize, t: e.textContent.trim().slice(0, 20) }));
  const clipped = txtEls.filter(e => { const c = getComputedStyle(e); return (c.overflowX !== 'visible' || c.overflowY !== 'visible') && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1); })
    .map(e => ({ c: String(e.className).slice(0, 24), t: e.textContent.trim().slice(0, 20), sw: e.scrollWidth, cw: e.clientWidth, sh: e.scrollHeight, ch: e.clientHeight }));
  const dayWhole = days.filter(d => d.scrollHeight <= d.clientHeight + 1 && d.scrollWidth <= d.clientWidth + 1).length;
  return { scrollW: se.scrollWidth, clientW: se.clientWidth, bodyScrollW: document.body.scrollWidth, small: small.slice(0, 10), nSmall: small.length, clipped: clipped.slice(0, 10), nClipped: clipped.length, dayWhole,
    scale: k, iw: innerWidth, ih: innerHeight, scrollH: se.scrollHeight, bodyScrollH: document.body.scrollHeight,
    seatScrollH: (document.querySelector('[data-dad-seat]') || {}).scrollHeight || 0, weekShown: !!sec && vis(sec), week: sec ? box(sec) : null,
    days: days.length, rows: rows.length, cut, offText: allTxt.slice(0, 10), nOffText: allTxt.length };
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
            if SHOTS: pg.screenshot(path=os.path.join(SHOTS, "dad-%s.png" % tn))
            r = pg.evaluate(PROBE); r["errors"] = errs; out[tn] = r
            ctx.close()
        br.close()
    httpd.shutdown()
    print(json.dumps(out))

if __name__ == "__main__":
    main()
