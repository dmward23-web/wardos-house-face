#!/usr/bin/env python3
"""VIDFAST1 gate (WALLDECK1 fast lane: motion only, no layout). Real Chrome, 1920x1080 at DPR 1, plus a 390x844 phone.
Checks, each with a red control that must fail:
  V1 nothing moved, nothing hidden (Atlas stop condition): every visible element under body on the base tree is present on
     head with the same box (rounded px; sibling indexes skip #wd1-bg), live and on the fixed offline fixture; head adds only #wd1-bg.
     Red HIDE1: head with one stage card hidden must be caught. Red MOVE1: head with one person tile shifted 30 px (CSS translate) must be caught.
  V2 motion: #wd1-bg plays the pinned wall loop, muted, looping, inline, no controls, no poster; currentTime advances and two
     frames 3 s apart differ in the middle of the scene. Red: with prefers-reduced-motion there is no video and frames hold.
  V3 stacking: the loop is above the still (#acer-cover, when it exists) and under the board: with the video made hit-testable for
     the probe (it is pointer-events:none, which elementFromPoint skips), the element at the centre of every launch tile and
     person tile is not the video. Red ONTOP: the video forced to the top z-index must be caught.
  V4 season: with the page clock at Nov 30 there is no video. Red ALWAYSDEC: wardos-video.js with its December test forced
     true must mount a video (so V4 would fail).
  V5 phone: the video box equals the scaled wall band.
  V6 decode error: a 404 on the loop stops the motion (the video goes, or keeps only its graded poster with the src dropped and the
     network idle) and the board is unchanged (V1 inventory equal to base). Red NOERR: with the error handlers stripped from both
     scene scripts the src stays and V6 must fail.
  r2c retarget (merged WALLDECK1 r2b + VIDFAST1, one scene owner): wardos-deck.js loads first and owns #wd1-bg; wardos-video.js
     is a guarded fallback that bails when the scene exists. So V2 accepts the deck's graded poster (the WALLDECK1 still) and the
     wd1-scene class, and adds one-scene-only; reduced motion may keep the deck's src-less poster element as long as nothing
     plays and frames hold; V4's ALWAYSDEC forces the December test in BOTH scripts; V1/V6 run against the r2b tree as base.
  r2d (Alfred WALLDECK1 r2c F1, Atlas 3:05 "no carry", test-only):
  V7 paired wall: the AA lane's PAIRED init (feed token) and the real-dec4 feed (served by route from scripts/qa/fixtures/real-dec4,
     pfBase = the head origin) at Fri 07:50; at least 2 strips show a real timed row, one scene video plays, and with the video made
     hit-testable, 5 points on each of the 4 person strips and the 8 dock tiles never resolve to #wd1-bg. Red ONTOP_PAIRED: the video
     forced to the top z-index must be caught on the paired wall.
  V8 deck absent: wardos-deck.js aborted by route, so the wardos-video.js fallback owns the scene: exactly one video, the pinned loop,
     playing, no wd1 deck class, never over a strip or dock tile; the season holds (no video) with the house clock at Nov 30 23:59 CT
     and at Jan 1 00:00:30 CT. Reds: NOFALLBACK (deck and video both aborted: no video, so V8 must fail) and ALWAYSDEC_FALLBACK
     (the fallback's December test forced true at Nov 30 must mount a video).
Usage: vidfast1_gate.py HEADURL --base BASEURL. Exit 0 only if every check passes and every red goes red."""
import sys, asyncio, json, os
from urllib.parse import urlsplit
from playwright.async_api import async_playwright
import fixture_clock  # IL-037 · cache stamps on the real clock

SRC = "xmas-hero-loop-1920x1080-25s-wall-snowin1.mp4"  # SNOWIN1 clean room plate
POSTER = "xmas-hero-fallback-1920x1080-graded-snowin1.png"  # SNOWIN1 clean room plate
FIXTURE = "pfOffline=1&spook=0&now=2026-12-04T07:30"
INV = r"""(()=>{/* freeze CSS animations (calm orb drifts by design) so V1 compares layout, not animation phase; the video is not a CSS animation */document.getAnimations().forEach(a=>{try{a.pause();a.currentTime=0}catch(_){}});const vis=e=>{for(let n=e;n&&n.nodeType===1;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||+s.opacity===0)return false}return true};
 const out={};let i=0;document.querySelectorAll('body *').forEach(e=>{if(e.id==='wd1-bg'||e.closest('script,style,noscript'))return;if(!vis(e))return;const r=e.getBoundingClientRect();if(r.width<1||r.height<1)return;
  const path=[];for(let n=e;n&&n!==document.body;n=n.parentElement){const p=n.parentElement;const idx=p?[...p.children].filter(x=>x.id!=='wd1-bg').indexOf(n):0;path.unshift(n.tagName+(n.id?'#'+n.id:'')+':'+idx)}
  out[path.join('>')]=[r.left,r.top,r.width,r.height].map(Math.round).join(',')});return out})()"""
VID = r"""(()=>{const v=document.getElementById('wd1-bg');if(!v)return null;const r=v.getBoundingClientRect();const c=document.getElementById('acer-cover');
 return {src:(v.currentSrc||v.src||'').split('/').pop(),paused:v.paused,t:v.currentTime,muted:v.muted,loop:v.loop,inline:v.playsInline,controls:v.controls,poster:v.getAttribute('poster'),attrSrc:v.getAttribute('src'),net:v.networkState,nVid:document.querySelectorAll('#wd1-bg, video[src*="xmas-hero-loop"]').length,
  box:[r.left,r.top,r.width,r.height].map(Math.round),afterCover:c?!!(c.compareDocumentPosition(v)&Node.DOCUMENT_POSITION_FOLLOWING):null,cover:!!c,
  htmlClass:document.documentElement.className.split(/\s+/).filter(k=>/wd1/.test(k))}})()"""
HITS = r"""(()=>{const bad=[];const v=document.getElementById('wd1-bg');const pe=v?v.style.getPropertyValue('pointer-events'):'';if(v)v.style.setProperty('pointer-events','auto');document.querySelectorAll('nav.hub-launch > a, .tile-grid a.tile').forEach(e=>{const r=e.getBoundingClientRect();if(r.width<8||r.height<8)return;
 const h=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(h&&h.id==='wd1-bg')bad.push(e.textContent.trim().slice(0,12))});if(v)v.style.setProperty('pointer-events',pe||'none');return {probe:!!v,n:document.querySelectorAll('nav.hub-launch > a, .tile-grid a.tile').length,bad}})()"""
FXDIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "real-dec4")
PAIRED = "try{localStorage.removeItem('wardos-leaveby-layout');localStorage.setItem('wardos-private-feed-token','aa-fixture-key')}catch(e){}"
PAIRED_NOW = "2026-12-04T07:50:00-06:00"
STRIPROWS = r"""(()=>['ainsley','hayes','harris','dan'].map(k=>{const a=document.querySelector('.tile-grid a.tile.'+k);if(!a)return 0;const t=(a.innerText||'');return /\d{1,2}:\d{2}\s*[AP]M/i.test(t)&&!/Nothing next/i.test(t)?1:0}).reduce((x,y)=>x+y,0))()"""
PHITS = r"""(()=>{const v=document.getElementById('wd1-bg');const strips=[...document.querySelectorAll('.tile-grid a.tile.ainsley, .tile-grid a.tile.hayes, .tile-grid a.tile.harris, .tile-grid a.tile.dan')];
 const dock=[...document.querySelectorAll('nav.hub-launch > a')];if(!v)return {probe:false,strips:strips.length,dock:dock.length,bad:[],foreign:[]};
 const pe=v.style.getPropertyValue('pointer-events');v.style.setProperty('pointer-events','auto');const bad=[],foreign=[];
 const lab=(e,i)=>(e.matches('nav.hub-launch > a')?'dock':'strip')+i+':'+String(e.className).split(' ').slice(0,3).join('.');
 [...strips,...dock].forEach((e,i)=>{const r=e.getBoundingClientRect();if(r.width<8||r.height<8){bad.push(lab(e,i)+':tiny');return}
  for(const [fx,fy] of [[.5,.5],[.12,.5],[.88,.5],[.5,.22],[.5,.78]]){const h=document.elementFromPoint(r.left+r.width*fx,r.top+r.height*fy);
   if(!h||h.id==='wd1-bg')bad.push(lab(e,i)+'@'+fx+','+fy);else if(!e.contains(h))foreign.push(lab(e,i)+'@'+fx+','+fy+'>'+h.tagName+(h.id?'#'+h.id:''))}});
 v.style.setProperty('pointer-events',pe||'none');return {probe:true,strips:strips.length,dock:dock.length,bad,foreign:foreign.slice(0,6)}})()"""
STAGE = "(()=>{const r=document.querySelector('.wardos-stage').getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(Math.round)})()"

async def frame_diff(pg, clip):
    from PIL import Image, ImageChops
    import io
    a = Image.open(io.BytesIO(await pg.screenshot(clip=clip))).convert("L")
    await pg.wait_for_timeout(3000)
    b = Image.open(io.BytesIO(await pg.screenshot(clip=clip))).convert("L")
    h = ImageChops.difference(a, b).histogram()
    return sum(h[13:]) / max(1, sum(h))

async def open_page(b, url, vp=None, mob=False, reduce=False, clock=None, route=None):
    ctx = await b.new_context(viewport=vp or {"width": 1920, "height": 1080}, device_scale_factor=1, is_mobile=mob, has_touch=mob,
                              reduced_motion="reduce" if reduce else "no-preference")
    pg = await ctx.new_page()
    if clock: await pg.clock.install(time=clock)
    if route: await pg.route(route[0], route[1])
    await pg.goto(url, wait_until="load"); await pg.wait_for_timeout(4000)
    return ctx, pg

def feed_handler():
    def rd(f): return open(os.path.join(FXDIR, f), "rb").read()
    week, cal = fixture_clock.restamp_bytes(rd("feed-kids-week.json")), fixture_clock.restamp_bytes(rd("feed-cal-live.json"))  # IL-037
    async def h(route):
        u = route.request.url.split("?", 1)[0]
        if "/api/private/nest" in u: return await route.fulfill(status=404, body="")
        if u.endswith("/kids-week.json"): return await route.fulfill(status=200, content_type="application/json", body=week)
        if u.endswith("/cal-live.json") or u.endswith("/cal-months.json"): return await route.fulfill(status=200, content_type="application/json", body=cal)
        if u.endswith("/private-names.json"): return await route.fulfill(status=200, content_type="application/json", body=b"{}")
        return await route.continue_()
    return h

async def open_paired(b, url, now=PAIRED_NOW, block=(), mutate=None):
    """r2d: the wall as it runs in production (paired), with the house clock and the page clock on the same instant."""
    ctx = await b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, reduced_motion="no-preference")
    await ctx.add_init_script(PAIRED); pg = await ctx.new_page(); await pg.clock.install(time=now)
    fh = feed_handler()
    async def h(route):
        u = route.request.url.split("?", 1)[0]
        if any(u.endswith(x) for x in block): return await route.abort()
        if mutate and u.endswith(mutate[0]):
            r = await route.fetch(); return await route.fulfill(response=r, body=(await r.text()).replace(mutate[1], mutate[2]))
        return await fh(route)
    await pg.route("**/*", h)
    o = urlsplit(url); origin = "%s://%s" % (o.scheme, o.netloc)
    await pg.goto(url + ("&" if "?" in url else "?") + "now=%s&freeze=1&pfBase=%s" % (now, origin), wait_until="load"); await pg.wait_for_timeout(8000)
    return ctx, pg

def cmp(base, head):
    missing = [k for k in base if k not in head]
    moved = [k for k in base if k in head and head[k] != base[k]]
    added = [k for k in head if k not in base]
    return {"base": len(base), "head": len(head), "missing": missing[:8], "n_missing": len(missing), "moved": moved[:8], "n_moved": len(moved), "added": added[:8], "n_added": len(added)}

async def main():
    url = sys.argv[1]; base = sys.argv[sys.argv.index("--base") + 1] if "--base" in sys.argv else None
    if not base: print("FAIL: --base is required (V1 compares against it)"); sys.exit(2)
    res = {}; ok = True
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
        # V1 inventory, live + fixture. The live clock varies; freeze both sides on the same instant.
        CLK = "2026-12-05T15:00:00-06:00"
        for lab, q in (("live", ""), ("fixture", FIXTURE)):
            su = lambda u: u + (("&" if "?" in u else "?") + q if q else "")
            cb, pb = await open_page(b, su(base), clock=CLK); ib = await pb.evaluate(INV); await cb.close()
            ch, ph = await open_page(b, su(url), clock=CLK); ih = await ph.evaluate(INV)
            c = cmp(ib, ih); g = c["n_missing"] == 0 and c["n_moved"] == 0 and c["n_added"] == 0 and c["base"] > 50
            res["V1_" + lab] = {**c, "ok": g}; ok &= g
            if lab == "live":
                await ph.evaluate("(()=>{const e=document.querySelector('nav.hub-launch > a:nth-child(2)')||document.querySelector('.tile-grid a.tile');e.style.setProperty('display','none','important')})()")
                await ph.wait_for_timeout(200); r1 = cmp(ib, await ph.evaluate(INV)); rh = r1["n_missing"] > 0
                await ph.evaluate("(()=>{const e=document.querySelector('nav.hub-launch > a:nth-child(2)')||document.querySelector('.tile-grid a.tile');e.style.removeProperty('display');const f=document.querySelector('.tile-grid a.tile');f.style.setProperty('translate','30px 0','important')})()")
                await ph.wait_for_timeout(200); r2 = cmp(ib, await ph.evaluate(INV)); rm = r2["n_moved"] > 0
                res["V1_red_HIDE1"] = {"went_red": rh, "missing": r1["missing"][:3]}; res["V1_red_MOVE1"] = {"went_red": rm, "moved": r2["moved"][:3]}; ok &= rh and rm
            await ch.close()
        # V2 motion + V3 stacking
        ctx, pg = await open_page(b, url)
        v = await pg.evaluate(VID); t0 = v and v["t"]
        fd = await frame_diff(pg, {"x": 760, "y": 300, "width": 400, "height": 400})
        v2 = await pg.evaluate(VID)
        g2 = bool(v and v["src"] == SRC and v["muted"] and v["loop"] and v["inline"] and not v["controls"] and (not v["poster"] or v["poster"].endswith(POSTER)) and v["nVid"] == 1 and not v2["paused"] and v2["t"] > t0 + 1 and fd > 0.02 and set(v["htmlClass"]) <= {"wd1", "wd1-scene", "wd1-nextup-empty"})
        res["V2_motion"] = {"vid": v, "t_after": v2 and v2["t"], "frame_diff": round(fd, 4), "ok": g2}; ok &= g2
        hs = await pg.evaluate(HITS); g3 = hs["probe"] and hs["n"] >= 8 and not hs["bad"] and (v["afterCover"] in (True, None))
        res["V3_stacking"] = {**hs, "afterCover": v["afterCover"], "cover": v["cover"], "ok": g3}; ok &= g3
        await pg.evaluate("document.getElementById('wd1-bg').style.setProperty('z-index','2147483647')"); await pg.wait_for_timeout(200)
        hs2 = await pg.evaluate(HITS); r3 = bool(hs2["bad"]); res["V3_red_ONTOP"] = {"went_red": r3, "bad": hs2["bad"][:3]}; ok &= r3
        await ctx.close()
        ctx, pg = await open_page(b, url, reduce=True)
        vr = await pg.evaluate(VID); fdr = await frame_diff(pg, {"x": 760, "y": 300, "width": 400, "height": 400})
        rr = (vr is None or (not vr["src"] and not vr["attrSrc"] and vr["paused"])) and fdr < 0.02; res["V2_red_reduced_motion"] = {"video": vr, "frame_diff": round(fdr, 4), "went_red": rr}; ok &= rr
        await ctx.close()
        # V4 season
        ctx, pg = await open_page(b, url, clock="2026-11-30T12:00:00-06:00"); vn = await pg.evaluate(VID); await ctx.close()
        g4 = vn is None; res["V4_nov30_no_video"] = {"video": vn, "ok": g4}; ok &= g4
        async def mut(route):
            r = await route.fetch(); body = (await r.text()).replace("return ctMonth(now) === 12;", "return true;")
            await route.fulfill(response=r, body=body)
        ctx, pg = await open_page(b, url, clock="2026-11-30T12:00:00-06:00", route=("**/wardos-{video,deck}.js*", mut)); vm = await pg.evaluate(VID); await ctx.close()
        r4 = vm is not None; res["V4_red_ALWAYSDEC"] = {"went_red": r4}; ok &= r4
        # V5 phone
        ctx, pg = await open_page(b, url, vp={"width": 390, "height": 844}, mob=True)
        vp_ = await pg.evaluate(VID); stg = await pg.evaluate(STAGE)
        g5 = bool(vp_ and all(abs(a - c) <= 1 for a, c in zip(vp_["box"], stg))); res["V5_phone_band"] = {"video": vp_ and vp_["box"], "stage": stg, "ok": g5}; ok &= g5
        await ctx.close()
        # V6 decode error: the loop 404s, the video goes, the board equals base
        async def nf(route): await route.fulfill(status=404, body="")
        CLK = "2026-12-05T15:00:00-06:00"
        cb, pb = await open_page(b, base, clock=CLK); ib = await pb.evaluate(INV); await cb.close()
        ctx, pg = await open_page(b, url, clock=CLK, route=("**/" + SRC + "*", nf)); ve = await pg.evaluate(VID); c6 = cmp(ib, await pg.evaluate(INV)); await ctx.close()
        stopped = lambda x: x is None or (not x["attrSrc"] and x["net"] == 0 and (x["poster"] or "").endswith(POSTER))
        g6 = stopped(ve) and c6["n_missing"] == 0 and c6["n_moved"] == 0; res["V6_decode_error"] = {"video": ve, **c6, "ok": g6}; ok &= g6
        async def noerr(route):
            r = await route.fetch(); body = (await r.text()).replace('v.addEventListener("error"', 'void 0 && v.addEventListener("error"')
            await route.fulfill(response=r, body=body)
        async def both(route):
            if SRC in route.request.url: await nf(route)
            else: await noerr(route)
        ctx, pg = await open_page(b, url, clock=CLK, route=("**/*", lambda route: both(route) if (SRC in route.request.url or "/wardos-deck.js" in route.request.url or "/wardos-video.js" in route.request.url) else route.continue_()))
        vx = await pg.evaluate(VID); await ctx.close()
        r6 = not stopped(vx); res["V6_red_NOERR"] = {"video": vx, "went_red": r6}; ok &= r6
        # V7 paired wall (r2d, Alfred r2c F1): strips and dock over the playing video, paired, real-dec4 feed
        ctx, pg = await open_paired(b, url)
        rows7 = await pg.evaluate(STRIPROWS); v7 = await pg.evaluate(VID); h7 = await pg.evaluate(PHITS)
        g7 = bool(rows7 >= 2 and v7 and v7["src"] == SRC and v7["nVid"] == 1 and not v7["paused"] and h7["probe"] and h7["strips"] == 4 and h7["dock"] == 8 and not h7["bad"])
        res["V7_paired_hits"] = {"rows": rows7, "src": v7 and v7["src"], "nVid": v7 and v7["nVid"], **h7, "ok": g7}; ok &= g7
        await pg.evaluate("document.getElementById('wd1-bg') && document.getElementById('wd1-bg').style.setProperty('z-index','2147483647')"); await pg.wait_for_timeout(200)
        h7r = await pg.evaluate(PHITS); r7 = bool(h7r["bad"]); res["V7_red_ONTOP_PAIRED"] = {"went_red": r7, "bad": h7r["bad"][:3]}; ok &= r7
        await ctx.close()
        # V8 deck absent (r2d, Alfred r2c F1): the wardos-video.js fallback alone
        DECK = ("/wardos-deck.js",)
        ctx, pg = await open_paired(b, url, now="2026-12-05T15:30:00-06:00", block=DECK)
        v8 = await pg.evaluate(VID); h8 = await pg.evaluate(PHITS); await pg.wait_for_timeout(1500); v8b = await pg.evaluate(VID); await ctx.close()
        g8 = bool(v8 and v8["src"] == SRC and v8["nVid"] == 1 and v8["muted"] and v8["loop"] and not v8["controls"] and v8b and not v8b["paused"] and v8b["t"] > v8["t"]
                  and "wd1" not in v8["htmlClass"] and h8["probe"] and not h8["bad"])
        res["V8_deck_absent_fallback"] = {"vid": v8, "t_after": v8b and v8b["t"], "hits_bad": h8["bad"][:3], "strips": h8["strips"], "dock": h8["dock"], "ok": g8}; ok &= g8
        for lab, when in (("nov30", "2026-11-30T23:59:00-06:00"), ("jan1", "2027-01-01T00:00:30-06:00")):
            ctx, pg = await open_paired(b, url, now=when, block=DECK); vs = await pg.evaluate(VID); await ctx.close()
            gs = vs is None; res["V8_season_" + lab] = {"video": vs, "ok": gs}; ok &= gs
        ctx, pg = await open_paired(b, url, now="2026-12-05T15:30:00-06:00", block=DECK + ("/wardos-video.js",)); vr = await pg.evaluate(VID); await ctx.close()
        r8a = vr is None; res["V8_red_NOFALLBACK"] = {"went_red": r8a}; ok &= r8a
        ctx, pg = await open_paired(b, url, now="2026-11-30T23:59:00-06:00", block=DECK, mutate=("/wardos-video.js", "return ctMonth(now) === 12;", "return true;")); vm8 = await pg.evaluate(VID); await ctx.close()
        r8b = vm8 is not None; res["V8_red_ALWAYSDEC_FALLBACK"] = {"went_red": r8b}; ok &= r8b
        await b.close()
    print(json.dumps(res, indent=1)); print("VIDFAST1 GATE " + ("PASS" if ok else "FAIL")); sys.exit(0 if ok else 1)

asyncio.run(main())
