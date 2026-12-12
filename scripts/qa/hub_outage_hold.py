#!/usr/bin/env python3
"""HOLD1 v8 (IL-043/IL-022/IL-045/IL-059) hub-outage harness. One JSON line on stdout, counts and booleans only.
The build is served on 127.0.0.1 with a fixture hub at the same origin (/api/private/*). Each calendar feed has its own mode:
up, 530 (paused box behind the tunnel), hang (no answer past the 6 s abort), drop (connection closed with no answer), 401,
403, or gate (answer held until the harness lets it go). Rows are synthetic (Qzhold names at real live length). Stamps are
computed from the clock the page runs on (IL-037). Kid boards are found by file pattern at run time; no kid name is in this file.
argv[1] = optional build root (a mutant copy); argv[2] = optional comma list of groups to run (default all)."""
import json, os, re, sys, socket, threading, time, datetime as dt
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 and sys.argv[1] else Path(__file__).resolve().parents[2]
ONLY = set(sys.argv[2].split(",")) if len(sys.argv) > 2 and sys.argv[2] else None
WEEK = json.loads((Path(__file__).resolve().parent / "fixtures/day0-dec4/feed-kids-week.json").read_text())
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png",
         ".webp": "image/webp", ".json": "application/json", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".mp4": "video/mp4"}
CT = dt.timezone(dt.timedelta(hours=-6))
CAL = ("cal-live", "kids-week", "cal-months")
KIDS = sorted(p.stem for p in ROOT.glob("kid-*.html") if "-pre-" not in p.name)
SURF = [("wall", "wall.html", (1920, 1080, 1)), ("hub", "sheet-index.html", (1920, 1080, 1)), ("dad", "sheet-dan.html", (1920, 1080, 1))] + \
       [("k%d" % (i + 1), k + ".html", (1920, 1080, 1)) for i, k in enumerate(KIDS)] + [("phone", "sheet-index.html", (390, 844, 3))]
if os.environ.get("HOLD1_SURF"):   # debugging only; the gate run (the .mjs) never sets it
    SURF = [x for x in SURF if x[0] in os.environ["HOLD1_SURF"].split(",")]
LONG = ["Qzleave the north lot by 7:40 for the Northside early drop line", "Qzpack the Qh12 bag and the Qh14 folder the night before school days",
        "Qzcheck the Northside board before the late pickup window"]  # joined with "  ·  ": 198 chars, past the 193 live line
# HOLD1 T5 fix: the old alpha name hit the pickup rename (rendered as a generic pickup title) and the old omega name hit the denied-word filter,
# so alpha could never be seen and omega never rendered; both names now render as written (checked through HouseEventDisplay.summarize)
NAMES = ["Qzhold alpha Northside long practice", "Qzhold omega Northside late field practice", "Qzhold gamma Northside morning group"]
S = {"now": 0, "slot": None, "foot": "none", "gate": threading.Event(),
     "feeds": {}, "hits": {}}


def reset_feeds():
    S["feeds"] = {n: {"mode": "up", "off": 7, "nostamp": False, "ahead": 0} for n in CAL}
    S["feeds"]["_other"] = {"mode": "up"}
    S["gate"] = threading.Event()
    S["foot"] = "none"
    S["rows"] = None
    S["kwq"] = None
    S["mrows"] = None


def iso(ms):
    return dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def stamp_ms(f):
    return S["now"] - f["off"] * 60000 + f["ahead"] * 60000


def body(name):
    f = S["feeds"][name]
    now = dt.datetime.fromtimestamp(S["now"] / 1000, CT)
    slot = S["slot"]
    if name == "cal-live":
        rows = S.get("rows") or [(NAMES[0], slot + dt.timedelta(minutes=100)), (NAMES[1], slot + dt.timedelta(hours=4)),
                                 (NAMES[2], (slot + dt.timedelta(days=1)).replace(hour=9, minute=0))]   # HOLD1 E1: T7/T7b pin their own rows
        d = {"status": "live", "fetchedAt": iso(stamp_ms(f)), "asOfIso": now.strftime("%Y-%m-%d"),
             "upcomingLeaves": [dict({"summary": r[0], "start": r[1] if isinstance(r[1], str) else r[1].isoformat()},
                                     **({"end": r[2] if isinstance(r[2], str) else r[2].isoformat(), "allDay": isinstance(r[2], str) or len(r) > 3} if len(r) > 2 else {}))
                                for r in rows]}   # HOLD1 E1.2: a row may carry an end (spanning / all-day)
    elif name == "cal-months":
        d = {"status": "live", "fetchedAt": iso(stamp_ms(f)), "upcomingLeaves": [{"summary": q, "start": a, "end": b, "allDay": True} for q, a, b in (S.get("mrows") or [])]}   # HOLD1 E2: T7b-3 pins one all-day months row
    else:
        d = json.loads(json.dumps(WEEK))
        for k in ("fetchedAt", "updatedAt"):
            d.pop(k, None)
        d["refreshedAt"] = iso(stamp_ms(f))
        d["asOfIso"] = now.strftime("%Y-%m-%d")
        dan = d.setdefault("kids", {}).setdefault("dan", {})
        dan["leaveBys"] = [{"what": w} for w in LONG] if S["foot"] == "long" else []
        dan["picks"] = []
        if S.get("kwq"):   # HOLD1 E1.2: dated boardStrip.queue rows (the dec4 fixture's queue is empty)
            d.setdefault("boardStrip", {})["queue"] = [{"summary": q, "label": q, "startIso": a.isoformat(), "endIso": b.isoformat()} for q, a, b in S["kwq"]]
    if f.get("nostamp"):
        for k in ("fetchedAt", "updatedAt", "refreshedAt"):
            d.pop(k, None)
    return json.dumps(d).encode()


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"

    def log_message(self, *a):
        pass

    def send(self, code, d, ctype="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(d)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(d)
        except Exception:
            pass

    def do_GET(self):
        p = self.path.split("?", 1)[0].lstrip("/") or "index.html"
        m = re.match(r"api/private/([a-z-]+)\.json$", p)
        if not m:
            f = (ROOT / p).resolve()
            if not f.is_file() or ROOT not in f.parents:
                self.send_error(404)
                return
            return self.send(200, f.read_bytes(), TYPES.get(Path(p).suffix, "application/octet-stream"))
        name = m.group(1)
        S["hits"][name] = S["hits"].get(name, 0) + 1
        f = S["feeds"].get(name) or S["feeds"]["_other"]
        mode = f["mode"]
        if mode == "530":
            return self.send(530, b"error code: 1033", "text/plain")
        if mode in ("401", "403"):
            return self.send(int(mode), b'{"error":"key"}')
        if mode == "hang":
            time.sleep(9)
            return self.send(530, b"error code: 1033", "text/plain")
        if mode == "drop":
            try:
                self.connection.shutdown(socket.SHUT_RDWR)
            except Exception:
                pass
            self.close_connection = True
            return
        if mode == "gate":
            S["gate"].wait(20)
        if mode == "gate530":
            S["gate"].wait(20)
            return self.send(530, b"error code: 1033", "text/plain")
        if name in CAL:
            return self.send(200, body(name))
        if name == "private-names":
            return self.send(200, b'{"school":[]}')
        return self.send(404, b"{}")


PROBE = r"""async () => {
  const de = document.documentElement, vis = e => { if (!e) return false; const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
  const R = e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
  const hit = (a, b) => a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1;
  const txt = document.body ? (document.body.innerText || '') : '';
  const cues = [...document.querySelectorAll('[data-pf-asof]')], vc = cues.filter(vis);
  const cue = vc[0] || null;
  const MOUNTS = "[data-mount-today-events],[data-mount-sports],[data-mount-school],[data-mount-appointments],[data-mount-consume-next],[data-mount-consume-ahead],[data-mount-dan-leave],[data-mount-dan-week]";
  const mounts = [...document.querySelectorAll(MOUNTS)];
  const lay = document.querySelector("[data-live='leaveby-layouts']");
  const layTxt = lay && vis(lay) ? (lay.innerText || '') : '';
  const o = {
    qz: (txt.match(/Qzhold/g) || []).length, layDomQz: (String((lay && lay.textContent) || "").match(/Qzhold/g) || []).length, alpha: /Qzhold alpha/.test(layTxt), omega: /Qzhold omega/.test(layTxt), gamma: /Qzhold gamma/.test(layTxt),
    alphaB: /Qzhold alpha/.test(txt), omegaB: /Qzhold omega/.test(txt), gammaB: /Qzhold gamma/.test(txt),
    mountsShown: mounts.filter(m => getComputedStyle(m).display !== 'none').length,
    timed: (layTxt.match(/\d{1,2}:\d{2}\s*[ap]/gi) || []).length,
    mountsFull: mounts.filter(m => vis(m) && (m.textContent || '').trim()).length, mountsAll: mounts.length,
    asOfText: (txt.match(/As of \d/g) || []).length, offText: (txt.match(/Hub offline/g) || []).length,
    ains: !!(document.body && document.body.getAttribute('data-kid') === 'ainsley'), cueDigitEver: window.__cueDigit || 0, cueSeenEver: window.__cueSeen || 0, ainsText: (txt.match(/Schedule may be out of date/g) || []).length,
    cues: cues.length, cueVis: vc.length, cueText: cue ? (cue.textContent || '').trim() : '', cueSrc: cue ? cue.getAttribute('data-asof-src') : '',
    cueAria: cue ? cue.getAttribute('aria-label') === (cue.textContent || '').trim() : null,
    cuePx: cue ? parseFloat(getComputedStyle(cue).fontSize) : 0,
    pfOffline: de.classList.contains('pf-offline'), folded: de.classList.contains('wd1-nextup-empty'),
    offCal: de.classList.contains('pf-off-cal-live'), offKw: de.classList.contains('pf-off-kids-week'), offMo: de.classList.contains('pf-off-cal-months'),
    revokedAttr: de.hasAttribute('data-pf-revoked'), droppedAttr: de.hasAttribute('data-pf-dropped'), flag: de.hasAttribute('data-pf-asof-on'),
    asofW: de.style.getPropertyValue('--pf-asof-w') || '', card: vis(document.querySelector('.panel > .hub-upper')),
  };
  const P = window.PrivateFeed;
  try { const st = P.state(); o.pf = st.status || ''; o.fs = {}; Object.keys(st.feeds || {}).forEach(k => { if (/^(cal-live|kids-week|cal-months)$/.test(k)) { o.fs[k] = st.feeds[k].status; o.fw = o.fw || {}; o.fw[k] = String(st.feeds[k].why || '').replace(/[^A-Za-z0-9 ]/g, '').slice(0, 24); } });
    o.revoked = P.revoked ? P.revoked() : null; o.dropped = P.dropped ? P.dropped() : null; o.dropKw = P.dropped ? !!P.dropped("kids-week") : null; } catch (e) { o.pf = 'err'; }
  try { o.kidData = !!(window.WardKids && window.WardKids._data); } catch (e) { o.kidData = null; }
  if (cue) {
    const c = R(cue); o.cueR = c; o.cueOverlap = 0;
    [...document.body.querySelectorAll('*')].filter(e => e !== cue && !cue.contains(e) && !e.contains(cue) && vis(e) && e.children.length === 0 && (e.textContent || '').trim())
      .forEach(e => { if (hit(R(e), c)) o.cueOverlap++; });
    o.cueInView = c.l >= 0 && c.t >= 0 && c.r <= innerWidth && c.b <= innerHeight;
    o.cueCut = cue.scrollWidth > cue.clientWidth + 1;
    o.cueW = cue.offsetWidth;
  }
  const seat = document.querySelector('[data-dad-seat]');
  if (seat && vis(seat)) {
    const foot = seat.querySelector('[data-ds-foot]'), week = seat.querySelector('[data-ds-week]'), music = seat.querySelector('.ds-music'), pair = seat.querySelector('.ds-pair');
    o.dad = { seat: R(seat), footVis: vis(foot), pairVis: vis(pair), musicB: music && vis(music) ? R(music).b : 0, footLen: (foot.textContent || '').length, footPx: parseFloat(getComputedStyle(foot).fontSize),
      footFitsX: foot.scrollWidth <= foot.clientWidth + 1, footFitsY: foot.scrollHeight <= foot.clientHeight + 1,
      ws: getComputedStyle(foot).whiteSpace, weekRows: week ? (week.innerText.match(/Qzhold/g) || []).length : 0,
      nextBoot: /Reading your calendar/.test((seat.querySelector('[data-ds-next]') || {}).textContent || '') };
    if (vis(foot)) { o.dad.foot = R(foot); const rg = document.createRange(); rg.selectNodeContents(foot); let gr = -1, gb = -1;
      [...rg.getClientRects()].forEach(q => { if (q.width > 0) { gr = Math.max(gr, q.right); gb = Math.max(gb, q.bottom); } }); o.dad.glyphR = gr; o.dad.glyphB = gb; }
    if (cue && seat.contains(cue)) {
      const c = R(cue); o.dad.cueZ = getComputedStyle(cue).zIndex;
      o.dad.cueHitsFoot = vis(foot) ? hit(R(foot), c) : false; o.dad.cueHitsWeek = week && vis(week) ? hit(R(week), c) : false;
      o.dad.glyphClear = vis(foot) ? o.dad.glyphR <= c.l + 0.5 : true;
      // below 1920 the stage scales the 1920 wall (data-wallmedia), so its 48 px safe margin is 48 x the stage scale on screen
      const sc = document.documentElement.getAttribute('data-wallmedia') === '1' ? R(seat).w / 1824 : 1;
      o.dad.cueR = c.r; o.dad.safeR = innerWidth - 48 * sc;
      o.dad.cueRightSafe = c.r <= innerWidth - 48 * sc + 1;
    }
    let bottom = 0; [...seat.querySelectorAll('*')].filter(vis).forEach(e => { bottom = Math.max(bottom, e.getBoundingClientRect().bottom); });
    o.dad.bottom = bottom;
  }
  let hits = 0;
  [localStorage, sessionStorage].forEach(s => { for (let i = 0; i < s.length; i++) { const k = s.key(i), v = String(s.getItem(k) || '');
    if (/cal-live|kids-week|cal-months|upcomingLeaves|Qzhold|leaveBys/.test(k + v)) hits++; } });
  try { const dbs = indexedDB.databases ? await indexedDB.databases() : []; o.idb = dbs.length; } catch (e) { o.idb = -1; }
  try { o.caches = window.caches ? (await caches.keys()).length : 0; } catch (e) { o.caches = -1; }
  o.storeHits = hits;
  return o;
}"""
FETCH503 = "async () => { const out = {}; for (const n of ['cal-live','kids-week','cal-months']) { try { const r = await fetch('data/' + n + '.json?t=' + Date.now()); let st = '-'; try { st = ((PrivateFeed.state().feeds[n]) || {}).status || '-'; } catch (x) {} out[n] = r.status + ':' + st; } catch (e) { out[n] = '-1'; } } return out; }"


def stage(k):
    print("stage " + k, file=sys.stderr, flush=True)


class Run:
    def __init__(self, br, base):
        self.br, self.base = br, base
        self.ctx = self.pg = None
        self.feeds = []
        self.asked = []

    def open(self, surf, pin, token=True, viewport=None, real=False, no_stage=False):
        name, path, vp = surf
        w, h, dpr = viewport or vp
        self.surf = name
        self.asked = []
        self.ctx = self.br.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, timezone_id="America/Chicago",
                                       service_workers="block")
        self.ctx.set_default_timeout(20000)
        if token:
            self.ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','hold1-fixture-key')}catch(e){}")
        # house-home.js idle return navigates Dad and kid boards to the hub after IDLE_MS; that new page is a new document
        # (FRESH1 reload hold, out of HOLD1 scope), so the harness pins the page with the supported data-no-idle pause.
        self.ctx.add_init_script("document.addEventListener('DOMContentLoaded',function(){document.documentElement.setAttribute('data-no-idle','1')})")
        # Atlas 08:0x ruling: a digit must never appear in the cue on her board, not even for one paint before her scrub runs
        self.ctx.add_init_script("window.__cueDigit=0;window.__cueSeen=0;new MutationObserver(function(){var c=document.querySelectorAll('[data-pf-asof]');for(var i=0;i<c.length;i++){if((c[i].textContent||'').length)window.__cueSeen++;if(/[0-9]/.test(c[i].textContent||''))window.__cueDigit++;}}).observe(document,{childList:true,subtree:true,characterData:true})")
        self.pg = self.ctx.new_page()
        if no_stage:
            self.pg.route("**/wardos-stage.js*", lambda r: r.fulfill(status=200, content_type="application/javascript", body=""))
        self.navs = 0
        if os.environ.get("HOLD1_NAVDBG"):
            cdp = self.ctx.new_cdp_session(self.pg); cdp.send("Page.enable"); cdp.send("Network.enable")
            def _ini(e):
                if e.get("type") != "Document": return
                st = (e.get("initiator") or {}).get("stack") or {}
                fr = [(re.sub(r".*/", "", f.get("url", ""))[:12], f.get("lineNumber"), f.get("functionName", "")[:20]) for f in (st.get("callFrames") or [])[:4]]
                sys.stderr.write("doc init=%s frames=%s\n" % ((e.get("initiator") or {}).get("type"), fr))
            cdp.on("Network.requestWillBeSent", _ini)
            cdp.on("Page.frameRequestedNavigation", lambda e: sys.stderr.write("nav reason=%s disp=%s fresh=%s\n" % (e.get("reason"), e.get("disposition"), "fresh=" in e.get("url", ""))))
        # navs counts new documents (DOMContentLoaded), so a same-document history/hash change on the dad sheet is not a reload; any fresh= navigation still adds 100
        self.pg.on("domcontentloaded", lambda pg: setattr(self, "navs", self.navs + 1))
        self.pg.on("framenavigated", lambda fr: setattr(self, "navs", self.navs + (100 if fr == self.pg.main_frame and "fresh=" in fr.url else 0)))
        if real:
            S["now"] = int(time.time() * 1000)
        else:
            S["now"] = int(pin.timestamp() * 1000)
            self.pg.clock.install(time=pin)
        self.t0 = time.time() - S["now"] / 1000.0
        self.pg.goto(self.base + "/" + path + "?pfBase=" + self.base, wait_until="domcontentloaded", timeout=30000)
        self.pg.wait_for_timeout(3000)
        if not real:
            self.ff(3000)
        self.pg.wait_for_timeout(1500)
        self.sync()
        self.topen = S["now"]
        try:
            self.feeds = self.pg.evaluate("() => Object.keys((window.PrivateFeed && PrivateFeed.state().feeds) || {}).filter(k => /^(cal-live|kids-week|cal-months)$/.test(k))")
        except Exception:
            self.feeds = []
        return self

    def sync(self):
        try:
            S["now"] = int(self.pg.evaluate("() => Date.now()"))
        except Exception:
            pass

    def ff(self, ms):
        self.pg.clock.fast_forward(ms)
        self.pg.wait_for_timeout(400)
        self.sync()

    def step(self, ms, chunk=60000):
        left = ms
        while left > 0:
            n = min(chunk, left)
            self.pg.clock.fast_forward(n)
            self.pg.wait_for_timeout(500)
            left -= n
        self.pg.wait_for_timeout(600)
        self.sync()

    def get(self, names=None):
        # default: the feeds the page asked at open, plus any this run asked on its own (the wall asks none at boot)
        if names: self.asked = list(dict.fromkeys(list(getattr(self, "asked", [])) + list(names)))
        names = [n for n in (names or list(dict.fromkeys(list(self.feeds) + list(getattr(self, "asked", []))))) if n in CAL]
        self.sync()
        try:
            return self.pg.evaluate("async (ns) => { const r = await Promise.all(ns.map(n => PrivateFeed.get(n).then(x => x.status, () => 'err'))); return r; }", names)
        except Exception:
            return None

    def consumer(self):
        """the surface's own refetch path: hub strip 60 s tick, Dad 5 min load, kid tap-retry boot"""
        s = self.surf
        if s in ("hub", "phone", "wall"):
            self.step(61000)
        elif s == "dad":
            self.step(5 * 60000 + 1000)
        else:
            self.pg.evaluate("(k) => window.WardKids && WardKids.boot(k)", KIDS[int(s[1:]) - 1].split("-", 1)[1])
            self.pg.wait_for_timeout(1500)
            self.sync()

    def trigger(self):
        self.get()
        self.consumer()
        self.pg.wait_for_timeout(800)

    def probe(self):
        self.sync()
        r = self.pg.evaluate(PROBE)
        r["navs"] = self.navs    # main-frame navigations since open (1 = no reload)
        if os.environ.get("HOLD1_DBG"):   # debug only: anchor visibility (counts and booleans, no text)
            r["dbg"] = self.pg.evaluate("""() => { const v = (s) => { const e = document.querySelector(s); return e ? (e.getClientRects().length ? 1 : 0) : -1; };
              const L = document.querySelector("[data-live='leaveby-layouts']"); const fx = (t) => (String(t || '').match(/Qzhold \\w+/g) || []).join('|');
              const FXN = ["Qzhold alpha Northside long practice pickup", "Qzhold omega Northside late field session"]; const fxf = FXN.map(nm => { const e = {summary: nm, start: new Date(Date.now() + 100*60000).toISOString()}; const AF = window.AwayFilter, D = window.HouseEventDisplay; let sm = 0; try { sm = D && D.summarize ? (D.summarize(e, window.WardosAudience || 'shared') ? 1 : 0) : -1; } catch (x) { sm = -2; } return [window.HouseFaceLaw ? (HouseFaceLaw.keepEvent(e) ? 1 : 0) : -1, AF && AF.hasMonths ? (AF.hasMonths() ? 1 : 0) : -1, AF && AF.keepItem ? (AF.keepItem(e, AF.now()) ? 1 : 0) : -1, D && D.isDenied ? (D.isDenied(e) ? 1 : 0) : -1, sm].join(''); }).join('/');
              return { fxf: fxf, layVis: L ? (L.getClientRects().length ? 1 : 0) : -1, layQ: fx(L && L.innerText), layQc: fx(L && L.textContent), bodyQ: fx(document.body.innerText), hero: v('[data-mount-consume-next]'), te: v('[data-mount-today-events]'), days: v('#sec-days'), kwon: document.body.classList.contains('kw-on') ? 1 : 0,
                heroKids: (document.querySelector('[data-mount-consume-next]') || {childElementCount: -1}).childElementCount, cueIn: document.querySelector('[data-pf-asof]') ? 1 : 0, ...(() => { const c = document.querySelector('[data-pf-asof]'); if (!c) return {}; const cs = getComputedStyle(c), b = c.getBoundingClientRect();
                return { cHid: c.hidden ? 1 : 0, fst: (() => { try { const st = PrivateFeed.state(), a = PrivateFeed.asOf(); return ['cal-live','kids-week','cal-months'].map(n => n + ':' + ((st.feeds[n] || {}).status || '-') + ':' + (PrivateFeed.dropped(n) ? 'D' : '')).join(' ') + ' show=' + a.show + ' src=' + a.src; } catch (e) { return 'err'; } })(), cLen: c.textContent.length, cShape: (/^(As of [0-9:]+ [AP]M|Hub offline|As of ?)$/.test(c.textContent) ? c.textContent.replace(/[0-9]/g,'9') : 'other'), cAria: (c.getAttribute('aria-label')||'').length, cDisp: cs.display, cVis: cs.visibility, cOp: cs.opacity, cH: Math.round(b.height), cW: Math.round(b.width), cTop: Math.round(b.top), vh: innerHeight, pDisp: getComputedStyle(c.parentNode).display, pOv: getComputedStyle(c.parentNode).overflow, aon: document.documentElement.hasAttribute('data-pf-asof-on') ? 1 : 0 }; })() }; }""")
        return r

    def shim(self):
        """HOLD1 E1.2: what the private-feed shim hands a consumer right now (booleans and counts only, no row text)."""
        return self.pg.evaluate("""async () => { const o = {}; const g = async (u) => { try { const r = await fetch(u + '?t=' + Date.now(), {cache: 'no-store'}); return r.ok ? await r.json() : null; } catch (e) { return null; } };
          const c = await g('data/cal-live.json'), w = await g('kids-week.json');
          const L = (c && c.upcomingLeaves) || [], nm = (k) => L.some(r => new RegExp('Qzhold ' + k).test(r.summary || ''));
          o.cal = !!c; o.calN = L.length; o.alpha = nm('alpha'); o.omega = nm('omega'); o.gamma = nm('gamma');
          o.kw = !!w; o.kwQ = w && w.boardStrip && Array.isArray(w.boardStrip.queue) ? w.boardStrip.queue.length : -1;
          o.kwToday = w && w.kids ? Object.values(w.kids).reduce((n, k) => n + ((k && Array.isArray(k.today)) ? k.today.length : 0), 0) : -1;
          o.kwHot = w && w.kids ? Object.values(w.kids).filter(k => k && k.hottest).length : -1;
          try { const D = window.WardKids && WardKids._data; o.wkToday = D && D.kids ? Object.values(D.kids).reduce((n, k) => n + ((k && Array.isArray(k.today)) ? k.today.length : 0), 0) : -1; } catch (e) { o.wkToday = null; }
          try { o.dropCal = !!PrivateFeed.dropped('cal-live'); o.dropKw = !!PrivateFeed.dropped('kids-week'); } catch (e) { o.dropCal = o.dropKw = null; }
          return o; }""")

    def close(self):
        try:
            self.pg.unroute_all(behavior="ignoreErrors")
        except Exception:
            pass
        try:
            self.ctx.close()
        except Exception:
            pass


def mode(m, names=CAL):
    for n in names:
        S["feeds"][n]["mode"] = m


def slot_pin(h, m, day=4):
    return dt.datetime(2026, 12, day, h, m, tzinfo=CT)


def want(g):
    return ONLY is None or g in ONLY


def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {"kids": len(KIDS), "surfaces": [s[0] for s in SURF]}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        R = Run(br, base)
        slots = {"am": (7, 0), "pm": (17, 10)}
        # T1 / T1e / T2 / T5 · every surface, both slots: hold on 530 (3 min), on the 6 s timeout and on a dropped connection
        if want("t1"):
            for surf in SURF:
                for sk, (hh, mm) in slots.items():
                    reset_feeds(); S["slot"] = slot_pin(hh, mm)
                    if surf[0] == "dad":
                        S["foot"] = "long"
                    key = "t1.%s.%s" % (surf[0], sk); o = out[key] = {}
                    R.open(surf, S["slot"]); o["feeds"] = len(R.feeds)
                    o["up"] = R.probe()
                    mode("530"); R.trigger(); R.step(3 * 60000); o["h530"] = R.probe()
                    # T1e repaints while held: Dad day tap + 5 min load, kid mount rewrite, strip paintLayouts tick
                    if surf[0] == "dad":
                        try:
                            R.pg.click("[data-ds-day]", timeout=3000)
                        except Exception:
                            o["noDay"] = True
                        R.pg.wait_for_timeout(500)
                    if os.environ.get("HOLD1_DBG"):
                        R.pg.evaluate("""() => { const c = document.querySelector('[data-pf-asof]'); if (!c) return; window.__cueW = [];
                          const fr = () => (new Error().stack || '').split('\\n').slice(2, 6).map(l => (l.match(/([a-z0-9-]+\\.js)[^:]*:(\\d+)/) || []).slice(1).join(':')).join(' < ');
                          const d = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
                          Object.defineProperty(c, 'textContent', { configurable: true, get() { return d.get.call(this); }, set(v) { window.__cueW.push(String(v).length + ' ' + fr()); d.set.call(this, v); } });
                          const dI = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
                          Object.defineProperty(c, 'innerHTML', { configurable: true, get() { return dI.get.call(this); }, set(v) { window.__cueW.push('H ' + fr()); dI.set.call(this, v); } });
                          new MutationObserver(ms => { for (const m of ms) window.__cueW.push('M ' + m.type + ' ' + c.textContent.length); }).observe(c, { childList: true, characterData: true, subtree: true }); }""")
                    R.consumer(); o["h530r"] = R.probe()
                    if os.environ.get("HOLD1_DBG"):
                        o["cueW"] = R.pg.evaluate("() => window.__cueW || null")
                    if surf[0] in ("hub", "k1") and sk == "am":       # B2/B3 seam: another reader's page-wide pf-offline never folds a feed that has data
                        R.pg.evaluate("() => document.documentElement.classList.add('pf-offline')"); R.pg.wait_for_timeout(400)
                        o["seamOff"] = R.probe()
                        R.pg.evaluate("() => document.documentElement.classList.remove('pf-offline')"); R.pg.wait_for_timeout(300)
                    mode("up"); R.trigger(); o["b1"] = R.probe()
                    mode("hang"); R.trigger(); o["hTo"] = R.probe()
                    mode("up"); R.trigger(); o["b2"] = R.probe()
                    mode("drop"); R.trigger(); o["hDrop"] = R.probe()
                    mode("up"); R.trigger(); o["b3"] = R.probe()
                    if surf[0] in ("hub", "phone") and sk == "am":      # T5: the 8:40 row passes while held and drops on the 60 s tick
                        mode("530"); R.trigger(); R.step(101 * 60000); o["t5"] = R.probe()
                    R.close(); stage(key)
        # T1b · mixed: cal-live held, kids-week never answered this session (hub, Dad and one kid board)
        if want("t1b"):
            for surf in [s for s in SURF if s[0] in ("hub", "dad", "k1")]:
                reset_feeds(); S["slot"] = slot_pin(7, 0); S["feeds"]["kids-week"]["mode"] = "530"
                R.open(surf, S["slot"]); o = out["t1b." + surf[0]] = {}
                o["up"] = R.probe(); S["feeds"]["cal-live"]["mode"] = "530"; R.trigger(); R.step(3 * 60000); o["held"] = R.probe()
                R.close(); stage("t1b." + surf[0])
        # T1c / T1d / T2b / T2c / T8 · hub
        hub = [s for s in SURF if s[0] == "hub"][0]
        if want("t1c"):
            for n in CAL:
                reset_feeds(); S["slot"] = slot_pin(7, 0)
                for k, off in zip(CAL, (7, 11, 13)):
                    S["feeds"][k]["off"] = off
                R.open(hub, S["slot"]); S["feeds"][n]["mode"] = "530"; R.get([n]); R.pg.wait_for_timeout(600)
                o = out["t1c." + n] = R.probe(); o["want"] = (S["slot"] - dt.timedelta(minutes=dict(zip(CAL, (7, 11, 13)))[n])).strftime("%-I:%M %p")
                R.close(); stage("t1c." + n)
        if want("t1d"):
            reset_feeds(); S["slot"] = slot_pin(11, 40)
            S["feeds"]["cal-live"]["off"] = 137; S["feeds"]["kids-week"]["off"] = 9
            R.open(hub, S["slot"]); out["t1d.up"] = R.probe()
            mode("530", ("cal-live", "kids-week")); R.get(["cal-live", "kids-week"]); R.pg.wait_for_timeout(600)
            out["t1d.held"] = R.probe(); R.close(); stage("t1d")
        if want("t2b"):
            for age in (149, 151):
                reset_feeds(); S["slot"] = slot_pin(7, 0); S["feeds"]["cal-live"]["off"] = age
                R.open(hub, S["slot"]); out["t2b.%d" % age] = R.probe(); R.close()
            stage("t2b")
        if want("t2c"):
            reset_feeds(); S["slot"] = slot_pin(7, 0); S["feeds"]["kids-week"]["nostamp"] = True   # the strip itself refuses a stampless cal-live
            R.open(hub, S["slot"]); mode("530"); R.get(); R.pg.wait_for_timeout(600); out["t2c"] = R.probe(); R.close(); stage("t2c")
        if want("t8"):
            for sk, ahead in (("ahead", 17), ("behind", -3)):          # stamp 10 min ahead of / behind the page clock (off 7)
                reset_feeds(); S["slot"] = slot_pin(7, 0); [S["feeds"][n].__setitem__("ahead", ahead) for n in CAL]   # every held feed skewed, so the oldest stamp is the skewed one
                R.open(hub, S["slot"]); mode("530"); R.trigger(); o = out["t8." + sk] = R.probe()
                o["want"] = (S["slot"] + dt.timedelta(minutes=ahead - 7)).strftime("%-I:%M %p")
                R.close()
            stage("t8")
        # T1e geometry · Dad on the wall and in portrait: foot hidden, foot full, label flip, old-live to fresh
        if want("t1e"):
            dad = [s for s in SURF if s[0] == "dad"][0]
            for vk, vp in (("wall", (1920, 1080, 1)), ("port", (1080, 1920, 1))):
                for fk in ("none", "long"):
                    reset_feeds(); S["slot"] = slot_pin(7, 0); S["foot"] = fk; S["feeds"]["kids-week"]["nostamp"] = True
                    key = "t1e.%s.%s" % (vk, fk); o = out[key] = {}
                    R.open(dad, S["slot"], viewport=vp); o["up"] = R.probe()
                    mode("530", ("cal-live",)); R.trigger(); o["held"] = R.probe()
                    mode("530", ("kids-week",)); R.get(["kids-week"]); R.pg.wait_for_timeout(800); o["flip"] = R.probe()
                    mode("up"); R.trigger(); o["back"] = R.probe()
                    R.close(); stage(key)
                reset_feeds(); S["slot"] = slot_pin(7, 0); S["foot"] = "long"; S["feeds"]["cal-live"]["off"] = 160
                key = "t1e.%s.old" % vk; o = out[key] = {}
                R.open(dad, S["slot"], viewport=vp); o["old"] = R.probe()
                S["feeds"]["cal-live"]["off"] = 4; R.trigger(); o["fresh"] = R.probe()
                R.close(); stage(key)
            # IL-086: pure portrait grid (<1400 px, stage off) with pair and foot hidden tests sheet-dan.html:110 grid-area:cue (M17)
            reset_feeds(); S["slot"] = slot_pin(7, 0); S["foot"] = "none"
            key = "t1e.phone.none"; o = out[key] = {}
            R.open(dad, S["slot"], viewport=(390, 844, 3), no_stage=True)
            R.pg.evaluate("() => { const pt = document.querySelector('.ds-pair'); if (pt) { pt.hidden = true; pt.style.setProperty('display', 'none', 'important'); } }")
            o["up"] = R.probe()
            mode("530", ("cal-live",)); R.trigger()
            R.pg.evaluate("() => { const pt = document.querySelector('.ds-pair'); if (pt) { pt.hidden = true; pt.style.setProperty('display', 'none', 'important'); } }")
            o["held"] = R.probe()
            R.close(); stage(key)
        # T3 · cold boot with the hub down, every surface
        if want("t3"):
            for surf in SURF:
                reset_feeds(); S["slot"] = slot_pin(7, 0); mode("530"); S["feeds"]["_other"]["mode"] = "530"
                R.open(surf, S["slot"]); R.step(90000); out["t3." + surf[0]] = R.probe(); R.close()
            stage("t3")
        # unpaired · no key on the device, hub up: fail closed as base, no cue
        if want("unpaired"):
            for surf in SURF:
                reset_feeds(); S["slot"] = slot_pin(17, 10)
                R.open(surf, S["slot"], token=False); out["unp." + surf[0]] = R.probe(); R.close()
            stage("unpaired")
        # T3b · 401 then 403, then a 401 with Dad and kid loads in flight; every surface
        if want("t3b"):
            for surf in SURF:
                reset_feeds(); S["slot"] = slot_pin(7, 0); key = "t3b." + surf[0]; o = out[key] = {}
                R.open(surf, S["slot"]); o["up"] = R.probe()
                S["feeds"]["cal-live"]["mode"] = "401"; R.get(["cal-live"]); R.pg.wait_for_timeout(800); o["r401"] = R.probe()
                o["f401"] = R.pg.evaluate(FETCH503)
                mode("up"); R.trigger(); o["back"] = R.probe()
                S["feeds"]["kids-week"]["mode"] = "403"; R.get(["kids-week"]); R.pg.wait_for_timeout(800); o["r403"] = R.probe()
                mode("up"); R.trigger(); o["back2"] = R.probe()
                # in flight: kids-week (and cal-live on the hub) answers held by the gate; the key is refused meanwhile
                S["feeds"]["kids-week"]["mode"] = "gate"; S["feeds"]["cal-months"]["mode"] = "gate"
                R.pg.evaluate("() => { try { PrivateFeed.get('kids-week'); } catch (e) {} 0; }")
                if surf[0] == "dad":
                    R.pg.clock.fast_forward(5 * 60000 + 1000)
                elif surf[0].startswith("k"):
                    R.pg.evaluate("(k) => { window.WardKids && WardKids.boot(k); }", KIDS[int(surf[0][1:]) - 1].split("-", 1)[1])
                R.pg.wait_for_timeout(700)
                S["feeds"]["cal-live"]["mode"] = "401"; R.get(["cal-live"]); R.pg.wait_for_timeout(500)
                S["feeds"]["kids-week"]["mode"] = "up"; S["feeds"]["cal-months"]["mode"] = "up"; S["gate"].set()
                R.pg.wait_for_timeout(2500); o["inflight"] = R.probe()
                R.close(); stage(key)
        # consumer seams · the guards themselves (the feed's own epoch already discards an in-flight answer)
        if want("seam"):
            for surf in [s for s in SURF if s[0] in ("dad", "k1")]:
                reset_feeds(); S["slot"] = slot_pin(7, 0); S["foot"] = "long"; o = out["seam." + surf[0]] = {}
                R.open(surf, S["slot"]); o["up"] = R.probe()
                if surf[0] == "k1":
                    o["viewCleared"] = R.pg.evaluate("() => new Promise(res => { if (!window.WardKids || !WardKids._data) return res(false); WardKids._data.__pfViewMark = 1; window.dispatchEvent(new CustomEvent('privatefeed:view', { detail: { feed: 'kids-week' } })); setTimeout(() => res(!(window.WardKids && WardKids._data && WardKids._data.__pfViewMark)), 500); })")
                R.pg.evaluate("() => { PrivateFeed.revoked = () => true; window.dispatchEvent(new CustomEvent('privatefeed:drop', { detail: { why: 'revoked', feed: null } })); }")
                R.pg.wait_for_timeout(500); o["blank"] = R.probe()
                if surf[0] == "dad":
                    R.step(5 * 60000 + 1000)
                else:
                    o["got"] = R.pg.evaluate("() => new Promise(res => WardKids.loadJSON((e, d) => res(!!d)))")
                o["after"] = R.probe()
                if surf[0] == "k1":                               # the 3 s race path with a copy in hand: a refused key never hands it back
                    R.close(); reset_feeds(); R.open(surf, S["slot"])
                    o["got2"] = R.pg.evaluate("() => { PrivateFeed.revoked = () => true; const of = window.fetch; window.fetch = (u, i) => /kids-week/.test(String(u && u.url || u)) ? Promise.reject(new TypeError('down')) : of(u, i); return new Promise(res => WardKids.loadJSON((e, d) => res(!!d))); }")
                R.close(); stage("seam." + surf[0])
        # T1f · Atlas 08:58 item (5): the feed answers 530 for 10 minutes, then 200 on all 7 surfaces; the card stays painted the whole time
        if want("t1f"):
            for surf in SURF:
                reset_feeds(); S["slot"] = slot_pin(7, 0); o = out["t1f." + surf[0]] = {"each": []}
                S["rows"] = [(NAMES[0], slot_pin(14, 30)), (NAMES[1], slot_pin(16, 0))]
                R.open(surf, S["slot"])
                if surf[0] == "wall":
                    R.get(list(CAL))
                o["up"] = R.probe()
                mode("530")
                for i in range(10):
                    R.step(60000, chunk=60000); R.get(); o["each"].append(R.probe())
                mode("up"); R.trigger(); R.pg.wait_for_timeout(600); o["back"] = R.probe()
                R.close(); stage("t1f." + surf[0])
        # T1frz · standing 8+ min (9 min) freeze fixture on all 7 surfaces: hub hangs (6 s abort on every poll), then 200
        if want("t1frz"):
            for surf in SURF:
                reset_feeds(); S["slot"] = slot_pin(7, 0); o = out["t1frz." + surf[0]] = {"each": []}
                S["rows"] = [(NAMES[0], slot_pin(14, 30)), (NAMES[1], slot_pin(16, 0))]
                R.open(surf, S["slot"])
                if surf[0] == "wall":
                    R.get(list(CAL))
                o["up"] = R.probe()
                mode("hang")
                # fire hung polls without awaiting real-time sleep; virtual-clock 60 s steps trigger the 6 s AbortController timeout
                for mins in (1, 4, 4):
                    R.pg.evaluate("() => { for (const n of ['cal-live','kids-week','cal-months']) try { PrivateFeed.get(n); } catch (e) {} }")
                    R.step(mins * 60000, chunk=60000)
                    o["each"].append(R.probe())
                mode("up"); R.trigger(); R.pg.wait_for_timeout(600); o["back"] = R.probe()
                R.close(); stage("t1frz." + surf[0])
        # HOLD1 E1 (Atlas 09:45 Dec 10) · T7: same CT day, 6 h 1 m past the stamp, the feed answering 530: nothing folds.
        if want("t7"):
            for surf in SURF:
                reset_feeds(); S["slot"] = slot_pin(7, 0); o = out["t7." + surf[0]] = {}
                S["rows"] = [(NAMES[0], slot_pin(14, 30)), (NAMES[1], slot_pin(16, 0)), (NAMES[2], slot_pin(9, 0, day=5))]
                R.open(surf, S["slot"])
                if surf[0] == "wall":
                    R.get(list(CAL))   # the wall asks no calendar feed at boot; give its private-feed a copy to hold
                mode("530"); S["feeds"]["_other"]["mode"] = "530"; R.trigger(); o["held"] = R.probe()
                R.step(R.topen - 7 * 60000 + 6 * 3600000 + 60000 - S["now"] + 30000, chunk=30 * 60000)
                R.trigger(); o["aged"] = R.probe()
                o["fetch"] = R.pg.evaluate(FETCH503)
                R.step(120000, chunk=61000); o["aged2"] = R.probe()
                R.close(); stage("t7." + surf[0])
        # T7b-1/T7b-2/T7b-3/T7d · stamped 11:45 PM day 3, the page open across CT midnight with the feed at 530; all 7 surfaces
        if want("t7b"):
            D3, D4, D5 = slot_pin(0, 0, day=3), slot_pin(0, 0, day=4), slot_pin(0, 0, day=5)
            CASES = {
                "b1": [(NAMES[0], slot_pin(23, 58, day=3)), (NAMES[1], slot_pin(9, 0, day=5)), (NAMES[2], slot_pin(9, 0, day=4))],
                "b2": [(NAMES[0], slot_pin(23, 58, day=3)), (NAMES[1], slot_pin(9, 0, day=5))],
                # b3: today is covered only by spans: an all-day row Dec 2-5 (date-only, end exclusive) and a timed row 3 PM day 3 to 3 PM day 4
                "b3": [(NAMES[0], "2026-12-02", "2026-12-06"), (NAMES[2], slot_pin(15, 0, day=3), slot_pin(15, 0, day=4)), (NAMES[1], slot_pin(9, 0, day=5))],
            }
            KWQ = [("Qzhold kq Northside", slot_pin(8, 0, day=4), slot_pin(9, 0, day=4))]
            for case in ("b1", "b2", "b3", "b3live"):
                for surf in SURF:
                    reset_feeds(); S["slot"] = slot_pin(23, 50, day=3); S["feeds"]["cal-live"]["off"] = 5; S["feeds"]["kids-week"]["off"] = 5
                    S["rows"] = CASES[case[:2]]; S["kwq"] = KWQ if case.startswith("b3") else None
                    S["mrows"] = [("Qzhold mo Northside", "2026-12-03", "2026-12-06")] if case.startswith("b3") else None   # b3: every held feed covers today
                    o = out["t7" + case + "." + surf[0]] = {}
                    if case == "b3live":    # control: the same rows answered LIVE at 12:05 AM day 4
                        S["slot"] = slot_pin(0, 5, day=4); R.open(surf, S["slot"]); R.trigger(); o["mid"] = R.probe(); o["shim"] = R.shim()
                        R.close(); stage("t7" + case + "." + surf[0]); continue
                    R.open(surf, S["slot"])
                    if surf[0] == "wall":
                        R.get(list(CAL))
                    mode("530"); R.get(); R.pg.wait_for_timeout(600); o["held"] = R.probe()
                    R.pg.evaluate("() => { window.__pfViews = []; window.addEventListener('privatefeed:view', (e) => { if (e && e.detail && e.detail.feed) window.__pfViews.push(e.detail.feed); }); }")
                    R.step(15 * 60000, chunk=60000); o["mid"] = R.probe(); o["midViews"] = R.pg.evaluate("() => window.__pfViews || []")      # 12:05 AM day 4, timer ticks only (no extra fetch)
                    o["midKid"] = R.pg.evaluate("() => { try { const D = window.WardKids && WardKids._data; return D && D.kids ? Object.values(D.kids).reduce((n, k) => n + ((k && Array.isArray(k.today)) ? k.today.length : 0), 0) : -1; } catch (e) { return null; } }")
                    R.trigger(); o["mid2"] = R.probe(); o["shim"] = R.shim()   # and after the surface's own refetch
                    if case == "b1":
                        mode("up"); R.trigger(); R.pg.wait_for_timeout(600); o["back"] = R.probe(); o["shimBack"] = R.shim()
                    R.close(); stage("t7" + case + "." + surf[0])
        # T7c · the feed ANSWERS with a payload stamped 6 h 1 m ago: rows stay with the As-of cue (E2, no age fold)
        if want("t7c"):
            for surf in [s for s in SURF if s[0] in ("hub", "phone")]:
                reset_feeds(); S["slot"] = slot_pin(13, 1); S["feeds"]["cal-live"]["off"] = 361
                S["rows"] = [(NAMES[0], slot_pin(14, 30)), (NAMES[1], slot_pin(16, 0))]
                R.open(surf, S["slot"]); R.trigger(); out["t7c." + surf[0]] = R.probe(); R.close(); stage("t7c." + surf[0])
        # T7e · HOLD1 E2 (law 8ac1030a) · the hub ANSWERS at 12:05 AM day 4 with a payload stamped 11:45 PM day 3: the live copy is re-cut
        #       to today (e1: gamma only, no fold); e2 has no row for today: the one honest fold
        if want("t7e"):
            E = {"e1": [(NAMES[0], slot_pin(23, 58, day=3)), (NAMES[1], slot_pin(9, 0, day=5)), (NAMES[2], slot_pin(9, 0, day=4))],
                 "e2": [(NAMES[0], slot_pin(23, 58, day=3)), (NAMES[1], slot_pin(9, 0, day=5))]}
            for case in ("e1", "e2"):
                for surf in [s for s in SURF if s[0] in ("hub", "phone", "dad")]:
                    reset_feeds(); S["slot"] = slot_pin(0, 5, day=4); S["feeds"]["cal-live"]["off"] = 20
                    S["feeds"]["kids-week"]["off"] = 3; S["feeds"]["cal-months"]["off"] = 3   # only cal-live is from yesterday
                    S["rows"] = E[case]; S["kwq"] = None
                    o = out["t7" + case + "." + surf[0]] = {}
                    R.open(surf, S["slot"]); R.trigger(); R.pg.wait_for_timeout(600); o["p"] = R.probe(); o["shim"] = R.shim()
                    if case == "e1" and surf[0] == "hub":
                        # IL-085: older failing request superseded by a newer live yesterday-stamped answer must still return re-cut heldView
                        S["gate"].clear(); S["feeds"]["cal-live"]["mode"] = "gate530"
                        R.pg.evaluate("() => { window.__supP = PrivateFeed.get('cal-live'); }")
                        R.pg.wait_for_timeout(200)
                        S["feeds"]["cal-live"]["mode"] = "up"
                        R.pg.evaluate("async () => { await PrivateFeed.get('cal-live'); }")
                        S["gate"].set()
                        o["sup"] = R.pg.evaluate("""async () => { const r = await window.__supP; const j = JSON.stringify(r && r.data || {}); const evs = (r && r.data && Array.isArray(r.data.upcomingLeaves)) ? r.data.upcomingLeaves.length : -1; return { status: r && r.status, why: r && r.why, evs, alpha: /Qzhold alpha/.test(j), gamma: /Qzhold gamma/.test(j), omega: /Qzhold omega/.test(j) }; }""")
                    R.close(); stage("t7" + case + "." + surf[0])
        # T7k · kid boards with no refetch at all: across CT midnight the 60 s tick alone drops kids-week (no dated rows)
        if want("t7k"):
            for surf in [s for s in SURF if s[0].startswith("k")]:
                reset_feeds(); S["slot"] = slot_pin(23, 50, day=3); S["feeds"]["kids-week"]["off"] = 5; o = out["t7k." + surf[0]] = {}
                R.open(surf, S["slot"]); mode("530"); R.get(["kids-week"]); R.pg.wait_for_timeout(600); o["held"] = R.probe()
                R.step(8 * 60000, chunk=60000); o["pre"] = R.probe()           # 11:58 PM: same day, still held
                R.step(9 * 60000, chunk=61000); o["aged"] = R.probe()          # 12:07 AM
                o["got"] = R.pg.evaluate("() => new Promise(res => WardKids.loadJSON((e, d) => res(!!d)))")
                R.close(); stage("t7k." + surf[0])
            ws = [s for s in SURF if s[0] == "wall"]
            if ws:
                reset_feeds(); S["slot"] = slot_pin(23, 50, day=3); S["feeds"]["kids-week"]["off"] = 5; o = out["t7k.wall"] = {}
                R.open(ws[0], S["slot"]); R.get(["kids-week"]); mode("530"); R.get(["kids-week"]); R.pg.wait_for_timeout(600); o["held"] = R.probe()
                R.step(8 * 60000, chunk=60000); o["pre"] = R.probe()
                R.step(9 * 60000, chunk=61000); o["aged"] = R.probe()
                R.close(); stage("t7k.wall")
        # T6 · one unpinned load on the real clock, stamped real-clock minus 5 min
        if want("t6"):
            reset_feeds(); S["slot"] = dt.datetime.now(CT); S["feeds"]["cal-live"]["off"] = 5
            R.open(hub, None, real=True); o = out["t6"] = R.probe()
            mode("530"); R.get(); R.pg.wait_for_timeout(600); out["t6.held"] = R.probe(); R.close(); stage("t6")
        br.close()
    try:
        threading.Thread(target=httpd.shutdown, daemon=True).start()
    except Exception:
        pass
    print(json.dumps(out))


if __name__ == "__main__":
    main()
