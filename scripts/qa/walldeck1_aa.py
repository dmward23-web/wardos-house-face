#!/usr/bin/env python3
"""WALLDECK1 r2c AA lane (Alfred r2b F1/F2: the full suite never measured contrast, and aa.py only ran on "Nothing next" strips).
Real Chrome, 1920x1080 at DPR 1, paired, the scene video seeked to 12 frames across the 25 s loop.
For every visible text run on the stage it reads the effective text colour (colour alpha x every ancestor's opacity), then
measures the background UNDER the glyph box with every text fill and shadow made transparent (inline !important, so
prism-face's inline pins are covered too). Per pixel: contrast of the text colour composited over that pixel vs the pixel.
The score is the 5th percentile (the worst 5 % of the box). Bar: 3.0 for large text (>= 24 px, or >= 18.66 px at 700+), else 4.5.
Fixtures (each one must render a real timed row on the strips, or the lane fails as vacuous):
  real   scripts/qa/fixtures/real-dec4 at Fri 07:50 (Alfred's Harris "3:00 PM" strip case)
  items  the same feed at Fri 13:00
Reds (each must fail): STRIPBARE drops the strip face scrim and sets face text to weight 400; DIMCHIP puts the chip
sub-text back to opacity .7 on a .30 glass.
Usage: walldeck1_aa.py TREE [--frames N] [--json OUT]. Exit 0 only if every fixture passes on every frame and every red goes red."""
import io, json, os, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from PIL import Image
import fixture_clock  # IL-037 · cache stamps on the real clock

TREE = os.path.abspath(sys.argv[1]); NF = int(sys.argv[sys.argv.index("--frames") + 1]) if "--frames" in sys.argv else 12
JOUT = sys.argv[sys.argv.index("--json") + 1] if "--json" in sys.argv else None
FX = os.path.join(TREE, "scripts/qa/fixtures/real-dec4/")
FEED = {"week": json.load(open(FX + "feed-kids-week.json")), "cal": json.load(open(FX + "feed-cal-live.json"))}

class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=TREE, **k)
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
    def do_GET(self):
        p = self.path.split("?", 1)[0]
        if p.startswith("/api/private/nest"): self.send_response(404); self.send_header("Content-Length", "0"); self.end_headers(); return
        if p.endswith("/kids-week.json"): b = json.dumps(fixture_clock.restamp(dict(FEED["week"]))).encode()
        elif p.endswith("/cal-live.json") or p.endswith("/cal-months.json"): b = json.dumps(fixture_clock.restamp(dict(FEED["cal"]))).encode()
        elif p.endswith("/private-names.json"): b = b"{}"
        else: return super().do_GET()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

srv = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d" % srv.server_address[1]
PAIRED = "try{localStorage.removeItem('wardos-leaveby-layout');localStorage.setItem('wardos-private-feed-token','aa-fixture-key')}catch(e){}"
FIXTURES = {"real": "2026-12-04T07:50:00-06:00", "items": "2026-12-04T13:00:00-06:00"}

TEXTS = r"""(()=>{const st=document.querySelector('.wardos-stage');const out=[];if(!st)return out;
 const vis=e=>{for(let n=e;n&&n.nodeType===1;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||+s.opacity===0)return false}return true};
 const w=document.createTreeWalker(st,NodeFilter.SHOW_TEXT);let t;while((t=w.nextNode())){const txt=t.textContent.trim();if(!txt)continue;const p=t.parentElement;if(!p||!vis(p))continue;
  if(p.closest('script,style,noscript,[aria-hidden=true],.sr-only,.visually-hidden'))continue;
  const rg=document.createRange();rg.selectNodeContents(t);const r=rg.getBoundingClientRect();if(r.width<2||r.height<2)continue;
  if(r.left<0||r.top<0||r.right>1920||r.bottom>1080)continue;
  const cs=getComputedStyle(p);let op=1;for(let n=p;n&&n.nodeType===1;n=n.parentElement)op*=+getComputedStyle(n).opacity;
  const fill=cs.webkitTextFillColor&&cs.webkitTextFillColor!==cs.color?cs.webkitTextFillColor:cs.color;
  const tile=p.closest('.tile-grid a.tile');
  out.push({t:txt.slice(0,24),color:fill,op:Math.round(op*1000)/1000,fs:parseFloat(cs.fontSize),fw:+cs.fontWeight||400,
   r:[r.left,r.top,r.width,r.height].map(Math.round),cls:String(p.className).slice(0,40),tile:tile?String(tile.className).replace('tile ','').split(' ')[0]:''})}
 return out})()"""
HIDE = r"""(()=>{document.querySelectorAll('.wardos-stage, .wardos-stage *').forEach(e=>{const s=e.style;
 e.dataset.aaOld=s.cssText;s.setProperty('color','transparent','important');s.setProperty('-webkit-text-fill-color','transparent','important');
 s.setProperty('text-shadow','none','important');s.setProperty('-webkit-text-stroke','0','important');s.setProperty('caret-color','transparent','important');
 s.setProperty('text-decoration-color','transparent','important')})})()"""
SHOW = r"""(()=>{document.querySelectorAll('.wardos-stage, .wardos-stage *').forEach(e=>{if('aaOld' in e.dataset){e.style.cssText=e.dataset.aaOld;delete e.dataset.aaOld}})})()"""
STRIPROWS = r"""(()=>['ainsley','hayes','harris','dan'].map(k=>{const a=document.querySelector('.tile-grid a.tile.'+k);if(!a)return 0;const t=(a.innerText||'');return /\d{1,2}:\d{2}\s*[AP]M/i.test(t)&&!/Nothing next/i.test(t)?1:0}).reduce((x,y)=>x+y,0))()"""
SEEK = r"""(t)=>new Promise(res=>{const v=document.getElementById('wd1-bg');if(!v||!v.src){res(false);return}
 v.pause();const done=()=>{v.removeEventListener('seeked',done);requestAnimationFrame(()=>requestAnimationFrame(()=>res(true)))};
 v.addEventListener('seeked',done);v.currentTime=t;setTimeout(()=>res(false),8000)})"""
FREEZE = "(()=>{const s=document.createElement('style');s.textContent='*,*::before,*::after{animation-play-state:paused!important;transition:none!important}';document.head.appendChild(s)})()"
REDS = {
  "STRIPBARE": "html.wd1.wd1.wd1.wd1.wd1.wd1.wd1:not(#q):not(#q):not(#q) body .wardos-stage .grid-wrap nav.tile-grid a.tile *{background:transparent!important;box-shadow:none!important;font-weight:400!important}"
               "html.wd1.wd1.wd1.wd1.wd1.wd1.wd1:not(#q):not(#q):not(#q) body .wardos-stage .grid-wrap nav.tile-grid a.tile{background-color:rgba(9,13,21,0)!important;box-shadow:none!important}",
  "DIMCHIP": "html.wd1.wd1.wd1.wd1.wd1.wd1.wd1:not(#q):not(#q):not(#q) body #house-wx *, html.wd1.wd1.wd1.wd1.wd1.wd1.wd1:not(#q):not(#q):not(#q) body #index-sensi-chip *{opacity:.7!important}"
             "html.wd1.wd1.wd1.wd1.wd1.wd1.wd1:not(#q):not(#q):not(#q) body #house-wx, html.wd1.wd1.wd1.wd1.wd1.wd1.wd1:not(#q):not(#q):not(#q) body #index-sensi-chip{background:rgba(9,13,21,.30)!important;box-shadow:none!important}",
}

def lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def lum(rgb): return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2])
def parse(c):
    import re
    m = re.match(r"rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)", c)
    if not m: return None
    return [float(m.group(1)), float(m.group(2)), float(m.group(3)), float(m.group(4)) if m.group(4) is not None else 1.0]
def score(item, bg):
    col = parse(item["color"])
    if not col: return None
    a = col[3] * item["op"]
    x, y, w, h = item["r"]; crop = bg.crop((x, y, x + w, y + h))
    px = list(crop.getdata())
    if len(px) > 4000: px = px[:: max(1, len(px) // 4000)]
    rs = []
    for p in px:
        t = [col[i] * a + p[i] * (1 - a) for i in range(3)]
        L1, L2 = lum(t), lum(p); hi, lo = max(L1, L2), min(L1, L2)
        rs.append((hi + 0.05) / (lo + 0.05))
    rs.sort(); return round(rs[max(0, int(len(rs) * 0.05) - 1)], 2)
def need(it): return 3.0 if it["fs"] >= 24 or (it["fs"] >= 18.66 and it["fw"] >= 700) else 4.5

def run_fixture(b, now, red=None):
    c = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1); c.add_init_script(PAIRED)
    pg = c.new_page(); pg.goto("%s/sheet-index.html?now=%s&freeze=1&pfBase=%s" % (BASE, now, BASE), wait_until="load", timeout=90000)
    pg.wait_for_timeout(8000)
    if red: pg.add_style_tag(content=REDS[red]); pg.wait_for_timeout(300)
    pg.evaluate(FREEZE); rows = pg.evaluate(STRIPROWS)
    vid = pg.evaluate("(()=>{const v=document.getElementById('wd1-bg');return v?{src:!!v.src,dur:v.duration||25}:null})()")
    dur = (vid or {}).get("dur") or 25
    frames, fails, worst = [], [], {}
    for k in range(NF):
        t = round(k * dur / NF, 2); seeked = pg.evaluate(SEEK, t)
        items = pg.evaluate(TEXTS); pg.evaluate(HIDE); pg.wait_for_timeout(120)
        bg = Image.open(io.BytesIO(pg.screenshot())).convert("RGB"); pg.evaluate(SHOW); pg.wait_for_timeout(60)
        for it in items:
            s = score(it, bg)
            if s is None: continue
            key = (it["tile"] or it["cls"].split(" ")[0]) + "|" + it["t"]
            if key not in worst or s < worst[key]["cr"]: worst[key] = {**it, "cr": s, "need": need(it), "atT": t}
            if s < need(it): fails.append({**it, "cr": s, "need": need(it), "atT": t})
        frames.append({"t": t, "seeked": seeked, "n": len(items)})
    c.close()
    return {"rows": rows, "video": vid, "frames": frames, "fails": fails, "worst": sorted(worst.values(), key=lambda x: x["cr"] / x["need"])[:12]}

def main():
    res, ok = {}, True
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("WARDOS_CHROME", "/usr/bin/google-chrome"))
        for lab, now in FIXTURES.items():
            r = run_fixture(b, now); res[lab] = r
            good = r["rows"] >= 2 and not r["fails"] and len(r["frames"]) == NF and all(f["seeked"] for f in r["frames"])
            r["ok"] = good; ok &= good
        for red in REDS:
            r = run_fixture(b, FIXTURES["real"], red)
            hit = [f for f in r["fails"] if (red == "STRIPBARE" and f["tile"]) or (red == "DIMCHIP" and not f["tile"])]
            res["red_" + red] = {"went_red": bool(hit), "caught": sorted({(f["tile"] or f["cls"].split(" ")[0]) + "|" + f["t"] for f in hit})[:6]}
            ok &= bool(hit)
        b.close()
    if JOUT: json.dump(res, open(JOUT, "w"), indent=1)
    for lab in FIXTURES:
        r = res[lab]; print(lab, "rows", r["rows"], "frames", len(r["frames"]), "fails", len(r["fails"]), "ok", r["ok"])
        for w in r["worst"][:6]: print("  worst", w["tile"] or w["cls"].split(" ")[0], repr(w["t"]), w["fs"], w["fw"], w["op"], "cr", w["cr"], "need", w["need"], "t", w["atT"])
        for f in r["fails"][:8]: print("  FAIL", f["tile"] or f["cls"].split(" ")[0], repr(f["t"]), f["fs"], f["fw"], f["op"], f["r"], "cr", f["cr"], "need", f["need"], "t", f["atT"])
    for red in REDS: print("red", red, res["red_" + red])
    print("WALLDECK1 AA", "PASS" if ok else "FAIL"); sys.exit(0 if ok else 1)
if __name__ == "__main__":
    main()
