# JANROLL1 · PRISM-SPEC (decided model, Wed Dec 23 2026; art delivered 108/108)

Engine: `janroll1/janroll1.js` · Manifest (the ONE config): `janroll1/janroll1-config.js`.

Target art folder in the repo: `assets/month-theme/january/`. Prism drop folder: `/workspace/plates/2026-12-23/wardos-jan2027-rollover/`.

Every slot below is wired, and Prism delivered all 108 slots on Wed Dec 23 2026 (pack MANIFEST f3ac402693cd165d, SUMS 7ff4b2de0ed3fbc8, SLOT-TABLE.md). All 69 files are copied byte-identical into `assets/month-theme/january/` and every slot is `ready: true`. The manifest still ships `enabled: false`; `?janroll=1` is QA only. While a slot's `ready` flag is `false`, full-frame layers paint a neutral code-drawn stand-in and sprites stay hidden (no empty boxes). To install a delivered file: copy it to the listed path and set `ready: true` in `janroll1-config.js`.

## Decided model (relayed by Wright, Dec 23 12:58 PM CT)

- **5 time-of-day states** (America/Chicago, configurable in `phases`): `morning` from 06:53, `day` from 10:00, `afterschool` from 15:00, `evening` from 17:20, `night` from 20:30 (until 06:53). Crossfade 1.5 s. Prism keys morning to sunrise-45 min and evening to sunset+10 min; January 2027 sunrise is 07:37-07:38 and sunset 17:06-17:27, so fixed 06:53 / 17:20.
- **4 January weeks** (`weekStarts` 1, 8, 15, 22): days 1-7 = week 1, 8-14 = week 2, 15-21 = week 3, 22-31 = week 4.
- **Opaque per-phase base** (`base: "bg"`): each scene crossfades its opaque 1920x1080 phase backgrounds at the back. If a phase bg is not ready, the nearest ready phase is used (all 5 kid phases are now delivered). Parallax far/mid/near, glow and ambient layers stack on top. The transparent light-grade overlay path stays available (`lightGrades: true`) and is used by the welcome-home scene.
- **Positioned week sprites** (`type: "sprite"`): Prism's small transparent WebP sprites as delivered, placed in 1920x1080 design pixels (scaled to the stage in %), preloaded and decoded before they show, moved with transform only (depth 0.60). Week sprites swap each week exactly as Prism's CSS does (only week N's sprite in week N).
- **Chore check-off reaction:** on kid boards the `glow.webp` layer is revealed left to right by the share of today's visible chore rows checked off (event `wardos:chore-done` `{kid, count, total, frac, delta}`).
- **January date gate:** Fri Jan 1 2027 00:00 CT to Mon Feb 1 2027 00:00 CT. Before Jan 1 00:00 CT even with the switch on, and at any time with the switch off, zero JANROLL1 nodes, art requests or Ainsley disc motifs render.
- **Welcome-home reveal:** Jan 1 2027 15:00-18:00 CT (opens at 3:00 PM CT, not before). Wall and Home show "Welcome home", "Ainsley" / "Hayes" / "Harris" in their locked colours, "Happy New Year"; each kid board shows "Welcome home" and its own name only. The copy is HTML, not baked into art. It runs once per page per browser session (played flag stored when it starts), settles by itself after `settleMs` 11000 (~10-12 s), and a tap dismisses it earlier. Reduced motion shows the text at once with no stepping and still settles.
- **Locks:** no WardOS logo/wordmark, no camo, no text baked into art, no wrestling (Harris: soccer/futsal), no $ on kid surfaces, nothing private to Dan. Locked kid colours: Ainsley `#8a6394`, Hayes `#3f8b71`, Harris `#42679a`, neutral `#c4b49a`. Ainsley's disc motif is fine behind the Jan 1 gate only.

## Delivered by Prism (Wed Dec 23 2026, 108/108)

1. **Kid header bands**: Ainsley, Hayes and Harris 1920x160 bands, delivered, sized for the 1100x88 band.
2. **Welcome-home scene**: opaque sky plus far, mid, near and spark layers with alpha, and the 5 welcome light grades, delivered.
3. **Kid morning, day and night backgrounds** delivered next to afterschool and evening; bg/ and layers/ re-copied after Prism's fixes.
4. **Chore-text contrast:** the delivered parallax layers put bright snow behind the kid chore cards. With the shipped glass (lightest alpha .48) white chore text measures a minimum of 2.92:1 over the 60 kid x week x phase cases. January kid boards therefore use a darker glass of the same colour (alpha .72) on the chore blocks; minimum is then 5.99:1. Missed rows are drawn at opacity .60 (inactive state) and are reported separately.

## Format rules

- Full-frame: 1920x1080 WebP, sRGB, quality ~82. Opaque for `bg/*` and `1-sky.webp`; WebP **with alpha** for `2-far`, `3-mid`, `4-near`, `glow`, `snow-*`, `motes-*` and light grades. Parallax layers are oversized 2% and drift up to 10 px x depth, so keep 40 px bleed on edges where depth > 0.
- Sprites: trimmed WebP **with alpha** at natural size as delivered. Do not re-export full-frame.

## Repo paths for Prism's delivered files

| Prism drop file | repo path |
|---|---|
| `bg/wall-hero-<phase>.webp` | `assets/month-theme/january/bg/wall-hero-<phase>.webp (wall + home)` |
| `bg/kid-<kid>-world-<phase>.webp` | `assets/month-theme/january/bg/kid-<kid>-world-<phase>.webp` |
| `layers/<scene>/{1-sky,2-far,3-mid,4-near,glow}.webp` | `assets/month-theme/january/layers/<scene>/...` |
| `layers/{snow-far,snow-near,motes-*}.webp` | `assets/month-theme/january/layers/...` |
| `sprites/*.webp` | `assets/month-theme/january/sprites/*.webp` |

## Scene `wall` (1920x1080, base: `bg`)

### Base per-phase backgrounds (1920x1080, WebP opaque)

| phase | file | in Prism drop | ready |
|---|---|---|---|
| morning | `assets/month-theme/january/bg/wall-hero-morning.webp` | yes | true |
| day | `assets/month-theme/january/bg/wall-hero-day.webp` | yes | true |
| afterschool | `assets/month-theme/january/bg/wall-hero-afterschool.webp` | yes | true |
| evening | `assets/month-theme/january/bg/wall-hero-evening.webp` | yes | true |
| night | `assets/month-theme/january/bg/wall-hero-night.webp` | yes | true |

### Parallax, glow & ambient layers (1920x1080)

| idx | slot | kind | depth | file | format | ready |
|---|---|---|---|---|---|---|
| 0 | wall.sky | scene (not drawn while the bg base is on) | 0.00 | `assets/month-theme/january/layers/wall/1-sky.webp` | WebP opaque | true |
| 1 | wall.far | scene | 0.15 | `assets/month-theme/january/layers/wall/2-far.webp` | WebP + alpha | true |
| 2 | wall.mid | scene | 0.35 | `assets/month-theme/january/layers/wall/3-mid.webp` | WebP + alpha | true |
| 3 | wall.near | scene | 0.60 | `assets/month-theme/january/layers/wall/4-near.webp` | WebP + alpha | true |
| 4 | wall.glow | glow (screen) | 0.35 | `assets/month-theme/january/layers/wall/glow.webp` | WebP + alpha | true |
| 5 | wall.snowfar | ambient | 0.25 | `assets/month-theme/january/layers/snow-far.webp` | WebP + alpha | true |
| 6 | wall.snownear | ambient | 0.90 | `assets/month-theme/january/layers/snow-near.webp` | WebP + alpha | true |
| 7 | wall.motes | ambient | 0.70 | `assets/month-theme/january/layers/motes-wheat.webp` | WebP + alpha | true |

### Positioned sprites (WebP + alpha, 1920x1080 design coords)

| slot | shown | x, y (anchor) | w x h | depth | file | ready |
|---|---|---|---|---|---|---|
| wall.snowman-w1 | week 1 only | 665, 878 (bottomcenter) | autox176 | 0.60 | `assets/month-theme/january/sprites/snowman-1.webp` | true |
| wall.feeder-w1 | week 1 only | 500, 318 (topleft) | autox224 | 0.60 | `assets/month-theme/january/sprites/feeder-1.webp` | true |
| wall.snowman-w2 | week 2 only | 665, 878 (bottomcenter) | autox214 | 0.60 | `assets/month-theme/january/sprites/snowman-2.webp` | true |
| wall.feeder-w2 | week 2 only | 500, 318 (topleft) | autox224 | 0.60 | `assets/month-theme/january/sprites/feeder-2.webp` | true |
| wall.snowman-w3 | week 3 only | 665, 878 (bottomcenter) | autox218 | 0.60 | `assets/month-theme/january/sprites/snowman-3.webp` | true |
| wall.feeder-w3 | week 3 only | 500, 318 (topleft) | autox224 | 0.60 | `assets/month-theme/january/sprites/feeder-3.webp` | true |
| wall.snowman-w4 | week 4 only | 665, 878 (bottomcenter) | autox236 | 0.60 | `assets/month-theme/january/sprites/snowman-4.webp` | true |
| wall.feeder-w4 | week 4 only | 500, 318 (topleft) | autox232 | 0.60 | `assets/month-theme/january/sprites/feeder-4.webp` | true |

## Scene `home` (1920x1080, base: `bg`)

### Base per-phase backgrounds (1920x1080, WebP opaque)

| phase | file | in Prism drop | ready |
|---|---|---|---|
| morning | `assets/month-theme/january/bg/wall-hero-morning.webp` | yes | true |
| day | `assets/month-theme/january/bg/wall-hero-day.webp` | yes | true |
| afterschool | `assets/month-theme/january/bg/wall-hero-afterschool.webp` | yes | true |
| evening | `assets/month-theme/january/bg/wall-hero-evening.webp` | yes | true |
| night | `assets/month-theme/january/bg/wall-hero-night.webp` | yes | true |

### Parallax, glow & ambient layers (1920x1080)

| idx | slot | kind | depth | file | format | ready |
|---|---|---|---|---|---|---|
| 0 | home.sky | scene (not drawn while the bg base is on) | 0.00 | `assets/month-theme/january/layers/wall/1-sky.webp` | WebP opaque | true |
| 1 | home.far | scene | 0.15 | `assets/month-theme/january/layers/wall/2-far.webp` | WebP + alpha | true |
| 2 | home.mid | scene | 0.35 | `assets/month-theme/january/layers/wall/3-mid.webp` | WebP + alpha | true |
| 3 | home.near | scene | 0.60 | `assets/month-theme/january/layers/wall/4-near.webp` | WebP + alpha | true |
| 4 | home.glow | glow (screen) | 0.35 | `assets/month-theme/january/layers/wall/glow.webp` | WebP + alpha | true |
| 5 | home.snowfar | ambient | 0.25 | `assets/month-theme/january/layers/snow-far.webp` | WebP + alpha | true |
| 6 | home.snownear | ambient | 0.90 | `assets/month-theme/january/layers/snow-near.webp` | WebP + alpha | true |
| 7 | home.motes | ambient | 0.70 | `assets/month-theme/january/layers/motes-wheat.webp` | WebP + alpha | true |

### Positioned sprites (WebP + alpha, 1920x1080 design coords)

| slot | shown | x, y (anchor) | w x h | depth | file | ready |
|---|---|---|---|---|---|---|
| home.snowman-w1 | week 1 only | 665, 878 (bottomcenter) | autox176 | 0.60 | `assets/month-theme/january/sprites/snowman-1.webp` | true |
| home.feeder-w1 | week 1 only | 500, 318 (topleft) | autox224 | 0.60 | `assets/month-theme/january/sprites/feeder-1.webp` | true |
| home.snowman-w2 | week 2 only | 665, 878 (bottomcenter) | autox214 | 0.60 | `assets/month-theme/january/sprites/snowman-2.webp` | true |
| home.feeder-w2 | week 2 only | 500, 318 (topleft) | autox224 | 0.60 | `assets/month-theme/january/sprites/feeder-2.webp` | true |
| home.snowman-w3 | week 3 only | 665, 878 (bottomcenter) | autox218 | 0.60 | `assets/month-theme/january/sprites/snowman-3.webp` | true |
| home.feeder-w3 | week 3 only | 500, 318 (topleft) | autox224 | 0.60 | `assets/month-theme/january/sprites/feeder-3.webp` | true |
| home.snowman-w4 | week 4 only | 665, 878 (bottomcenter) | autox236 | 0.60 | `assets/month-theme/january/sprites/snowman-4.webp` | true |
| home.feeder-w4 | week 4 only | 500, 318 (topleft) | autox232 | 0.60 | `assets/month-theme/january/sprites/feeder-4.webp` | true |

## Scene `ainsley` (1920x1080, base: `bg`)

### Base per-phase backgrounds (1920x1080, WebP opaque)

| phase | file | in Prism drop | ready |
|---|---|---|---|
| morning | `assets/month-theme/january/bg/kid-ainsley-world-morning.webp` | optional (falls back) | true |
| day | `assets/month-theme/january/bg/kid-ainsley-world-day.webp` | optional (falls back) | true |
| afterschool | `assets/month-theme/january/bg/kid-ainsley-world-afterschool.webp` | yes | true |
| evening | `assets/month-theme/january/bg/kid-ainsley-world-evening.webp` | yes | true |
| night | `assets/month-theme/january/bg/kid-ainsley-world-night.webp` | optional (falls back) | true |

### Parallax, glow & ambient layers (1920x1080)

| idx | slot | kind | depth | file | format | ready |
|---|---|---|---|---|---|---|
| 0 | ainsley.sky | scene (not drawn while the bg base is on) | 0.00 | `assets/month-theme/january/layers/ainsley/1-sky.webp` | WebP opaque | true |
| 1 | ainsley.far | scene | 0.15 | `assets/month-theme/january/layers/ainsley/2-far.webp` | WebP + alpha | true |
| 2 | ainsley.mid | scene | 0.35 | `assets/month-theme/january/layers/ainsley/3-mid.webp` | WebP + alpha | true |
| 3 | ainsley.near | scene | 0.60 | `assets/month-theme/january/layers/ainsley/4-near.webp` | WebP + alpha | true |
| 4 | ainsley.glow | chore (screen) | 0.50 | `assets/month-theme/january/layers/ainsley/glow.webp` | WebP + alpha | true |
| 5 | ainsley.snowfar | ambient | 0.25 | `assets/month-theme/january/layers/snow-far.webp` | WebP + alpha | true |
| 6 | ainsley.snownear | ambient | 0.90 | `assets/month-theme/january/layers/snow-near.webp` | WebP + alpha | true |
| 7 | ainsley.motes | ambient | 0.70 | `assets/month-theme/january/layers/motes-plum.webp` | WebP + alpha | true |

### Positioned sprites (WebP + alpha, 1920x1080 design coords)

| slot | shown | x, y (anchor) | w x h | depth | file | ready |
|---|---|---|---|---|---|---|
| ainsley.snowman-w1 | week 1 only | 808, 1076 (bottomcenter) | autox86 | 0.60 | `assets/month-theme/january/sprites/snowman-1.webp` | true |
| ainsley.snowman-w2 | week 2 only | 808, 1076 (bottomcenter) | autox104 | 0.60 | `assets/month-theme/january/sprites/snowman-2.webp` | true |
| ainsley.snowman-w3 | week 3 only | 808, 1076 (bottomcenter) | autox108 | 0.60 | `assets/month-theme/january/sprites/snowman-3.webp` | true |
| ainsley.snowman-w4 | week 4 only | 808, 1076 (bottomcenter) | autox114 | 0.60 | `assets/month-theme/january/sprites/snowman-4.webp` | true |

## Scene `hayes` (1920x1080, base: `bg`)

### Base per-phase backgrounds (1920x1080, WebP opaque)

| phase | file | in Prism drop | ready |
|---|---|---|---|
| morning | `assets/month-theme/january/bg/kid-hayes-world-morning.webp` | optional (falls back) | true |
| day | `assets/month-theme/january/bg/kid-hayes-world-day.webp` | optional (falls back) | true |
| afterschool | `assets/month-theme/january/bg/kid-hayes-world-afterschool.webp` | yes | true |
| evening | `assets/month-theme/january/bg/kid-hayes-world-evening.webp` | yes | true |
| night | `assets/month-theme/january/bg/kid-hayes-world-night.webp` | optional (falls back) | true |

### Parallax, glow & ambient layers (1920x1080)

| idx | slot | kind | depth | file | format | ready |
|---|---|---|---|---|---|---|
| 0 | hayes.sky | scene (not drawn while the bg base is on) | 0.00 | `assets/month-theme/january/layers/hayes/1-sky.webp` | WebP opaque | true |
| 1 | hayes.far | scene | 0.15 | `assets/month-theme/january/layers/hayes/2-far.webp` | WebP + alpha | true |
| 2 | hayes.mid | scene | 0.35 | `assets/month-theme/january/layers/hayes/3-mid.webp` | WebP + alpha | true |
| 3 | hayes.near | scene | 0.60 | `assets/month-theme/january/layers/hayes/4-near.webp` | WebP + alpha | true |
| 4 | hayes.glow | chore (screen) | 0.50 | `assets/month-theme/january/layers/hayes/glow.webp` | WebP + alpha | true |
| 5 | hayes.snowfar | ambient | 0.25 | `assets/month-theme/january/layers/snow-far.webp` | WebP + alpha | true |
| 6 | hayes.snownear | ambient | 0.90 | `assets/month-theme/january/layers/snow-near.webp` | WebP + alpha | true |
| 7 | hayes.motes | ambient | 0.70 | `assets/month-theme/january/layers/motes-green.webp` | WebP + alpha | true |

### Positioned sprites (WebP + alpha, 1920x1080 design coords)

| slot | shown | x, y (anchor) | w x h | depth | file | ready |
|---|---|---|---|---|---|---|
| hayes.snowman-w1 | week 1 only | 808, 1076 (bottomcenter) | autox86 | 0.60 | `assets/month-theme/january/sprites/snowman-1.webp` | true |
| hayes.snowman-w2 | week 2 only | 808, 1076 (bottomcenter) | autox104 | 0.60 | `assets/month-theme/january/sprites/snowman-2.webp` | true |
| hayes.snowman-w3 | week 3 only | 808, 1076 (bottomcenter) | autox108 | 0.60 | `assets/month-theme/january/sprites/snowman-3.webp` | true |
| hayes.snowman-w4 | week 4 only | 808, 1076 (bottomcenter) | autox114 | 0.60 | `assets/month-theme/january/sprites/snowman-4.webp` | true |
| hayes.basketball | always | 1300, 954 (topleft) | 118x118 | 0.60 | `assets/month-theme/january/sprites/basketball.webp` | true |

## Scene `harris` (1920x1080, base: `bg`)

### Base per-phase backgrounds (1920x1080, WebP opaque)

| phase | file | in Prism drop | ready |
|---|---|---|---|
| morning | `assets/month-theme/january/bg/kid-harris-world-morning.webp` | optional (falls back) | true |
| day | `assets/month-theme/january/bg/kid-harris-world-day.webp` | optional (falls back) | true |
| afterschool | `assets/month-theme/january/bg/kid-harris-world-afterschool.webp` | yes | true |
| evening | `assets/month-theme/january/bg/kid-harris-world-evening.webp` | yes | true |
| night | `assets/month-theme/january/bg/kid-harris-world-night.webp` | optional (falls back) | true |

### Parallax, glow & ambient layers (1920x1080)

| idx | slot | kind | depth | file | format | ready |
|---|---|---|---|---|---|---|
| 0 | harris.sky | scene (not drawn while the bg base is on) | 0.00 | `assets/month-theme/january/layers/harris/1-sky.webp` | WebP opaque | true |
| 1 | harris.far | scene | 0.15 | `assets/month-theme/january/layers/harris/2-far.webp` | WebP + alpha | true |
| 2 | harris.mid | scene | 0.35 | `assets/month-theme/january/layers/harris/3-mid.webp` | WebP + alpha | true |
| 3 | harris.near | scene | 0.60 | `assets/month-theme/january/layers/harris/4-near.webp` | WebP + alpha | true |
| 4 | harris.glow | chore (screen) | 0.50 | `assets/month-theme/january/layers/harris/glow.webp` | WebP + alpha | true |
| 5 | harris.snowfar | ambient | 0.25 | `assets/month-theme/january/layers/snow-far.webp` | WebP + alpha | true |
| 6 | harris.snownear | ambient | 0.90 | `assets/month-theme/january/layers/snow-near.webp` | WebP + alpha | true |
| 7 | harris.motes | ambient | 0.70 | `assets/month-theme/january/layers/motes-blue.webp` | WebP + alpha | true |

### Positioned sprites (WebP + alpha, 1920x1080 design coords)

| slot | shown | x, y (anchor) | w x h | depth | file | ready |
|---|---|---|---|---|---|---|
| harris.snowman-w1 | week 1 only | 808, 1076 (bottomcenter) | autox86 | 0.60 | `assets/month-theme/january/sprites/snowman-1.webp` | true |
| harris.snowman-w2 | week 2 only | 808, 1076 (bottomcenter) | autox104 | 0.60 | `assets/month-theme/january/sprites/snowman-2.webp` | true |
| harris.snowman-w3 | week 3 only | 808, 1076 (bottomcenter) | autox108 | 0.60 | `assets/month-theme/january/sprites/snowman-3.webp` | true |
| harris.snowman-w4 | week 4 only | 808, 1076 (bottomcenter) | autox114 | 0.60 | `assets/month-theme/january/sprites/snowman-4.webp` | true |
| harris.soccerball | always | 1392, 920 (topleft) | 146x146 | 0.60 | `assets/month-theme/january/sprites/soccerball.webp` | true |

## Scene `attract` (1920x1080, base: `layers`)

### Parallax, glow & ambient layers (1920x1080)

| idx | slot | kind | depth | file | format | ready |
|---|---|---|---|---|---|---|
| 0 | attract.sky | scene | 0.00 | `assets/month-theme/january/jan-welcome-l0-sky-1920x1080.webp` | WebP opaque | true |
| 1 | attract.far | scene | 0.20 | `assets/month-theme/january/jan-welcome-l1-far-1920x1080.webp` | WebP + alpha | true |
| 2 | attract.mid | scene | 0.45 | `assets/month-theme/january/jan-welcome-l2-mid-1920x1080.webp` | WebP + alpha | true |
| 3 | attract.near | scene | 0.75 | `assets/month-theme/january/jan-welcome-l3-near-1920x1080.webp` | WebP + alpha | true |
| 4 | attract.spark | scene (screen) | 1.00 | `assets/month-theme/january/jan-welcome-l4-spark-1920x1080.webp` | WebP + alpha | true |

### Light-grade overlays (1920x1080, WebP + alpha)

| phase | file | ready |
|---|---|---|
| morning | `assets/month-theme/january/jan-welcome-light-morning-1920x1080.webp` | true |
| day | `assets/month-theme/january/jan-welcome-light-day-1920x1080.webp` | true |
| afterschool | `assets/month-theme/january/jan-welcome-light-afterschool-1920x1080.webp` | true |
| evening | `assets/month-theme/january/jan-welcome-light-evening-1920x1080.webp` | true |
| night | `assets/month-theme/january/jan-welcome-light-night-1920x1080.webp` | true |

## Kid header bands (delivered)

| slot | size | file | format | ready |
|---|---|---|---|---|
| header.ainsley | 1920x160 | `assets/month-theme/january/jan-header-ainsley-1920x160.webp` | WebP (opaque or alpha) | true |
| header.hayes | 1920x160 | `assets/month-theme/january/jan-header-hayes-1920x160.webp` | WebP (opaque or alpha) | true |
| header.harris | 1920x160 | `assets/month-theme/january/jan-header-harris-1920x160.webp` | WebP (opaque or alpha) | true |

## Per-kid world states

| kid | accent | states |
|---|---|---|
| ainsley | `#8a6394` | 5 time-of-day states (opaque bg crossfade) x 4 January weeks (snowman sprite of that week) + chore glow revealed 0-100% left to right on check-off |
| hayes | `#3f8b71` | 5 time-of-day states (opaque bg crossfade) x 4 January weeks (snowman sprite of that week) + chore glow revealed 0-100% left to right on check-off |
| harris | `#42679a` | 5 time-of-day states (opaque bg crossfade) x 4 January weeks (snowman sprite of that week) + chore glow revealed 0-100% left to right on check-off |

Total manifest slots: 108 (25 phase backgrounds, 45 full-frame layers, 30 sprites, 5 welcome light grades, 3 kid headers).
