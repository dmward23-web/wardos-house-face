#!/usr/bin/env python3
"""HOLD1 (IL-043) hub-outage replay. One JSON line, counts and booleans only.
The build is served on 127.0.0.1 with a fixture hub at the same origin (/api/private/*). The hub then answers 530 like a paused
box behind the tunnel, then comes back. Synthetic rows only (Qz names). Stamps are computed from the clock each load runs on
(IL-037: never a literal cache stamp). argv[1] = optional build root (a mutant copy)."""
import json, os, re, sys, threading, datetime as dt
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]
WEEK = Path(__file__).resolve().parent / "fixtures/day0-dec4/feed-kids-week.json"
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png",
         ".webp": "image/webp", ".json": "application/json", ".jpg": "image/jpeg", ".woff2": "font/woff2"}
CT = dt.timezone(dt.timedelta(hours=-6))
HUB = {"up": True, "week_down": False, "cal": None}


def iso(t):
    return t.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def cal_for(now):
    """now: aware datetime the page runs on. Two rows later today (+100 min, +4 h) and one tomorrow, fetched 5 min ago."""
    day = now.astimezone(CT)
    rows = [("Qzhold alpha", day + dt.timedelta(minutes=100)), ("Qzhold omega", day + dt.timedelta(hours=4)),
            ("Qzhold gamma", (day + dt.timedelta(days=1)).replace(hour=9, minute=0))]
    return {"status": "live", "fetchedAt": iso(now - dt.timedelta(minutes=5)), "asOfIso": day.strftime("%Y-%m-%d"),
            "upcomingLeaves": [{"summary": s, "start": t.isoformat()} for s, t in rows]}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        p = self.path.split("?", 1)[0].lstrip("/") or "index.html"
        m = re.match(r"api/private/([a-z-]+)\.json$", p)
        if m:
            name = m.group(1)
            if not HUB["up"] or (name == "kids-week" and HUB["week_down"]):
                d = b"error code: 1033"
                self.send_response(530)
            elif name == "cal-live" and HUB["cal"] is not None:
                d = json.dumps(HUB["cal"]).encode(); self.send_response(200)
            elif name == "cal-months" and HUB["cal"] is not None:
                d = json.dumps({"status": "live", "fetchedAt": HUB["cal"]["fetchedAt"], "upcomingLeaves": []}).encode(); self.send_response(200)
            elif name == "private-names":
                d = b'{"school":[]}'; self.send_response(200)
            elif name == "kids-week":
                d = WEEK.read_bytes(); self.send_response(200)
            else:
                d = b"{}"; self.send_response(404)
            self.send_header("Content-Type", "application/json")
        else:
            f = (ROOT / p).resolve()
            if not f.is_file() or ROOT not in f.parents:
                self.send_error(404)
                return
            d = f.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", TYPES.get(Path(p).suffix, "application/octet-stream"))
        self.send_header("Content-Length", str(len(d)))
        self.end_headers()
        try:
            self.wfile.write(d)
        except Exception:
            pass


PROBE = r"""() => {
  const de = document.documentElement, vis = e => { if (!e) return false; const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
  const up = document.querySelector('.panel > .hub-upper'), lay = document.querySelector("[data-live='leaveby-layouts']");
  const txt = lay ? (lay.textContent || '') : '';
  const timed = (txt.match(/\d{1,2}:\d{2}\s*[ap]/gi) || []).length;
  const cue = document.querySelector("[data-live='leaveby-asof']");
  let cueOk = null, cueText = '', cuePx = 0, cueOverlap = -1, cueInCard = null, cueCut = null;
  if (cue && vis(cue)) {
    cueText = (cue.textContent || '').trim(); cuePx = parseFloat(getComputedStyle(cue).fontSize) || 0;
    const r = cue.getBoundingClientRect(), card = up ? up.getBoundingClientRect() : null;
    cueInCard = !!card && r.left >= card.left - 1 && r.right <= card.right + 1 && r.top >= card.top - 1 && r.bottom <= card.bottom + 1;
    cueCut = cue.scrollWidth > cue.clientWidth + 1;
    const body = cue.parentElement; cueOverlap = 0;
    [...body.querySelectorAll('*')].filter(e => e !== cue && !cue.contains(e) && !e.contains(cue) && vis(e) && (e.textContent || '').trim()).forEach(e => {
      const q = e.getBoundingClientRect(); if (q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1) cueOverlap++; });
    cueOk = /^As of \d{1,2}:\d{2} (AM|PM)$/.test(cueText);
  }
  const store = [];
  [localStorage, sessionStorage].forEach(s => { for (let i = 0; i < s.length; i++) { const k = s.key(i), v = String(s.getItem(k) || '');
    if (/cal-live|kids-week|cal-months|upcomingLeaves|Qzhold/.test(k + v)) store.push(1); } });
  const PF = window.PrivateFeed, st = PF && PF.state ? PF.state() : {};
  return { card: vis(up), timed: timed, early: /Qzhold alpha/.test(txt), late: /Qzhold omega/.test(txt),
    pfOffline: de.classList.contains('pf-offline'), folded: de.classList.contains('wd1-nextup-empty'), pf: st.status || '',
    calFeed: (st.feeds && st.feeds['cal-live'] || {}).status || '', cue: !!(cue && vis(cue)), cueOk: cueOk, cuePx: cuePx,
    cueOverlap: cueOverlap, cueInCard: cueInCard, cueCut: cueCut, storeHits: store.length };
}"""


def open_pg(br, base, t0, week_down=False):
    HUB.update(up=True, week_down=week_down, cal=cal_for(t0))
    ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, timezone_id="America/Chicago", service_workers="block")
    ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','hold1-fixture-key')}catch(e){}")
    pg = ctx.new_page()
    pg.clock.install(time=t0)
    pg.goto(base + "/sheet-index.html?pfBase=" + base, wait_until="domcontentloaded", timeout=30000)
    pg.wait_for_timeout(3000); pg.clock.fast_forward(3000); pg.wait_for_timeout(1500)
    return ctx, pg


def step(pg, ms):
    """advance the page clock in 30 s steps, letting real network answer between steps"""
    left = ms
    while left > 0:                     # fast_forward fires each due timer once (the 60 s poll), not every animation frame
        n = min(60000, left); pg.clock.fast_forward(n); pg.wait_for_timeout(700); left -= n
    pg.wait_for_timeout(800)


def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    t0 = dt.datetime(2026, 12, 4, 11, 30, tzinfo=CT)
    out = {}
    log = lambda k: print("stage " + k, file=sys.stderr, flush=True)
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        ctx, pg = open_pg(br, base, t0)
        out["up"] = pg.evaluate(PROBE); log("up")
        HUB["up"] = False; step(pg, 180000); out["down"] = pg.evaluate(PROBE); log("down")
        if os.environ.get("HOLD1_SHOT"): pg.screenshot(path=os.environ["HOLD1_SHOT"])
        step(pg, 110 * 60000); out["aged"] = pg.evaluate(PROBE); log("aged")          # 13:10 row is past at 13:23; it must drop, 15:30 stays
        HUB["up"] = True; step(pg, 120000); out["back"] = pg.evaluate(PROBE); log("back")
        ctx.close()
        ctx, pg = open_pg(br, base, t0, week_down=True)                    # mixed: kids-week never answers this session
        HUB["up"] = False; step(pg, 180000); out["mixed"] = pg.evaluate(PROBE); log("mixed"); ctx.close()
        HUB.update(up=False)                                               # boot with no hub: fail closed (PRIVFEED1)
        ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, timezone_id="America/Chicago", service_workers="block")
        ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','hold1-fixture-key')}catch(e){}")
        pg = ctx.new_page(); pg.clock.install(time=t0)
        pg.goto(base + "/sheet-index.html?pfBase=" + base, wait_until="domcontentloaded", timeout=30000)
        pg.wait_for_timeout(3000); step(pg, 90000); out["cold"] = pg.evaluate(PROBE); log("cold"); ctx.close()
        now = dt.datetime.now(dt.timezone.utc)                             # one load on the real clock, no pin (gate bar c)
        HUB.update(up=True, week_down=False, cal=cal_for(now))
        ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, timezone_id="America/Chicago", service_workers="block")
        ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','hold1-fixture-key')}catch(e){}")
        pg = ctx.new_page(); pg.goto(base + "/sheet-index.html?pfBase=" + base, wait_until="domcontentloaded", timeout=30000)
        pg.wait_for_timeout(6000); out["real"] = pg.evaluate(PROBE); log("real"); ctx.close()
        br.close()
    httpd.shutdown()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
