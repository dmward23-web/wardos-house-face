#!/usr/bin/env python3
"""CAMLIVE3 · Atlas 7:08 AM Dec 5: on the paired wall all three hub camera tiles showed a LIVE badge plus the
"Camera resting" overlay on black, and nothing moved, although the stills and the stream request answered 200.
Cause: prism-face.js judged the deck "resting" from each tile's textContent, and the rest overlay's word stays in the
DOM after a tile goes LIVE, so the deck kept cams-resting and its !important CSS drew the overlay over live video.
Real browser, paired-hub fixture: three cameras, stills failing first (every tile rests), then a stubbed WebRTC client
(a moving canvas stream, no network) takes all three LIVE through the real house-nest.js path. One JSON line.
HUBNOCAM1 (Atlas 7:10 AM Dec 5, Dan's Nov 14 rule): the home face carries no camera tiles at all; the live deck lives on
the camera board (sheet-google-home.html). So the LIVE checks run on the board, and the hub is probed for any camera
tile, video, stream or camera word."""
import json, os, sys, threading
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(os.environ.get("WARDOS_ROOT") or Path(__file__).resolve().parents[2])


def live():
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    cams = [{"id": "qa-cam-%d" % i, "name": n, "place": n, "snapshotUrl": "data/nest-snaps/%s.jpg" % s, "snapCapturedAt": now}
            for i, (n, s) in enumerate([("Backyard", "backyard"), ("Garage", "garage"), ("Front door", "front-door")], 1)]
    return {"status": "live", "fetchedAt": now, "updatedAt": now, "cameras": cams, "cameraCount": 3}


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def log_message(self, *a):
        pass

    def do_GET(self):
        p = self.path.split("?", 1)[0]
        if p.startswith("/api/private/nest/"):
            self.send_response(503); self.send_header("Content-Length", "0"); self.end_headers(); return
        if p.endswith("/nest-live.json"):
            b = json.dumps(live()).encode()
        elif p.endswith("/kids-week.json"):
            b = json.dumps({"asOfIso": "2026-12-05", "kids": {}}).encode()
        elif p.endswith("/cal-live.json") or p.endswith("/cal-months.json"):
            b = json.dumps({"status": "live", "fetchedAt": datetime.now(timezone.utc).isoformat(), "asOfIso": "2026-12-05", "upcomingLeaves": []}).encode()
        elif p.endswith("/private-names.json"):
            b = b"{}"
        else:
            return super().do_GET()
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)


STUB = r"""(() => {
  window.__qaStreams = 0;
  const stub = { startStream: function (id, vid) {
    window.__qaStreams++;
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d'); let f = 0;
    const iv = setInterval(() => { f++; x.fillStyle = 'hsl(' + (f * 37 % 360) + ',80%,50%)'; x.fillRect(0, 0, 320, 180); x.fillStyle = '#fff'; x.fillRect((f * 9) % 300, 60, 20, 60); }, 50);
    return new Promise((res) => setTimeout(() => { vid.srcObject = c.captureStream(20); res({ pc: null, stop: () => clearInterval(iv) }); }, 1500));
  } };
  try { Object.defineProperty(window, 'NestWebRtc', { configurable: false, get: () => stub, set: () => {} }); } catch (e) {}
  try { localStorage.setItem('wardos-private-feed-token', 'camlive3-fixture-key'); } catch (e) {}
})();"""

PROBE = r"""() => {
  const deck = document.getElementById('hub-cam-deck');
  if (!deck) return { missing: true };
  const tiles = [...deck.querySelectorAll('.hub-cam')].map((el) => {
    const pill = el.querySelector('.hub-cam-pill'), rest = el.querySelector('.hub-cam-rest'), vid = el.querySelector('video.hub-cam-video');
    const vr = vid ? vid.getBoundingClientRect() : null;
    let top = null;
    if (vr && vr.width > 2) { const t = document.elementFromPoint(vr.left + vr.width / 2, vr.top + vr.height / 2); top = t ? ((t === vid || (t.contains(vid) && t.classList.contains('hub-cam-media-wrap') && getComputedStyle(vid).pointerEvents === 'none')) ? 'video' : (t.closest('.hub-cam-rest') ? 'rest' : t.tagName + '.' + String(t.className).slice(0, 40))) : null; }
    return { live: el.classList.contains('hub-cam-live'), resting: el.classList.contains('hub-cam-resting'),
      pill: pill && getComputedStyle(pill).display !== 'none' && !pill.hidden ? (pill.textContent || '').trim() : '',
      restShown: !!(rest && getComputedStyle(rest).display !== 'none' && rest.getBoundingClientRect().height > 2),
      hadRest: !!rest, video: vid ? { w: vid.videoWidth, t: vid.currentTime, paused: vid.paused, shown: !!(vr && vr.width > 2 && getComputedStyle(vid).display !== 'none') } : null, top };
  });
  return { deckResting: deck.classList.contains('cams-resting'), streams: window.__qaStreams || 0, tiles,
    deckShown: !deck.hidden && getComputedStyle(deck).display !== 'none' && deck.getBoundingClientRect().height > 100,
    deckBox: (() => { const r = deck.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; })(),
    foots: [...deck.querySelectorAll('.hub-cam-foot')].map((f) => { const r = f.getBoundingClientRect(); return Math.round(r.bottom); }),
    labelPx: [...deck.querySelectorAll('.hub-cam-label')].map((l) => parseFloat(getComputedStyle(l).fontSize)),
    scrollH: document.documentElement.scrollHeight,
    gridShown: [...document.querySelectorAll('.cam-grid')].some((g) => getComputedStyle(g).display !== 'none' && g.getBoundingClientRect().height > 2) };
}"""

HUB = r"""() => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 2 && r.height > 2 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
  const camEls = [...document.querySelectorAll('#hub-cam-deck, .hub-cam-deck, .hub-cam, video, .hub-cam-rest, [aria-label*="amera" i]')];
  const words = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (tw.nextNode()) { const n = tw.currentNode; const t = (n.textContent || '').trim(); if (!t || !/camera resting|needs pairing|^LIVE$|^STILL$/i.test(t)) continue; const el = n.parentElement; if (el && vis(el)) words.push(t.slice(0, 40)); }
  return { deck: !!document.getElementById('hub-cam-deck'), tiles: document.querySelectorAll('.hub-cam').length,
    shownCamEls: camEls.filter(vis).map((el) => el.tagName + '.' + String(el.className || el.id).slice(0, 40)),
    videos: document.querySelectorAll('video').length, streams: window.__qaStreams || 0, words };
}"""

FRAME = r"""() => [...document.querySelectorAll('#hub-cam-deck video.hub-cam-video')].map((v) => {
  try { const c = document.createElement('canvas'); c.width = 32; c.height = 18; const x = c.getContext('2d'); x.drawImage(v, 0, 0, 32, 18);
    const d = x.getImageData(0, 0, 32, 18).data; let h = 0; for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) >>> 0; return h; } catch (e) { return 'err'; } })"""


def main():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = srv.server_address[1]
    out = {}
    with sync_playwright() as pw:
        b = pw.chromium.launch(**launch_kw(pw, headless=True))
        for look in ("", "classic"):
            ctx = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            ctx.add_init_script(STUB)
            pg = ctx.new_page()
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
            q = "?pfBase=http://127.0.0.1:%d%s" % (port, "&look=" + look if look else "")
            pg.goto("http://127.0.0.1:%d/sheet-index.html%s" % (port, q), wait_until="domcontentloaded", timeout=60000)
            pg.wait_for_timeout(6000)  # long enough for a deck to rest, stream and go LIVE if one were mounted
            hub = pg.evaluate(HUB)
            hub["errors"] = list(errs)
            del errs[:]
            pg.goto("http://127.0.0.1:%d/sheet-google-home.html%s" % (port, q), wait_until="domcontentloaded", timeout=60000)
            pg.wait_for_timeout(1200)
            early = pg.evaluate(PROBE)
            o = None
            for _ in range(40):
                pg.wait_for_timeout(500)
                o = pg.evaluate(PROBE)
                if o.get("tiles") and all(t["live"] for t in o["tiles"]):
                    break
            pg.wait_for_timeout(2500)
            o = pg.evaluate(PROBE)
            f1 = pg.evaluate(FRAME); pg.wait_for_timeout(1500); f2 = pg.evaluate(FRAME)
            o["early"] = early
            o["moved"] = [a != b2 for a, b2 in zip(f1, f2)]
            o["errors"] = errs
            o["hub"] = hub
            pg.screenshot(path=os.path.join(os.environ.get("ARTIFACT_DIR") or "/tmp", "camlive3-board-%s.png" % (look or "default")))
            out[look or "default"] = o
            ctx.close()
        b.close()
    srv.shutdown()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
