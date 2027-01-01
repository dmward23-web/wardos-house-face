#!/usr/bin/env python3
"""AWAYFIX · kids away, kids-week stamped yesterday, no row covers today.
The kid page must show the away line and must not say Schedule not loaded.
Synthetic feeds only. Hub is a fixture on 127.0.0.1."""
import json, os, sys, threading, datetime as dt
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]
CT = dt.timezone(dt.timedelta(hours=-6))
NOW = dt.datetime.now(CT)
TODAY = NOW.date()
YDAY = TODAY - dt.timedelta(days=1)
# next Friday 3 PM CT after today, matching the live away return
fri = TODAY
while fri.weekday() != 4:
    fri += dt.timedelta(days=1)
if fri == TODAY and NOW.hour >= 15:
    fri += dt.timedelta(days=7)
END = dt.datetime(fri.year, fri.month, fri.day, 15, 0, tzinfo=CT)

def iso(d):
    return d.isoformat()

days = {}
d = TODAY - dt.timedelta(days=3)
while d <= fri + dt.timedelta(days=2):
    days[iso(d)] = {"withDan": d >= fri, "items": []}
    d += dt.timedelta(days=1)
months = {
    "status": "live",
    "generatedAt": NOW.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z"),
    "tz": "America/Chicago",
    "days": days,
}
yday_stamp = dt.datetime(YDAY.year, YDAY.month, YDAY.day, 22, 0, tzinfo=CT).astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z")
later = (TODAY + dt.timedelta(days=4)).isoformat()
week = {
    "asOf": YDAY.strftime("%a %b %-d %Y"),
    "asOfIso": iso(YDAY),
    "refreshedAt": yday_stamp,
    "homeWeek": {"with": "away", "place": "", "through": "Fri", "throughLabel": "Fri", "endIso": END.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z")},
    "boardStrip": {
        "label": "Next up",
        "time": "2:40",
        "place": "",
        "startIso": later + "T20:40:00.000Z",
        "endIso": later + "T22:20:00.000Z",
        "kind": "appointment",
        "queue": [{"startIso": later + "T20:40:00.000Z", "endIso": later + "T22:20:00.000Z", "what": "Qzaway later practice"}],
    },
    "leaveBys": {},
    "kids": {
        "ainsley": {"id": "ainsley", "name": "Ainsley", "today": [], "upcoming": [], "school": [], "sports": [], "appointments": []},
        "hayes": {"id": "hayes", "name": "Hayes", "today": [], "upcoming": [], "school": [], "sports": [], "appointments": []},
        "harris": {"id": "harris", "name": "Harris", "today": [], "upcoming": [], "school": [], "sports": [], "appointments": []},
    },
}
live = {"status": "live", "asOfIso": iso(TODAY), "fetchedAt": NOW.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z"), "upcomingLeaves": []}
FEEDS = {"kids-week": week, "cal-months": months, "cal-live": live}
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".woff2": "font/woff2"}

class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def do_GET(self):
        path = urlsplit(self.path).path
        name = path.rsplit("/", 1)[-1]
        if path.startswith("/api/private/") and name.endswith(".json"):
            stem = name[:-5]
            body = json.dumps(FEEDS.get(stem, {"status": "live"})).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        rel = path.lstrip("/") or "kid-ainsley.html"
        f = (ROOT / rel).resolve()
        if not str(f).startswith(str(ROOT)) or not f.is_file():
            self.send_response(404); self.end_headers(); return
        body = f.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", TYPES.get(f.suffix, "application/octet-stream"))
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d" % srv.server_address[1]
fails = []
pages = ["kid-ainsley.html", "kid-hayes.html", "kid-harris.html"]
with sync_playwright() as p:
    br = p.chromium.launch(**launch_kw(p, headless=True))
    for page in pages:
        ctx = br.new_context(viewport={"width": 1920, "height": 1080}, timezone_id="America/Chicago", service_workers="block")
        tok = json.dumps("awayfix-fixture-token-123456")
        ctx.add_init_script("localStorage.setItem('wardos-lights-proxy',%s);localStorage.setItem('wardos-lights-proxy-token',%s);localStorage.setItem('wardos-private-feed-token',%s);" % (json.dumps(base), tok, tok))
        pg = ctx.new_page()
        pg.goto(base + "/" + page, wait_until="load", timeout=60000)
        pg.wait_for_timeout(6000)
        info = pg.evaluate("""() => ({
          text: document.body.innerText,
          offline: [...document.querySelectorAll('[data-kw-offline]')].map(e => (e.textContent || '').trim()),
          away: [...document.querySelectorAll('.kc-offweek')].map(e => (e.textContent || '').trim()),
          dropped: (window.PrivateFeed && PrivateFeed.dropped) ? PrivateFeed.dropped('kids-week') : null
        })""")
        text = info["text"]
        away_ok = any("Back Friday" in a for a in info["away"]) or "Back Friday" in text
        bad = "Schedule not loaded" in text or any("Schedule not loaded" in x for x in info["offline"])
        print(page, "away", away_ok, "notloaded", bad, "dropped", info["dropped"], "awaytext", info["away"])
        if not away_ok:
            fails.append(page + " missing away line")
        if bad:
            fails.append(page + " shows Schedule not loaded")
        ctx.close()
    br.close()
srv.shutdown()
if fails:
    print("AWAYFIX FAIL", "; ".join(fails))
    sys.exit(1)
print("AWAYFIX PASS 3/3")
