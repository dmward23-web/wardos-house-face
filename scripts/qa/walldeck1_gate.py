#!/usr/bin/env python3
"""WALLDECK1 gate (box and cloud). Real Chrome, 1920x1080 at DPR 1, plus a 390x844 phone.
Checks, each with a red control that must fail:
  G1 clear window: no visible card intersects the middle window (x 504-1416, y 152-912).
     Red: the same check on a base tree (pass --base DIR) must find intruders.
  G2 safe area and grid: every card sits inside the 48 px safe area (x 48-1872, y 48-1032).
  G3 touch: every launch tile and person strip is at least 64x64.
  G4 type: every visible text node on the deck cards renders at 24 px or more.
  G5 motion: the scene video plays muted and looping and currentTime advances over 3 s on wall and phone,
     and two frames 3 s apart differ in the middle window. Red: with prefers-reduced-motion the video has no
     src and the motion check must fail (and the poster still shows).
  G6 phone: the scene video sits exactly under the scaled wall band.
Usage: walldeck1_gate.py URL [--base BASEURL]. Exit 0 only if every check passes and every red goes red."""
import sys, asyncio, json
from playwright.async_api import async_playwright

WIN = (504, 152, 1416, 912)
CARDS = (".hdr-brand, #house-wx, #index-sensi-chip, .hdr-date-time, .panel > .hub-upper, #hub-spotify-tile, "
         "nav.hub-launch > a, .tile-grid a.tile.ainsley, .tile-grid a.tile.hayes, .tile-grid a.tile.harris, .tile-grid a.tile.dan, "
         "figure.hub-window, #wardos-pair-banner")
GEOM = """(arg)=>{const [sel,win]=arg; const vis=e=>{for(let n=e;n&&n.nodeType===1;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||+s.opacity===0)return false}const r=e.getBoundingClientRect();return r.width>1&&r.height>1};
 const out=[]; document.querySelectorAll(sel).forEach(e=>{ if(!vis(e)) return; const r=e.getBoundingClientRect();
  const hit=!(r.right<=win[0]||r.left>=win[2]||r.bottom<=win[1]||r.top>=win[3]);
  out.push({k:(e.id?'#'+e.id:'')+'.'+String(e.className).split(' ')[0]+(e.className&&String(e.className).split(' ')[1]?'.'+String(e.className).split(' ')[1]:''),r:[r.left,r.top,r.right,r.bottom].map(Math.round),hit,tag:e.tagName}); }); return out; }"""
TYPE = """(sel)=>{const bad=[]; const vis=e=>{for(let n=e;n&&n.nodeType===1;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||+s.opacity===0)return false}return true};
 document.querySelectorAll(sel).forEach(c=>{ if(!vis(c)) return; const w=document.createTreeWalker(c,NodeFilter.SHOW_TEXT); let t; while((t=w.nextNode())){ if(!t.textContent.trim()) continue; const p=t.parentElement; if(!vis(p)) continue; const r=p.getBoundingClientRect(); if(r.width<1||r.height<1) continue; const fs=parseFloat(getComputedStyle(p).fontSize); if(fs<24) bad.push([String(p.className).split(' ')[0]||p.tagName, fs]); } }); return bad; }"""
VID = "(()=>{const v=document.getElementById('wd1-bg');if(!v)return null;const r=v.getBoundingClientRect();return {src:(v.currentSrc||'').split('/').pop(),paused:v.paused,t:v.currentTime,muted:v.muted,loop:v.loop,poster:!!v.poster,r:[r.left,r.top,r.width,r.height].map(Math.round)}})()"
STAGE = "(()=>{const r=document.querySelector('.wardos-stage').getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(Math.round)})()"

async def frame_diff(pg, clip):
    from PIL import Image, ImageChops
    import io
    a = Image.open(io.BytesIO(await pg.screenshot(clip=clip))).convert("L")
    await pg.wait_for_timeout(3000)
    b = Image.open(io.BytesIO(await pg.screenshot(clip=clip))).convert("L")
    h = ImageChops.difference(a, b).histogram()
    return sum(h[13:]) / max(1, sum(h))

async def open_page(b, url, vp, dpr, mob=False, reduce=False):
    ctx = await b.new_context(viewport=vp, device_scale_factor=dpr, is_mobile=mob, has_touch=mob, reduced_motion="reduce" if reduce else "no-preference")
    pg = await ctx.new_page()
    await pg.goto(url, wait_until="load"); await pg.wait_for_timeout(4000)
    return ctx, pg

async def main():
    url = sys.argv[1]; base = sys.argv[sys.argv.index("--base") + 1] if "--base" in sys.argv else None
    res = {}; ok = True
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
        ctx, pg = await open_page(b, url, {"width": 1920, "height": 1080}, 1)
        g = await pg.evaluate(GEOM, [CARDS, list(WIN)])
        intr = [x for x in g if x["hit"]]
        res["G1_clear_window"] = {"cards": len(g), "intruders": intr}; ok &= (not intr and len(g) >= 16)
        outside = [x for x in g if x["r"][0] < 48 or x["r"][1] < 48 or x["r"][2] > 1872 or x["r"][3] > 1032]
        res["G2_safe_area"] = {"outside": outside}; ok &= not outside
        small = [x for x in g if (x["tag"] == "A") and ((x["r"][2] - x["r"][0]) < 64 or (x["r"][3] - x["r"][1]) < 64)]
        res["G3_touch"] = {"small": small}; ok &= not small
        t = await pg.evaluate(TYPE, CARDS)
        res["G4_type_24"] = {"under24": t}; ok &= not t
        # red controls for G2-G4 on the same page: one bad card each, every check must catch it
        await pg.add_style_tag(content="html.wd1.wd1.wd1.wd1.wd1.wd1.wd1 body .wardos-stage nav.hub-launch > a:nth-child(2){font-size:18px!important;height:40px!important}"
                               "html.wd1.wd1.wd1.wd1.wd1.wd1.wd1 body .wardos-stage nav.hub-launch > a:nth-child(2) *{font-size:18px!important}")
        await pg.evaluate("(()=>{const e=document.querySelector('#hub-spotify-tile');e.dataset.wdOld=e.getAttribute('style')||'';e.style.setProperty('left','20px','important');const a=document.querySelector('nav.hub-launch > a:nth-child(3)');a.style.setProperty('height','40px','important');a.style.setProperty('min-height','0','important');a.style.setProperty('max-height','40px','important');a.style.setProperty('padding','0','important');a.style.setProperty('align-self','start','important')})()")
        await pg.wait_for_timeout(300)
        gm = await pg.evaluate(GEOM, [CARDS, list(WIN)]); tm = await pg.evaluate(TYPE, CARDS)
        r2 = any(x["r"][0] < 48 for x in gm); r3 = any(x["tag"] == "A" and (x["r"][3] - x["r"][1]) < 64 for x in gm); r4 = len(tm) > 0
        res["G2_G4_reds"] = {"safe_area_red": r2, "touch_red": r3, "type_red": r4}; ok &= r2 and r3 and r4
        await ctx.close()
        ctx, pg = await open_page(b, url, {"width": 1920, "height": 1080}, 1)
        v1 = await pg.evaluate(VID); d = await frame_diff(pg, {"x": WIN[0], "y": WIN[1], "width": WIN[2] - WIN[0], "height": WIN[3] - WIN[1]}); v2 = await pg.evaluate(VID)
        mv = bool(v1 and v2 and not v2["paused"] and v1["muted"] and v1["loop"] and v2["t"] - v1["t"] > 2 and d > 0.02)
        res["G5_motion_wall"] = {"v1": v1, "v2t": v2 and round(v2["t"], 2), "diff": round(d, 4), "moves": mv}; ok &= mv
        await ctx.close()
        ctx, pg = await open_page(b, url, {"width": 1920, "height": 1080}, 1, reduce=True)
        v1 = await pg.evaluate(VID); await pg.wait_for_timeout(3000); v2 = await pg.evaluate(VID)
        red = not bool(v1 and v1["src"] and v2["t"] - v1["t"] > 2)
        res["G5_red_reduced_motion"] = {"v": v1, "motion_check_failed": red, "poster": bool(v1 and v1["poster"])}; ok &= red and bool(v1 and v1["poster"])
        await ctx.close()
        ctx, pg = await open_page(b, url, {"width": 390, "height": 844}, 3, mob=True)
        v1 = await pg.evaluate(VID); st = await pg.evaluate(STAGE); await pg.wait_for_timeout(3000); v2 = await pg.evaluate(VID)
        under = bool(v1 and all(abs(a - c) <= 1 for a, c in zip(v1["r"], st)))
        mvp = bool(v1 and v2 and not v2["paused"] and v2["t"] - v1["t"] > 2 and v1["src"].endswith("-phone.mp4"))
        res["G5_motion_phone"] = {"src": v1 and v1["src"], "moves": mvp}; res["G6_phone_band"] = {"video": v1 and v1["r"], "stage": st, "match": under}
        ok &= mvp and under
        await ctx.close()
        if base:
            ctx, pg = await open_page(b, base, {"width": 1920, "height": 1080}, 1)
            g = await pg.evaluate(GEOM, [CARDS, list(WIN)])
            bi = [x["k"] for x in g if x["hit"]]
            res["G1_red_base"] = {"intruders": len(bi), "went_red": len(bi) > 0}; ok &= len(bi) > 0
            await ctx.close()
        await b.close()
    print(json.dumps(res, indent=1)); print("WALLDECK1 GATE", "PASS" if ok else "FAIL"); sys.exit(0 if ok else 1)
asyncio.run(main())
