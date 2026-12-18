"""SNOWIN1 gate (Dan Dec 6 4:53 PM "It's snowing in the house too."; Atlas GO Dec 15 2026 6:01 PM, option (a) 6:32 PM). Real Chrome via
Playwright, the tree served from a random 127.0.0.1 port, 1920x1080, seeded Math.random, a virtual frame clock, a pinned December house clock.
Every verdict is on SCREEN pixels (Page screenshots), never a canvas dump:
- coat: the same frame with the coat shown and hidden; interior (not glass, not sill) pixels the coat brightens must be 0 everywhere, and on a
  board with the room up the glass must gain at least 100 snow pixels; the hub with no #wd1-bg (porch fallback) gains none anywhere;
- plate: with the board UI hidden, the hub's room plate as served must carry no small moving bright blobs over the room (scripts/qa/
  snowin1-plate.mjs: 7 consecutive video frames, or the poster alone), at or under its LIMIT;
- cinema wall: every drawArrays(POINTS) position on the glass (GL off-glass 0) and snowBox().out 0;
- classic wall and sheets (no room on screen; their full coat is outdoor snow, unchanged): the room plate is never on screen nor fetched.
Output: one JSON line per run on stdout, then a summary line; exit 0 only when every run passes."""
import base64, json, os, re, shutil, subprocess, sys, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(os.environ.get("WARDOS_ROOT") or Path(__file__).resolve().parents[2]).resolve()
NOW = "2026-12-15T18:00:00-06:00"
NOW_MS = 1797379200000  # NOW in ms since the epoch
MASK = "art/cinema/xmas-2026/window-pane-alpha-1920x1080.png"
SILL = (482, 765, 694, 706)  # x0, x1, y0, y1: WardosScene.PANE_SILL and month-overlay's room sill literal
TYPES = {".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
         ".png": "image/png", ".json": "application/json", ".webp": "image/webp", ".jpg": "image/jpeg", ".woff2": "font/woff2",
         ".mp4": "video/mp4", ".cube": "text/plain", ".webmanifest": "application/json"}
SRV = {"block": set(), "delay": {}, "seen": set()}  # per run: paths answered 404, paths held for N seconds (a ?qa=1 read is never held), paths asked for
PLATE = "art/cinema/xmas-2026/xmas-hero-"
LIMIT = {"video": 20, "poster": 40}  # snowin1-plate.mjs LIMIT


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        rel, _, qs = self.path.partition("?")
        rel = rel.lstrip("/") or "index.html"
        SRV["seen"].add(rel)
        if rel in SRV["block"] or rel.startswith("api/"):
            self.send_error(404)
            return
        if rel in SRV["delay"] and "qa=1" not in qs:
            time.sleep(SRV["delay"][rel])
        f = (ROOT / rel).resolve()
        if not str(f).startswith(str(ROOT) + os.sep) or not f.is_file():
            self.send_error(404)
            return
        data = f.read_bytes()
        kind = TYPES.get(f.suffix, "application/octet-stream")
        rng = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range") or "")
        try:
            if rng:
                s = int(rng.group(1) or 0)
                e = int(rng.group(2)) if rng.group(2) else len(data) - 1
                self.send_response(206)
                self.send_header("Content-Range", "bytes %d-%d/%d" % (s, e, len(data)))
                data = data[s:e + 1]
            else:
                self.send_response(200)
            self.send_header("Content-Type", kind)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass


INIT = r"""(() => {
  if (window.top !== window) return;
  var seed = 1234;
  Math.random = function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  var vt = 0, q = [], nid = 1, BASE = %NOW_MS%, RD = Date;
  performance.now = function () { return vt; };
  function D() { if (!new.target) return new RD(BASE + vt).toString(); return arguments.length ? new RD(...arguments) : new RD(BASE + vt); }
  D.prototype = RD.prototype; D.now = function () { return BASE + vt; }; D.UTC = RD.UTC; D.parse = RD.parse; window.Date = D;
  window.requestAnimationFrame = function (cb) { q.push([nid, cb]); return nid++; };
  window.cancelAnimationFrame = function (i) { q = q.filter(function (x) { return x[0] !== i; }); };
  window.__step = function (n) { for (var k = 0; k < n; k++) { vt += 16.667; var cur = q; q = []; for (var j = 0; j < cur.length; j++) { try { cur[j][1](vt); } catch (e) {} } } return vt; };
  var G = window.__gl = { draws: 0, unknown: 0, xy: [] };
  function hook(P) {
    if (!P) return;
    var bind = P.bindBuffer, bd = P.bufferData, bsd = P.bufferSubData, vap = P.vertexAttribPointer, bva = P.bindVertexArray, use = P.useProgram, da = P.drawArrays;
    P.bindBuffer = function (t, b) { if (t === this.ARRAY_BUFFER) this.__ab = b; return bind.apply(this, arguments); };
    P.bufferData = function (t, d) { if (t === this.ARRAY_BUFFER && this.__ab && d instanceof Float32Array) this.__ab.__m = new Float32Array(d); return bd.apply(this, arguments); };
    P.bufferSubData = function (t, off, d, so, len) {
      if (t === this.ARRAY_BUFFER && this.__ab && this.__ab.__m && d instanceof Float32Array) {
        var src = arguments.length >= 4 ? d.subarray(so || 0, len ? (so || 0) + len : undefined) : d;
        this.__ab.__m.set(src, off / 4);
      }
      return bsd.apply(this, arguments);
    };
    P.vertexAttribPointer = function (i, size) { var v = this.__vao || this.__vao0 || (this.__vao0 = {}); (v.__attr || (v.__attr = {}))[i] = { buf: this.__ab, size: size }; return vap.apply(this, arguments); };
    if (bva) P.bindVertexArray = function (o) { this.__vao = o; return bva.apply(this, arguments); };
    P.useProgram = function (p) { this.__prog = p; return use.apply(this, arguments); };
    P.drawArrays = function (mode, first, count) {
      if (mode === this.POINTS) {
        G.draws++;
        try {
          var loc = this.getAttribLocation(this.__prog, "position"), v = this.__vao || this.__vao0 || {}, a = v.__attr && v.__attr[loc];
          if (!a || !a.buf || !a.buf.__m || a.size !== 3) G.unknown++;
          else for (var k = first; k < first + count; k++) { var x = a.buf.__m[k * 3], y = a.buf.__m[k * 3 + 1]; if (!(x === -9 && y === -9) && G.xy.length < 400000) G.xy.push(x, y); }
        } catch (e) { G.unknown++; }
      }
      return da.apply(this, arguments);
    };
  }
  hook(window.WebGLRenderingContext && WebGLRenderingContext.prototype);
  hook(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype);
})();""".replace("%NOW_MS%", str(NOW_MS))

# Counts coat pixels (alpha > 0) by region against the pane mask, the GL points against the same mask, and lists any other visible
# snow or flake element over the stage.
MEASURE = r"""async (o) => {
  const img = await fetch(o.mask + "?qa=1").then(r => r.blob()).then(b => createImageBitmap(b));
  const mc = new OffscreenCanvas(1920, 1080), mg = mc.getContext("2d"); mg.drawImage(img, 0, 0, 1920, 1080);
  const M = mg.getImageData(0, 0, 1920, 1080).data, S = o.sill;
  const glass = (x, y) => x >= 0 && y >= 0 && x < 1920 && y < 1080 && M[(y * 1920 + x) * 4] > 127;
  const sill = (x, y) => x >= S[0] && x < S[1] && y >= S[2] && y < S[3];
  const r = { look: document.documentElement.getAttribute("data-look") || "", wd1: !!document.getElementById("wd1-bg"),
    coat: false, interior: 0, glass: 0, sill: 0, total: 0, rect: null, gl: null, snowBox: null, others: [] };
  const cv = document.querySelector("#km-coat canvas.km-paint");
  if (cv) {
    const b = cv.getBoundingClientRect(); r.rect = [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height), cv.width, cv.height];
    r.coat = getComputedStyle(document.getElementById("km-coat")).display !== "none";
    const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data, kx = cv.width / 1920, ky = cv.height / 1080;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
      if (d[(y * cv.width + x) * 4 + 3] === 0) continue;
      const X = Math.floor(x / kx), Y = Math.floor(y / ky); r.total++;
      if (glass(X, Y)) r.glass++; else if (sill(X, Y)) r.sill++; else r.interior++;
    }
  }
  const G = window.__gl;
  if (G) { let on = 0, off = 0; for (let i = 0; i < G.xy.length; i += 2) { if (glass(Math.floor((G.xy[i] + 1) * 960), Math.floor((1 - G.xy[i + 1]) * 540))) on++; else off++; }
    r.gl = { draws: G.draws, unknown: G.unknown, points: G.xy.length / 2, on: on, off: off }; }
  try { r.snowBox = window.__wardosScene && window.__wardosScene.snowBox ? window.__wardosScene.snowBox() : null; } catch (e) { r.snowBox = "ERR"; }
  document.querySelectorAll("[class*=snow i],[id*=snow i],[class*=flake i],[id*=flake i]").forEach(el => {
    if (el.closest("#km-coat")) return;
    const b = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (b.width * b.height > 0 && cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0) r.others.push((el.id || el.tagName) + "." + String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).slice(0, 40));
  });
  return r;
}"""

PAUSE = "() => { document.querySelectorAll('video').forEach(v => { try { v.pause(); v.currentTime = 0; } catch (e) {} }); return 1; }"
FREEZE_CSS = "*,*::before,*::after{animation-play-state:paused!important;transition:none!important}"

# Still-level check: the same frame with the coat shown and hidden; counts interior pixels the coat made brighter (snow is pale).
STILL = r"""async (o) => {
  const load = (u) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; });
  const [a, b, m] = await Promise.all([load(o.on), load(o.off), fetch(o.mask + "?qa=1").then(r => r.blob()).then(x => createImageBitmap(x))]);
  const px = (im) => { const c = new OffscreenCanvas(1920, 1080), g = c.getContext("2d"); g.drawImage(im, 0, 0); return g.getImageData(0, 0, 1920, 1080).data; };
  const A = px(a), B = px(b), M = px(m), S = o.sill;
  let interior = 0, glass = 0;
  for (let i = 0; i < 1920 * 1080; i++) {
    const x = i % 1920, y = (i / 1920) | 0, j = i * 4;
    const brighter = A[j] - B[j] > 12 && A[j + 1] - B[j + 1] > 12 && A[j + 2] - B[j + 2] > 12;
    if (!brighter) continue;
    if (M[j] > 127) glass++; else if (!(x >= S[0] && x < S[1] && y >= S[2] && y < S[3])) interior++;
  }
  return { interior: interior, glass: glass };
}"""

RUNS = [
    # name, page, blocked paths, delayed paths, reduced motion, kind
    ("hub-video", "sheet-index.html", [], {}, False, "room"),
    ("hub-reduced", "sheet-index.html", [], {}, True, "roomstill"),
    ("hub-poster", "sheet-index.html", [PLATE + "loop-1920x1080-25s-wall-snowin1.mp4", PLATE + "loop-1920x1080-25s-wall.mp4"], {}, False, "roomstill"),
    ("hub-maskdelay", "sheet-index.html", [], {MASK: 14}, False, "maskdelay"),
    ("hub-fallback", "sheet-index.html", ["wardos-deck.js", PLATE + "loop-1920x1080-25s-wall-snowin1.mp4", PLATE + "loop-1920x1080-25s-wall.mp4"], {}, False, "fallback"),
    ("hub-noscene", "sheet-index.html", ["wardos-deck.js", "wardos-video.js"], {}, False, "fallback"),
    ("wall-cinema", "wall.html", [], {}, False, "cinema"),
    ("wall-classic", "wall.html?look=classic", [], {}, False, "noroom"),
    ("sheet-today", "sheet-today.html", [], {}, False, "noroom"),
    ("sheet-dinner", "sheet-dinner.html", [], {}, False, "noroom"),
]
HIDE_UI = "body > *:not(#wd1-bg):not(#acer-cover){visibility:hidden!important}"
PLATE_JS = str(Path(__file__).resolve().parent / "snowin1-plate.mjs")


def page_url(port, page):
    return "http://127.0.0.1:%d/%s%snow=%s" % (port, page, "&" if "?" in page else "?", NOW.replace("+", "%2B"))


def coat_vis(pg, hidden):
    pg.evaluate("(h) => { const c = document.getElementById('km-coat'); if (c) c.style.visibility = h ? 'hidden' : ''; return !!c; }", hidden)
    pg.wait_for_timeout(250)


def coat_still(pg, stills, name):
    """coat shown vs hidden on the same frame: interior / glass pixels the coat brightens on screen"""
    coat_vis(pg, False)
    on = pg.screenshot(type="png")
    coat_vis(pg, True)
    off = pg.screenshot(type="png")
    coat_vis(pg, False)
    u = lambda b: "data:image/png;base64," + base64.b64encode(b).decode()
    st = pg.evaluate(STILL, {"on": u(on), "off": u(off), "mask": MASK, "sill": list(SILL)})
    if stills:
        (Path(stills) / (name + ".png")).write_bytes(on)
    return st


def node_plate(args):
    r = subprocess.run(["node", PLATE_JS] + args, capture_output=True, text=True, timeout=600)
    if r.returncode != 0:
        raise RuntimeError("snowin1-plate.mjs: " + r.stderr[-200:])
    return json.loads(r.stdout.strip().splitlines()[-1])


def plate_check(pg, kind, stills, name):
    """the room plate as served, board UI and coat hidden"""
    d = tempfile.mkdtemp(prefix="snowin1-plate-")
    try:
        pg.add_style_tag(content=HIDE_UI)
        pg.wait_for_timeout(300)
        if kind == "room":
            shots = []
            for j in range(7):
                pg.evaluate("(t) => new Promise((ok) => { const v = document.getElementById('wd1-bg'); if (!v) return ok(0); v.pause(); "
                            "const done = () => setTimeout(() => ok(1), 120); v.addEventListener('seeked', done, { once: true }); v.currentTime = t; })", 2.0 + j / 24)
                f = os.path.join(d, "f%d.png" % j)
                pg.screenshot(path=f, type="png")
                shots.append(f)
            r = node_plate(["--screen", str(ROOT / MASK)] + shots)
            lim = LIMIT["video"]
            if stills:
                shutil.copy(shots[3], Path(stills) / (name + "-plate.png"))
        else:
            f = os.path.join(d, "poster.png")
            pg.screenshot(path=f, type="png")
            r = node_plate([f, str(ROOT / MASK)])
            lim = LIMIT["poster"]
            if stills:
                shutil.copy(f, Path(stills) / (name + "-plate.png"))
        r["limit"] = lim
        return r
    finally:
        shutil.rmtree(d, ignore_errors=True)


def one(br, port, run, stills):
    name, page, block, delay, reduce, kind = run
    SRV["block"] = set(block)
    SRV["delay"] = dict(delay)
    SRV["seen"] = set()
    ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, reduced_motion="reduce" if reduce else "no-preference")
    ctx.add_init_script(INIT)
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    out = {"run": name, "page": page, "fails": []}
    fail = out["fails"].append
    try:
        pg.goto(page_url(port, page), wait_until="load", timeout=60000)
        pg.add_style_tag(content=FREEZE_CSS)
        mo = {"mask": MASK, "sill": list(SILL)}
        if kind == "maskdelay":
            # the coat element is created late on the hub (kick waits for its host, up to 4 s): check only once it exists, while the
            # pane mask is still held (14 s), else the early check looks at a page with no coat and proves nothing
            try:
                pg.wait_for_selector("#km-coat", state="attached", timeout=10000)
            except Exception:
                fail("the coat element never appeared while the pane mask was held")
            # the mask request itself is what starts roomPane's load; it is held 14 s, and the coat appears within ~10 s, so at this
            # point the mask cannot have loaded yet
            pg.wait_for_timeout(800)
            pg.evaluate(PAUSE)
            pg.evaluate("() => window.__step(60)")
            pg.wait_for_timeout(300)
            early = coat_still(pg, "", name)
            out["early"] = early
            if early["interior"] != 0:
                fail("before the pane mask loaded the coat brightened %d interior px (fail open)" % early["interior"])
            pg.wait_for_timeout(15000)
        else:
            pg.wait_for_timeout(3500)
        pg.evaluate(PAUSE)
        pg.wait_for_timeout(600)
        pg.evaluate("() => window.__step(120)")
        pg.wait_for_timeout(500)
        pg.evaluate("() => window.__step(2)")
        pg.wait_for_timeout(300)
        r = pg.evaluate(MEASURE, mo)  # DOM state, GL hook and snowBox (the coat-canvas counts are kept as diagnostics only)
        out.update({"look": r["look"], "wd1": r["wd1"], "gl": r["gl"], "snowBox": r["snowBox"], "others": r["others"],
                    "diag_canvas": {k: r[k] for k in ("interior", "glass", "sill", "total")}})
        if r["others"]:
            fail("other visible snow/flake elements: %s" % r["others"][:6])
        st = coat_still(pg, stills, name)
        out["screen"] = st
        # a board without the room (classic wall, sheets: the porch or plain plate) has no room pixels on screen; its full coat is outdoor
        # snow and stays unchanged, so the room rule there is "the room plate is never on screen nor fetched" (below), not the mask geometry
        if kind != "noroom" and st["interior"] != 0:
            fail("screen: the coat brightened %d interior px" % st["interior"])
        if kind in ("room", "roomstill", "maskdelay", "cinema"):
            if st["glass"] < 100:
                fail("screen: only %d snow px on the glass (want >= 100)" % st["glass"])
        if kind in ("room", "roomstill", "maskdelay"):
            if not r["wd1"]:
                fail("no #wd1-bg room plate")
        if kind in ("room", "roomstill"):
            p = plate_check(pg, kind, stills, name)
            out["plate"] = p
            if p["perFrame"] > p["limit"]:
                fail("plate: %d moving bright blobs over the room (limit %d)" % (p["perFrame"], p["limit"]))
        elif kind == "fallback":
            if r["wd1"]:
                fail("#wd1-bg is up: not the porch fallback")
            if st["glass"] != 0:
                fail("fallback coat painted the window-shaped snow (%d glass px)" % st["glass"])
        elif kind == "cinema":
            if r["look"] != "cinema":
                fail("wall is not in the cinema look")
            g, sb = r["gl"] or {}, r["snowBox"]
            if not g or g.get("draws", 0) <= 0 or g.get("points", 0) <= 0:
                fail("no GL snow drawn (drawArrays POINTS): %s" % g)
            elif g.get("unknown") or g.get("off"):
                fail("GL snow off the glass: %s" % g)
            if not isinstance(sb, dict) or sb.get("out") != 0 or not sb.get("vis") or not sb.get("mask"):
                fail("snowBox(): %s" % sb)
        elif kind == "noroom":
            if r["wd1"] or r["look"] == "cinema":
                fail("the room plate is up on a board without the room rule")
            fetched = sorted(p for p in SRV["seen"] if p.startswith(PLATE))
            if fetched:
                fail("the room plate was fetched: %s" % fetched)
    except Exception as e:  # noqa: BLE001
        fail("error: %s" % str(e)[:200])
    out["pageerrors"] = errs[:4]
    ctx.close()
    return out


def main():
    only = [a for a in sys.argv[1:] if not a.startswith("-")]
    stills = os.environ.get("SNOWIN1_STILLS") or ""
    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = srv.server_address[1]
    res = []
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist",
                                                                    "--autoplay-policy=no-user-gesture-required", "--hide-scrollbars", "--mute-audio"]))
        try:
            for run in RUNS:
                if only and run[0] not in only:
                    continue
                o = one(br, port, run, stills)
                res.append(o)
                print(json.dumps(o, sort_keys=True), flush=True)
        finally:
            br.close()
    srv.shutdown()
    bad = [o["run"] for o in res if o["fails"]]
    print("SNOWIN1 gate: %d runs, %d fail%s" % (len(res), len(bad), (" (" + ", ".join(bad) + ")") if bad else ""), flush=True)
    sys.exit(1 if bad or not res else 0)


if __name__ == "__main__":
    main()
