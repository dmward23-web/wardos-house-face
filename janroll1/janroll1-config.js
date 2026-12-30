/* JANROLL1 · the ONE manifest for the January 2027 rollover engine. Asset-agnostic: every art slot is listed here.
   To drop Prism's art in, set the slot's "src" (path from the site root) and "ready": true. While "ready" is false
   the slot paints a neutral code-drawn stand-in (clearly temporary, never final).
   Feature flag: "enabled": true ships the engine on, and the January date gate keeps every page exactly as it is today until Jan 1 2027 00:00 CT. Before Jan 1 the engine adds no nodes and loads no art.
   ?janroll=1 forces it on and ?janroll=0 forces it off, for QA only. Full slot list: janroll1/PRISM-SPEC.md.
   Model (decision relayed by Wright, Dec 23 12:58 PM CT): Prism's 5 time-of-day states, 4 January weeks, opaque per-phase bg
   scenes as the crossfaded base, parallax layers on top, positioned week sprites as delivered. */
(function (g) {
  "use strict";
  var D = "assets/month-theme/january/";
  var PHASES = ["morning", "day", "afterschool", "evening", "night"];
  function L(id, file, depth, o) {
    o = o || {};
    return { id: id, src: D + file, depth: depth, ready: true, kind: o.kind || "scene",
             alpha: o.alpha !== false, blend: o.blend || "normal", drift: o.drift || 0 };
  }
  /* positioned sprite as delivered by Prism: x/y/w/h in 1920x1080 design pixels (w/h null = natural size).
     week: show only in that January week (Prism swaps the sprite each week); fromWeek: show from that week on. */
  function S(id, file, x, y, w, h, o) {
    o = o || {};
    var s = { id: id, type: "sprite", src: D + file, x: x, y: y, w: w, h: h, depth: o.depth == null ? 0.6 : o.depth,
              ready: true, anchor: o.anchor || "topleft" };
    if (o.week) s.week = o.week;
    if (o.fromWeek) s.fromWeek = o.fromWeek;
    if (o.disc) s.disc = true;
    return s;
  }
  function bgSet(prefix, have) {
    var o = {};
    PHASES.forEach(function (p) { o[p] = { src: D + "bg/" + prefix + "-" + p + ".webp", ready: true, delivered: true }; });
    return o;
  }
  function lights(scene) {
    var o = {};
    PHASES.forEach(function (p) { o[p] = { src: D + "jan-" + scene + "-light-" + p + "-1920x1080.webp", ready: true }; });
    return o;
  }
  function wallSprites() {
    var out = [];
    var smH = [176, 214, 218, 236];
    for (var w = 1; w <= 4; w++) {
      /* Prism: snowman centred at x 665, bottom at y 878; feeder at (500, 318), height 224 (232 in week 4) */
      out.push(S("snowman-w" + w, "sprites/snowman-" + w + ".webp", 665, 878, null, smH[w - 1], { week: w, anchor: "bottomcenter", depth: 0.6 }));
      out.push(S("feeder-w" + w, "sprites/feeder-" + w + ".webp", 500, 318, null, w === 4 ? 232 : 224, { week: w, depth: 0.6 }));
    }
    return out;
  }
  function kidSprites(k) {
    var out = [];
    var smH = [86, 104, 108, 114];
    for (var w = 1; w <= 4; w++) {
      /* Prism: snowman centred at x 808, bottom 4 px above the frame bottom (y 1076) */
      out.push(S("snowman-w" + w, "sprites/snowman-" + w + ".webp", 808, 1076, null, smH[w - 1], { week: w, anchor: "bottomcenter", depth: 0.6 }));
    }
    if (k === "hayes") out.push(S("basketball", "sprites/basketball.webp", 1300, 954, 118, 118, { depth: 0.6 }));
    if (k === "harris") out.push(S("soccerball", "sprites/soccerball.webp", 1392, 920, 146, 146, { depth: 0.6 }));
    return out;
  }
  function wallScene(name) {
    return {
      size: [1920, 1080],
      base: "bg",
      bg: bgSet("wall-hero", PHASES),
      layers: [
        L("sky",      "layers/wall/1-sky.webp",   0.00, { alpha: false }),
        L("far",      "layers/wall/2-far.webp",   0.15),
        L("mid",      "layers/wall/3-mid.webp",   0.35),
        L("near",     "layers/wall/4-near.webp",  0.60),
        L("glow",     "layers/wall/glow.webp",    0.35, { kind: "glow", blend: "screen" }),
        L("snowfar",  "layers/snow-far.webp",     0.25, { kind: "ambient", drift: 1 }),
        L("snownear", "layers/snow-near.webp",    0.90, { kind: "ambient", drift: 1 }),
        L("motes",    "layers/motes-wheat.webp",  0.70, { kind: "ambient", drift: 1 })
      ],
      sprites: wallSprites(),
      lightGrades: false,
      lights: lights(name)
    };
  }
  function kidScene(k) {
    var mote = { ainsley: "plum", hayes: "green", harris: "blue" }[k];
    return {
      size: [1920, 1080],
      base: "bg",
      bg: bgSet("kid-" + k + "-world", ["afterschool", "evening"]),
      layers: [
        L("sky",      "layers/" + k + "/1-sky.webp", 0.00, { alpha: false }),
        L("far",      "layers/" + k + "/2-far.webp", 0.15),
        L("mid",      "layers/" + k + "/3-mid.webp", 0.35),
        L("near",     "layers/" + k + "/4-near.webp", 0.60),
        L("glow",     "layers/" + k + "/glow.webp",  0.50, { kind: "chore", blend: "screen" }),
        L("snowfar",  "layers/snow-far.webp",        0.25, { kind: "ambient", drift: 1 }),
        L("snownear", "layers/snow-near.webp",       0.90, { kind: "ambient", drift: 1 }),
        L("motes",    "layers/motes-" + mote + ".webp", 0.70, { kind: "ambient", drift: 1 })
      ],
      sprites: kidSprites(k),
      lightGrades: false,
      lights: lights(k)
    };
  }
  g.JANROLL1 = {
    stamp: "JANROLL1",
    enabled: true,
    tz: "America/Chicago",
    theme: { start: "2027-01-01T00:00:00-06:00", end: "2027-02-01T00:00:00-06:00" },
    /* 4 January weeks: days 1-7 = week 1, 8-14 = week 2, 15-21 = week 3, 22-31 = week 4 (Prism). */
    weekStarts: [1, 8, 15, 22],
    /* Prism's 5 time-of-day states, America/Chicago wall clock; each runs from "from" (HH:MM) to the next.
       Prism keys morning to sunrise-45 min and evening to sunset+10 min; January 2027 sunrise is 07:37-07:38 and
       sunset 17:06-17:27 (Prism almanac), so fixed 06:53 and 17:20 are used. */
    phases: [
      { id: "night",       from: "00:00" },
      { id: "morning",     from: "06:53" },
      { id: "day",         from: "10:00" },
      { id: "afterschool", from: "15:00" },
      { id: "evening",     from: "17:20" },
      { id: "night",       from: "20:30" }
    ],
    phaseFadeMs: 1500,
    fadeMs: 1200,
    attract: {
      show: "2027-01-01T15:00:00-06:00",
      hide: "2027-01-01T18:00:00-06:00",
      line: "Welcome home",
      names: ["Ainsley", "Hayes", "Harris"],
      sub: "Happy New Year",
      fadeMs: 900,
      revealStepMs: 700,
      /* auto-return to the board after the reveal settles (Prism: ~10-12 s) */
      settleMs: 11000,
      /* kid boards show their own welcome-home reveal with their own name (Prism) */
      onKidBoards: true
    },
    colors: { ainsley: "#8a6394", hayes: "#3f8b71", harris: "#42679a", neutral: "#c4b49a" },
    scenes: {
      wall: wallScene("wall"),
      home: wallScene("home"),
      ainsley: kidScene("ainsley"),
      hayes: kidScene("hayes"),
      harris: kidScene("harris"),
      /* welcome-home scene: delivered by Prism Dec 23 2026 */
      attract: {
        size: [1920, 1080],
        base: "layers",
        layers: [
          L("sky",   "jan-welcome-l0-sky-1920x1080.webp",   0.00, { alpha: false }),
          L("far",   "jan-welcome-l1-far-1920x1080.webp",   0.20),
          L("mid",   "jan-welcome-l2-mid-1920x1080.webp",   0.45),
          L("near",  "jan-welcome-l3-near-1920x1080.webp",  0.75),
          L("spark", "jan-welcome-l4-spark-1920x1080.webp", 1.00, { blend: "screen", drift: 1 })
        ],
        sprites: [],
        lightGrades: true,
        lights: lights("welcome")
      }
    },
    /* kid header bands: delivered by Prism Dec 23 2026 */
    headers: {
      ainsley: { src: D + "jan-header-ainsley-1920x160.webp", w: 1920, h: 160, ready: true },
      hayes:   { src: D + "jan-header-hayes-1920x160.webp",   w: 1920, h: 160, ready: true },
      harris:  { src: D + "jan-header-harris-1920x160.webp",  w: 1920, h: 160, ready: true }
    }
  };
})(window);
