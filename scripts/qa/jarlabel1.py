"""JARLABEL1 (Atlas 4:10 PM Dec 3) · every jar label a kid can see is whole: all 3 kid boards, day and night, at 1920x1080,
1280x800 and 1180x820 (DPR 1). Visible jar text is not truncated, renders at >= 14 px on screen, sits inside the jar row and the
viewport, is on top at its centre, and no two jar texts overlap. The words "Jar" / "Gem Jar" are screen-reader-only by design
(2720dd17f pin the jar row): they must stay clipped to 1x1 with real text, never half-shown.
Usage: python3 scripts/qa/jarlabel1.py   Prints one JSON line."""
import json, os, sys, threading
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import p1fj, kwweek1
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer
SIZES = [(1920, 1080), (1280, 800), (1180, 820)]
JS = r"""() => {
  const j = document.querySelector('#sec-jar'); if (!j) return { jar: null };
  const st = document.querySelector('.wardos-stage'), k = st ? st.getBoundingClientRect().width / 1920 : 1;
  const hidden = el => { for (let a = el; a; a = a.parentElement) { const c = getComputedStyle(a); if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) === 0 || a.hidden) return true; } return false; };
  const srOnly = el => { const c = getComputedStyle(el); return (/rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)/.test(c.clip) || /inset\(50%\)|inset\(100%\)/.test(c.clipPath)) && el.offsetWidth <= 1 && el.offsetHeight <= 1 && c.overflow === 'hidden'; };
  const jr = j.getBoundingClientRect(), out = { k, jar: [jr.left, jr.top, jr.right, jr.bottom].map(Math.round), vis: [], sr: [], bad: [] };
  const els = [...j.querySelectorAll('*')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()));
  for (const e of els) {
    if (hidden(e)) continue;
    const t = e.textContent.trim().slice(0, 24), cls = String(e.className).slice(0, 30);
    if (srOnly(e)) { out.sr.push(cls + ':' + t); continue; }
    const c = getComputedStyle(e), r = e.getBoundingClientRect(), px = parseFloat(c.fontSize) * k;
    const cut = e.scrollWidth > e.clientWidth + 1 && c.overflowX !== 'visible' || e.scrollHeight > e.clientHeight + 1 && c.overflowY !== 'visible' && c.overflowY !== 'auto';
    const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, hit = document.elementFromPoint(cx, cy);
    const onTop = !!hit && (hit === e || e.contains(hit) || hit.contains(e) || j.contains(hit));
    const inside = r.left >= jr.left - 0.5 && r.right <= jr.right + 0.5 && r.top >= jr.top - 0.5 && r.bottom <= jr.bottom + 0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && r.left >= -0.5 && r.top >= -0.5;
    const v = { cls, t, box: [r.left, r.top, r.right, r.bottom].map(Math.round), px: Math.round(px * 10) / 10, cut, onTop, inside, real: r.width >= 4 && r.height >= 4 };
    out.vis.push(v); if (cut || !onTop || !inside || px < 14 || !v.real) out.bad.push(v);
  }
  for (let a = 0; a < out.vis.length; a++) for (let b = a + 1; b < out.vis.length; b++) { const p = out.vis[a].box, q = out.vis[b].box;
    const ea = els.find(e => String(e.className).slice(0, 30) === out.vis[a].cls), eb = els.find(e => String(e.className).slice(0, 30) === out.vis[b].cls);
    if (ea && eb && (ea.contains(eb) || eb.contains(ea))) continue;
    if (p[0] < q[2] - 0.5 && q[0] < p[2] - 0.5 && p[1] < q[3] - 0.5 && q[1] < p[3] - 0.5) out.bad.push({ overlap: out.vis[a].t + ' x ' + out.vis[b].t }); }
  /* JARSR1 (Alfred final-aa23 partial 1): the screen-reader words must paint at most 1x1 css px, measured, not just pinned in CSS.
     A partial override (width or height restored, clip or overflow dropped) grows w/h or the painted text box pw/ph. */
  out.srRect = [];
  /* the screen-reader words are .prism-jar-label and .bank-title; .jar-state is Ainsley's visible state line (checked in vis) */
  for (const e of j.querySelectorAll('.prism-jar-label, .bank-title')) {
    if (hidden(e) || !e.textContent.trim()) continue;
    const c = getComputedStyle(e), r = e.getBoundingClientRect(), rg = document.createRange(); rg.selectNodeContents(e);
    const tr = rg.getBoundingClientRect();
    const clip0 = /rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)/.test(c.clip) || /inset\(50%\)|inset\(100%\)/.test(c.clipPath);
    const ovh = c.overflowX !== 'visible' && c.overflowY !== 'visible';
    const pw = clip0 ? 0 : ovh ? Math.min(tr.width, r.width) : Math.max(tr.width, r.width);
    const ph = clip0 ? 0 : ovh ? Math.min(tr.height, r.height) : Math.max(tr.height, r.height);
    out.srRect.push({ cls: String(e.className).slice(0, 30), t: e.textContent.trim().slice(0, 24), w: +r.width.toFixed(2), h: +r.height.toFixed(2), pw: +pw.toFixed(2), ph: +ph.toFixed(2) });
  }
  return out; }"""
def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H); threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]; out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        for kid, tod, iso in kwweek1.EYE:
            for w, h in SIZES:
                ctx, pg = p1fj.open_page(br, base, "/kid-%s.html?pfBase=%s&now=%s&freeze=1" % (kid, base, iso.replace("+", "%2B")), iso)
                if (w, h) != (1920, 1080): pg.set_viewport_size({"width": w, "height": h}); pg.reload(wait_until="load")
                pg.wait_for_timeout(3500)
                r = pg.evaluate(JS); r["inner"] = pg.evaluate("() => [innerWidth, innerHeight, devicePixelRatio]")
                out["%s-%s@%d" % (kid, tod, w)] = r; ctx.close()
        br.close()
    httpd.shutdown(); print(json.dumps(out))
if __name__ == "__main__":
    main()
