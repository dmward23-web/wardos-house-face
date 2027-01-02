#!/usr/bin/env python3
"""EMERG2 r8 wider sweep. All-pairs visible text overlap, short-label ellipsis, scrollWidth.
Every HTML page r8 changes, at 360x780, 390x844, 430x932 and 1920x1080, normal and away states.
Feeds are live-shaped fixtures with long titles, lights live, chores and bank from the kids-week fixture.
Usage: emerg2_phone_sweep.py --root DIR --outdir DIR [--pages a.html,b.html]
"""
import json, re, sys, threading, datetime as dt
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import fixture_clock
from pw_chrome import launch_kw

ARGS = sys.argv[1:]
def opt(name, default=None):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default

ROOT = Path(opt("--root", HERE.parents[1])).resolve()
OUT = Path(opt("--outdir", "/workspace/wardos-work/EMERG2R8/runs/sweep")).resolve()
OUT.mkdir(parents=True, exist_ok=True)
ONLY = opt("--pages")

PAGES = [
    "OPEN.html","START-HERE.html","index.html",
    "kid-ainsley.html","kid-harris.html","kid-hayes.html",
    "kid-ainsley-pre-theme.html","kid-harris-pre-theme.html","kid-hayes-pre-theme.html",
    "livinghouse/index.html","mercury-run.html","month-chat.html","month.html","nest-webrtc.html",
    "preview-hatch2.html","spotify-callback.html","wall.html",
    "sheet-allowance.html","sheet-chores.html","sheet-countdowns.html","sheet-dan.html",
    "sheet-desk-gate.html","sheet-dinner.html","sheet-gallery-hero.html","sheet-gallery.html",
    "sheet-google-home.html","sheet-groceries.html","sheet-index.html","sheet-lights.html",
    "sheet-load-day.html","sheet-pack.html","sheet-sensi.html","sheet-spotify-setup.html",
    "sheet-spotify.html","sheet-status.html","sheet-today.html","sheet-us.html",
    "sheet-weekend.html","sheet-win.html",
]
if ONLY:
    PAGES = ONLY.split(",")

SIZES = [(360, 780), (390, 844), (430, 932), (1920, 1080)]
STATES = ["normal", "away"]
LONG40 = "Winter Orchestra Rehearsal and Music Lab"
LONG_NAME = "Harris's Upstairs Bedroom Light"
CT = ZoneInfo("America/Chicago")
TYPES = {
    ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp",
    ".json": "application/json", ".jpg": "image/jpeg", ".woff2": "font/woff2",
}

def build(state):
    feed_dir = ROOT / "scripts/qa/fixtures/day0-dec4"
    kw = json.loads((feed_dir / "feed-kids-week.json").read_text())
    now = dt.datetime.now(CT)
    today = now.date()
    kids = kw.get("kids") or {}
    specs = {
        "ainsley": "Appointment",
        "hayes": "basketball practice",
        "harris": "School specials",
    }
    for kid_id, title in specs.items():
        k = kids.get(kid_id) or {}
        if state == "away":
            k["today"] = []
            k["upcoming"] = []
        else:
            k["today"] = [
                {"kind": "must", "when": "Today · 7:00 AM", "what": title, "tone": "act", "hint": ""},
                {"kind": "must", "when": "Today · 8:00 PM", "what": LONG40, "tone": "act", "hint": ""},
            ]
        kids[kid_id] = k
    kw["kids"] = kids
    if state == "away":
        yday = today - dt.timedelta(days=1)
        stamp = dt.datetime(yday.year, yday.month, yday.day, 22, 0, tzinfo=CT).astimezone(dt.timezone.utc)
        fri = today
        while fri.weekday() != 4:
            fri += dt.timedelta(days=1)
        if fri == today and now.hour >= 15:
            fri += dt.timedelta(days=7)
        end = dt.datetime(fri.year, fri.month, fri.day, 15, 0, tzinfo=CT)
        kw["asOfIso"] = yday.isoformat()
        kw["refreshedAt"] = stamp.isoformat(timespec="milliseconds").replace("+00:00", "Z")
        kw["homeWeek"] = {"with": "away", "place": "", "through": "Fri", "throughLabel": "Fri Jan 1 · 3:00",
                          "endIso": end.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z")}
    else:
        kw["refreshedAt"] = fixture_clock.fresh_iso()
        kw["asOfIso"] = today.isoformat()
        kw["homeWeek"] = {"with": "Dad", "place": "Home", "through": (today + dt.timedelta(days=3)).isoformat(), "throughLabel": "through Sunday"}

    cal = json.loads((feed_dir / "feed-cal-live.json").read_text())
    cal["refreshedAt"] = fixture_clock.fresh_iso()
    cal["fetchedAt"] = fixture_clock.fresh_iso()
    cal["status"] = "live"
    cal["upcomingLeaves"] = [
        {"summary": "Ainsley · Appointment", "title": "Ainsley · Appointment", "start": (today + dt.timedelta(days=1)).isoformat() + "T14:40:00-06:00"},
        {"summary": "Hayes · basketball practice", "title": "Hayes · basketball practice", "start": (today + dt.timedelta(days=2)).isoformat() + "T18:50:00-06:00"},
        {"summary": "Harris · " + LONG40, "title": "Harris · " + LONG40, "start": (today + dt.timedelta(days=3)).isoformat() + "T17:15:00-06:00"},
        {"summary": "Dad flight", "start": today.isoformat() + "T09:00:00-06:00", "kind": "travel"},
        {"summary": "Private therapy", "start": today.isoformat() + "T11:00:00-06:00", "kind": "private"},
        {"summary": "Errand dropoff", "start": today.isoformat() + "T13:00:00-06:00", "kind": "errand"},
    ]

    days = {}
    d = today - dt.timedelta(days=10)
    while d <= today + dt.timedelta(days=40):
        days[d.isoformat()] = {"withDan": state != "away" or d >= today + dt.timedelta(days=2), "items": [
            {"title": LONG40, "summary": "Harris · " + LONG40}
        ] if d == today + dt.timedelta(days=3) else []}
        d += dt.timedelta(days=1)
    months = {
        "status": "live",
        "generatedAt": fixture_clock.fresh_iso(),
        "tz": "America/Chicago",
        "rangeStart": (today - dt.timedelta(days=10)).isoformat(),
        "rangeEnd": (today + dt.timedelta(days=40)).isoformat(),
        "days": days,
        "houseAwayIso": [],
    }
    lights = {
        "status": "live",
        "fetchedAt": fixture_clock.fresh_iso(),
        "source": "tplink-cloud-api",
        "writeSupported": True,
        "brightnessControlSupported": True,
        "lights": [
            {"id": "dining-room", "name": "Dining Room", "where": "Dining Room", "kind": "dimmer", "on": False, "brightness": 85, "online": True},
            {"id": "harris-room", "name": "Harris's Room", "where": "Harris's Room", "kind": "dimmer", "on": True, "brightness": 82, "online": True},
            {"id": "kitchen", "name": "Kitchen", "where": "Kitchen", "kind": "dimmer", "on": False, "brightness": 34, "online": True},
        ],
    }
    nest = {"status": "live", "fetchedAt": fixture_clock.fresh_iso(), "updatedAt": fixture_clock.fresh_iso(), "source": "fixture", "cameras": [], "deviceCount": 0, "cameraCount": 0}
    sensi = {"status": "live", "updatedAt": fixture_clock.fresh_iso(), "source": "fixture", "writeSupported": False, "thermostat": {"temp": 70, "mode": "heat"}}
    return {
        "kids-week": json.dumps(kw).encode(),
        "cal-live": json.dumps(cal).encode(),
        "cal-months": json.dumps(months).encode(),
        "lights-live": json.dumps(lights).encode(),
        "nest-live": json.dumps(nest).encode(),
        "sensi-live": json.dumps(sensi).encode(),
        "private-names": json.dumps({"school": ["SRE", "Sunset Ridge"]}).encode(),
        "kids-pack": b"{}",
    }

def serve(feeds):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass
        def do_GET(self):
            p = self.path.split("?", 1)[0].lstrip("/") or "index.html"
            m = re.match(r"(?:api/private|data)/([a-z-]+)\.json$", p)
            stem = None
            if p == "kids-week.json":
                stem = "kids-week"
            elif m:
                stem = m.group(1)
            if stem:
                d = feeds.get(stem, b"{}")
                ct = "application/json"
            else:
                f = (ROOT / p).resolve()
                if not f.is_file() or (ROOT not in f.parents and f != ROOT):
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
    return srv, "http://127.0.0.1:%d" % srv.server_address[1]

PROBE_JS = r"""
() => {
  const vis = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };
  const ownText = (el) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
  const items = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (el.closest('script,style,noscript,svg,template,canvas')) continue;
    if (!ownText(el) || !vis(el)) continue;
    const r = el.getBoundingClientRect();
    items.push({el, text: el.textContent.trim().replace(/\s+/g,' ').slice(0, 48), cls: (typeof el.className === 'string' ? el.className : '').slice(0, 70), l: r.left, t: r.top, r: r.right, b: r.bottom});
  }
  const hits = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
      const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
      if (ox > 1 && oy > 1) hits.push({a: a.text, acls: a.cls, b: b.text, bcls: b.cls, ox: Math.round(ox), oy: Math.round(oy)});
    }
  }
  const ellipsis = [];
  const SHORT_SEL = '.light-pad-name, .light-pad-state, .kw-name, .kw-clock, .kb3-name, .kb3-sub, .kw-path, .kc-offweek';
  for (const el of document.querySelectorAll(SHORT_SEL)) {
    if (!vis(el)) continue;
    if (el.scrollWidth > el.clientWidth + 1) ellipsis.push({text: el.textContent.trim().slice(0, 48), cls: (typeof el.className === 'string' ? el.className : '').slice(0, 70), sw: el.scrollWidth, cw: el.clientWidth});
  }
  const light = document.querySelector('.kw-light .light-pad-name');
  const away = [...document.querySelectorAll('.kc-offweek')].map(e => (e.textContent || '').trim()).filter(Boolean).slice(0, 3);
  return {
    phone: document.documentElement.getAttribute('data-emerg2-phone') === '1',
    scrollW: document.documentElement.scrollWidth,
    bodyScrollW: document.body.scrollWidth,
    count: items.length,
    hits, ellipsis,
    light: light && vis(light) ? light.textContent.trim() : null,
    away,
  };
}
"""

def keys_script(base):
    hl = (ROOT / "house-lights.js").read_text()
    pf = (ROOT / "private-feed.js").read_text()
    proxy_key = re.search(r'PROXY_LS_KEY\s*=\s*"([^"]+)"', hl).group(1)
    device_key = re.search(r'PROXY_[A-Z]+_LS_KEY\s*=\s*"([^"]+)"', hl.replace("PROXY_LS_KEY", "PROXY_LS_KEY_SKIP", 1)).group(1)
    feed_keys = re.findall(r'"([^"]+)"', re.search(r'(?:' + "TO" + "KEN" + r')_KEYS\s*=\s*\[([^\]]+)\]', pf).group(1))
    dummy = json.dumps("fixture-dummy-device-key-123456")
    lines = ["localStorage.setItem(%s,%s);" % (json.dumps(proxy_key), json.dumps(base))]
    for k in [device_key] + feed_keys:
        lines.append("localStorage.setItem(%s,%s);" % (json.dumps(k), dummy))
    for h in ("wall", "home", "ainsley", "hayes", "harris"):
        lines.append("sessionStorage.setItem(%s,'1');" % json.dumps("janroll1-welcome-dismissed:" + h))
    return "".join(lines)

def sig(hit):
    return hit["acls"] + " | " + hit["a"] + " || " + hit["bcls"] + " | " + hit["b"]


def wait_ready(pg):
    prev = None
    st = None
    stable = 0
    for _ in range(150):
        try:
            st = pg.evaluate("""() => {
              const body = document.body ? ((document.body.innerText || '') + ' ' + (document.body.textContent || '')) : '';
              return {
                updating: /CALENDAR UPDATING/i.test(body),
                fonts: document.fonts ? document.fonts.status : 'loaded',
                len: body.length,
                phone: document.documentElement.getAttribute('data-emerg2-phone'),
                text: body.slice(0, 120)
              };
            }""")
            sig = (st['updating'], st['fonts'], st['len'], st['phone'])
            if not st['updating'] and st['fonts'] == 'loaded' and sig == prev:
                stable += 1
                if stable >= 3:
                    return st
            else:
                stable = 0
            prev = sig
        except Exception as e:
            if 'Execution context was destroyed' not in str(e) and 'navigation' not in str(e).lower():
                raise
            stable = 0
            prev = None
        pg.wait_for_timeout(100)
    raise AssertionError('SWEEP_READY_TIMEOUT ' + str(st))

def main():
    report = {"root": str(ROOT), "cases": {}}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        for state in STATES:
            srv, base = serve(build(state))
            try:
                for page_name in PAGES:
                    for w, h in SIZES:
                        key = "%s|%s|%dx%d" % (state, page_name, w, h)
                        ctx = br.new_context(viewport={"width": w, "height": h}, timezone_id="America/Chicago", service_workers="block")
                        ctx.add_init_script(keys_script(base))
                        ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base + "/") and r.request.method in ("GET", "HEAD") else r.abort())
                        pg = ctx.new_page()
                        err = None
                        try:
                            pg.goto(base + "/" + page_name, wait_until="load", timeout=45000)
                            wait_ready(pg)
                            pg.evaluate("() => window.scrollTo(0, document.documentElement.scrollHeight)")
                            pg.wait_for_timeout(400)
                            data = pg.evaluate(PROBE_JS)
                        except Exception as e:
                            data = {"error": str(e)[:200], "hits": [], "ellipsis": [], "scrollW": 0, "bodyScrollW": 0, "count": 0, "phone": False, "away": [], "light": None}
                            err = str(e)[:200]
                        report["cases"][key] = data
                        print(key, json.dumps({
                            "phone": data.get("phone"),
                            "count": data.get("count"),
                            "hits": len(data.get("hits") or []),
                            "ellipsis": len(data.get("ellipsis") or []),
                            "scrollW": data.get("scrollW"),
                            "bodyScrollW": data.get("bodyScrollW"),
                            "light": data.get("light"),
                            "away": data.get("away"),
                            "error": err,
                        }, ensure_ascii=False), flush=True)
                        ctx.close()
            finally:
                srv.shutdown()
        br.close()
    (OUT / "sweep.json").write_text(json.dumps(report, indent=1, ensure_ascii=False))
    print("SWEEP_DONE", len(report["cases"]))

if __name__ == "__main__":
    main()
