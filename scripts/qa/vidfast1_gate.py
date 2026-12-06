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
Usage: vidfast1_gate.py HEADURL --base BASEURL. Exit 0 only if every check passes and every red goes red."""
import sys, asyncio, json
from playwright.async_api import async_playwright

SRC = "xmas-hero-loop-1920x1080-25s-wall.mp4"
POSTER = "xmas-hero-fallback-1920x1080-graded.png"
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
        await b.close()
    print(json.dumps(res, indent=1)); print("VIDFAST1 GATE " + ("PASS" if ok else "FAIL")); sys.exit(0 if ok else 1)

asyncio.run(main())
