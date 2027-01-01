#!/usr/bin/env python3
"""EMERG2 r7 · true-width phone kid-strip geometry test + 1920 wall pixel-compare.
Uses the real live kids-week/cal-live dump shape (day0-dec4 fixture) with realistic long titles
("Appointment", "basketball practice", "School specials", plus a 40-char title) at
360x780, 390x844, 430x932 for all three kids, plus kid privacy check.
Optionally compares 1920x1080 wall renders against --base (0 changed pixels required).
Usage: python3 scripts/qa/emerg2_phone_strip.py [--root DIR] [--base DIR] [--outdir DIR]"""
import json, os, re, sys, threading, subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import fixture_clock

ARGS = sys.argv[1:]
def opt(name, default=None):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default

ROOT = Path(opt("--root", HERE.parents[1])).resolve()
BASE = opt("--base")
OUT = Path(opt("--outdir")) if opt("--outdir") else None
if OUT:
    OUT.mkdir(parents=True, exist_ok=True)

PHONE_SIZES = [(360, 780), (390, 844), (430, 932)]
KIDS = [
    ("ainsley", "kid-ainsley.html"),
    ("hayes", "kid-hayes.html"),
    ("harris", "kid-harris.html"),
]
LONG40 = "Winter Orchestra Rehearsal and Music Lab"  # 40 chars
FORBIDDEN_KID_TEXT = ["Dad flight", "Private therapy", "Errand dropoff", "Travel booking"]
TYPES = {
    ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp",
    ".json": "application/json", ".jpg": "image/jpeg", ".woff2": "font/woff2",
}

FREEZE = """
(() => {
  const raf = window.requestAnimationFrame.bind(window);
  let frames = 0;
  window.requestAnimationFrame = (cb) => {
    if (frames > 2) return 0;
    frames += 1;
    return raf(cb);
  };
  try { localStorage.setItem('wardos-private-feed-token', 'r58-box-fixture-key'); } catch (e) {}
  let seed = 1234567;
  Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const css = '*{animation-play-state:paused !important;transition:none !important;caret-color:transparent !important;backdrop-filter:none !important;-webkit-backdrop-filter:none !important;filter:none !important}';
  const add = () => { const s = document.createElement('style'); s.id = 'emerg2-freeze'; s.textContent = css; (document.head || document.documentElement).appendChild(s); };
  if (document.head) add(); else document.addEventListener('DOMContentLoaded', add);
  const stop = () => {
    document.querySelectorAll('video').forEach(v => { try { v.pause(); v.currentTime = 0; } catch (e) {} });
    document.querySelectorAll('svg').forEach(s => { try { s.pauseAnimations(); s.setCurrentTime(0); } catch (e) {} });
  };
  document.addEventListener('DOMContentLoaded', stop);
  window.addEventListener('load', stop);
})();
"""

def build_feeds(root):
    feed_dir = root / "scripts/qa/fixtures/day0-dec4"
    kw = json.loads((feed_dir / "feed-kids-week.json").read_text())
    kw["refreshedAt"] = fixture_clock.fresh_iso()
    kids = kw.get("kids") or {}
    # Realistic long titles matching the reverted live board + a 40-char title
    specs = {
        "ainsley": ("Appointment", "Fri 4 · 2:40 PM", "2026-12-04T14:40:00-06:00", "2026-12-04T15:40:00-06:00", "FRI", "2:40 PM"),
        "hayes": ("basketball practice", "Wed 9 · 6:50 PM", "2026-12-09T18:50:00-06:00", "2026-12-09T20:00:00-06:00", "WED", "6:50 PM"),
        "harris": ("School specials", "Tue 8 · 7:00 AM", "2026-12-08T07:00:00-06:00", "2026-12-08T08:00:00-06:00", "TUE", "7:00 AM"),
    }
    for kid_id, (title, when_lbl, s_iso, e_iso, dow, tm) in specs.items():
        k = kids.get(kid_id) or {}
        k["today"] = [{"kind": "must", "when": "Sat 5 · 7:00 AM", "what": "School specials", "tone": "act", "hint": ""}, {"kind": "must", "when": "Sat 5 · 8:00 PM", "what": LONG40, "tone": "act", "hint": ""}] if kid_id == "harris" else [{"kind": "must", "when": "Today · 8:00 PM", "what": LONG40, "tone": "act", "hint": ""}]
        k["sports"] = []
        k["appointments"] = [{"when": when_lbl, "what": title, "tone": "act", "hint": "", "startIso": s_iso, "endIso": e_iso}] if kid_id == "ainsley" else []
        k["school"] = [
            {"when": when_lbl, "what": title, "tone": "act", "hint": "", "startIso": s_iso, "endIso": e_iso},
        ]
        k["next"] = {
            "title": title, "startIso": s_iso, "endIso": e_iso,
            "whenLabel": when_lbl, "dow": dow, "time": tm, "allDay": False,
        }
        kids[kid_id] = k
    kids.setdefault("dan", {})["leaveBys"] = [{"what": "Dad flight · Travel booking"}]
    kw["boardStrip"] = {
        "label": "Next up",
        "time": "",
        "place": "",
        "badge": "Mon",
        "startIso": "",
        "endIso": "",
        "kind": "event",
        "queue": [
            {"summary": "Ainsley · Appointment", "place": "Appointment", "startIso": "2026-12-07T14:40:00-06:00", "endIso": "2026-12-07T15:40:00-06:00", "kind": "appointment", "wardosShow": True, "showOnBoard": True},
            {"summary": "Hayes · basketball practice", "place": "basketball practice", "startIso": "2026-12-09T18:50:00-06:00", "endIso": "2026-12-09T20:00:00-06:00", "kind": "event"},
            {"summary": "Harris · School specials", "place": "School specials", "startIso": "2026-12-08T07:00:00-06:00", "endIso": "2026-12-08T08:00:00-06:00", "kind": "event"},
        ],
    }

    cal = json.loads((feed_dir / "feed-cal-live.json").read_text())
    cal["fetchedAt"] = fixture_clock.fresh_iso()
    cal["status"] = "live"
    cal["upcomingLeaves"] = [
        {"summary": "Ainsley · Appointment", "start": "2026-12-07T14:40:00-06:00", "end": "2026-12-07T15:40:00-06:00"},
        {"summary": "Ainsley · " + LONG40, "start": "2026-12-10T17:15:00-06:00", "end": "2026-12-10T18:15:00-06:00"},
        {"summary": "Hayes · basketball practice", "start": "2026-12-09T18:50:00-06:00", "end": "2026-12-09T20:00:00-06:00"},
        {"summary": "Hayes · " + LONG40, "start": "2026-12-10T17:15:00-06:00", "end": "2026-12-10T18:15:00-06:00"},
        {"summary": "Harris · School specials", "start": "2026-12-08T07:00:00-06:00", "end": "2026-12-08T08:00:00-06:00"},
        {"summary": "Harris · " + LONG40, "start": "2026-12-10T17:15:00-06:00", "end": "2026-12-10T18:15:00-06:00"},
        {"summary": "Dad flight", "start": "2026-12-05T09:00:00-06:00", "kind": "travel"},
        {"summary": "Private therapy", "start": "2026-12-05T11:00:00-06:00", "kind": "private"},
        {"summary": "Errand dropoff", "start": "2026-12-05T13:00:00-06:00", "kind": "errand"},
    ]
    return json.dumps(kw).encode(), json.dumps(cal).encode()

def serve(root, kw_bytes, cal_bytes):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass
        def do_GET(self):
            p = self.path.split("?", 1)[0].lstrip("/") or "index.html"
            m = re.match(r"api/private/([a-z-]+)\.json$", p)
            if m and m.group(1) == "kids-week":
                d = kw_bytes
            elif m and m.group(1) == "cal-live":
                d = cal_bytes
            elif m:
                d = b"{}"
            else:
                f = (root / p).resolve()
                if not f.is_file() or (root not in f.parents and f != root):
                    self.send_error(404)
                    return
                d = f.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", TYPES.get(Path(p).suffix, "application/json" if m else "application/octet-stream"))
            self.send_header("Content-Length", str(len(d)))
            self.end_headers()
            try:
                self.wfile.write(d)
            except Exception:
                pass
    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, "http://127.0.0.1:%d" % srv.server_address[1]

GEOM_JS = r"""
() => {
  const vis = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
  };
  const intersects = (a, b) => {
    const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
    const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    return ox > 0.5 && oy > 0.5 ? { ox: Math.round(ox), oy: Math.round(oy) } : null;
  };

  const sec = document.querySelector('#sec-days');
  const hdr = document.querySelector('header.kb3-header');
  const hero = document.querySelector('#sec-days .consume-hero');
  const heroTop = document.querySelector('#sec-days .consume-hero-top');
  const heroTitle = document.querySelector('#sec-days .consume-hero-title');
  const heroName = document.querySelector('#sec-days .consume-hero-name');
  const heroMeta = document.querySelector('#sec-days .consume-hero-meta');
  const secCs = sec ? getComputedStyle(sec) : null;
  const stripInnerW = sec ? (sec.getBoundingClientRect().width - (parseFloat(secCs.paddingLeft) || 0) - (parseFloat(secCs.paddingRight) || 0)) : 0;

  const issues = [];
  if (document.documentElement.getAttribute('data-emerg2-phone') !== '1') issues.push('phone attr missing');
  if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('sideways scroll ' + document.documentElement.scrollWidth + '>' + innerWidth);
  if (!sec || !vis(sec)) issues.push('#sec-days missing');
  if (!hdr || !vis(hdr)) issues.push('header.kb3-header missing');
  if (!hero || !vis(hero)) issues.push('.consume-hero missing');
  if (!heroName || !vis(heroName)) issues.push('.consume-hero-name missing: ' + (hero ? (hero.innerText || '').trim().slice(0,80) : 'no-hero'));

  const hdrR = hdr && vis(hdr) ? rect(hdr) : null;
  const heroR = hero && vis(hero) ? rect(hero) : null;
  const topR = heroTop && vis(heroTop) ? rect(heroTop) : null;
  const metaR = heroMeta && vis(heroMeta) ? rect(heroMeta) : null;

  if (hdrR && sec && vis(sec)) {
    const ov = intersects(rect(sec), hdrR);
    if (ov) issues.push('#sec-days overlaps header.kb3-header ' + JSON.stringify(ov));
  }

  const rows = [];
  const checkTitleEl = (label, el) => {
    if (!el || !vis(el)) return;
    const cs = getComputedStyle(el);
    const r = rect(el);
    const sw = el.scrollWidth, cw = el.clientWidth;
    const sh = el.scrollHeight, ch = el.clientHeight;
    const lh = Number.isFinite(parseFloat(cs.lineHeight)) ? parseFloat(cs.lineHeight) : (parseFloat(cs.fontSize) * 1.25);
    const lines = Math.round(r.h / lh);
    const hasEllipsis = cs.textOverflow === 'ellipsis' && cs.overflow !== 'visible';
    rows.push({
      label, text: (el.innerText || '').trim(),
      w: Math.round(r.w), h: Math.round(r.h),
      sw, cw, sh, ch, lines,
      overflow: cs.overflow, textOverflow: cs.textOverflow,
      widthRatio: stripInnerW ? +(r.w / stripInnerW).toFixed(2) : 0,
    });
    if (stripInnerW > 0 && r.w < stripInnerW * 0.60) {
      issues.push(label + ' width ' + Math.round(r.w) + ' < 60% of strip ' + Math.round(stripInnerW));
    }
    if (sw > cw + 1 && !hasEllipsis) {
      issues.push(label + ' clips horizontally sw=' + sw + ' cw=' + cw + ' textOverflow=' + cs.textOverflow);
    }
    if (r.h > lh * 2.45) {
      issues.push(label + ' exceeds 2 lines h=' + Math.round(r.h) + ' lh=' + lh.toFixed(1));
    }
    if (sh > ch + 2 && !hasEllipsis) {
      issues.push(label + ' vertical clip without ellipsis sh=' + sh + ' ch=' + ch);
    }
    if (hdrR) {
      const ov = intersects(r, hdrR);
      if (ov) issues.push(label + ' overlaps header.kb3-header ' + JSON.stringify(ov));
    }
    if (metaR) {
      const ov = intersects(r, metaR);
      if (ov) issues.push(label + ' overlaps .consume-hero-meta ' + JSON.stringify(ov));
    }
    if (topR) {
      const ov = intersects(r, topR);
      if (ov) issues.push(label + ' overlaps .consume-hero-top ' + JSON.stringify(ov));
    }
  };

  checkTitleEl('hero-name', heroName);
  if (heroTitle && vis(heroTitle) && heroR) {
    const tr = rect(heroTitle);
    if (tr.b > heroR.b + 1.5 || tr.t < heroR.t - 1.5) {
      issues.push('hero-title spills outside .consume-hero');
    }
  }
  if (metaR && heroR) {
    if (metaR.b > heroR.b + 1.5 || metaR.t < heroR.t - 1.5) {
      issues.push('hero-meta spills outside .consume-hero');
    }
    if (topR) {
      const ov = intersects(metaR, topR);
      if (ov) issues.push('hero-meta overlaps hero-top ' + JSON.stringify(ov));
    }
  }

  document.querySelectorAll('#sec-days .consume-ahead-row').forEach((row, idx) => {
    if (!vis(row)) return;
    const what = row.querySelector('.consume-ahead-what');
    checkTitleEl('ahead-' + idx, what);
  });

  // EMERG2 r7 · whole kid page on phone: every other section that now renders real rows.
  const pageClip = [];
  const pageOverlap = [];
  const desc = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  const ownText = (el) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
  const clippedByAncestor = (el) => {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const o = getComputedStyle(a);
      if (o.overflowX !== 'visible' || o.overflowY !== 'visible') {
        const ar = a.getBoundingClientRect();
        const er = el.getBoundingClientRect();
        if (er.right > ar.right + 1 || er.left < ar.left - 1 || er.bottom > ar.bottom + 1 || er.top < ar.top - 1) return desc(a);
      }
    }
    return null;
  };
  for (const el of document.body.querySelectorAll('*')) {
    if (el.closest('script,style,noscript,svg,template,canvas')) continue;
    if (!ownText(el) || !vis(el)) continue;
    const cs = getComputedStyle(el);
    const r = rect(el);
    if (r.b < 0 || r.t > innerHeight * 6) continue;
    const ell = cs.textOverflow === 'ellipsis';
    const clamp = cs.webkitLineClamp && cs.webkitLineClamp !== 'none';
    const hidesX = cs.overflowX !== 'visible';
    const hidesY = cs.overflowY !== 'visible';
    if (el.scrollWidth > el.clientWidth + 1 && hidesX && !ell && !clamp) {
      pageClip.push(desc(el) + ' sw=' + el.scrollWidth + ' cw=' + el.clientWidth + ' ox=' + cs.overflowX + ' to=' + cs.textOverflow + ' "' + el.textContent.trim().slice(0, 40) + '"');
    } else if (el.scrollHeight > el.clientHeight + 2 && hidesY && !ell && !clamp && cs.overflowY !== 'auto' && cs.overflowY !== 'scroll') {
      pageClip.push(desc(el) + ' sh=' + el.scrollHeight + ' ch=' + el.clientHeight + ' oy=' + cs.overflowY + ' "' + el.textContent.trim().slice(0, 40) + '"');
    } else if (cs.overflow === 'visible') {
      const by = clippedByAncestor(el);
      if (by && el.scrollWidth > el.clientWidth + 1) pageClip.push(desc(el) + ' spills past ' + by + ' "' + el.textContent.trim().slice(0, 40) + '"');
    }
    if (hdrR && !hdr.contains(el) && !el.contains(hdr)) {
      const ov = intersects(r, hdrR);
      if (ov) pageOverlap.push(desc(el) + ' overlaps header ' + JSON.stringify(ov) + ' "' + el.textContent.trim().slice(0, 40) + '"');
    }
  }
  for (const c of pageClip) issues.push('page clip: ' + c);
  for (const c of pageOverlap) issues.push('page overlap: ' + c);
  const scrollW = document.documentElement.scrollWidth;
  const bodyScrollW = document.body.scrollWidth;
  if (bodyScrollW > innerWidth) issues.push('body.scrollWidth ' + bodyScrollW + ' > innerWidth ' + innerWidth);
  if (scrollW > innerWidth) issues.push('documentElement.scrollWidth ' + scrollW + ' > innerWidth ' + innerWidth);
  for (const day of document.querySelectorAll('#sec-days button.consume-day')) {
    if (!vis(day)) continue;
    const dr = day.getBoundingClientRect();
    if (dr.width < 39.5 || dr.height < 39.5) issues.push('day button tap target ' + Math.round(dr.width) + 'x' + Math.round(dr.height) + ' < 40px');
    for (const label of day.querySelectorAll('.wd, .dn')) {
      if (!vis(label)) continue;
      const range = document.createRange();
      range.selectNodeContents(label);
      const lr = range.getBoundingClientRect();
      if (lr.left < dr.left - 1 || lr.right > dr.right + 1) issues.push('day label spills outside button "' + label.textContent.trim() + '"');
    }
  }

  const aheadTxt = (document.querySelector('#sec-days [data-mount-consume-ahead]')?.innerText || '').trim().slice(0, 80);
  return {
    vw: innerWidth, vh: innerHeight, aheadTxt,
    scrollW, bodyScrollW,
    stripInnerW: Math.round(stripInnerW),
    pageClip, pageOverlap,
    rows,
    issues,
    bodyText: document.body.innerText || '',
  };
}
"""



READY_JS = r'''
(kid) => {
  const expected = {ainsley: "Appointment", hayes: "basketball practice", harris: "School specials"}[kid];
  const body = document.body ? ((document.body.innerText || "") + " " + (document.body.textContent || "")) : "";
  const hero = document.querySelector("#sec-days .consume-hero-name");
  const heroText = hero ? (hero.textContent || "").trim() : "";
  const updating = /CALENDAR UPDATING/i.test(body);
  const anims = document.getAnimations ? document.getAnimations() : [];
  const running = anims.filter(a => {
    if (a.playState !== "running") return false;
    try {
      const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : {};
      return t.iterations !== Infinity;
    } catch (e) { return true; }
  }).length;
  const blob = body.toLowerCase();
  return {
    updating,
    hero: !!hero && heroText.length > 0,
    heroText,
    expected: !!expected && blob.includes(expected.toLowerCase()),
    orchestra: blob.includes("winter orchestra"),
    fonts: document.fonts ? document.fonts.status : "loaded",
    running,
    body: body.slice(0, 240)
  };
}
'''

def wait_ready(pg, kid):
    last = None
    st = None
    for _ in range(150):
        try:
            st = pg.evaluate(READY_JS, kid)
            last = None
            if (not st["updating"] and st["hero"] and st["expected"] and st["orchestra"]
                    and st["fonts"] == "loaded" and st["running"] == 0):
                return st
        except Exception as e:
            last = e
            if "Execution context was destroyed" not in str(e) and "navigation" not in str(e).lower():
                raise
        pg.wait_for_timeout(100)
    raise AssertionError("STRIP_READY_TIMEOUT " + str(st) + " " + str(last))

def raw(png):
    return subprocess.run(["ffmpeg", "-v", "error", "-i", str(png), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout

def diff_png(a, b):
    ra, rb = raw(a), raw(b)
    if not ra or len(ra) != len(rb):
        return -1
    if ra == rb:
        return 0
    return sum(1 for i in range(0, len(ra), 3) if ra[i:i+3] != rb[i:i+3])

def main():
    kw_bytes, cal_bytes = build_feeds(ROOT)
    srv, base = serve(ROOT, kw_bytes, cal_bytes)
    bsrv = bbase = None
    if BASE:
        bsrv, bbase = serve(Path(BASE).resolve(), kw_bytes, cal_bytes)

    fails = []
    report = {"root": str(ROOT), "cases": {}}
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--disable-gpu", "--disable-gpu-compositing"])
        for kid_id, page in KIDS:
            for (w, h) in PHONE_SIZES:
                ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=1, reduced_motion="reduce")
                ctx.add_init_script(FREEZE)
                pg = ctx.new_page()
                pg.goto(f"{base}/{page}?pfBase={base}&now=2026-12-04T07:30:00-06:00&freeze=1", wait_until="domcontentloaded", timeout=60000)
                wait_ready(pg, kid_id)
                data = pg.evaluate(GEOM_JS)
                body = data.pop("bodyText", "")
                expected_title = {"ainsley": "Appointment", "hayes": "basketball practice", "harris": "School specials"}[kid_id]
                row_texts = " ".join(r.get("text", "") for r in data.get("rows", []))
                if expected_title.lower() not in row_texts.lower():
                    data["issues"].append(f"missing expected title {expected_title!r} in {row_texts!r}")
                if "winter orchestra" not in row_texts.lower():
                    data["issues"].append(f"missing 40-char title in {row_texts!r}")
                for bad in FORBIDDEN_KID_TEXT:
                    if bad.lower() in body.lower():
                        data["issues"].append(f"privacy leak: {bad}")
                if OUT:
                    shot = OUT / f"r7-{kid_id}-{w}x{h}.png"
                    pg.screenshot(path=str(shot), full_page=True)
                    data["shot"] = str(shot)
                key = f"{kid_id}@{w}x{h}"
                report["cases"][key] = data
                if data["issues"]:
                    fails.append(f"{key}: " + " | ".join(data["issues"]))
                print(key, json.dumps({"stripW": data["stripInnerW"], "scrollW": data["scrollW"], "bodyScrollW": data["bodyScrollW"], "rows": data["rows"], "issues": data["issues"]}), flush=True)
                ctx.close()

            if OUT or BASE:
                ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, reduced_motion="reduce")
                ctx.add_init_script(FREEZE)
                pg = ctx.new_page()
                pg.goto(f"{base}/{page}?pfBase={base}&now=2026-12-04T07:30:00-06:00&freeze=1", wait_until="domcontentloaded", timeout=60000)
                wait_ready(pg, kid_id)
                shot_after = (OUT / f"r7-{kid_id}-1920x1080.png") if OUT else Path(os.environ.get("TMPDIR", "/workspace/wardos-work/EMERG2R7/t")) / f"after-{kid_id}-1920.png"
                pg.screenshot(path=str(shot_after), full_page=False)
                ctx.close()
                if BASE:
                    bctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, reduced_motion="reduce")
                    bctx.add_init_script(FREEZE)
                    bpg = bctx.new_page()
                    bpg.goto(f"{bbase}/{page}?pfBase={bbase}&now=2026-12-04T07:30:00-06:00&freeze=1", wait_until="domcontentloaded", timeout=60000)
                    wait_ready(bpg, kid_id)
                    shot_before = (OUT / f"base-{kid_id}-1920x1080.png") if OUT else Path(os.environ.get("TMPDIR", "/workspace/wardos-work/EMERG2R7/t")) / f"before-{kid_id}-1920.png"
                    bpg.screenshot(path=str(shot_before), full_page=False)
                    bctx.close()
                    px = diff_png(shot_before, shot_after)
                    report["cases"][f"{kid_id}@1920x1080"] = {"diff1920": px, "shot": str(shot_after)}
                    print(f"{kid_id}@1920x1080", json.dumps({"diff1920": px}), flush=True)
                    if px != 0:
                        fails.append(f"{kid_id}@1920x1080: wall diff {px} pixels")
        br.close()
    srv.shutdown()
    if bsrv:
        bsrv.shutdown()
    report["fails"] = fails
    if OUT:
        (OUT / "strip-geom.json").write_text(json.dumps(report, indent=1))
    print("PHONE_STRIP_" + ("FAIL " if fails else "PASS ") + str(len(fails)), flush=True)
    for f in fails:
        print("  " + f, flush=True)
    return 1 if fails else 0

if __name__ == "__main__":
    sys.exit(main())
