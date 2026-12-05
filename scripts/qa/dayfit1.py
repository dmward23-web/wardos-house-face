#!/usr/bin/env python3
"""DAYFIT1 · the hub Day card (Atlas 7:08 AM Dec 5, Dan's wall shots 05-dan-day-card-clip / 03-after-pair):
the time read "1:0", the title was cut mid-word, six round layout chips ate half the card and the TMR header sat alone
over "+2 more". Real browser, paired-hub fixture (neutral titles), 1920x1080, 1080x1920, 1180x820, 440x932, each in the
default and classic look. One JSON line."""
import json, os, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(os.environ.get("WARDOS_ROOT") or Path(__file__).resolve().parents[2])
PIN0 = "now=2026-12-05T07:04:00-06:00&freeze=1"
LONG = "Team basketball · Northside Recreation Center gym"


def e(t, s, en):
    return {"summary": t, "title": t, "start": s, "end": en, "allDay": False}


CAL = {"status": "live", "fetchedAt": "2026-12-05T07:00:00-06:00", "asOfIso": "2026-12-05",
       "upcomingLeaves": [e(LONG, "2026-12-05T13:05:00-06:00", "2026-12-05T14:00:00-06:00"),
                          e("Church brunch", "2026-12-06T10:30:00-06:00", "2026-12-06T11:30:00-06:00"),
                          e("Tree lot visit", "2026-12-06T15:00:00-06:00", "2026-12-06T16:00:00-06:00")]}
WEEK = {"asOfIso": "2026-12-05", "kids": {}}


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def log_message(self, *a):
        pass

    def do_GET(self):
        p = self.path.split("?", 1)[0]
        if p.startswith("/api/private/nest"):
            self.send_response(404); self.send_header("Content-Length", "0"); self.end_headers(); return
        if p.endswith("/kids-week.json"):
            b = json.dumps(WEEK).encode()
        elif p.endswith("/cal-live.json") or p.endswith("/cal-months.json"):
            b = json.dumps(CAL).encode()
        elif p.endswith("/private-names.json"):
            b = b"{}"
        else:
            return super().do_GET()
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)


JS = r"""() => {
  const card = document.querySelector('.leaveby.leaveby--hot');
  if (!card) return { missing: true };
  const vis = (el) => { const cs = getComputedStyle(el), r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 1 && r.height > 1; };
  const R = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const cr = R(card);
  const stage = document.querySelector('[data-wardos-stage-root], #wardos-stage, .wardos-stage');
  const s = cr.w / (card.offsetWidth || cr.w || 1);
  const clips = [], outside = [];
  card.querySelectorAll('.lb-day-t, .lb-day-what').forEach((el) => {
    if (!vis(el)) return;
    const r = R(el), t = (el.textContent || '').trim();
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible') clips.push(el.className + ': ' + t.slice(0, 40));
    if (r.l < cr.l - 1 || r.r > cr.r + 1) outside.push(el.className + ': ' + t.slice(0, 40));
  });
  const times = [...card.querySelectorAll('.lb-day-t')].filter(vis).map((el) => (el.textContent || '').trim());
  const whats = [...card.querySelectorAll('.lb-day-what')].filter(vis).map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim());
  const bareTmr = [...card.querySelectorAll('.lb-day-tmr')].filter(vis).filter((el) => ![...el.querySelectorAll('.lb-day-tchip')].some(vis)).length;
  const tmrRows = [...card.querySelectorAll('.lb-day-tmr .lb-day-tchip')].filter(vis).map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim());
  const chips = [...card.querySelectorAll('.leaveby-chip')];
  const shown = chips.filter(vis).map((el) => {
    const r = R(el), cs = getComputedStyle(el);
    const top = document.elementFromPoint(Math.min(innerWidth - 1, r.l + r.w / 2), Math.min(innerHeight - 1, r.t + r.h / 2));
    return { t: (el.textContent || '').trim(), w: r.w / s, h: r.h / s, fs: parseFloat(cs.fontSize) || 0, hit: !!(top && (top === el || el.contains(top))),
      inCard: r.l >= cr.l - 1 && r.r <= cr.r + 1 && r.t >= cr.t - 1 && r.b <= cr.b + 1 };
  });
  const covers = []; let checked = 0;
  document.querySelectorAll('.roster-time, .roster-title, .tile .tile-name, .tile-sub').forEach((el) => {
    if (!vis(el) || card.contains(el)) return;
    checked++;
    const r = R(el);
    const top = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.l + r.w / 2)), Math.min(innerHeight - 1, Math.max(0, r.t + r.h / 2)));
    if (top && (top === card || card.contains(top))) covers.push((el.textContent || '').trim().slice(0, 30));
  });
  return { card: cr, s, layout: card.getAttribute('data-layout') || (document.querySelector('[data-leaveby-layout]') || {}).getAttribute?.('data-leaveby-layout') || null,
    clips, outside, times, whats, bareTmr, tmrRows, chipNames: chips.map((el) => (el.textContent || '').trim()), shown, covers, checked };
}"""

PILL = r"""() => { const c = document.querySelector('.leaveby.leaveby--hot'); if (!c) return null;
  const el = [...c.querySelectorAll('.leaveby-chip')].find((x) => getComputedStyle(x).display !== 'none' && x.getBoundingClientRect().width > 1);
  if (!el) return null; const r = el.getBoundingClientRect(); return { t: (el.textContent || '').trim(), x: r.left + r.width / 2, y: r.top + r.height / 2 }; }"""


def main():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = srv.server_address[1]
    pin = PIN0 + "&pfBase=http://127.0.0.1:%d" % port
    vps = [(1920, 1080), (1080, 1920), (1180, 820), (440, 932)]
    out = {}
    with sync_playwright() as pw:
        b = pw.chromium.launch(**launch_kw(pw, headless=True))
        for w, h in vps:
            for look in ("", "classic"):
                ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
                ctx.add_init_script("try{localStorage.removeItem('wardos-leaveby-layout');localStorage.setItem('wardos-private-feed-token','dayfit1-fixture-key')}catch(e){}")
                pg = ctx.new_page()
                errs = []
                pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
                pg.goto("http://127.0.0.1:%d/sheet-index.html?%s%s" % (port, pin, "&look=" + look if look else ""), wait_until="domcontentloaded", timeout=60000)
                pg.wait_for_timeout(3500)
                k = "%dx%d%s" % (w, h, "-" + look if look else "")
                o = pg.evaluate(JS) or {}
                o["errors"] = errs
                if w == 1920 and not look:
                    seq = []
                    for _ in range(7):
                        p = pg.evaluate(PILL)
                        if not p:
                            seq.append(None); break
                        seq.append(p["t"])
                        pg.mouse.click(p["x"], p["y"])
                        pg.wait_for_timeout(400)
                    o["cycle"] = seq
                out[k] = o
                ctx.close()
        b.close()
    srv.shutdown()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
