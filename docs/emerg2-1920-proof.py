# EMERG2 1920 proof. Fresh browser per shot.
# 1. page clock installed before navigation, fixed time
# 2. videos paused and seeked to 0
# 3. clock advanced 4s then paused at fixed+6s (before the 8s Dad ds-wait timeout)
# 4. if needed, hide only background layers, without advancing the clock
import datetime, sys, json
from pathlib import Path
ARGS=sys.argv[:]
src = open('/workspace/wardos-work/EMERG2/danclock.py').read().split('pages = sys.argv')[0]
ns={}
sys.argv=['x','clock']
exec(src, ns)
from playwright.sync_api import sync_playwright
FIXED=ns['FIXED']
bs,bbase=ns['serve']('/workspace/wardos-work/EMERG2/base')
hs,hbase=ns['serve']('/workspace/wardos-work/EMERG2/repo')
OUT=Path(ARGS[3]) if len(ARGS)>3 else Path('/workspace/wardos-work/EMERG2/proof1920')
OUT.mkdir(parents=True, exist_ok=True)
MASKS={
 'sheet-dan.html': ['km-coat','acer-cover','ori-world'],
 'wall.html': ['km-coat','wardos-scene','bg','gl','fx','poster','BODYBG'],
 'sheet-index.html': ['km-coat','wd1-bg'],
 'kid-ainsley.html': ['km-coat','acer-cover'],
 'kid-hayes.html': ['km-coat','acer-cover'],
 'kid-harris.html': ['km-coat','acer-cover'],
 'sheet-spotify.html': ['acer-cover'],
}
MASK_JS="""(ids) => {
  const hit=[];
  for (const id of ids) {
    const el=document.getElementById(id);
    if (!el) continue;
    el.style.setProperty('visibility','hidden','important');
    el.querySelectorAll('*').forEach(c => c.style.setProperty('visibility','hidden','important'));
    hit.push(id);
  }
  document.querySelectorAll('.ori-fallback').forEach(el => el.style.setProperty('visibility','hidden','important'));
  if (ids.indexOf('BODYBG') >= 0) {
    document.body.style.setProperty('background-image','none','important');
    document.documentElement.style.setProperty('background-image','none','important');
    hit.push('BODYBG');
  }
  return hit;
}"""
STATE="""() => {
  const root=document.querySelector('[data-dad-seat]');
  const hd=document.querySelector('[data-ds-tl-hd]');
  return {
    wait: !!(root && root.classList.contains('ds-wait')),
    hd: hd ? getComputedStyle(hd).display : null,
    hdText: hd ? hd.textContent.trim() : null,
    t: Date.now()
  };
}"""
def shoot(base, page, tag, mask):
    stem=page.replace('.html','')
    with sync_playwright() as p:
        br=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx=br.new_context(viewport={'width':1920,'height':1080}, device_scale_factor=1, reduced_motion='reduce')
        ctx.add_init_script(ns['INIT'])
        ctx.clock.install(time=FIXED)
        pg=ctx.new_page()
        pg.route('**/api/**', lambda r: r.fulfill(status=200, content_type='application/json', body='{}'))
        pg.route('**/*.mp4', lambda r: r.abort())
        pg.route('**/*.webm', lambda r: r.abort())
        pg.goto(base+'/'+page+'?now=2026-12-30T12:00:00-06:00', wait_until='domcontentloaded', timeout=45000)
        pg.clock.run_for(4000)
        pg.clock.pause_at(FIXED + datetime.timedelta(seconds=6))
        pg.evaluate("() => document.querySelectorAll('video').forEach(v => { try { v.pause(); v.currentTime=0; } catch(e){} })")
        st=pg.evaluate(STATE)
        raw=OUT/(f'{stem}-{tag}-raw.png')
        pg.screenshot(path=str(raw))
        hit=[]
        if mask:
            hit=pg.evaluate(MASK_JS, MASKS[page])
        shot=OUT/(f'{stem}-{tag}-mask.png')
        pg.screenshot(path=str(shot))
        st2=pg.evaluate(STATE)
        br.close()
    return {'state':st,'after':st2,'hit':hit}

pages=ARGS[1].split(',')
mask=(ARGS[2]=='mask') if len(ARGS)>2 else True
res={}
for page in pages:
    info={}
    info['base0']=shoot(bbase, page, 'base0', mask)
    info['base1']=shoot(bbase, page, 'base1', mask)
    info['head']=shoot(hbase, page, 'head', mask)
    stem=page.replace('.html','')
    def cmp(a,b):
        return ns['stats'](OUT/a, OUT/b)
    res[page]={
      'raw_base_base': cmp(f'{stem}-base0-raw.png', f'{stem}-base1-raw.png'),
      'raw_base_head': cmp(f'{stem}-base0-raw.png', f'{stem}-head-raw.png'),
      'mask_base_base': cmp(f'{stem}-base0-mask.png', f'{stem}-base1-mask.png'),
      'mask_base_head': cmp(f'{stem}-base0-mask.png', f'{stem}-head-mask.png'),
      'info': info,
    }
    print(page, json.dumps(res[page]), flush=True)
print('PROOF_DONE', flush=True)
