#!/usr/bin/env python3
"""WALLDECK1 gate (box and cloud). Real Chrome, 1920x1080 at DPR 1, plus a 390x844 phone.
Checks, each with a red control that must fail:
  G1 clear window: no visible card intersects the middle window (x 510-1410, y 152-856; r2 dock starts at y880).
     Red: the same check on a base tree (pass --base DIR) must find intruders.
  G2 safe area and grid: every card sits inside the 48 px safe area (x 48-1872, y 48-1032).
  G3 touch: every launch tile and person strip is at least 64x64. G3 dock (r2, Alfred): exactly 8 nav.hub-launch > a, each
     at least 64x64 and the hit target at its own centre. Red DOCK40: a stylesheet pins every dock tile to 40 px; G3 dock must fail.
  G4 type: every visible text node on the stage (and the pair banner) renders at 24 px or more, unpaired and paired-offline
     (r2, Alfred: r1 missed "Music offline" and the banner at 20 px). Red: 20 px on the music title and the banner must both be caught.
  G5 motion: the scene video plays muted and looping and currentTime advances over 3 s on wall and phone,
     and two frames 3 s apart differ in the middle window. Red: with prefers-reduced-motion the video has no
     src and the motion check must fail (and the poster still shows).
  G6 phone: the scene video sits exactly under the scaled wall band.
  G7 no hidden words: on the live page and on the fixed offline fixture (?pfOffline=1&spook=0&now=2026-12-04T07:30), every
     visible word on the stage sits inside the 1920x1080 canvas and inside every overflow-clipping ancestor (the r1 deck
     clipped the leave-by chips out of the left rail). Red: push the rail's content down 600 px, the check must catch it.
  G8 no overlaps (r2): on the fixture no two visible deck cards overlap (r1's weather chips were 284 wide in 216 slots and
     ran into each other), no person name is a filled pill inside its framed strip, and the right column under the strips
     shows only the four person strips (r2: Dan retired the home camera card; the old hero picture parked there is caught). Red: force #house-wx back to 284 px wide,
     add a filled name pill to a strip (a new node, so the deck's flattener does not repaint it), and show the old hero
     picture again; the check must catch all three.
  G9 phone LED ring (r2): on the phone the lap ring's box is the whole screen (base drew it 390x195, so the lap crossed
     mid-screen as a gold streak). Red: the same check on the base tree (--base) must find the 2:1 box. Live restyling
     cannot stand in for the red: Chrome keeps the laid-out ring box after an inline height auto, so it never goes red.
  G10 season (r2, Alfred): with the page clock at Nov 30 there is no scene video and #acer-cover (the still) is shown.
     Red ALWAYSDEC: wardos-deck.js served with its December test forced true must fail G10.
  G11 cover (r2, Alfred): in December with the scene mounted, #acer-cover computes to display none. Red COVERSHOW: a
     stylesheet forcing #acer-cover visible must fail G11.
  G12 cameras (r2, Dan Dec 5 4:55 PM via Atlas): no camera box renders on home, and the right column above the dock holds
     only the four person strips. Red: forcing #hub-cam-deck visible must be caught.
  G13 house clock (r2c): season by HouseScene.now() in Central time; one scene; Dec 31 -> Jan 1 comes down. Red HOUSEBLIND.
  --base is required: without it the G1 and G9 reds cannot run and the gate fails.
Usage: walldeck1_gate.py URL [--base BASEURL]. Exit 0 only if every check passes and every red goes red."""
import sys, asyncio, json
from playwright.async_api import async_playwright

WIN = (510, 152, 1410, 856)   # r2: the dock row starts at y880 (24px gutter), so the clear window ends at y856
OVER = r"""(sel)=>{const vis=e=>{for(let n=e;n&&n.nodeType===1;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||+s.opacity===0)return false}const r=e.getBoundingClientRect();return r.width>1&&r.height>1};
 const cs=[...document.querySelectorAll(sel)].filter(vis);const bad=[];const k=e=>(e.id?'#'+e.id:'')+'.'+String(e.className).split(' ')[0];
 for(let i=0;i<cs.length;i++)for(let j=i+1;j<cs.length;j++){if(cs[i].contains(cs[j])||cs[j].contains(cs[i]))continue;const a=cs[i].getBoundingClientRect(),b=cs[j].getBoundingClientRect();
  const ox=Math.min(a.right,b.right)-Math.max(a.left,b.left),oy=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);if(ox>1&&oy>1)bad.push(k(cs[i])+' x '+k(cs[j]))}
 document.querySelectorAll('.tile-grid a.tile .tile-label').forEach(e=>{if(!vis(e))return;const c=getComputedStyle(e).backgroundColor;if(c&&c!=='transparent'&&!/rgba\([^)]*,\s*0\)$/.test(c))bad.push('name pill '+e.textContent.trim().slice(0,12))});
 [...document.querySelectorAll('.wardos-stage *')].forEach(e=>{if(!vis(e)||e.closest('.tile-grid,nav.hub-launch,header.hdr'))return;const r=e.getBoundingClientRect();if(r.left>=1420&&r.top>=152&&r.top<880&&r.width>40&&r.height>40)bad.push('right column: '+e.tagName+(e.id?'#'+e.id:'')+'.'+String(e.className).split(' ')[0])});
 document.querySelectorAll('#hub-cam-deck, .hub-cam, img.hub-cam-media').forEach(e=>{if(vis(e))bad.push('camera box: '+(e.id||String(e.className).split(' ')[0]))});
 return bad}"""
RING = "(()=>{const s=document.querySelector('svg.led-ring');if(!s)return null;const r=s.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height),innerWidth,innerHeight]})()"
CARDS = (".hdr-brand, #house-wx, #index-sensi-chip, .hdr-date-time, .panel > .hub-upper, #hub-spotify-tile, "
         "nav.hub-launch > a, .tile-grid a.tile.ainsley, .tile-grid a.tile.hayes, .tile-grid a.tile.harris, .tile-grid a.tile.dan, "
         "figure.hub-window, #wardos-pair-banner")
GEOM = """(arg)=>{const [sel,win]=arg; const vis=e=>{for(let n=e;n&&n.nodeType===1;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||+s.opacity===0)return false}const r=e.getBoundingClientRect();return r.width>1&&r.height>1};
 const out=[]; document.querySelectorAll(sel).forEach(e=>{ if(!vis(e)) return; const r=e.getBoundingClientRect();
  const hit=!(r.right<=win[0]||r.left>=win[2]||r.bottom<=win[1]||r.top>=win[3]);
  out.push({k:(e.id?'#'+e.id:'')+'.'+String(e.className).split(' ')[0]+(e.className&&String(e.className).split(' ')[1]?'.'+String(e.className).split(' ')[1]:''),r:[r.left,r.top,r.right,r.bottom].map(Math.round),hit,tag:e.tagName}); }); return out; }"""
TYPE_ALL = ".wardos-stage, #wardos-pair-banner"
TYPE = """(sel)=>{const bad=[]; const vis=e=>{for(let n=e;n&&n.nodeType===1;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||+s.opacity===0)return false}return true};
 document.querySelectorAll(sel).forEach(c=>{ if(!vis(c)) return; const w=document.createTreeWalker(c,NodeFilter.SHOW_TEXT); let t; while((t=w.nextNode())){ if(!t.textContent.trim()) continue; const p=t.parentElement; if(!vis(p)) continue; const r=p.getBoundingClientRect(); if(r.width<1||r.height<1) continue; const fs=parseFloat(getComputedStyle(p).fontSize); if(fs<24) bad.push([String(p.className).split(' ')[0]||p.tagName, fs]); } }); return bad; }"""
VID = "(()=>{const v=document.getElementById('wd1-bg');if(!v)return null;const r=v.getBoundingClientRect();return {src:(v.currentSrc||'').split('/').pop(),paused:v.paused,t:v.currentTime,muted:v.muted,loop:v.loop,poster:!!v.poster,r:[r.left,r.top,r.width,r.height].map(Math.round)}})()"
CLIP = """(()=>{const bad=[];const st=document.querySelector('.wardos-stage');if(!st)return ['no stage'];
 const vis=e=>{for(let n=e;n&&n.nodeType===1;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||+s.opacity===0)return false}return true};
 const w=document.createTreeWalker(st,NodeFilter.SHOW_TEXT);let t;while((t=w.nextNode())){const txt=t.textContent.trim();if(!txt)continue;const p=t.parentElement;if(!p||!vis(p))continue;
  if(p.closest('script,style,noscript,[aria-hidden=true],.sr-only,.visually-hidden'))continue;
  const rg=document.createRange();rg.selectNodeContents(t);const r=rg.getBoundingClientRect();if(r.width<1||r.height<1)continue;
  if(r.left<-1||r.top<-1||r.right>1921||r.bottom>1081){bad.push(txt.slice(0,20)+' off-canvas');continue}
  for(let a=p.parentElement;a&&a!==document.body;a=a.parentElement){const s=getComputedStyle(a);if(/(hidden|clip|auto|scroll)/.test(s.overflow+s.overflowX+s.overflowY)){const q=a.getBoundingClientRect();
   if(r.left<q.left-1||r.top<q.top-1||r.right>q.right+1||r.bottom>q.bottom+1){bad.push(txt.slice(0,20)+' clipped by '+(a.id||String(a.className).split(' ')[0]));break}}}}
 return bad})()"""
DOCK = """(()=>{const a=[...document.querySelectorAll('nav.hub-launch > a')];const bad=[];
 a.forEach(e=>{const r=e.getBoundingClientRect();const h=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
  if(r.width<64||r.height<64||!(h&&(h===e||e.contains(h))))bad.push([e.textContent.trim().slice(0,12),Math.round(r.width),Math.round(r.height)])});
 return {n:a.length,bad,ok:a.length===8&&!bad.length}})()"""
COVER = """(()=>{const c=document.getElementById('acer-cover');const v=document.getElementById('wd1-bg');const s=c?getComputedStyle(c):null;const r=c?c.getBoundingClientRect():null;
 return {scene:document.documentElement.classList.contains('wd1-scene'),video:!!v,display:s?s.display:'missing',shown:!!(s&&s.display!=='none'&&s.visibility!=='hidden'&&r.width>100&&r.height>100)}})()"""
FIXTURE = "pfOffline=1&spook=0&now=2026-12-04T07:30"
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
        t = await pg.evaluate(TYPE, TYPE_ALL)
        res["G4_type_24"] = {"under24": t}; ok &= not t
        dk = await pg.evaluate(DOCK); res["G3_dock"] = dk; ok &= dk["ok"]
        # red controls for G2-G4 on the same page: one bad card each, every check must catch it
        await pg.add_style_tag(content="html.wd1.wd1.wd1.wd1.wd1.wd1.wd1 body .wardos-stage nav.hub-launch > a:nth-child(2){font-size:18px!important;height:40px!important}"
                               "html.wd1.wd1.wd1.wd1.wd1.wd1.wd1 body .wardos-stage nav.hub-launch > a:nth-child(2) *{font-size:18px!important}")
        await pg.evaluate("(()=>{const e=document.querySelector('#hub-spotify-tile');e.dataset.wdOld=e.getAttribute('style')||'';e.style.setProperty('left','20px','important');const a=document.querySelector('nav.hub-launch > a:nth-child(3)');a.style.setProperty('height','40px','important');a.style.setProperty('min-height','0','important');a.style.setProperty('max-height','40px','important');a.style.setProperty('padding','0','important');a.style.setProperty('align-self','start','important')})()")
        await pg.wait_for_timeout(300)
        gm = await pg.evaluate(GEOM, [CARDS, list(WIN)]); tm = await pg.evaluate(TYPE, TYPE_ALL)
        r2 = any(x["r"][0] < 48 for x in gm); r3 = any(x["tag"] == "A" and (x["r"][3] - x["r"][1]) < 64 for x in gm); r4 = len(tm) > 0
        res["G2_G4_reds"] = {"safe_area_red": r2, "touch_red": r3, "type_red": r4}; ok &= r2 and r3 and r4
        await ctx.close()
        # G4 red (r2): 20 px on the music title and on the banner, each must be caught on its own
        ctx, pg = await open_page(b, url, {"width": 1920, "height": 1080}, 1)
        await pg.evaluate("(()=>{const t=document.querySelector('#hub-spotify-tile .sp-title');if(t)t.style.setProperty('font-size','20px','important')})()")
        await pg.wait_for_timeout(200); tmu = await pg.evaluate(TYPE, TYPE_ALL)
        await pg.evaluate("(()=>{const t=document.querySelector('#hub-spotify-tile .sp-title');if(t)t.style.removeProperty('font-size');const bn=document.getElementById('wardos-pair-banner');if(bn)bn.style.setProperty('font-size','20px','important')})()")
        await pg.wait_for_timeout(200); tbn = await pg.evaluate(TYPE, TYPE_ALL)
        rmu = any(str(x[0]).startswith("sp-title") for x in tmu); rbn = any(x[0] in ("wardos-pair-banner", "DIV") or "banner" in str(x[0]) for x in tbn) and len(tbn) > 0
        res["G4_red_20px"] = {"music_caught": rmu, "banner_caught": rbn, "music": tmu[:3], "banner": tbn[:3]}; ok &= rmu and rbn
        # G3 red DOCK40: every dock tile 40 px from a stylesheet
        await pg.add_style_tag(content="html.wd1.wd1.wd1.wd1.wd1.wd1.wd1:not(#q):not(#q):not(#q) body .wardos-stage nav.hub-launch > a{height:40px!important;min-height:40px!important;max-height:40px!important;padding:0!important}")
        await pg.wait_for_timeout(300); dk40 = await pg.evaluate(DOCK)
        res["G3_red_DOCK40"] = {"went_red": not dk40["ok"], "bad": dk40["bad"][:3]}; ok &= not dk40["ok"]
        await ctx.close()
        # G11 cover + COVERSHOW red, G12 cameras + red
        ctx, pg = await open_page(b, url, {"width": 1920, "height": 1080}, 1)
        cv = await pg.evaluate(COVER); g11 = bool(cv["scene"] and cv["display"] == "none")
        res["G11_cover_hidden_under_scene"] = {**cv, "ok": g11}; ok &= g11
        await pg.add_style_tag(content="html.wd1.wd1-scene.wd1-scene.wd1-scene:not(#q):not(#q):not(#q) body #acer-cover{display:block!important}")
        await pg.wait_for_timeout(200); cv2 = await pg.evaluate(COVER)
        res["G11_red_COVERSHOW"] = {"went_red": not (cv2["scene"] and cv2["display"] == "none")}; ok &= not (cv2["scene"] and cv2["display"] == "none")
        cm = await pg.evaluate(OVER, CARDS); cams = [x for x in cm if x.startswith("camera box") or x.startswith("right column")]
        res["G12_no_camera_box"] = {"bad": cams}; ok &= not cams
        await pg.evaluate("(()=>{const d=document.getElementById('hub-cam-deck');if(d)d.style.setProperty('display','grid','important')})()")
        await pg.wait_for_timeout(300); cm2 = await pg.evaluate(OVER, CARDS)
        rc = any(x.startswith("camera box") for x in cm2); res["G12_red_camera_forced"] = {"caught": rc}; ok &= rc
        await ctx.close()
        # G10 season: Nov 30 shows the still, no scene; ALWAYSDEC red
        async def nov30(mutant):
            c = await b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            q = await c.new_page()
            await q.clock.install(time="2026-11-30T12:00:00-06:00")
            if mutant:
                async def mut(route):
                    rr = await route.fetch(); body = await rr.text()
                    assert "ctMonth(now) === 12" in body
                    await route.fulfill(response=rr, body=body.replace("ctMonth(now) === 12", "true"))
                await q.route("**/wardos-deck.js*", mut)
            await q.goto(url, wait_until="load"); await q.wait_for_timeout(4000)
            o = await q.evaluate(COVER); await c.close(); return o
        n0 = await nov30(False); g10 = (not n0["video"]) and (not n0["scene"]) and n0["display"] != "none" and n0["shown"]
        res["G10_nov30_still"] = {**n0, "ok": g10}; ok &= g10
        n1 = await nov30(True); r10 = not ((not n1["video"]) and (not n1["scene"]) and n1["display"] != "none" and n1["shown"])
        res["G10_red_ALWAYSDEC"] = {**n1, "went_red": r10}; ok &= r10
        # G13 house clock (r2c, Alfred VIDFAST1 F1 / WALLDECK1 F5): the season follows HouseScene.now() in Central time, not the
        # device clock. A pinned Nov 30 23:59 house and a pinned Jan 1 house on a real December device show the still and no
        # scene; a pinned Dec 5 house on a November device plays; a live Dec 31 23:59:00 page takes the scene down by Jan 1
        # 00:01 (mount is no longer one-shot); and the page never holds more than one #wd1-bg (deck + wardos-video.js merged).
        # Red HOUSEBLIND: both scene scripts served with the device clock in place of the house clock must fail the pinned rows.
        SCN = "(()=>({n:document.querySelectorAll('#wd1-bg, video[src*=xmas-hero-loop]').length,scene:document.documentElement.classList.contains('wd1-scene')}))()"
        async def house(pin, dev, blind=False, advance=0):
            c = await b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            q = await c.new_page()
            await q.clock.install(time=dev)
            if blind:
                async def mutb(route):
                    rr = await route.fetch(); body = await rr.text()
                    assert "season(houseNow())" in body
                    await route.fulfill(response=rr, body=body.replace("season(houseNow())", "season(new Date())"))
                await q.route("**/wardos-deck.js*", mutb); await q.route("**/wardos-video.js*", mutb)
            u = url + (("&" if "?" in url else "?") + "now=" + pin if pin else "")
            await q.goto(u, wait_until="load"); await q.wait_for_timeout(3000)
            if advance:
                await q.clock.run_for(advance * 1000); await q.wait_for_timeout(500)
            o = {**(await q.evaluate(COVER)), **(await q.evaluate(SCN))}; await c.close(); return o
        still = lambda o: (not o["video"]) and o["n"] == 0 and (not o["scene"]) and o["shown"]
        h1 = await house("2026-11-30T23:59", "2026-12-05T12:00:00-06:00")
        h2 = await house("2027-01-01T00:00", "2026-12-31T20:00:00-06:00")
        h3 = await house("2026-12-05T15:30", "2026-11-20T12:00:00-06:00")
        h4 = await house(None, "2026-12-31T23:59:00-06:00", advance=120)
        h5 = await house(None, "2026-12-05T12:00:00-06:00")
        g13 = still(h1) and still(h2) and h3["video"] and h3["n"] == 1 and still(h4) and h5["n"] == 1
        res["G13_house_clock"] = {"nov30_pin_dec_device": h1, "jan1_pin": h2, "dec5_pin_nov_device": h3, "live_dec31_plus_2min": h4, "one_scene_dec5": h5, "ok": bool(g13)}; ok &= bool(g13)
        r1 = await house("2026-11-30T23:59", "2026-12-05T12:00:00-06:00", blind=True)
        r3 = await house("2026-12-05T15:30", "2026-11-20T12:00:00-06:00", blind=True)
        r13 = (not still(r1)) and not (r3["video"] and r3["n"] == 1)
        res["G13_red_HOUSEBLIND"] = {"nov30_pin": r1, "dec5_pin": r3, "went_red": r13}; ok &= r13
        for lab, u in (("live", url), ("fixture", url + ("&" if "?" in url else "?") + FIXTURE)):
            ctx, pg = await open_page(b, u, {"width": 1920, "height": 1080}, 1)
            c = await pg.evaluate(CLIP); res["G7_no_hidden_words_" + lab] = {"hidden": c}; ok &= not c
            if lab == "fixture":
                await pg.evaluate("(()=>{const u=[...document.querySelectorAll('.panel > .hub-upper, #hub-spotify-tile')].find(e=>getComputedStyle(e).display!=='none');window.__wdPush=u;u.style.setProperty('overflow','hidden','important');u.style.setProperty('padding-top','600px','important')})()")   # r2: the offline fixture folds the left card, so push the first visible card
                await pg.wait_for_timeout(300); cr = await pg.evaluate(CLIP)
                res["G7_red_pushed_rail"] = {"caught": len(cr)}; ok &= len(cr) > 0
                await pg.evaluate("(()=>{const u=window.__wdPush;u.style.removeProperty('padding-top');u.style.removeProperty('overflow')})()")
                ov = await pg.evaluate(OVER, CARDS); res["G8_no_overlaps"] = {"bad": ov}; ok &= not ov
                await pg.evaluate("(()=>{const w=document.querySelector('#house-wx');w.style.setProperty('min-width','284px','important');w.style.setProperty('max-width','none','important');w.style.setProperty('width','284px','important');const t=document.querySelector('.tile-grid a.tile.hayes');const n=document.createElement('span');n.className='tile-label';n.textContent='Qzred';n.setAttribute('style','background: rgb(63, 139, 113) !important; display:inline-block !important; font-size:24px !important');t.appendChild(n)})()")
                await pg.wait_for_timeout(300); ovr = await pg.evaluate(OVER, CARDS)
                rw = any("#house-wx" in x and " x " in x for x in ovr); rp = any(x.startswith("name pill") for x in ovr)
                await pg.evaluate("(()=>{const f=document.querySelector('figure.hub-window');f.style.setProperty('display','block','important');f.style.setProperty('position','absolute','important');f.style.setProperty('left','1434px','important');f.style.setProperty('top','700px','important');f.style.setProperty('width','300px','important');f.style.setProperty('height','200px','important')})()")
                await pg.wait_for_timeout(300); ovf = await pg.evaluate(OVER, CARDS); rf = any(x.startswith("right column") for x in ovf)
                res["G8_red"] = {"overlap_caught": rw, "pill_caught": rp, "right_column_caught": rf}; ok &= rw and rp and rf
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
        mvp = bool(v1 and v2 and not v2["paused"] and v2["t"] - v1["t"] > 2 and v1["src"].endswith("-1920x1080-25s-wall.mp4"))   # r2 locked spec: one wall encode, no phone variant
        res["G5_motion_phone"] = {"src": v1 and v1["src"], "moves": mvp}; res["G6_phone_band"] = {"video": v1 and v1["r"], "stage": st, "match": under}
        ok &= mvp and under
        rg = await pg.evaluate(RING); full = bool(rg and abs(rg[0] - rg[2]) <= 1 and abs(rg[1] - rg[3]) <= 1)
        res["G9_phone_ring"] = {"ring": rg, "full": full}; ok &= full
        await ctx.close()
        if base:
            ctx, pg = await open_page(b, base, {"width": 1920, "height": 1080}, 1)
            g = await pg.evaluate(GEOM, [CARDS, list(WIN)])
            bi = [x["k"] for x in g if x["hit"]]
            res["G1_red_base"] = {"intruders": len(bi), "went_red": len(bi) > 0}; ok &= len(bi) > 0
            await ctx.close()
            ctx, pg = await open_page(b, base + ("&" if "?" in base else "?") + FIXTURE, {"width": 1920, "height": 1080}, 1)
            res["G7_base_info"] = {"hidden": await pg.evaluate(CLIP)}
            await ctx.close()
            ctx, pg = await open_page(b, base, {"width": 390, "height": 844}, 3, mob=True)
            rr = await pg.evaluate(RING); red9 = not bool(rr and abs(rr[0] - rr[2]) <= 1 and abs(rr[1] - rr[3]) <= 1)
            res["G9_red_base"] = {"ring": rr, "went_red": red9}; ok &= red9
            await ctx.close()
        else:
            res["base_missing"] = "G1 and G9 reds need --base"; ok = False
        await b.close()
    print(json.dumps(res, indent=1)); print("WALLDECK1 GATE", "PASS" if ok else "FAIL"); sys.exit(0 if ok else 1)
asyncio.run(main())
