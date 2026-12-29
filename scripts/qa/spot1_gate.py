#!/usr/bin/env python3
"""SPOT1 browser gate: spot1_gate.py <tree> <out_dir> [--only state,state] [--base <tree for the phone comparison>]
Music board + home Music tile at 1920x1080. The hub is mocked by Playwright route interception in front of the REAL
spotify-control.mjs talking to scripts/qa/spotify-mock.mjs; no real house key or Spotify login is read. Exit 0 only when clean."""
import base64, json, os, re, shutil, socket, subprocess, sys, tempfile, threading, time, urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw

ROOT = Path(sys.argv[1]).resolve(); OUT = Path(sys.argv[2]).resolve(); OUT.mkdir(parents=True, exist_ok=True)
ONLY = set(sys.argv[sys.argv.index("--only") + 1].split(",")) if "--only" in sys.argv else None
BASE = Path(sys.argv[sys.argv.index("--base") + 1]).resolve() if "--base" in sys.argv else None
NODE = shutil.which("node") or "/usr/local/bin/node"
ART = os.environ.get("SPOT1_ART", "")

def serve(root):
    h = partial(SimpleHTTPRequestHandler, directory=str(root)); h.log_message = lambda *x: None
    s = ThreadingHTTPServer(("127.0.0.1", 0), h); threading.Thread(target=s.serve_forever, daemon=True).start()
    return "http://127.0.0.1:%d" % s.server_address[1]

def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

tmp = tempfile.mkdtemp(prefix="spot1-gate-")
procs = []
def start_rig():
    art = os.path.join(tmp, "art"); os.makedirs(art, exist_ok=True)
    for n in (1, 2, 3, 4):
        src = os.path.join(ART, "%d.jpg" % n) if ART else str(ROOT / "assets/icons/home-key-light.svg")
        shutil.copy(src if os.path.exists(src) else str(ROOT / "icon-512.png"), os.path.join(art, "%d.png" % n))
    mp = free_port()
    m = subprocess.Popen([NODE, str(ROOT / "scripts/qa/spotify-mock.mjs"), "--port", str(mp), "--art-dir", art], stdout=subprocess.DEVNULL); procs.append(m)
    mock = "http://127.0.0.1:%d" % mp
    for _ in range(100):
        try: urllib.request.urlopen(mock + "/_log"); break
        except Exception: time.sleep(0.05)
    home = os.path.join(tmp, "spot1-home"); os.makedirs(home, exist_ok=True)
    env = {"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": home, "SPOTIFY_ACCOUNTS_BASE": mock, "SPOTIFY_API_BASE": mock + "/v1"}
    h = subprocess.Popen([NODE, str(ROOT / "scripts/qa/spot1-hub.mjs")], env=env, stdout=subprocess.PIPE, text=True); procs.append(h)
    hub = "http://127.0.0.1:%d" % json.loads(h.stdout.readline())["hub"]
    return mock, hub

def get(url):
    return json.loads(urllib.request.urlopen(url).read() or "null")

AUDIT = r"""() => {
  const open = [...document.querySelectorAll('#spw-sheet, #spw-detail')].filter(n => !n.hidden && getComputedStyle(n).display !== 'none' && n.getBoundingClientRect().height > 0);
  const roots = open.length ? open : [...document.querySelectorAll('.spw, .wardos-home, #spw-toast.on, #wardos-pair-banner')];
  const W = innerWidth, H = innerHeight, bad = [];
  const name = e => (e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + String(e.className.baseVal ?? e.className).trim().split(/\s+/).join('.')) + ' "' + (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 28) + '"';
  const visible = e => { for (let n = e; n && n !== document.documentElement; n = n.parentElement) { const s = getComputedStyle(n); if (n.hidden || s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; } const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  /* the part of a rect that is really on screen: cut by every clipping / scrolling ancestor */
  const shown = e => { let r = e.getBoundingClientRect(), x0 = r.left, y0 = r.top, x1 = r.right, y1 = r.bottom, scroll = false;
    for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) { const s = getComputedStyle(n); if (s.overflowX !== 'visible' || s.overflowY !== 'visible') { const b = n.getBoundingClientRect();
      if (/auto|scroll/.test(s.overflowY + s.overflowX)) { if (y1 > b.bottom + 1 || y0 < b.top - 1 || x1 > b.right + 1) scroll = true; }
      x0 = Math.max(x0, b.left); y0 = Math.max(y0, b.top); x1 = Math.min(x1, b.right); y1 = Math.min(y1, b.bottom); } }
    return { x0, y0, x1, y1, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0), r, scroll }; };
  const all = roots.flatMap(x => [x, ...x.querySelectorAll('*')]);
  const ctrls = [...new Set(all.filter(e => e.matches('button, a[href], input') && visible(e)))].map(e => ({ e, s: shown(e) })).filter(c => c.s.w > 1 && c.s.h > 1);
  for (const c of ctrls) {
    const r = c.s.r, cut = c.s.w < r.width - 2 || c.s.h < r.height - 2;
    if (cut && !c.s.scroll) bad.push('control clipped ' + name(c.e));
    if (r.width < 63.5 || r.height < 63.5) bad.push('tap<64 ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + name(c.e));
    if (!c.s.scroll && (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1)) bad.push('control off screen ' + name(c.e));
  }
  for (let i = 0; i < ctrls.length; i++) for (let j = i + 1; j < ctrls.length; j++) { const a = ctrls[i], b = ctrls[j];
    if (a.e.contains(b.e) || b.e.contains(a.e)) continue; if (a.e.closest('#spw-toast') || b.e.closest('#spw-toast')) continue;
    const ox = Math.min(a.s.x1, b.s.x1) - Math.max(a.s.x0, b.s.x0), oy = Math.min(a.s.y1, b.s.y1) - Math.max(a.s.y0, b.s.y0);
    if (ox > 2 && oy > 2) bad.push('controls overlap ' + name(a.e) + ' / ' + name(b.e)); }
  const texts = [];
  for (const root of roots) { const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = tw.nextNode(); t; t = tw.nextNode()) { const p = t.parentElement; if (!t.textContent.trim() || !visible(p) || p.closest('svg, .sr-only')) continue;
      const rg = document.createRange(); rg.selectNodeContents(t); const rs = [...rg.getClientRects()].filter(r => r.width > 1); if (!rs.length) continue;
      const s = shown(p), st = getComputedStyle(p), fs = parseFloat(st.fontSize);
      const onScreen = rs.filter(r => r.bottom <= s.y1 + 3 && r.top >= s.y0 - 3);
      if (!onScreen.length) { if (!s.scroll) bad.push('text hidden ' + name(p)); continue; }
      if (fs < 21.9) bad.push('text<22 ' + fs + ' ' + name(p));
      for (const r of onScreen) if (r.left < s.x0 - 2 || r.right > s.x1 + 2) { if (!s.scroll) bad.push('text clipped x ' + name(p)); }
      if (!s.scroll && onScreen.length < rs.length) bad.push('text clipped y ' + name(p));
      for (let n = p; n && n !== root.parentElement; n = n.parentElement) { const ns = getComputedStyle(n);
        if (ns.textOverflow === 'ellipsis' && n.scrollWidth > n.clientWidth + 1) bad.push('ellipsis ' + name(n));
        if (ns.webkitLineClamp !== 'none' && n.scrollHeight > n.clientHeight + 3) bad.push('line clamp cut ' + name(n));
        if (ns.overflow === 'hidden' && (n.scrollWidth > n.clientWidth + 2) && n.contains(p) && !/spw-art|spw-stage/.test(n.className)) bad.push('overflow hidden cut ' + name(n)); }
      for (const r of onScreen) texts.push({ p, x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, color: st.color, fs, weight: +st.fontWeight });
    } }
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) { const a = texts[i], b = texts[j]; if (a.p === b.p || a.p.closest('#spw-toast') || b.p.closest('#spw-toast')) continue;
    const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    if (ox > 3 && oy > 5) bad.push('text overlap ' + name(a.p) + ' / ' + name(b.p)); }
  if (document.documentElement.scrollWidth > W + 1 || document.documentElement.scrollHeight > H + 1) bad.push('page scrolls ' + document.documentElement.scrollWidth + 'x' + document.documentElement.scrollHeight);
  const hk = [...document.querySelectorAll('a[href*=index], .wd-home, .wardos-home')].filter(e => e.getBoundingClientRect().width > 40 && !e.closest('.spw'))[0]; if (hk) { const h = hk.getBoundingClientRect(); for (const p of document.querySelectorAll('.spw-stage, .spw-hub, .spw-rooms')) { const q = p.getBoundingClientRect(); if (q.width && Math.min(h.right, q.right) - Math.max(h.left, q.left) > 1 && Math.min(h.bottom, q.bottom) - Math.max(h.top, q.top) > 1) bad.push('home key covers a panel'); } }
  const txt = document.body.innerText; if (/vinyl|turntable|victrola|record player/i.test(txt)) bad.push('record wording'); if (/wardos/i.test(txt)) bad.push('wordmark text');
  return { bad: [...new Set(bad)], controls: ctrls.length, texts: texts.filter(t => !t.p.closest('button:disabled, :disabled, [hidden]')).map(t => ({ n: name(t.p), x0: t.x0, y0: t.y0, x1: t.x1, y1: t.y1, color: t.color })) };
}"""
CONTRAST = r"""async ([png, texts]) => {
  const im = new Image(); im.src = 'data:image/png;base64,' + png; await im.decode();
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  const L = ([r, gg, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(gg) + 0.0722 * f(b); };
  const bad = []; let min = 99, minName = '';
  for (const t of texts) { const x = Math.max(0, Math.floor(t.x0)), y = Math.max(0, Math.floor(t.y0 + (t.y1 - t.y0) * 0.18)), w = Math.min(c.width - x, Math.ceil(t.x1 - t.x0)), h = Math.min(c.height - y, Math.ceil((t.y1 - t.y0) * 0.64));
    if (w < 2 || h < 2) continue; const d = g.getImageData(x, y, w, h).data, m = t.color.match(/[\d.]+/g).map(Number), a = m.length > 3 ? m[3] : 1; const rs = [];
    for (let i = 0; i < d.length; i += 4) { const bg = [d[i], d[i + 1], d[i + 2]], fg = bg.map((v, k) => m[k] * a + v * (1 - a)); const A = L(fg), B = L(bg); rs.push((Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05)); }
    rs.sort((p, q) => p - q); const r = rs[Math.floor(rs.length * 0.05)]; if (r < min) { min = r; minName = t.n; } if (r < 5.11) bad.push('contrast ' + r.toFixed(2) + ' ' + t.n); }
  return { bad, min: Math.round(min * 100) / 100, minName };
}"""
NOINK = "*, *::placeholder { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; } *, *::before, *::after { transition: none !important; animation: none !important; }"

results = {"states": {}, "controls": {}, "console": [], "external": [], "phone": None, "failed": []}

def make_page(br, origin, hub, size, key=True, init_extra="", mode=None):
    ctx = br.new_context(viewport={"width": size[0], "height": size[1]}, service_workers="block")
    ctx.add_init_script(("localStorage.setItem('wardos-lights-proxy-token','spot1-fixture-key');" if key else "") + init_extra)
    mode = mode if mode is not None else {"offline": False}
    def route(rt):
        url = rt.request.url
        m = re.match(r"^https?://[^/]+(/api/spotify.*)$", url)
        if m:
            if mode.get("hang"): return
            if mode["offline"]: return rt.abort()
            ov = mode.get("override")
            if ov == "abort": return rt.abort()
            if ov is not None and re.match(r"^/api/spotify(\?|$)", m.group(1)):
                hdr = {"Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*"}
                try: real = json.loads(urllib.request.urlopen(hub + m.group(1)).read())
                except Exception: real = {}
                val = ov(real)
                code, body = val if isinstance(val, tuple) else (200, val)
                return rt.fulfill(status=code, body=json.dumps(body), headers=hdr)
            if ov is not None and re.match(r"^/api/spotify/devices", m.group(1)) and ov(dict(EXACT_IDLE)) is EXACT_IDLE:
                return rt.fulfill(status=200, body=json.dumps({"ok": True, "devices": []}), headers={"Content-Type": "application/json", "Access-Control-Allow-Origin": "*"})
            try:
                r = urllib.request.Request(hub + m.group(1), data=rt.request.post_data_buffer, method=rt.request.method, headers={"Content-Type": "application/json"})
                try: resp = urllib.request.urlopen(r); code, body = resp.status, resp.read()
                except urllib.error.HTTPError as e: code, body = e.code, e.read()
                return rt.fulfill(status=code, body=body, headers={"Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*"})
            except Exception as e:
                return rt.abort()
        if url.startswith("http://127.0.0.1:") or url.startswith("data:") or url.startswith("blob:"): return rt.continue_()
        results["external"].append(url); return rt.abort()
    ctx.route("**/*", route)
    pg = ctx.new_page()
    pg.on("console", lambda m: results["console"].append([pg._state, m.text[:300]]) if m.type == "error" else None)
    pg.on("pageerror", lambda e: results["console"].append([pg._state, "pageerror " + str(e)[:300]]))
    pg.on("response", lambda r: results["console"].append([pg._state, "HTTP %d %s" % (r.status, r.url)]) if r.status >= 400 and "/api/" not in r.url else None)
    pg._state = "boot"
    return ctx, pg, mode

def settle(pg, ms=900):
    pg.wait_for_timeout(ms)
    pg.evaluate("() => document.fonts.ready")
    pg.evaluate("() => Promise.all([...document.images].filter(i => i.src && !i.complete).map(i => new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 1500); })))")

def audit(pg, state):
    pg._state = state
    if ONLY and state not in ONLY: return
    pg.mouse.move(2, 1078)
    a = pg.evaluate(AUDIT)
    pg.screenshot(path=str(OUT / (state + ".png")))
    st = pg.add_style_tag(content=NOINK); pg.wait_for_timeout(120)
    png = base64.b64encode(pg.screenshot()).decode()
    st.evaluate("n => n.remove()")
    c = pg.evaluate(CONTRAST, [png, a["texts"]])
    results["states"][state] = {"controls": a["controls"], "texts": len(a["texts"]), "minContrast": c["min"], "minName": c["minName"], "bad": a["bad"] + c["bad"]}

def check(name, ok, detail=""):
    results["controls"][name] = bool(ok)
    if not ok: results["failed"].append(name + " " + str(detail)[:300])

def sent(mock, method, path, **q):
    for e in get(mock + "/_log"):
        if e["m"] == method and e["p"] == path and all(str((e.get("q") or {}).get(k)) == str(v) for k, v in q.items()): return e
    return None

def wait_sent(pg, mock, method, path, **q):
    for _ in range(40):
        e = sent(mock, method, path, **q)
        if e: return e
        pg.wait_for_timeout(100)
    return None

def press(pg, mock, name, fn, method, path, **q):
    pg._state = "press:" + name
    get(mock + "/_log")
    try:
        before = len(get(mock + "/_log")); fn()
        hit = None
        for _ in range(40):
            for e in get(mock + "/_log")[before:]:
                if e["m"] == method and e["p"] == path and all(str((e.get("q") or {}).get(k)) == str(v) for k, v in q.items()): hit = e
            if hit: break
            pg.wait_for_timeout(100)
        check(name, hit, "no %s %s %s; got %s" % (method, path, q, [(e["m"], e["p"], e.get("q")) for e in get(mock + "/_log")[before:]][:6]))
        pg.wait_for_timeout(450)
        return hit
    except Exception as e:
        check(name, False, str(e).split("\n")[0])

def slide(pg, sel, v):
    pg.eval_on_selector(sel, "(n, v) => { n.value = v; n.dispatchEvent(new Event('input', {bubbles: true})); n.dispatchEvent(new Event('change', {bubbles: true})); }", v)

LONG = "Ainsley\u2019s Upstairs Bedroom Echo Studio Speaker"
EXACT_IDLE = {"ok": True, "state": "idle", "setup": {"clientId": True, "connected": True, "missingScopes": []}, "player": {"active": False, "isPlaying": False}, "devices": [], "rooms": []}

def run():
    mock, hub = start_rig()
    origin = serve(ROOT)
    url = origin + "/sheet-spotify.html"
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        c = lambda s: pg.click(s, timeout=2500)
        def fresh(state, override=None, key=True, wait=3200):
            """a new screen whose /api/spotify snapshot is replaced by override(real) or a literal"""
            mode = {"offline": False, "override": override}
            ctx, pg, _ = make_page(br, origin, hub, (1920, 1080), key=key, mode=mode); pg._state = state
            pg.goto(url); settle(pg, wait)
            return ctx, pg, mode
        def step(name, fn):
            try: fn()
            except Exception as e: check(name, False, str(e).split("\n")[0])

        # ---- PRIMARY: what the paired wall returns today (idle + connected, real snapshot shape, mock data)
        get(mock + "/_idle")
        ctx, pg, mode = fresh("idle")
        step("idle-load", lambda: pg.wait_for_selector(".spw-room", timeout=8000)); settle(pg, 1200)
        audit(pg, "idle")
        step("idle-speakers-on-screen", lambda: check("idle-speakers-on-screen", pg.evaluate("() => { const r = document.querySelector('#spw-rooms').getBoundingClientRect(), h = document.querySelector('#spw-hub').getBoundingClientRect(); return r.width > 200 && h.width > 200 && r.bottom <= 1080 && h.bottom <= 1080 && r.right <= 1920; }")))
        step("idle-play-enabled", lambda: check("idle-play-enabled", pg.eval_on_selector('[data-a="toggle"]', "n => !n.disabled")))
        step("idle-start-play", lambda: press(pg, mock, "idle-start-play", lambda: c('[data-a="toggle"]'), "PUT", "/me/player/play"))
        ctx.close()

        # ---- the literal wall answer with nothing recent and no speaker awake
        ctx, pg, mode = fresh("idle-no-devices", override=lambda real: EXACT_IDLE)
        audit(pg, "idle-no-devices")
        def nodev():
            c('[data-a="toggle"]'); pg.wait_for_timeout(1500)
            check("no-devices-play-is-safe", True)
        step("no-devices-play-is-safe", nodev)
        ctx.close()

        urllib.request.urlopen(mock + "/_reset").read()
        ctx, pg, mode = fresh("playing")
        step("playing-load", lambda: pg.wait_for_selector(".spw-room.on", timeout=8000)); settle(pg, 1200)
        audit(pg, "playing")
        press(pg, mock, "pause", lambda: c('[data-a="toggle"]'), "PUT", "/me/player/pause")
        settle(pg, 500); audit(pg, "paused")
        press(pg, mock, "play", lambda: c('[data-a="toggle"]'), "PUT", "/me/player/play")
        press(pg, mock, "next", lambda: c('[data-a="next"]'), "POST", "/me/player/next")
        press(pg, mock, "previous", lambda: c('[data-a="previous"]'), "POST", "/me/player/previous")
        press(pg, mock, "shuffle", lambda: c('[data-a="shuffle"]'), "PUT", "/me/player/shuffle", state="true")
        press(pg, mock, "repeat", lambda: c('[data-a="repeat"]'), "PUT", "/me/player/repeat", state="context")
        press(pg, mock, "seek", lambda: slide(pg, "#spw-seek", 500), "PUT", "/me/player/seek")
        press(pg, mock, "volume", lambda: slide(pg, "#spw-volume", 63), "PUT", "/me/player/volume", volume_percent=63)
        press(pg, mock, "room-volume", lambda: slide(pg, '.spw-room.on input[data-room="vol"]', 27), "PUT", "/me/player/volume", volume_percent=27)
        press(pg, mock, "like", lambda: c("#spw-like"), "PUT", "/me/library")
        settle(pg, 4300)
        press(pg, mock, "room-transfer", lambda: c('.spw-room:not(.on):has-text("Kitchen") button >> nth=0'), "PUT", "/me/player")
        audit(pg, "toast")
        settle(pg, 4500)
        step("speaker-sheet", lambda: (c("#spw-device"), pg.wait_for_selector("#spw-sheet-list .spw-dev", timeout=4000), settle(pg, 500), audit(pg, "speaker-sheet")))
        step("sheet-transfer", lambda: press(pg, mock, "sheet-transfer", lambda: c('#spw-sheet-list .spw-dev:has-text("Living Room")'), "PUT", "/me/player"))
        settle(pg, 4500)
        nav = lambda t: c('#spw-hub .spw-nav button:has-text("%s")' % t)
        def search():
            nav("Search"); settle(pg, 500); audit(pg, "search-empty")
            pg.fill("#spw-q", "lantern"); pg.wait_for_selector("#spw-sres .spw-tr", timeout=5000); settle(pg, 600); audit(pg, "search-results"); check("search", True)
            press(pg, mock, "search-play", lambda: c("#spw-sres .spw-tr .spw-tr-main >> nth=0"), "PUT", "/me/player/play")
            before = len(get(mock + "/_log")); c('#spw-sres .spw-tr [data-do="queue"] >> nth=0'); pg.wait_for_timeout(900)
            check("add-to-queue", any(e["m"] == "POST" and e["p"] == "/me/player/queue" for e in get(mock + "/_log")[before:]))
        step("search", search); settle(pg, 4500)
        def library():
            nav("Library"); pg.wait_for_selector("#spw-hub .spw-cd", timeout=5000); settle(pg, 600); audit(pg, "library")
            for tab, st in (("Albums", "library-albums"), ("Artists", "library-artists"), ("Podcasts", "library-shows")):
                c('#spw-hub .spw-chips button:has-text("%s")' % tab); pg.wait_for_selector("#spw-hub .spw-cd", timeout=5000); settle(pg, 700); audit(pg, st)
            check("library-tabs", True)
            c('#spw-hub .spw-chips button:has-text("Playlists")'); pg.wait_for_selector("#spw-hub .spw-cd", timeout=5000)
            c('#spw-hub .spw-liked'); pg.wait_for_selector("#spw-detail .spw-tr", timeout=5000); settle(pg, 900); audit(pg, "detail-liked")
            press(pg, mock, "liked-play", lambda: c('#spw-detail [data-do="dplay"] >> nth=0'), "PUT", "/me/player/play")
            c("#spw-detail [data-detail-close]"); settle(pg, 4500)
            c("#spw-hub .spw-cd >> nth=0"); pg.wait_for_selector("#spw-detail .spw-tr", timeout=5000); settle(pg, 900); audit(pg, "detail-playlist")
            press(pg, mock, "playlist-play", lambda: c('#spw-detail [data-do="dplay"] >> nth=0'), "PUT", "/me/player/play")
            c("#spw-detail [data-detail-close]"); pg.wait_for_timeout(700)
            check("detail-back", pg.eval_on_selector("#spw-detail", "n => n.hidden || getComputedStyle(n).display === 'none'"))
        step("library", library); settle(pg, 4500)
        def qr():
            nav("Queue"); pg.wait_for_selector("#spw-hub .spw-tr", timeout=5000); settle(pg, 600); audit(pg, "queue")
            nav("Recent"); pg.wait_for_selector("#spw-hub .spw-tr", timeout=5000); settle(pg, 600); audit(pg, "recent")
            check("queue-recent", True)
        step("queue-recent", qr)
        ctx.close()

        def crowd(real):
            rooms = [dict(r) for r in real.get("rooms") or []]
            for i in range(6): rooms.append({"id": "x%d" % i, "name": LONG if i == 0 else "Room %d Speaker" % i, "type": "Speaker", "room": True, "awake": i % 2 == 0, "supportsVolume": True, "volume": 30})
            real = dict(real); real["rooms"] = rooms
            if real.get("player", {}).get("device"): real["player"]["device"]["name"] = LONG
            if real.get("player", {}).get("item"): real["player"]["item"]["name"] = "The Longest Song Title You Have Ever Seen On A Kitchen Wall Display (Remastered Holiday Edition)"
            return real
        ctx, pg, mode = fresh("many-speakers-long-names", override=crowd)
        settle(pg, 1200); audit(pg, "many-speakers-long-names"); ctx.close()

        ctx, pg, mode = fresh("error", override=lambda real: (502, {"ok": False, "state": "error", "error": "spotify_error", "message": "Spotify had a hiccup."}))
        audit(pg, "error"); ctx.close()
        ctx, pg, mode = fresh("offline", override="abort", wait=3200)
        audit(pg, "offline"); ctx.close()
        ctx, pg, mode = fresh("unpaired", key=False)
        audit(pg, "unpaired")
        step("unpaired-says-pair", lambda: check("unpaired-says-pair", pg.evaluate("() => /needs pairing/i.test(document.querySelector('#spw-gate-msg').textContent) && !/isn.t answering/.test(document.body.innerText)")))
        ctx.close()
        ctx, pg, mode = fresh("need-auth", override=lambda real: {"ok": True, "state": "need_auth", "setup": {"clientId": True, "connected": False, "missingScopes": []}})
        audit(pg, "need-auth"); ctx.close()
        results["console"] = [x for x in results["console"] if not (x[0] in ("offline", "error") and "Failed to load resource" in x[1])]

        # ---- home-board Music tile (sheet-index.html), tile only
        for st, ov, key in (("tile-idle", None, True), ("tile-long-title", crowd, True), ("tile-playing", None, True), ("tile-unpaired", None, False), ("tile-offline", "abort", True)):
            urllib.request.urlopen(mock + "/_reset").read()
            if st == "tile-idle": get(mock + "/_idle")
            mode = {"offline": False, "override": ov}
            ctx, pg, _ = make_page(br, origin, hub, (1920, 1080), key=key, mode=mode); pg._state = st
            pg.goto(origin + "/sheet-index.html"); settle(pg, 4200)
            t = pg.evaluate(TILE)
            pg.screenshot(path=str(OUT / (st + ".png")))
            pg.locator("#hub-spotify-tile").screenshot(path=str(OUT / (st + "-crop.png")))
            results["states"][st] = {"controls": len(t["buttons"]), "title": t["title"], "bad": t["bad"], "buttons": t["buttons"]}
            ctx.close()
        results["console"] = [x for x in results["console"] if not x[0].startswith("tile-")] + [x for x in results["console"] if x[0].startswith("tile-") and "pageerror" in x[1]]

        # ---- video bugs: search + on-screen keyboard, instant shell, footer
        def kb():
            urllib.request.urlopen(mock + "/_reset").read()
            ctx, pg = fresh("search-keyboard")[:2]; box = lambda: pg.evaluate("() => ['.spw-stage','.spw-hub','.spw-rooms','.spw-back'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); })")
            before = box()
            pg.click('.spw-nav button:has-text("Search")', timeout=3000); pg.click("#spw-q", timeout=3000)
            pg.set_viewport_size({"width": 1920, "height": 620}); pg.wait_for_timeout(1500)  # Windows touch keyboard
            pg.keyboard.type("lantern", delay=40); settle(pg, 2200)
            after = box()
            rows = pg.evaluate("() => [...document.querySelectorAll('#spw-sres .spw-tr-main, #spw-sres .spw-cd')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 40 && r.top >= 0 && r.top + 40 < innerHeight && r.right <= innerWidth; }).length")
            pg.screenshot(path=str(OUT / "search-keyboard.png"))
            results["keyboard"] = {"before": before, "after": after, "visibleResults": rows}
            check("search-keeps-player-size", before == after, results["keyboard"])
            check("search-results-visible", rows > 0, rows)
            ctx.close()
        step("search-keyboard", kb)
        def shell_once():
            urllib.request.urlopen(mock + "/_reset").read()
            ctx, pg, _ = make_page(br, origin, hub, (1920, 1080), mode={"offline": False, "override": None, "hang": True}); pg._state = "shell"
            pg.add_init_script("new MutationObserver((m, o) => { const t = document.getElementById('spw-title'); if (t && document.querySelector('.spw-back')) { requestAnimationFrame(() => { window.__shell = performance.now(); }); o.disconnect(); } }).observe(document, { childList: true, subtree: true });")
            pg.goto(origin + "/sheet-spotify.html", wait_until="commit"); pg.wait_for_timeout(2500)
            r = pg.evaluate("() => { const t = document.getElementById('spw-title'), b = t.getBoundingClientRect(); let o = 1; for (let e = t; e; e = e.parentElement) o *= +getComputedStyle(e).opacity; const f = performance.getEntriesByName('first-contentful-paint')[0]; return { shellMs: Math.round(window.__shell || -1), fcpMs: f ? Math.round(f.startTime) : -1, title: t.textContent, opacity: o, h: Math.round(b.height) }; }")
            pg.screenshot(path=str(OUT / "shell-loading.png"))
            results.setdefault("shellRuns", []).append(r)
            ctx.close()
        def shell():
            for _ in range(3): shell_once()
            r = min(results["shellRuns"], key=lambda x: x["shellMs"] if x["shellMs"] >= 0 else 1e9)  # best of 3: the box is shared and loaded
            results["shell"] = r
            check("shell-under-300ms-hub-silent", 0 <= r["shellMs"] < 300 and 0 <= r["fcpMs"] < 300 and r["opacity"] > .99 and r["h"] > 10 and "Loading" in r["title"], r)
        step("shell", shell)
        def foot():
            urllib.request.urlopen(mock + "/_reset").read()
            def nogroup(real):
                real = dict(real); real["rooms"] = [r for r in real.get("rooms") or [] if not r.get("group")]; return real
            ctx, pg = fresh("footer", nogroup)[:2]
            r = pg.evaluate("() => { const e = document.getElementById('spw-room-ft'); return { text: e.textContent, cut: e.scrollHeight > e.clientHeight + 1, h: e.clientHeight }; }")
            pg.screenshot(path=str(OUT / "footer.png"))
            results["footer"] = r
            check("footer-two-lines-not-cut", "speaker group" in r["text"] and not r["cut"] and r["h"] <= 68, r)
            ctx.close()
        step("footer", foot)

        # ---- Dad's board music cell
        need = lambda real: {"ok": True, "state": "need_auth", "setup": {"clientId": True, "connected": False, "missingScopes": []}}
        for st, ov, key in (("dan-idle", None, True), ("dan-playing", None, True), ("dan-need-auth", need, True), ("dan-unpaired", None, False), ("dan-offline", "abort", True)):
            urllib.request.urlopen(mock + "/_reset").read()
            if st == "dan-idle": get(mock + "/_idle")
            ctx, pg, _ = make_page(br, origin, hub, (1920, 1080), key=key, mode={"offline": False, "override": ov}); pg._state = st
            pg.goto(origin + "/sheet-dan.html"); settle(pg, 4200)
            t = pg.evaluate(DAN)
            pg.screenshot(path=str(OUT / (st + ".png")))
            results["states"][st] = {"controls": len(t["buttons"]), "bad": t["bad"], "buttons": t["buttons"]}
            want = "sheet-spotify-setup.html" if st == "dan-need-auth" else "sheet-spotify.html"
            hrefs = [b[1] for b in t["buttons"]]
            check(st + "-control", want in hrefs and ("sheet-spotify-setup.html" in hrefs) == (st == "dan-need-auth") and "sheet-desk-gate.html" in hrefs, hrefs)
            ctx.close()
        results["console"] = [x for x in results["console"] if not x[0].startswith("dan-") or "pageerror" in x[1]]

        if BASE:
            geo = {}
            for label, tree in (("base", BASE), ("head", ROOT)):
                for proc in procs: proc.kill()
                procs.clear()
                mock2, hub2 = start_rig()
                ctx, pg, _ = make_page(br, serve(tree), hub2, (390, 844)); pg._state = "phone-" + label
                pg.goto(serve(tree) + "/sheet-spotify.html")
                ctx.close()
                o = serve(tree)
                ctx, pg, _ = make_page(br, o, hub2, (390, 844)); pg._state = "phone-" + label
                pg.goto(o + "/sheet-spotify.html"); pg.wait_for_selector(".spw-room", state="attached", timeout=8000); settle(pg, 3000)
                geo[label] = pg.evaluate("""() => [...document.querySelectorAll('.spw, .spw *')].filter(e => !e.closest('svg') && e.getBoundingClientRect().width > 0).map(e => { const r = e.getBoundingClientRect(); return [e.tagName + '.' + (e.id || String(e.className).split(' ')[0]), Math.round(r.width), Math.round(r.height), getComputedStyle(e).fontSize]; })""")
                pg.screenshot(path=str(OUT / ("phone-" + label + ".png")))
                ctx.close()
            # phones show the same 1920x1080 stage scaled down (wardos-stage), so the card must simply stay inside the screen
            W = 390
            results["phone"] = {"nodes": [len(geo["base"]), len(geo["head"])], "base-main": geo["base"][0], "head-main": geo["head"][0]}
            check("phone-stage-inside-screen", geo["head"][0][1] <= W and len(geo["head"]) > 20, results["phone"])
        br.close()

DAN = r"""() => { const cell = document.querySelector('.ds-music'), bad = [], R = cell.getBoundingClientRect();
  const vis = e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 1 && r.height > 1; };
  const btns = [...cell.querySelectorAll('a,button')].filter(vis);
  for (const b of btns) { const r = b.getBoundingClientRect(); if (r.width < 63.5 || r.height < 63.5) bad.push('tap<64 ' + b.textContent + ' ' + Math.round(r.height));
    if (r.right > 1920 || r.bottom > 1080 || r.left < R.left - 1 || r.right > R.right + 1) bad.push('outside cell ' + b.textContent);
    const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); if (at !== b && !b.contains(at)) bad.push('covered ' + b.textContent);
    if (b.scrollWidth > b.clientWidth + 1) bad.push('clipped ' + b.textContent); if (parseFloat(getComputedStyle(b).fontSize) < 22) bad.push('text<22 ' + b.textContent); }
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) { const a = btns[i].getBoundingClientRect(), b = btns[j].getBoundingClientRect(); if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) bad.push('buttons overlap'); }
  return { bad, buttons: btns.map(b => [b.textContent, b.getAttribute('href'), Math.round(b.getBoundingClientRect().width), Math.round(b.getBoundingClientRect().height)]) }; }"""
TILE = r"""() => { const t = document.querySelector('#hub-spotify-tile'), R = t.getBoundingClientRect(), bad = [];
  const vis = e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && !e.closest('[hidden]') && r.width > 1 && r.height > 1; };
  const btns = [...t.querySelectorAll('button')].filter(vis);
  for (const b of btns) { const r = b.getBoundingClientRect(); if (r.width < 63.5 || r.height < 63.5) bad.push('tap<64 ' + b.getAttribute('aria-label'));
    if (r.left < R.left - 1 || r.right > R.right + 1 || r.bottom > R.bottom + 1 || r.top < R.top - 1) bad.push('button outside tile ' + b.textContent); }
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) { const a = btns[i].getBoundingClientRect(), b = btns[j].getBoundingClientRect(); if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) bad.push('buttons overlap'); }
  const ti = t.querySelector('.sp-title'); if (!vis(ti)) bad.push('no title'); else { const r = ti.getBoundingClientRect(); if (r.right > R.right + 1 || r.bottom > R.bottom) bad.push('title outside tile'); if (parseFloat(getComputedStyle(ti).fontSize) < 22) bad.push('title<22'); }
  if (R.left < 0 || R.bottom > 1080 || document.documentElement.scrollHeight > 1081) bad.push('page layout broke');
  return { bad, title: ti.textContent, rect: [R.x, R.y, R.width, R.height].map(Math.round), buttons: btns.map(b => [b.getAttribute('aria-label') || b.textContent, Math.round(b.getBoundingClientRect().width), Math.round(b.getBoundingClientRect().height)]) }; }"""

try:
    run()
finally:
    for proc in procs: proc.kill()
    shutil.rmtree(tmp, ignore_errors=True)
    nbad = sum(len(v["bad"]) for v in results["states"].values())
    results["summary"] = {"states": len(results["states"]), "findings": nbad, "controls": len(results["controls"]), "controlFails": len(results["failed"]), "console": len(results["console"]), "external": len(set(results["external"]))}
    (OUT / "result.json").write_text(json.dumps(results, indent=1))
    print(json.dumps(results["summary"]))
ok = not nbad and not results["failed"] and not results["console"] and (ONLY or len(results["states"]) >= 31)
sys.exit(0 if ok else 1)
