#!/usr/bin/env python3
"""CAMTAP1 · Atlas 7:47 AM Dec 5 on 0015: no camera dead end on the camera board (sheet-google-home.html).
(1) Tapping a camera tile that really plays frames opens it full screen, live, with a Close control; a tile that is
not playing is a quiet no-op (no navigation, no notice). The old openViewer() stub line ("...aren't connected yet")
must not be reachable from any board tap. (2) No LIVE word shows on anything that is not playing frames, the old still
pads included. Three fixtures, real browser, 1920x1080 DPR 1, same server and WebRTC stub as camlive3.py:
  live    paired board, three moving streams (tiles go LIVE)
  dead    paired board, streams never start (tiles rest or show stills)
  pads    unpaired board (no device key): the deck hides and the old still pads show, feed status live with stills
One JSON line."""
import json, os, sys, threading
from http.server import ThreadingHTTPServer
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
import camlive3

DEAD = r"""(() => {
  window.__qaStreams = 0;
  const stub = { startStream: function () { window.__qaStreams++; return Promise.reject(new Error('qa no stream')); } };
  try { Object.defineProperty(window, 'NestWebRtc', { configurable: false, get: () => stub, set: () => {} }); } catch (e) {}
  try { localStorage.setItem('wardos-private-feed-token', 'camtap1-fixture-key'); } catch (e) {}
})();"""

AUDIT = r"""() => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 2 && r.height > 2 && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.05; };
  const playing = (tile) => { const v = tile && tile.querySelector('video.hub-cam-video'); return !!(tile && tile.classList.contains('hub-cam-live') && v && !v.paused && v.videoWidth > 0); };
  const bad = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (tw.nextNode()) { const n = tw.currentNode; const t = (n.textContent || '').trim(); if (!/\bLIVE\b/.test(t)) continue;
    const el = n.parentElement; if (!el || !vis(el)) continue;
    /* camera surfaces: any LIVE word; elsewhere only a LIVE claim about cameras (Sensi/Lights LIVE are not cameras) */
    if (!el.closest('.cam-zone, .hub-cam, .cam-grid, #hub-cam-deck') && !/\b(?:cams?|cameras?|Nest)\s+LIVE\b|LIVE\s*·\s*(?:NO STILL|stills?)/i.test(t)) continue; const tile = el.closest('.hub-cam'); if (!playing(tile)) bad.push(t.slice(0, 40) + ' @' + el.tagName + '.' + String(el.className).slice(0, 30)); }
  const body = document.body.innerText || '';
  return { liveNotPlaying: bad, stub: /aren.t connected yet/i.test(body) || !!document.querySelector('[data-cam-calm]'), mark: window.__qaMark === 1,
    href: location.pathname, full: !!document.querySelector('.hub-cam.hub-cam-full') };
}"""

TARGETS = r"""() => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 2 && r.height > 2 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
  return [...document.querySelectorAll('#hub-cam-deck .hub-cam, .cam-grid .cam')].filter(vis).map((el) => { const r = el.getBoundingClientRect();
    return { kind: el.classList.contains('hub-cam') ? 'tile' : 'pad', x: r.left + r.width / 2, y: r.top + r.height / 2, live: el.classList.contains('hub-cam-live') }; });
}"""

FULL = r"""() => {
  const t = document.querySelector('.hub-cam.hub-cam-full'); const x = document.querySelector('.hub-cam-full-close');
  const v = t && t.querySelector('video.hub-cam-video');
  const r = t ? t.getBoundingClientRect() : null, xr = x ? x.getBoundingClientRect() : null;
  let top = null; if (xr) { const e = document.elementFromPoint(xr.left + xr.width / 2, xr.top + xr.height / 2); top = !!(e && e.closest('.hub-cam-full-close')); }
  let vtop = null; if (r) { const e = document.elementFromPoint(960, 600); vtop = !!(e && t.contains(e)); }
  /* a 9x5 grid over the canvas: every point must land on the full tile or its Close (no board chrome above it) */
  const above = []; if (r) for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) { const px = 80 + i * 220, py = 80 + j * 230; const e = document.elementFromPoint(px, py);
    if (!(e && (t.contains(e) || e.closest('.hub-cam-full-close')))) above.push(px + ',' + py + ' ' + (e ? e.tagName + '#' + e.id + '.' + String(e.className).slice(0, 40) : 'none')); }
  const box = (q) => { const e = t && t.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    if (b.width < 2 || cs.display === 'none' || cs.visibility === 'hidden') return null; return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), font: parseFloat(cs.fontSize), text: e.textContent.trim() }; };
  return { tile: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null,
    video: v ? { w: v.videoWidth, paused: v.paused, box: (() => { const b = v.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; })() } : null,
    close: xr ? { w: Math.round(xr.width), h: Math.round(xr.height), right: Math.round(xr.right), bottom: Math.round(xr.bottom), top: Math.round(xr.top), text: x.textContent.trim(), font: parseFloat(getComputedStyle(x).fontSize), onTop: top } : null, tileOnTop: vtop, above, pill: box('.hub-cam-pill'), label: box('.hub-cam-label') };
}"""

FRAME = r"""() => { const v = document.querySelector('.hub-cam.hub-cam-full video.hub-cam-video'); if (!v) return null;
  try { const c = document.createElement('canvas'); c.width = 32; c.height = 18; const x = c.getContext('2d'); x.drawImage(v, 0, 0, 32, 18);
    const d = x.getImageData(0, 0, 32, 18).data; let h = 0; for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) >>> 0; return h; } catch (e) { return 'err'; } }"""


def tap_all(pg):
    taps = []
    for t in pg.evaluate(TARGETS):
        pg.evaluate("() => { window.__qaMark = 1; }")
        pg.mouse.click(t["x"], t["y"])
        pg.wait_for_timeout(900)
        a = pg.evaluate(AUDIT)
        a["kind"], a["wasLive"] = t["kind"], t["live"]
        if a["full"]:
            pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
        taps.append(a)
    return taps


def main():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), camlive3.H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = srv.server_address[1]
    base = "http://127.0.0.1:%d/sheet-google-home.html?pfBase=http://127.0.0.1:%d" % (port, port)
    art = os.environ.get("ARTIFACT_DIR") or "/tmp"
    out = {}
    with sync_playwright() as pw:
        b = pw.chromium.launch(**launch_kw(pw, headless=True))
        for name, init in (("live", camlive3.STUB), ("dead", DEAD), ("pads", None)):
            ctx = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            if init:
                ctx.add_init_script(init)
            pg = ctx.new_page()
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
            pg.goto(base, wait_until="domcontentloaded", timeout=60000)
            o = {}
            if name == "live":
                for _ in range(40):
                    pg.wait_for_timeout(500)
                    if pg.evaluate("() => document.querySelectorAll('#hub-cam-deck .hub-cam.hub-cam-live').length") == 3:
                        break
                pg.wait_for_timeout(1500)
            else:
                pg.wait_for_timeout(7000)
            o["before"] = pg.evaluate(AUDIT)
            o["targets"] = pg.evaluate(TARGETS)
            if name == "live":
                t0 = o["targets"][0] if o["targets"] else None
                if t0:
                    pg.evaluate("() => { window.__qaMark = 1; }")
                    pg.mouse.click(t0["x"], t0["y"]); pg.wait_for_timeout(700)
                    o["open"] = pg.evaluate(FULL); o["openAudit"] = pg.evaluate(AUDIT)
                    f1 = pg.evaluate(FRAME); pg.wait_for_timeout(1200); f2 = pg.evaluate(FRAME)
                    o["moved"] = f1 is not None and f2 is not None and f1 != f2
                    pg.screenshot(path=os.path.join(art, "camtap1-full-1920.png"))
                    c = o["open"].get("close")
                    if c:
                        pg.mouse.click(c["right"] - c["w"] / 2, c["bottom"] - c["h"] / 2); pg.wait_for_timeout(500)
                    o["closed"] = pg.evaluate(AUDIT)
                    o["closeGone"] = pg.evaluate("() => !document.querySelector('.hub-cam-full-close')")
            o["taps"] = tap_all(pg)
            o["errors"] = errs
            pg.screenshot(path=os.path.join(art, "camtap1-%s-1920.png" % name))
            out[name] = o
            ctx.close()
        b.close()
    srv.shutdown()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
