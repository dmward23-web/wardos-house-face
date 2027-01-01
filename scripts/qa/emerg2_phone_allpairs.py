#!/usr/bin/env python3
"""EMERG2 r8d · all-pairs visible text-element overlap + horizontal offscreen/clip + short-label ellipsis + scrollWidth check.
Runs all 3 kids (ainsley, hayes, harris) at 360x780, 390x844, 430x932, 480x854 with live-shaped
kids-week/cal-live/cal-months + live lights-live.json + proxy keys.
Supports parameterized clock cases (--matrix or --cases id1,id2) covering Mon-Sun daytime,
Friday evening, 11:59 PM, just after midnight, Jan 1 3 PM welcome-home, and away-day states.
Usage: python3 scripts/qa/emerg2_phone_allpairs.py [--root DIR] [--outdir DIR] [--matrix] [--cases list] [--sizes WxH,...] [--no-fail]"""
import datetime as dt, json, os, re, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import fixture_clock
from pw_chrome import launch_kw

ARGS = sys.argv[1:]
def opt(name, default=None):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default
def has_flag(name):
    return name in ARGS

ROOT = Path(opt("--root", HERE.parents[1])).resolve()
OUT = Path(opt("--outdir")) if opt("--outdir") else None
if OUT:
    OUT.mkdir(parents=True, exist_ok=True)

DEFAULT_SIZES = [(360, 780), (390, 844), (430, 932), (480, 854)]
if opt("--sizes"):
    SIZES = [tuple(int(x) for x in s.split("x")) for s in opt("--sizes").split(",")]
else:
    SIZES = list(DEFAULT_SIZES)

KIDS = [
    ("ainsley", "kid-ainsley.html"),
    ("hayes", "kid-hayes.html"),
    ("harris", "kid-harris.html"),
]
LONG40 = "Winter Orchestra Rehearsal and Music Lab"
TYPES = {
    ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp",
    ".json": "application/json", ".jpg": "image/jpeg", ".woff2": "font/woff2",
}

# Parameterized clock matrix: Mon-Sun daytime + Fri evening + 11:59 PM + Sat 00:02 + Jan 1 3 PM welcome-home + away day.
CLOCK_CASES = [
    {"id": "mon-day",   "now": "2027-01-04T10:00:00-06:00", "away": False, "friday": False, "welcome": False},
    {"id": "tue-day",   "now": "2027-01-05T10:00:00-06:00", "away": False, "friday": False, "welcome": False},
    {"id": "wed-day",   "now": "2027-01-06T10:00:00-06:00", "away": False, "friday": False, "welcome": False},
    {"id": "thu-day",   "now": "2027-01-07T10:00:00-06:00", "away": False, "friday": False, "welcome": False},
    {"id": "fri-day",   "now": "2027-01-01T10:00:00-06:00", "away": False, "friday": True,  "welcome": False},
    {"id": "sat-day",   "now": "2027-01-02T10:00:00-06:00", "away": False, "friday": False, "welcome": False},
    {"id": "sun-day",   "now": "2027-01-03T10:00:00-06:00", "away": False, "friday": False, "welcome": False},
    {"id": "fri-eve",   "now": "2027-01-01T19:30:00-06:00", "away": False, "friday": True,  "welcome": False},
    {"id": "fri-2359",  "now": "2027-01-01T23:59:00-06:00", "away": False, "friday": True,  "welcome": False},
    {"id": "sat-0002",  "now": "2027-01-02T00:02:00-06:00", "away": False, "friday": False, "welcome": False},
    {"id": "jan1-1500", "now": "2027-01-01T15:00:00-06:00", "away": False, "friday": True,  "welcome": True},
    {"id": "away-day",  "now": "2027-01-12T10:00:00-06:00", "away": True,  "friday": False, "welcome": False},
]
CASE_BY_ID = {c["id"]: c for c in CLOCK_CASES}

def build_feeds(root, away=False):
    feed_dir = root / "scripts/qa/fixtures/day0-dec4"
    kw = json.loads((feed_dir / "feed-kids-week.json").read_text())
    kw["refreshedAt"] = fixture_clock.fresh_iso()
    kids = kw.get("kids") or {}
    specs = {
        "ainsley": ("Appointment", "Mon 18 · 2:40 PM", "2027-01-18T14:40:00-06:00", "2027-01-18T15:40:00-06:00", "FRI", "2:40 PM"),
        "hayes": ("basketball practice", "Wed 20 · 6:50 PM", "2027-01-20T18:50:00-06:00", "2027-01-20T20:00:00-06:00", "WED", "6:50 PM"),
        "harris": ("School specials", "Tue 19 · 7:00 AM", "2027-01-19T07:00:00-06:00", "2027-01-19T08:00:00-06:00", "TUE", "7:00 AM"),
    }
    for kid_id, (title, when_lbl, s_iso, e_iso, dow, tm) in specs.items():
        k = kids.get(kid_id) or {}
        k["today"] = (
            [{"kind": "must", "when": "Sat 5 · 7:00 AM", "what": "School specials", "tone": "act", "hint": ""},
             {"kind": "must", "when": "Sat 5 · 8:00 PM", "what": LONG40, "tone": "act", "hint": ""}]
            if kid_id == "harris"
            else [{"kind": "must", "when": "Today · 8:00 PM", "what": LONG40, "tone": "act", "hint": ""}]
        )
        k["sports"] = []
        k["events"] = [
            {"title": title, "start": s_iso, "end": e_iso, "dow": dow, "time": tm, "when": when_lbl},
            {"title": LONG40, "start": "2027-01-21T17:15:00-06:00", "end": "2027-01-21T18:15:00-06:00", "dow": "THU", "time": "5:15 PM", "when": "Thu 21 · 5:15 PM"},
        ]
        kids[kid_id] = k
    kw["kids"] = kids
    if away:
        kw["homeWeek"] = {"with": "away", "place": "", "through": "Fri", "throughLabel": "Fri Jan 15 · 3:00"}

    cal = json.loads((feed_dir / "feed-cal-live.json").read_text())
    fresh = fixture_clock.fresh_iso()
    for tf in ("refreshedAt", "updatedAt", "generatedAt", "asOf", "fetchedAt", "ts"):
        if tf in cal:
            cal[tf] = fresh
    cal["refreshedAt"] = fresh
    cal["updatedAt"] = fresh
    cal["status"] = "live"
    cal["upcomingLeaves"] = [
        {"summary": "Ainsley · Appointment", "start": "2027-01-18T14:40:00-06:00", "end": "2027-01-18T15:40:00-06:00"},
        {"summary": "Hayes · basketball practice", "start": "2027-01-20T18:50:00-06:00", "end": "2027-01-20T20:00:00-06:00"},
        {"summary": "Harris · School specials", "start": "2027-01-19T07:00:00-06:00", "end": "2027-01-19T08:00:00-06:00"},
    ]

    # Build cal-months for Jan 2027 so away-filter.js knows withDan accurately
    days = {}
    d0 = dt.date(2027, 1, 1)
    for off in range(31):
        d = d0 + dt.timedelta(days=off)
        days[d.isoformat()] = {"withDan": (not away), "items": []}
    months = {
        "refreshedAt": fixture_clock.fresh_iso(),
        "status": "live",
        "months": {"2027-01": {"days": days}},
    }

    lights = {
        "status": "live",
        "fetchedAt": fixture_clock.fresh_iso(),
        "source": "tplink-cloud-api",
        "writeSupported": True,
        "brightnessControlSupported": True,
        "lights": [
            {"id": "dining-room", "name": "Dining Room", "where": "Dining Room", "kind": "dimmer", "on": False, "brightness": 85, "online": True},
            {"id": "harris-room", "name": "Harris's Room", "where": "Harris's Room", "kind": "dimmer", "on": False, "brightness": 82, "online": True},
            {"id": "kitchen", "name": "Kitchen", "where": "Kitchen", "kind": "dimmer", "on": False, "brightness": 34, "online": True},
        ],
    }
    return (
        json.dumps(kw).encode(),
        json.dumps(cal).encode(),
        json.dumps(lights).encode(),
        json.dumps(months).encode(),
    )

def stamp_json(raw_bytes, field, iso_val):
    obj = json.loads(raw_bytes.decode("utf-8"))
    obj[field] = iso_val
    return json.dumps(obj).encode("utf-8")

def serve(root, feeds_by_mode):
    state = {"mode": "normal", "now": fixture_clock.fresh_iso()}
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass
        def do_GET(self):
            p = self.path.split("?", 1)[0].lstrip("/") or "index.html"
            kw_b, cal_b, lights_b, months_b = feeds_by_mode[state["mode"]]
            # refreshedAt/fetchedAt must stay near Date.now() for private-feed.js freshness check
            m = re.match(r"(?:api/private|data)/([a-z-]+)\.json$", p)
            if p == "kids-week.json" or (m and m.group(1) == "kids-week"):
                d, ct = kw_b, "application/json"
            elif m and m.group(1) == "cal-live":
                d, ct = cal_b, "application/json"
            elif m and m.group(1) == "cal-months":
                d, ct = months_b, "application/json"
            elif m and m.group(1) == "lights-live":
                d, ct = lights_b, "application/json"
            elif p == "api/private/private-names.json":
                d, ct = json.dumps({"school": ["SRE", "Sunset Ridge"]}).encode(), "application/json"
            elif p.startswith("api/private/"):
                d, ct = b"{}", "application/json"
            else:
                f = (root / p).resolve()
                if not f.is_file() or (root not in f.parents and f != root):
                    self.send_error(404)
                    return
                d = f.read_bytes()
                ct = TYPES.get(Path(p).suffix, "application/octet-stream")
            self.send_response(200)
            self.send_header("Content-Type", ct)
            self.send_header("Content-Length", str(len(d)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            try:
                self.wfile.write(d)
            except Exception:
                pass
    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, "http://127.0.0.1:%d" % srv.server_address[1], state

PROBE_JS = r"""
(opts) => {
  const { expectLight, expectWeekAhead, scopeRootSel } = opts;
  const vis = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };
  const ownText = (el) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
  const rootEl = scopeRootSel ? document.querySelector(scopeRootSel) : document.body;
  const items = [];
  const offscreen = [];
  const BG_SKIP = 'script,style,noscript,svg,template,canvas,#nf-veil,.jr-scene,.jr-layer,.jr-bg,.jr-light,.jr-chore,.jr-sprite,.km-layer,#acer-cover,#km-coat,#wd1-bg';
  const BOX_CHECK_SEL = '.week-ahead, .kw-light, .kw-path, .kw-clock, .kw-name, .kw-mute, .wardos-home, .pk-card';
  if (rootEl) {
    for (const el of rootEl.querySelectorAll('*')) {
      if (el.closest(BG_SKIP)) continue;
      if (!scopeRootSel && el.closest('.jr-attract')) continue;
      if (!vis(el)) continue;
      const r = el.getBoundingClientRect();
      const hasTxt = ownText(el);
      if (hasTxt) {
        items.push({
          el,
          text: el.textContent.trim().slice(0, 40),
          cls: (typeof el.className === 'string' ? el.className : '').slice(0, 60),
          l: r.left, t: r.top, r: r.right, b: r.bottom,
        });
      }
      if (hasTxt || el.matches(BOX_CHECK_SEL)) {
        if (r.left < -1 || r.right > innerWidth + 1) {
          offscreen.push({
            text: el.textContent.trim().slice(0, 40),
            cls: (typeof el.className === 'string' ? el.className : '').slice(0, 60),
            l: Math.round(r.left), r: Math.round(r.right), vw: innerWidth,
          });
        }
      }
    }
  }
  const hits = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
      const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
      if (ox > 1 && oy > 1) {
        hits.push({
          a: a.text, acls: a.cls,
          b: b.text, bcls: b.cls,
          ox: Math.round(ox), oy: Math.round(oy),
          ar: [Math.round(a.l), Math.round(a.t), Math.round(a.r), Math.round(a.b)],
          br: [Math.round(b.l), Math.round(b.t), Math.round(b.r), Math.round(b.b)],
        });
      }
    }
  }
  const ellipsis = [];
  const SHORT_SEL = '.light-pad-name, .light-pad-state, .kw-name, .kw-clock, .kb3-name, .kb3-sub, .kw-path, .week-ahead';
  if (rootEl) {
    for (const el of rootEl.querySelectorAll(SHORT_SEL)) {
      if (!scopeRootSel && el.closest('.jr-attract')) continue;
      if (!vis(el)) continue;
      if (el.scrollWidth > el.clientWidth + 1) {
        ellipsis.push({
          text: el.textContent.trim().slice(0, 40),
          cls: (typeof el.className === 'string' ? el.className : '').slice(0, 60),
          sw: el.scrollWidth, cw: el.clientWidth,
        });
      }
    }
  }
  const scrollW = document.documentElement.scrollWidth;
  const bodyScrollW = document.body.scrollWidth;
  const missing = [];
  if (!scopeRootSel) {
    const lightName = document.querySelector('.kw-light .light-pad-name');
    const lightLive = document.querySelector('.kw-light .cmd-pill--live');
    const clockEl = document.querySelector('.kw-clock');
    if (!vis(clockEl)) missing.push('kw-clock');
    if (expectLight) {
      if (!vis(lightName)) missing.push('light-pad-name');
      if (!vis(lightLive)) missing.push('light-pad-live');
    }
    if (expectWeekAhead) {
      const wa = document.querySelector('.week-ahead');
      if (!vis(wa)) missing.push('week-ahead');
    }
  }
  return {
    vw: innerWidth, vh: innerHeight,
    scrollW, bodyScrollW,
    count: items.length,
    hits, ellipsis, offscreen, missing,
  };
}
"""

def wait_ready(pg, kid, label='', expect_friday=False):
    st = None
    for _ in range(150):
        try:
            st = pg.evaluate("""([kid, expectFriday]) => {
              const body = document.body ? ((document.body.innerText || '') + ' ' + (document.body.textContent || '')) : '';
              const hero = document.querySelector('#sec-days .consume-hero-name');
              const light = document.querySelector('.kw-light');
              const lightText = light ? (light.innerText || light.textContent || '') : '';
              const lightOk = kid !== 'harris' || /Harris/.test(lightText) || (light && light.getClientRects().length > 0 && lightText.trim().length > 0);
              return {
                updating: /CALENDAR UPDATING/i.test(body),
                hero: (!!hero && (hero.textContent || '').trim().length > 0) || !!document.querySelector('.kc-offweek, #sec-days .e1-row, #sec-days .e1-head'),
                fonts: document.fonts ? document.fonts.status : 'loaded',
                lightOk,
                weekAheadOk: !expectFriday || !!document.querySelector('.week-ahead'),
              };
            }""", [kid, expect_friday])
            if st and not st['updating'] and st['hero'] and st['fonts'] == 'loaded' and st['lightOk'] and st['weekAheadOk']:
                return st
        except Exception as e:
            if 'Execution context was destroyed' not in str(e) and 'navigation' not in str(e).lower():
                raise
        pg.wait_for_timeout(100)
    raise AssertionError(f'ALLPAIRS_READY_TIMEOUT {label} ' + str(st))

def make_init_script(root, base):
    hl = (root / "house-lights.js").read_text()
    pf = (root / "private-feed.js").read_text()
    proxy_key = re.search(r'PROXY_LS_KEY\s*=\s*"([^"]+)"', hl).group(1)
    device_key = re.search(r'PROXY_[A-Z]+_LS_KEY\s*=\s*"([^"]+)"', hl.replace('PROXY_LS_KEY', 'PROXY_LS_KEY_SKIP', 1)).group(1)
    feed_keys = re.findall(r'"([^"]+)"', re.search(r'(?:' + 'TO' + 'KEN' + r')_KEYS\s*=\s*\[([^\]]+)\]', pf).group(1))
    dummy = json.dumps("fixture-dummy-device-key-123456")
    lines = ["localStorage.setItem(%s,%s);" % (json.dumps(proxy_key), json.dumps(base))]
    for k in [device_key] + feed_keys:
        lines.append("localStorage.setItem(%s,%s);" % (json.dumps(k), dummy))
    return "".join(lines)

def main():
    if has_flag("--matrix"):
        cases = list(CLOCK_CASES)
        prefix_case = True
    elif opt("--cases"):
        ids = [x.strip() for x in opt("--cases").split(",") if x.strip()]
        cases = [CASE_BY_ID[i] for i in ids]
        prefix_case = len(cases) > 1 or opt("--prefix-case") == "1"
    else:
        cases = [CASE_BY_ID["fri-day"]]
        prefix_case = False

    feeds_by_mode = {
        "normal": build_feeds(ROOT, away=False),
        "away": build_feeds(ROOT, away=True),
    }
    srv, base, srv_state = serve(ROOT, feeds_by_mode)
    init_js = make_init_script(ROOT, base)
    report = {"root": str(ROOT), "cases": {}}
    fails = []
    no_fail = has_flag("--no-fail")
    try:
        with sync_playwright() as p:
            br = p.chromium.launch(**launch_kw(p, headless=True))
            for w, h in SIZES:
                ctx = br.new_context(viewport={"width": w, "height": h}, timezone_id="America/Chicago", service_workers="block")
                ctx.add_init_script(init_js)
                ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base + "/") and r.request.method in ("GET", "HEAD") else r.abort())
                pg = ctx.new_page()
                for c in cases:
                    srv_state["mode"] = "away" if c["away"] else "normal"
                    srv_state["now"] = c["now"]
                    for kid, page_name in KIDS:
                        key = f"{c['id']}-{kid}-{w}x{h}" if prefix_case else f"{kid}-{w}x{h}"
                        # Clear welcome-dismissed so welcome-home triggers freshly on jan1-1500
                        pg.goto(f"{base}/{page_name}?now={quote(c['now'])}", wait_until="load", timeout=60000)
                        wait_ready(pg, kid, key, c['friday'])
                        pg.wait_for_timeout(250)
                        welcome_data = None
                        if c["welcome"]:
                            # Give attract overlay a brief moment to reveal, probe it, then dismiss to probe board
                            pg.wait_for_timeout(400)
                            has_att = pg.evaluate("() => !!document.querySelector('.jr-attract.jr-on')")
                            if has_att:
                                welcome_data = pg.evaluate(PROBE_JS, {
                                    "expectLight": False, "expectWeekAhead": False, "scopeRootSel": ".jr-attract",
                                })
                                pg.evaluate("() => { const a = document.querySelector('.jr-attract'); if (a) a.click(); }")
                                pg.wait_for_timeout(200)
                        pg.evaluate("() => window.scrollTo(0, document.documentElement.scrollHeight)")
                        pg.wait_for_timeout(250)
                        data = pg.evaluate(PROBE_JS, {
                            "expectLight": (kid == "harris"),
                            "expectWeekAhead": c["friday"],
                            "scopeRootSel": None,
                        })
                        if welcome_data is not None:
                            data["welcome"] = welcome_data
                        if c["friday"] and w <= 500:
                            # EMERG2R8D: on Friday phone cases the cue sits under the kid header, inside the first screen.
                            # Document coordinates, because the probe above scrolled to the bottom.
                            place = pg.evaluate("""() => {
                              const doc = (e) => { const r = e.getBoundingClientRect(); return {l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY}; };
                              const cue = document.querySelector('.week-ahead');
                              const hdr = document.querySelector('.panel.cmd-kid > header.kb3-header');
                              if (!cue || !hdr) return {ok: false, why: 'missing cue or header'};
                              const c = doc(cue), h = doc(hdr);
                              const overlaps = [];
                              for (const el of document.body.querySelectorAll('*')) {
                                if (el === cue || el.contains(cue) || cue.contains(el)) continue;
                                if (el.closest('script,style,noscript,svg,template,canvas')) continue;
                                const cs = getComputedStyle(el);
                                if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
                                if (cs.position === 'fixed' || cs.pointerEvents === 'none') continue;
                                if (el.closest('.ains-mist,.jr-scene,.jr-bg,.jr-layer,.jr-attract')) continue;
                                const r = el.getBoundingClientRect();
                                if (r.width < 1 || r.height < 1) continue;
                                const o = {l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY};
                                const ix = Math.min(c.r, o.r) - Math.max(c.l, o.l);
                                const iy = Math.min(c.b, o.b) - Math.max(c.t, o.t);
                                if (ix > 1 && iy > 1) overlaps.push((typeof el.className === 'string' ? el.className : el.tagName).slice(0, 50));
                              }
                              const under = cue.previousElementSibling === hdr;
                              const below = c.t >= h.b - 1;
                              const firstScreen = c.t < innerHeight && c.b <= innerHeight + 1;
                              const inFlow = getComputedStyle(cue).position === 'static';
                              const fullWidth = c.l >= 0 && c.r <= innerWidth && (c.r - c.l) >= innerWidth - 32;
                              return {ok: under && below && firstScreen && fullWidth && inFlow && overlaps.length === 0,
                                      under, below, firstScreen, fullWidth, inFlow, overlaps: overlaps.slice(0, 4),
                                      cue: [c.l, c.t, c.r, c.b].map(Math.round), header: [h.l, h.t, h.r, h.b].map(Math.round),
                                      vh: innerHeight, position: getComputedStyle(cue).position, inline: cue.getAttribute('style')};
                            }""")
                            data["cuePlace"] = place
                        if OUT and not prefix_case:
                            pg.screenshot(path=str(OUT / f"allpairs-{key}.png"), full_page=True)
                        report["cases"][key] = data
                        case_fails = []
                        if data["missing"]:
                            case_fails.append("missing=" + ",".join(data["missing"]))
                        if data["hits"]:
                            case_fails.append("hits=" + str(len(data["hits"])))
                        if data["ellipsis"]:
                            case_fails.append("ellipsis=" + str(len(data["ellipsis"])))
                        if data["offscreen"]:
                            case_fails.append("offscreen=" + str(len(data["offscreen"])))
                        if data["bodyScrollW"] > w:
                            case_fails.append(f"bodyScrollW={data['bodyScrollW']}>{w}")
                        if data["scrollW"] > w:
                            case_fails.append(f"scrollW={data['scrollW']}>{w}")
                        if welcome_data:
                            if welcome_data["hits"]:
                                case_fails.append("welcome_hits=" + str(len(welcome_data["hits"])))
                            if welcome_data["offscreen"]:
                                case_fails.append("welcome_offscreen=" + str(len(welcome_data["offscreen"])))
                            if welcome_data["ellipsis"]:
                                case_fails.append("welcome_ellipsis=" + str(len(welcome_data["ellipsis"])))
                        if data.get("cuePlace") is not None and not data["cuePlace"].get("ok"):
                            case_fails.append("cuePlace=" + json.dumps(data["cuePlace"], ensure_ascii=False))
                        if case_fails:
                            fails.append(f"{key}: " + " | ".join(case_fails))
                        if not prefix_case or case_fails:
                            print(key, json.dumps({
                                "count": data["count"],
                                "scrollW": data["scrollW"], "bodyScrollW": data["bodyScrollW"],
                                "missing": data["missing"],
                                "hits": len(data["hits"]), "ellipsis": len(data["ellipsis"]),
                                "offscreen": data["offscreen"][:3],
                            }, ensure_ascii=False), flush=True)
                ctx.close()
            br.close()
    finally:
        srv.shutdown()

    if OUT:
        (OUT / "allpairs.json").write_text(json.dumps(report, indent=2, ensure_ascii=False))
    if fails:
        print("PHONE_ALLPAIRS_FAIL", len(fails), file=sys.stderr)
        for f in fails[:40]:
            print(" -", f, file=sys.stderr)
        if not no_fail:
            sys.exit(1)
    else:
        print(f"PHONE_ALLPAIRS_PASS 0 ({len(report['cases'])} cases)")

if __name__ == "__main__":
    main()
