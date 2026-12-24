#!/usr/bin/env python3
"""EMERG1A browser proof: kid boards at 7:00 AM and 7:00 PM CT, Dad board and Today sheet. usage: emerg1a.py [root] [shots-dir]"""
import asyncio, datetime, functools, http.server, json, os, socketserver, sys, threading, urllib.parse
from playwright.async_api import async_playwright

ROOT = sys.argv[1] if len(sys.argv) > 1 else os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SHOTS = sys.argv[2] if len(sys.argv) > 2 else ""


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


class S(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


async def route(r):
    q = r.request
    if urllib.parse.urlparse(q.url).hostname == "127.0.0.1":
        return await r.continue_()
    return await r.fulfill(status=503, headers={"access-control-allow-origin": "*", "access-control-allow-headers": "*"}, body="{}")


JS = """()=>{const skip=new Set(['SCRIPT','STYLE','NOSCRIPT']);let t='';const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
 while(w.nextNode()){if(!skip.has(w.currentNode.parentNode.nodeName))t+=w.currentNode.textContent+' '}
 for(const e of document.querySelectorAll('body *')){for(const p of ['::before','::after']){const c=getComputedStyle(e,p).content;if(c&&c!=='none'&&c!=='normal')t+=c+' '}}
 const blocks=[...document.querySelectorAll('#sec-kc .kc-block:not(.kc-block--weekly)')].map(b=>[b.querySelector('.kc-block-title').textContent,b.getBoundingClientRect().top]);
 const imgs=[...document.querySelectorAll('img,image,use')].map(i=>i.getAttribute('src')||i.getAttribute('href')||'').concat([...document.querySelectorAll('img')].map(i=>i.alt));
 return {dollar:(t.match(/\\$/g)||[]).length, mark:/WARD ?OS/i.test(t)||imgs.some(s=>/wardos-mark|wardos-logo/i.test(s)||s==='WardOS'),
  brand:imgs.some(s=>/mcdonald|golden.?arch/i.test(s))||/mcdonald/i.test(t), house:/from the (house|bosch) computer/i.test(t),
  stars:(t.match(/of \\d+ stars/)||[''])[0], blocks, over:[document.documentElement.scrollWidth,document.documentElement.scrollHeight]}}"""


async def main():
    srv = S(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    out = {}
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        for hour in (7, 19):
            for name in ("kid-ainsley", "kid-hayes", "kid-harris", "sheet-dan", "sheet-today"):
                ctx = await br.new_context(viewport={"width": 1920, "height": 1080}, timezone_id="America/Chicago")
                await ctx.route("**/*", route)
                pg = await ctx.new_page()
                await pg.clock.set_fixed_time(datetime.datetime.fromisoformat("2026-12-23T%02d:00:00-06:00" % hour))
                errs = []
                pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
                await pg.goto("http://127.0.0.1:%d/%s.html" % (srv.server_port, name), wait_until="load")
                await pg.wait_for_timeout(4000)
                if SHOTS:
                    await pg.screenshot(path="%s/%s-%02d.png" % (SHOTS, name, hour))
                m = await pg.evaluate(JS)
                m["errs"] = errs
                out["%s@%d" % (name, hour)] = m
                await ctx.close()
        await br.close()
    srv.shutdown()
    print(json.dumps(out))


asyncio.run(main())
