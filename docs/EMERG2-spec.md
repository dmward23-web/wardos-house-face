# EMERG2 spec (WB-33) and rebuild notes

Base: live main 8174fbc88d3151e5426aa15b309baa47b6ff6623, tree 2bd605638167bb8bae15f009b152d3660422a03d (includes January).
Branch: wip/EMERG2. Checkout: /workspace/wardos-work/EMERG2/repo.

## Goal
At phone widths (<= 500 CSS px, portrait; tested at 390x844 and 430x932) each board reflows into a readable single column:
sheet-index.html, wall.html, sheet-dan.html, kid-ainsley.html, kid-hayes.html, kid-harris.html, sheet-spotify.html.
- Body text >= 16px, tap targets >= 44px.
- Nothing clipped, no sideways scroll, home button a normal size.
- 1920x1080 wall render pixel-identical to base (0 changed pixels, fixed time, mocked data).
- Phone changes sit behind a media query or viewport check. Scale-to-fit above 500px is unchanged.
- Leave January's 390/430 welcome sizing in janroll1/janroll1.css alone; prove it does not clip (January M28).
- Jars stay visible on kid phone boards. Bank of Dad plus four jars. Ainsley's Vinyl Studio untouched.
- No Dad, private, travel or errand rows on kid pages. kids-data.js unchanged (sha d2bb2c32...).

## Cause
- wardos-stage.js scales every staged board by s = min(innerWidth/1920, innerHeight/1080). On a 390 phone s = 0.203125, a tiny 16:9 strip.
- The home button is a body child outside the stage, painted by house-home.js with inline !important 96px at 48,48, so it looks huge beside the strip. Stylesheet !important cannot beat inline !important.
- WALLMEDIA1 rewrites viewport media queries to be judged against 1920x1080 when data-wardos-stage=1 and innerWidth < 1920. Wall min-width rules then apply on a phone and phone max-width rules do not, so an unscaled board stayed about 1872px wide.
- prism-face.js pins hud width 1824px, clock left 1612px / width 260px, mute left 1460px with inline !important. wardos-deck.js re-pins .hdr-brand, #house-wx and #index-sensi-chip and re-applies them from a style MutationObserver.
- wall.html is not staged. It has its own phone mode (aspect < 0.8, body.phone) but phone date is 11px, chip labels 15px, and #snd is 32px.

## Fix (replay)
1. wardos-stage.js writes emerg2-phone.js while loading.
2. phoneMode(): innerWidth > 0 && innerWidth <= 500 && innerHeight > innerWidth.
3. place() calls placePhone() in phone mode. placePhone pins the viewport, keeps the stage, clears its position and size, sets transform none, sets data-wardos-stage=1 and data-emerg2-phone=1, restores original media text, injects emerg2-phone.css, sets --wardos-s to 1, and lifts inline !important wall pins.
4. Pin lifting saves each pinned element's style attribute once (data-emerg2-pin) and removes position/size/transform inline pins whose left or width is a px value over 300. A MutationObserver re-lifts pins that prism-face.js or wardos-deck.js write again, plus timers at 300/800/1600/3000 ms.
5. Home button in phone mode: 48px at 12,12, image 30px. Leaving phone mode restores the saved style attributes.
6. Leaving phone mode disconnects the observer, restores pins, and reapplies the wall media judgement (originals are kept in r.__wmOrig).
7. wallMedia() returns early while phoneMode() is true, so later style/link loads do not rewrite media again.
8. emerg2-phone.css is scoped to html[data-emerg2-phone="1"][data-emerg2-phone] so it outranks multi-id wall rules, and uses !important. It lays the stage out as a column, stacks hub tiles, keeps kid jars in flow, stacks Dan's week, and sets the 16px / 44px floors.
9. wall.html gets one portrait media query: body.phone #date 16px, chip span 16px, #snd 44px.

## Lost work
The Dec 23 commit 9a2008934 and the Dec 29 tree 1487305c (a759ce2c) were wiped with /var/tmp on Dec 30 2026 at about 6:34 AM CT. This rebuild follows the design recorded from those commits plus the Dec 30 description of the pin-lifting fix. It is a recreation, not a byte replay.

## Facts
- The home button on the home board (sheet-index.html) is hidden by design: house-home.js hides .wardos-home and .hub-home on the hub. EMERG2 does not change that. Other boards show the 48px phone home button.
- wall.html phone pairing banner text was 15px and 14px; the phone portrait rule sets .pf-flag--pair to 16px.

## r1f kid phone card fill (Dec 30 2026)

The Ainsley EVENING overlap was not two blocks occupying the same box. Morning ends above EVENING. Two things painted the December month coat over the EVENING rows: the chore rows were translucent, so the coat showed through, and #km-coat (canvas.km-paint, position fixed, z-index 2) sits inside .wardos-stage, so it also painted on top of those rows. elementsFromPoint still hit the chore row because the coat has pointer-events none.

r1f made the phone chore rows, day chips, Bank of Dad jars and chore blocks opaque cream (#fffdf8), with the dark ink from r1e, so the art cannot show through. r1g puts the coat behind the phone content: on phone widths only, #km-coat gets z-index -1 and .wardos-stage gets z-index 1. A selector of body > #km-coat does not match, because the coat is not a body child. The 1920 wall is outside the phone rules.


## 1920 proof method (Dec 30 2026)

The Dan and wall backgrounds change between runs, so the comparison freezes them. Script: /workspace/wardos-work/EMERG2/proof1920.py.

1. Fresh Chrome per screenshot. Context: viewport 1920x1080, device scale 1, reduced_motion reduce.
2. Init script seeds Math.random and sets animation none, transition none, caret transparent.
3. context.clock.install at 2026-12-30T12:00:00-06:00, before navigation.
4. Route **/*.mp4 and **/*.webm to abort. Mock **/api/** with {}.
5. Open the page with ?now=2026-12-30T12:00:00-06:00, wait until domcontentloaded.
6. clock.run_for(4000), then clock.pause_at(fixed time + 6 seconds). Do not pause at +8 seconds: Dad adds ds-wait after 8 seconds when no calendar arrives, and emerg1.css then hides Next 24 hours.
7. Pause every video and set currentTime to 0. Do not advance the clock after this.
8. Screenshot the unmasked page, then hide only the background layers, without advancing the clock, and screenshot again.
   - sheet-dan.html: visibility hidden on #km-coat, #acer-cover, #ori-world, and on their descendants. A child can set visibility visible, so hiding the parent alone is not enough. Also hide .ori-fallback.
   - wall.html: the same hide, including descendants, on #km-coat, #wardos-scene, #bg, #gl, #fx and #poster, and background-image none on body and html. The wall picture is the body background (december bg-wall-dec-morning.webp) plus the scene canvases.
   - Other boards use the same clock steps. Their unmasked shots were already 0.
9. Compare RGB pixels. A pixel counts as changed if any channel differs.

Two repeats, rep1 and rep2, under this method, masked shots:

| board | base vs base | base vs head |
| --- | --- | --- |
| sheet-index | 0 | 0 |
| wall | 0 | 0 |
| sheet-dan | 0 | 0 |
| kid-ainsley | 0 | 0 |
| kid-hayes | 0 | 0 |
| kid-harris | 0 | 0 |
| sheet-spotify | 0 | 0 |

Unmasked Dan stayed non-zero (moving art). Unmasked wall can be 0, about 93 at the clock-card corners, or about 2.07 million when the scene is the cinema room instead of the night scene. The masked wall keeps the clock, the date, the pairing banner, Family, Kids and the speaker button. The masked Dan keeps DAD, Up next, Next 24 hours, the kid links, Music, Desk gate, This week and the clock.
