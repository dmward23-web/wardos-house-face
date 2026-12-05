#!/usr/bin/env node
/**
 * GATE 3 — overlap, clip, and ellipsis.
 * Phone: 440×956 CSS pixels, deviceScaleFactor 3 (Dan's iPhone).
 * Wall: 1080×1920.
 * Any hit fails the build. house-face-qa.yml is a different workflow and stays as it is.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

function loadPuppeteer() {
  const roots = [];
  if (process.env.NODE_PATH) roots.push(...process.env.NODE_PATH.split(":"));
  roots.push("/tmp/ori-qa/node_modules", path.join(path.dirname(fileURLToPath(import.meta.url)), "../../node_modules"));
  for (const root of roots) {
    const pkg = path.join(root, "puppeteer-core/package.json");
    if (!fs.existsSync(pkg)) continue;
    return createRequire(pkg)("puppeteer-core");
  }
  throw new Error("puppeteer-core is not installed");
}
const puppeteer = loadPuppeteer();

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PAGES = ["sheet-index.html", "month.html", "sheet-lights.html"];
let PORT = Number(process.env.ORI_QA_PORT || 0);   /* QAFIX1 · 0 = a kernel-picked free port (a fixed 8773 collided with any other GATE3 run on the box) */

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/local/bin/google-chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium"
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error("Chrome not found. Set CHROME_PATH.");
}

/* LIVEWX2B G3WX · the boards are /wx-only, so the gate's static server answers /wx with a SYNTHETIC reading (no location: no
   sky cell, no lat/lon), built through the canonical livewx-core toLiveWx so the reply carries the full LiveWx shape incl. code */
const WXCORE = createRequire(path.join(ROOT, "livewx-core.js"))(path.join(ROOT, "livewx-core.js"));
function wxStub() {
  const ts = Date.now(), raw = { current: { time: new Date(ts).toISOString().slice(0, 16), interval: 900, temperature_2m: 11.5, dew_point_2m: 6, precipitation: 0, rain: 0, showers: 0,
    snowfall: 0, weather_code: 3, cloud_cover: 72, wind_speed_10m: 14, wind_gusts_10m: 26, wind_direction_10m: 225, visibility: 24000, is_day: 0 },
    minutely_15: {}, hourly: {}, daily: { temperature_2m_max: [15], temperature_2m_min: [7] } };
  return { livewx: WXCORE.toLiveWx(WXCORE.parse(raw), ts, false, ts), raw, ts, stale: false, ageMin: 0 };
}
function startServer() {
  const types = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".webp": "image/webp",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf"
  };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/wx") { res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(wxStub())); return; }
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.join(ROOT, path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, ""));
    if (!file.startsWith(ROOT)) {
      res.writeHead(403);
      res.end();
      return;
    }
    fs.readFile(file, (err, buf) => {
      if (err) {
        res.writeHead(404);
        res.end("missing");
        return;
      }
      res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
      res.end(buf);
    });
  });
  return new Promise((resolve, reject) => { server.once("error", reject); server.listen(PORT, "127.0.0.1", () => { PORT = server.address().port; resolve(server); }); });
}

const SCAN = `(() => {
  const hits = [];
  function shown(el) {
    if (!el || el.closest("[hidden]")) return false;
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width >= 1 && r.height >= 1;
  }
  function ownText(el) {
    let t = "";
    for (const n of el.childNodes) if (n.nodeType === 3) t += n.nodeValue || "";
    return t.replace(/\\s+/g, " ").trim();
  }
  function inView(el) {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight;
  }
  function plateOpaque(el) {
    let n = el;
    while (n && n !== document.documentElement) {
      const bg = getComputedStyle(n).backgroundColor || "";
      const m = bg.match(/rgba?\\(([^)]+)\\)/);
      if (m) {
        const p = m[1].split(",").map((s) => parseFloat(s));
        const a = p.length >= 4 ? p[3] : 1;
        if (a >= 0.82) return true;
      }
      n = n.parentElement;
    }
    return false;
  }
  function scanHere(tag) {
    const els = document.body.querySelectorAll("*");
    for (const el of els) {
      if (!shown(el)) continue;
      const text = ownText(el);
      if (text && inView(el) && (/\\u2026/.test(text) || /\\.{3}/.test(text))) {
        hits.push(tag + " ellipsis text <" + el.tagName.toLowerCase() + "." + (el.className && el.className.baseVal === undefined ? String(el.className).slice(0, 40) : "") + "> " + text.slice(0, 80));
      }
      if (text && inView(el)) {
        const s = getComputedStyle(el);
        const clamped = s.webkitLineClamp && s.webkitLineClamp !== "none";
        const ell = s.textOverflow === "ellipsis" || clamped;
        if (ell && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
          hits.push(tag + " truncated <" + (el.className && String(el.className).slice(0, 40)) + "> " + text.slice(0, 60));
        }
        const rects = el.getClientRects();
        for (const box of rects) {
          if (box.width < 1 || box.height < 1) continue;
          if (box.bottom < 0 || box.top > innerHeight) continue;
          if (box.left < -1 || box.right > innerWidth + 1) {
            hits.push(tag + " clipped x=" + Math.round(box.left) + ".." + Math.round(box.right) + " vw=" + innerWidth + " <" + String(el.className).slice(0, 40) + "> " + text.slice(0, 60));
            break;
          }
        }
      }
      if (text && inView(el)) {
        let n = el.parentElement;
        while (n && n !== document.body) {
          const s = getComputedStyle(n);
          const oy = s.overflowY === "hidden" || s.overflow === "hidden";
          const ox = s.overflowX === "hidden" || s.overflow === "hidden";
          if ((ox || oy) && n.scrollHeight > n.clientHeight + 4) {
            const er = el.getBoundingClientRect();
            const nr = n.getBoundingClientRect();
            if (er.bottom > nr.bottom + 3 && er.top < nr.bottom) {
              hits.push(tag + " cut off inside <" + String(n.className).slice(0, 40) + "> " + text.slice(0, 60));
              break;
            }
          }
          n = n.parentElement;
        }
      }
    }
    document.querySelectorAll(".day .blk, .ori-ev, .ori-dom").forEach((el) => {
      if (!shown(el)) return;
      const cell = el.closest(".day, .ori-day");
      if (!cell) return;
      const a = el.getBoundingClientRect();
      const b = cell.getBoundingClientRect();
      if (a.right > b.right + 2 || a.left < b.left - 2 || a.bottom > b.bottom + 2) {
        hits.push(tag + " cell overflow <" + String(el.className).slice(0, 24) + "> " + ownText(el).slice(0, 60));
      }
    });
    const pills = [...document.querySelectorAll(".cmd-pill, .light-pad-src, .hub-lights-pill, .sp-pill, .light-pad-state, .hub-sw-stub-pill")].filter(shown);
    const controls = [...document.querySelectorAll(".cmd-rocker, .light-bright, input[type=range]")].filter(shown);
    for (const p of pills) {
      const a = p.getBoundingClientRect();
      for (const c of controls) {
        if (p.contains(c) || c.contains(p)) continue;
        const b = c.getBoundingClientRect();
        const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ix > 4 && iy > 4) {
          hits.push(tag + " pill over control " + (ownText(p) || p.className).toString().slice(0, 40));
        }
      }
    }
    const blob = document.body.innerText || "";
    if (/calendar through|empty = unknown|TABLET TEST|this device only/i.test(blob)) hits.push(tag + " debug copy still on screen");
    if (document.documentElement.classList.contains("ori-phone")) {
      const edge = 8;
      const atTop = window.scrollY < 2;
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - innerHeight);
      const atBot = window.scrollY >= maxScroll - 2;
      const nodes = document.querySelectorAll(".hdr-date-long, .hdr-date-time, .live-clock, .home-btn, .cbtn, .cmd-chip, .month-title, .mpill, .ori-ev, .ori-dom, .banner, .light-pad-name, .light-pad-src, .connect-title, .cmd-title, .banner-title, .hub-cam-label, .tile-label, .leaveby-dest, .leaveby .time, .who-up-name, .who-up-kicker, .ori-peek-card");
      nodes.forEach((el) => {
        if (!shown(el) || el.closest(".ori-pool-hit")) return;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || r.height > innerHeight * 0.92) return;
        if (r.bottom <= 0 || r.top >= innerHeight) return;
        const label = (ownText(el) || String(el.className || el.id || "").slice(0, 24)).slice(0, 48);
        if (r.left < edge) hits.push(tag + " edge-left " + Math.round(r.left) + " " + label);
        if (r.right > innerWidth - edge) hits.push(tag + " edge-right " + Math.round(innerWidth - r.right) + " " + label);
        if (atTop && r.top >= 0 && r.top < edge) hits.push(tag + " edge-top " + Math.round(r.top) + " " + label);
        if (atTop && r.top < 0 && r.bottom > edge) hits.push(tag + " cut-top " + label);
        if (atBot && r.bottom <= innerHeight && r.bottom > innerHeight - edge) hits.push(tag + " edge-bottom " + Math.round(innerHeight - r.bottom) + " " + label);
        if (atBot && r.bottom > innerHeight && r.top < innerHeight - edge && r.top >= 0) hits.push(tag + " cut-bottom " + label);
      });
    }
  }
  const peekBtn = document.querySelector(".ori-pool-hit");
  const peek = document.querySelector(".ori-peek");
  if (document.documentElement.classList.contains("ori-phone") && peekBtn && peek && peek.hidden) peekBtn.click();
  const ys = [0];
  const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
  if (max > 80) ys.push(Math.round(max * 0.5), max);
  for (const y of ys) {
    scrollTo(0, y);
    scanHere("y" + y);
  }
  scrollTo(0, 0);
  /* HUBNOCAM1 (Dec 5) · the hub no longer carries the camera deck; key the phone-hub checks on the hub page itself so they still run */
  if (document.documentElement.classList.contains("ori-phone") && (/\/(?:sheet-index|index)\.html$|\/$/.test(location.pathname) || document.getElementById("hub-cam-deck"))) {
    const marks = [];
    const lightsBar = document.getElementById("hub-lights-panel");
    if (lightsBar && shown(lightsBar)) hits.push("lights bar visible");
    ["header.hdr", "#hub-cam-deck", ".leaveby", "#hub-spotify-strip", ".who-up"].forEach((sel) => {
      const el = document.querySelector(sel);
      if (!el || !shown(el)) return;
      const r = el.getBoundingClientRect();
      marks.push({ name: sel, t: r.top + scrollY, b: r.bottom + scrollY, l: r.left, r: r.right });
    });
    document.querySelectorAll(".tile-grid > .tile").forEach((el, i) => {
      if (!shown(el)) return;
      const r = el.getBoundingClientRect();
      marks.push({ name: "tile" + i, t: r.top + scrollY, b: r.bottom + scrollY, l: r.left, r: r.right });
    });
    for (let i = 0; i < marks.length; i++) {
      for (let j = i + 1; j < marks.length; j++) {
        const a = marks[i], c = marks[j];
        const ox = Math.min(a.r, c.r) - Math.max(a.l, c.l);
        const oy = Math.min(a.b, c.b) - Math.max(a.t, c.t);
        if (ox > 8 && oy > 8) hits.push("overlap " + a.name + " x " + c.name);
      }
    }
    const canvas = document.querySelector("canvas.ori-path");
    if (canvas) {
      const ctx = canvas.getContext("2d");
      const pr = canvas.getBoundingClientRect();
      document.querySelectorAll("header.hdr, #hub-cam-deck, .leaveby, #hub-spotify-strip, .who-up, .tile-grid > .tile").forEach((el) => {
        if (!shown(el)) return;
        const r = el.getBoundingClientRect();
        const samples = [
          [r.left + r.width * 0.5, r.top + Math.min(r.height * 0.5, 36)],
          [r.left + 14, r.top + Math.min(r.height * 0.45, 28)],
          [r.right - 14, r.top + Math.min(r.height * 0.45, 28)]
        ];
        for (const pair of samples) {
          const x = Math.round(pair[0] - pr.left);
          const y = Math.round(pair[1] - pr.top);
          if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) continue;
          let px;
          try { px = ctx.getImageData(x, y, 1, 1).data; } catch (e) { continue; }
          if (px[3] > 12) {
            hits.push("path through card " + String(el.id || el.className || "card").slice(0, 40));
            break;
          }
        }
      });
    }
    if (peek && peek.classList.contains("is-open") && shown(peek)) {
      const a = peek.getBoundingClientRect();
      document.querySelectorAll(".hub-cam-label, .hub-cam-media-wrap").forEach((lab) => {
        if (!shown(lab)) return;
        const b = lab.getBoundingClientRect();
        const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ix > 2 && iy > 2) hits.push("peek covers " + (ownText(lab) || lab.className || "cam").toString().slice(0, 32));
      });
    }
  }
  document.querySelectorAll(".light-pad").forEach((el) => {
    if (!shown(el)) return;
    const bg = getComputedStyle(el).backgroundColor || "";
    const m = bg.match(/rgba?\\(([^)]+)\\)/);
    let alpha = 0;
    if (m) {
      const p = m[1].split(",").map((s) => parseFloat(s));
      alpha = p.length >= 4 ? p[3] : 1;
    }
    if (alpha < 0.82) hits.push("row missing plate " + (ownText(el) || "light").slice(0, 48));
  });
  if (document.documentElement.classList.contains("ori-phone")) {
    const texts = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let textNode;
    while ((textNode = walker.nextNode())) {
      const raw = (textNode.nodeValue || "").replace(/\\s+/g, " ").trim();
      if (raw.length < 2) continue;
      const parent = textNode.parentElement;
      if (!parent || !shown(parent) || parent.closest("script, style, [hidden], .ori-iris, .ori-arrive")) continue;
      const range = document.createRange();
      range.selectNodeContents(textNode);
      for (const box of range.getClientRects()) {
        if (box.width < 2 || box.height < 2) continue;
        if (box.bottom < 0 || box.top > innerHeight) continue;
        texts.push({ t: raw.slice(0, 42), l: box.left, r: box.right, top: box.top, b: box.bottom });
      }
      range.detach && range.detach();
    }
    let overlaps = 0;
    for (let i = 0; i < texts.length; i++) {
      for (let j = i + 1; j < texts.length; j++) {
        const a = texts[i], c = texts[j];
        const ix = Math.min(a.r, c.r) - Math.max(a.l, c.l);
        const iy = Math.min(a.b, c.b) - Math.max(a.top, c.top);
        if (ix > 3 && iy > 3) {
          overlaps++;
          if (overlaps <= 8) hits.push("text overlap \\"" + a.t + "\\" x \\"" + c.t + "\\"");
        }
      }
    }
    document.querySelectorAll(".ori-day").forEach((day) => {
      let prev = -1;
      let sawUntimed = false;
      const head = (day.querySelector(".ori-dom") || {}).textContent || "";
      day.querySelectorAll(".ori-ev").forEach((el) => {
        const text = (el.textContent || "").replace(/\\s+/g, " ").trim();
        const raw = el.getAttribute("data-min");
        if (/specials/i.test(text) && /\\d{1,2}:\\d{2}/.test(text)) hits.push("untimed special has a clock " + text.slice(0, 60));
        if (raw == null || raw === "") {
          sawUntimed = true;
          return;
        }
        if (sawUntimed) hits.push("untimed before timed " + head.trim() + " " + text.slice(0, 40));
        const mins = +raw;
        if (mins < prev) hits.push("day out of order " + head.trim() + " " + text.slice(0, 48));
        prev = mins;
      });
    });
    const allDayRows = {};
    document.querySelectorAll(".ori-day .ori-ev").forEach((el) => {
      const text = (el.textContent || "").replace(/\\s+/g, " ").trim();
      if (!/kids with dan|\b(?!ward\b)[a-z]+ kids\b|dan nashville|hayes bb|coach should reach|coach in/i.test(text)) return;
      allDayRows[text] = (allDayRows[text] || 0) + 1;
    });
    Object.keys(allDayRows).forEach((title) => {
      if (allDayRows[title] > 1) hits.push("all-day row repeats " + allDayRows[title] + " " + title.slice(0, 60));
    });
  }
  const pending = [...document.querySelectorAll(".light-pad.is-pending, .light-pad.is-need-connect, [data-unconnected-summary]")].filter(shown);
  if (pending.length > 1) hits.push("unconnected cards " + pending.length);
  pending.forEach((el) => {
    const name = el.querySelector(".light-pad-name");
    if (!name) return;
    const t = (name.textContent || "").replace(/\\s+/g, " ").trim();
    if (!t || /not connected yet/i.test(t)) hits.push("nameless unconnected card");
  });
  const unconnectedHits = ((document.body.innerText || "").match(/NOT CONNECTED YET/gi) || []).length;
  if (unconnectedHits > 1) hits.push("unconnected text repeated " + unconnectedHits);
  document.querySelectorAll("button, a, .ftr-chip, .home-btn").forEach((el) => {
    if (!shown(el)) return;
    const s = getComputedStyle(el);
    const bgm = (s.backgroundColor || "").match(/rgba?\\(([^)]+)\\)/);
    const fgm = (s.color || "").match(/rgba?\\(([^)]+)\\)/);
    if (!bgm || !fgm) return;
    const b = bgm[1].split(",").map((n) => parseFloat(n));
    const f = fgm[1].split(",").map((n) => parseFloat(n));
    const ba = b.length >= 4 ? b[3] : 1;
    if (ba < 0.85) return;
    if (b[0] >= 236 && b[1] >= 236 && b[2] >= 236 && f[0] <= 40 && f[1] <= 40 && f[2] <= 40) {
      hits.push("unstyled button " + (ownText(el) || el.getAttribute("aria-label") || el.className || el.tagName).toString().replace(/\\s+/g, " ").slice(0, 48));
    }
  });
  return [...new Set(hits)];
})()`;

function edgeRuns(png, label, dpr) {
  const tmp = "/tmp/ori-edge-" + label.replace(/[^\w.-]+/g, "-") + ".png";
  fs.writeFileSync(tmp, png);
  const edge = Math.max(4, Math.round(4 * (dpr || 1)));
  const py = [
    "from PIL import Image",
    "im = Image.open(" + JSON.stringify(tmp) + ").convert('RGB')",
    "w,h = im.size",
    "px = im.load()",
    "edge = " + edge,
    "minrun = max(24, int(h * 0.12))",
    "def pure(rgb):",
    "    r,g,b = rgb",
    "    if r==255 and g==255 and b==255: return 'white'",
    "    if r==0 and g==0 and b==0: return 'black'",
    "    return ''",
    "def run(xs, ys):",
    "    worst = {}",
    "    for x in xs:",
    "        name=''; count=0",
    "        for y in ys:",
    "            k = pure(px[x,y])",
    "            if k and k==name: count += 1",
    "            else:",
    "                if name and count>=minrun: worst[name]=max(worst.get(name,0), count)",
    "                name, count = k, (1 if k else 0)",
    "        if name and count>=minrun: worst[name]=max(worst.get(name,0), count)",
    "    return worst",
    "out=[]",
    "for side, xs in (",
    "    ('left', range(min(edge,w))),",
    "    ('right', range(max(0,w-edge), w)),",
    "):",
    "    bad=run(xs, range(h))",
    "    out += [f'{side} {k} run {v}' for k,v in bad.items()]",
    "print(' | '.join(out) if out else 'clean')"
  ].join("\n");
  const res = spawnSync("python3", ["-c", py], { encoding: "utf8" });
  return (res.stdout || "").trim() || ("error " + (res.stderr || "").slice(0, 180));
}

/* Straight luminance edges in the painting, outside the dark card plates.
   A mask leaves an ≥80px run at a hard jump, and those card borders are dilated
   out. A light wash on dark trees (the waystone sheen) sits ON a dark pixel, so
   that dilation hid a 100px edge. A second pass takes a ≥40px run at a lower
   jump when the bright side stays a flat wash for 12px inward. */
function seamRuns(file) {
  const py = [
    "import numpy as np",
    "from PIL import Image",
    "a = np.asarray(Image.open(" + JSON.stringify(file) + ").convert('RGB')).astype(np.float32)",
    "L = 0.2126*a[:,:,0] + 0.7152*a[:,:,1] + 0.0722*a[:,:,2]",
    "h,w = L.shape",
    "m = (L < 40).astype(np.int32)",
    "r = 3",
    "p = np.pad(m, ((r,r),(r,r)))",
    "c = np.cumsum(np.cumsum(p, 0), 1)",
    "k = 2*r",
    "cover = (c[k:k+h, k:k+w] - c[0:h, k:k+w] - c[k:k+h, 0:w] + c[0:h, 0:w]) > 0",
    "jump, minlen = 12, 80",
    "hits = []",
    "dv = np.abs(L[:,1:] - L[:,:-1])",
    "for x in range(1, w):",
    "    col = dv[:, x-1]",
    "    strong = (col >= jump) & ~(cover[:, x] | cover[:, x-1])",
    "    cur = 0",
    "    for v in strong:",
    "        cur = cur + 1 if v else 0",
    "        if cur == minlen: hits.append('V x%d len>=%d' % (x, minlen))",
    "dh = np.abs(L[1:, :] - L[:-1, :])",
    "for y in range(1, h):",
    "    row = dh[y-1]",
    "    strong = (row >= jump) & ~(cover[y] | cover[y-1])",
    "    cur = 0",
    "    for v in strong:",
    "        cur = cur + 1 if v else 0",
    "        if cur == minlen: hits.append('H y%d len>=%d' % (y, minlen))",
    "wjump, wlen, band = 6, 40, 12",
    "def wash(kind, idx, strong, bright):",
    "    cur = 0",
    "    for i, v in enumerate(strong):",
    "        if not v:",
    "            cur = 0",
    "            continue",
    "        cur += 1",
    "        if cur != wlen: continue",
    "        a0 = i",
    "        while a0 > 0 and strong[a0-1]: a0 -= 1",
    "        a1 = i",
    "        while a1+1 < len(strong) and strong[a1+1]: a1 += 1",
    "        slab = bright(a0, a1)",
    "        if slab is None: break",
    "        if kind == 'V': js = dv[a0:a1+1, idx-1]",
    "        else: js = dh[idx-1, a0:a1+1]",
    "        if 28 <= slab.mean() <= 80 and slab.std() <= 12 and js.std() <= 8:",
    "            hits.append('%s %s%d len>=%d' % (kind, 'x' if kind=='V' else 'y', idx, wlen))",
    "        break",
    "for x in range(1, w):",
    "    col = dv[:, x-1]",
    "    def bright(a0, a1, x=x):",
    "        if L[a0:a1+1, x].mean() >= L[a0:a1+1, x-1].mean():",
    "            if x+band > w: return None",
    "            return L[a0:a1+1, x:x+band]",
    "        if x-band < 0: return None",
    "        return L[a0:a1+1, x-band:x]",
    "    wash('V', x, col >= wjump, bright)",
    "for y in range(1, h):",
    "    row = dh[y-1]",
    "    def bright(a0, a1, y=y):",
    "        if L[y, a0:a1+1].mean() >= L[y-1, a0:a1+1].mean():",
    "            if y+band > h: return None",
    "            return L[y:y+band, a0:a1+1]",
    "        if y-band < 0: return None",
    "        return L[y-band:y, a0:a1+1]",
    "    wash('H', y, row >= wjump, bright)",
    "print(' | '.join(hits) if hits else 'clean')"
  ].join("\n");
  const res = spawnSync("python3", ["-c", py], { encoding: "utf8" });
  if (res.status !== 0) return "error " + (res.stderr || "").slice(0, 180);
  return (res.stdout || "").trim() || "error empty";
}

function analyzeVideo(file) {
  const W = 48, H = 104, FPS = 60;
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", [
      "-v", "error", "-i", file,
      "-vf", "fps=" + FPS + ",scale=" + W + ":" + H + ":flags=area",
      "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"
    ]);
    const chunks = [];
    let err = "";
    ff.stdout.on("data", (d) => chunks.push(d));
    ff.stderr.on("data", (d) => { err += d.toString(); });
    ff.on("close", (code) => {
      if (code !== 0) return reject(new Error(err || "ffmpeg exit " + code));
      const buf = Buffer.concat(chunks);
      const frame = W * H * 3;
      const n = Math.floor(buf.length / frame);
      const diffs = [];
      const lum = [];
      const veil = [];
      for (let i = 0; i < n; i++) {
        const a = i * frame;
        let lv = 0;
        let ls = 0;
        let s = 0;
        const b = a - frame;
        for (let p = 0; p < frame; p += 3) {
          const r = buf[a + p], g = buf[a + p + 1], bl = buf[a + p + 2];
          lv += r + g + bl;
          ls += 3;
          if (i > 0) s += Math.abs(r - buf[b + p]) + Math.abs(g - buf[b + p + 1]) + Math.abs(bl - buf[b + p + 2]);
        }
        lum.push(lv / ls);
        diffs.push(i > 0 ? s / frame : 0);
        let veilPx = 0;
        for (let p = 0; p < frame; p += 3) {
          const r = buf[a + p], g = buf[a + p + 1], bl = buf[a + p + 2];
          if (Math.abs(r - 6) < 14 && Math.abs(g - 32) < 14 && Math.abs(bl - 24) < 14) veilPx++;
        }
        veil.push(veilPx / (W * H));
      }
      resolve({ n, fps: FPS, diffs, lum, veil, duration: n / FPS });
    });
  });
}

function reportVideo(info, failures) {
  const { diffs, lum, veil, fps } = info;
  const n = lum.length;
  const at = (sec) => Math.max(0, Math.min(diffs.length - 1, Math.round(sec * fps)));
  const idle = diffs.slice(at(0.4), at(2.4));
  const idleMean = idle.reduce((s, v) => s + v, 0) / Math.max(1, idle.length);
  const idleMax = idle.reduce((m, v) => Math.max(m, v), 0);
  console.log("  video idle 0.40-2.40s mean-diff " + idleMean.toFixed(2) + " max " + idleMax.toFixed(2) + " frames " + idle.length + " @" + fps + "fps");
  const MOTION_MIN = 0.8;
  if (idleMean < MOTION_MIN) failures.push("video idle mean-diff " + idleMean.toFixed(2) + " under " + MOTION_MIN);

  /* A page change is a hold on the flat veil colour (#062018, the same pixels
     the capture paints between documents), with a blend in and a blend out.
     A blend step moves the picture toward one colour, so its frame diff stays
     near the luminance change. Scrolls and the living map do not. */
  const JUMP_MAX = 16;
  function isHold(i) {
    return lum[i] < 22.5 && veil[i] > 0.92;
  }
  function isBlend(i) {
    if (i <= 0) return false;
    const dl = Math.abs(lum[i] - lum[i - 1]);
    if (diffs[i] < 2) return true;
    return dl > 0.35 && diffs[i] < dl * 1.45 + 2.4;
  }
  const holds = [];
  let start = -1;
  for (let i = 0; i < n; i++) {
    if (isHold(i)) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      holds.push([start, i - 1]);
      start = -1;
    }
  }
  if (start >= 0) holds.push([start, n - 1]);
  const pages = holds.filter((h) => (h[1] - h[0] + 1) / fps >= 0.12);
  console.log("  video page-changes " + pages.length + " jump-limit " + JUMP_MAX);
  pages.forEach((h, idx) => {
    let a = h[0];
    while (a > 1 && h[0] - a < fps * 0.9 && isBlend(a)) a--;
    let b = h[1];
    while (b < n - 1 && b - h[1] < fps * 0.9 && isBlend(b + 1)) b++;
    let peak = 0;
    let peakAt = a + 1;
    for (let i = a + 1; i <= b; i++) {
      if (diffs[i] > peak) { peak = diffs[i]; peakAt = i; }
    }
    const t0 = (a + 1) / fps;
    const t1 = b / fps;
    const dLum = (lum[b] - lum[Math.min(n - 1, a + 1)]);
    console.log(
      "  video veil " + (idx + 1) + " " + t0.toFixed(2) + "-" + t1.toFixed(2) +
      "s max-jump " + peak.toFixed(2) + " at " + (peakAt / fps).toFixed(2) +
      "s lum " + dLum.toFixed(1) + " hold " + (h[0] / fps).toFixed(2) + "-" + (h[1] / fps).toFixed(2) + "s"
    );
    if (peak > JUMP_MAX) failures.push("video veil " + (idx + 1) + " jump " + peak.toFixed(2) + " at " + (peakAt / fps).toFixed(2) + "s");
  });
  if (pages.length < 4) failures.push("video page-changes " + pages.length + " expected at least 4 veiled transitions");
}

async function prepare(page, file) {
  if (file.startsWith("sheet-index")) {
    await page.waitForFunction(() => {
      const t = document.querySelector("[data-live='leaveby-main'] .time, [data-live='leaveby-main'] .leaveby-dest");
      const wx = document.querySelector("#house-wx");
      const plate = wx ? (wx.innerText || "") : "";
      return t && (t.textContent || "").trim().length > 1 && /\d+°/.test(plate);
    }, { timeout: 20000, polling: 250 }).catch(() => {});
    await page.evaluate(() => {
      const b = document.querySelector(".ori-pool-hit");
      const p = document.querySelector(".ori-peek");
      if (b && p && !p.classList.contains("is-open")) b.click();
    });
    await new Promise((r) => setTimeout(r, 450));
  }
  if (file.startsWith("month")) {
    await page.waitForFunction(() => {
      const b = document.querySelector("[data-month-banner]");
      return b && (b.textContent || "").indexOf("Loading") < 0;
    }, { timeout: 20000, polling: 250 });
  }
  if (file.startsWith("sheet-lights")) {
    /* LIVEWX2B G3PAD · a readiness wait, not a check (the overlap/clip/ellipsis scan is unchanged): since LHVID1 the
       poster starts the embedded night scene when the loop video is missing, and under software WebGL its
       frames starve the lights board's first paint for 5-15 s on a loaded box (about 30 ms when the scene iframe is blocked).
       BGONCE1 (plate uploaded only on change) took desktop to about 0.2 s; phone stays about 3-5 s (shader cost), so 30 s, not 60 */
    await page.waitForFunction(() => document.querySelector(".light-pad"), { timeout: 30000, polling: 250 });
  }
  await new Promise((r) => setTimeout(r, 400));
}

async function main() {
  const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."), encoding: "utf8" });
  console.log("GATE3 head", (head.stdout || "").trim());
  const server = await startServer();
  const browser = await puppeteer.launch({
    executablePath: chromePath(),
    headless: "new",
    /* G3GL1 · the runner has no GPU. Without these two flags Chrome falls back to software WebGL on its own (deprecated
       path); after a few seconds of a WebGL board (sheet-spotify: ori scene + the MERGE1 night scene) that fallback
       stalls, and the next board's WebGL context blocks its main thread, so "load" never fires (sheet-status nav timeout
       on wall and wall-land since MERGE1). Asking for SwiftShader explicitly is the supported GPU-less setup.
       --enable-unsafe-swiftshader is acceptable ONLY because this gate loads loopback pages (this repo served on
       127.0.0.1 by startServer); software WebGL is not a sandbox boundary, so never reuse these args for a browser that
       opens third-party or internet pages. */
    /* QAFIX1 · on a loaded box a hidden headless tab is treated as backgrounded: Chrome stops its animation frames, so
       every rAF-polled waitForFunction stalled (month banner, light pads) and CDP calls such as newPage ran past
       puppeteer's 180 s default protocol timeout. Keep renderers foregrounded and give CDP a budget sized to the gate.
       (QAFIX1's --disable-gpu is gone: it forced the in-process software path G3GL1 replaces with SwiftShader.) */
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
      "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"],
    protocolTimeout: Number(process.env.GATE3_PROTOCOL_MS || 600000)
  });
  const failures = [];
  const views = [
    {
      name: "phone",
      width: 440,
      height: 956,
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      phone: true
    },
    {
      name: "wall",
      width: 1080,
      height: 1920,
      deviceScaleFactor: 1,
      isMobile: false,
      hasTouch: false,
      phone: false
    }
  ];
  try {
    /* FOLLOWUP5 · GATE3_KID_ONLY=1 runs only the notice section (quick local loop; the full gate stays the gate) */
    for (const view of process.env.GATE3_KID_ONLY === "1" ? [] : views) {
      const page = await browser.newPage();
      await page.setViewport(view);
      await page.evaluateOnNewDocument((strip) => {
        window.__veilLog = [];
        const sample = () => {
          if (window.__veilLog.length >= 600) return;
          if (strip) document.querySelectorAll(".ori-iris, .ori-arrive").forEach((el) => el.remove());
          let best = null;
          document.querySelectorAll(".ori-iris, .ori-arrive").forEach((el) => {
            const op = parseFloat(getComputedStyle(el).opacity) || 0;
            if (!best || op > best.op) best = { op: op, calm: el.getAttribute("data-calm"), fade: el.getAttribute("data-calm-fade"), veil: el.getAttribute("data-ori-veil"), name: el.className };
          });
          const row = { t: Math.round(performance.now()), present: !!best, op: best ? best.op : 0, calm: best ? best.calm : null, fade: best ? best.fade : null, veil: best ? best.veil : null, name: best ? best.name : "" };
          const prev = window.__veilLog[window.__veilLog.length - 1];
          if (!prev || prev.present !== row.present || prev.op !== row.op || prev.calm !== row.calm || prev.fade !== row.fade || prev.veil !== row.veil) window.__veilLog.push(row);
        };
        const mo = new MutationObserver(sample);
        const watch = () => {
          if (document.documentElement) mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });
        };
        watch();
        document.addEventListener("DOMContentLoaded", watch);
        const loop = () => { sample(); if (window.__veilLog.length < 600) requestAnimationFrame(loop); };
        requestAnimationFrame(loop);
      }, process.env.GATE3_STRIP_VEIL === "1");
      if (view.phone) {
        await page.evaluateOnNewDocument(() => {
          function arm() {
            var h = document.documentElement;
            if (h && h.classList) h.classList.add("ori-phone");
            var v = document.querySelector('meta[name="viewport"]');
            if (v && v.getAttribute("content") !== "width=device-width, initial-scale=1, viewport-fit=cover") {
              v.setAttribute("content", "width=device-width, initial-scale=1, viewport-fit=cover");
            }
          }
          arm();
          var mo = new MutationObserver(arm);
          mo.observe(document, { childList: true, subtree: true });
          document.addEventListener("DOMContentLoaded", function () { arm(); mo.disconnect(); });
        });
      }
      if (!view.phone) {
        await page.evaluateOnNewDocument(() => {
          var wall = { width: 1080, height: 1920, availWidth: 1080, availHeight: 1920, colorDepth: 24, pixelDepth: 24 };
          try { Object.defineProperty(window, "screen", { configurable: true, get: function () { return wall; } }); } catch (e) {}
        });
      }
      page.on("pageerror", (e) => console.log("PAGE", view.name, e.message));
      for (const file of PAGES) {
        const url = "http://127.0.0.1:" + PORT + "/" + file;
        console.log("check", view.name, file);
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
        await prepare(page, file);
        const hits = await page.evaluate((src) => (0, eval)(src), SCAN);
        if (hits.length) {
          for (const h of hits) failures.push(view.name + " " + file + " :: " + h);
        } else {
          console.log("  clean", view.name, file);
        }
        if (file === "sheet-index.html") {
          const plate = await page.evaluate(() => {
            const el = document.querySelector("#house-wx");
            return el ? (el.innerText || "").replace(/\s+/g, " ").trim() : "";
          });
          console.log("  weather", view.name, JSON.stringify(plate));
          if (!/\d+°/.test(plate)) failures.push(view.name + " weather plate missing temperature " + JSON.stringify(plate));
        }
        if (view.phone) {
          await page.evaluate(() => scrollTo(0, 0));
          const png = await page.screenshot({ type: "png" });
          const edge = edgeRuns(png, view.name + "-" + file + "-top", view.deviceScaleFactor);
          console.log("  edge", file, "top", edge);
          if (edge !== "clean") failures.push("edge " + view.name + " " + file + " top " + edge);
          if (file !== "sheet-index.html") {
            await page.evaluate(() => scrollTo(0, Math.max(0, document.documentElement.scrollHeight - innerHeight)));
            await new Promise((r) => setTimeout(r, 200));
            const pngBot = await page.screenshot({ type: "png" });
            const edgeBot = edgeRuns(pngBot, view.name + "-" + file + "-bot", view.deviceScaleFactor);
            console.log("  edge", file, "bottom", edgeBot);
            if (edgeBot !== "clean") failures.push("edge " + view.name + " " + file + " bottom " + edgeBot);
            await page.evaluate(() => scrollTo(0, 0));
          }
        }
      }
      if (view.phone) {
        /* P3 (Alfred, main live scan) · the leave checks poll up to ~2s for the veil instead of one read after a fixed sleep.
           Same bar (opacity >= 0.35, full size, displayed); a navigation mid-poll ends the poll and the last read is judged. */
        function veilOk(mid) {
          return !!(mid && mid.display !== "none" && mid.op >= 0.35 && mid.w >= view.width - 4 && mid.h >= view.height - 4);
        }
        async function veilAt(where, budget) {
          if (budget) {
            const t0 = Date.now();
            let mid = null;
            for (;;) {
              try {
                mid = await veilRead();
              } catch (err) {
                break;
              }
              if (veilOk(mid) || Date.now() - t0 >= budget) break;
              await new Promise((r) => setTimeout(r, 100));
            }
            if (!veilOk(mid)) failures.push("phone veil missing " + where + " " + JSON.stringify(mid) + " after " + (Date.now() - t0) + "ms");
            else console.log("  veil", where, mid.op.toFixed(2), "in", Date.now() - t0 + "ms");
            return;
          }
          return page.evaluate(() => new Promise((res) => {
            /* Count frames, not wall-clock milliseconds. On a throttled runner the first animation
               callback can already be later than 700 ms, which used to return the log while the iris
               was still in its 160 ms hold. The fade is the later sample. */
            let n = 0;
            const faded = () => {
              const log = window.__veilLog || [];
              const held = log.find((r) => r.present && r.op >= 0.35 && r.veil === "1" && r.calm == null);
              if (!held) return false;
              return log.some((r) => r.t > held.t && (!r.present || r.op < held.op - 0.15));
            };
            const step = () => {
              n += 1;
              if (faded() || n >= 40) return res(window.__veilLog || []);
              requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
          })).then((log) => {
            /* data-calm stays null. That attribute is the leave iris from house-ori-calm.js, and location.replace
               starts a fresh document. The arrive veil is data-ori-veil, held near opacity 1, then faded. The log
               is taken from first paint, so a slow gate read cannot miss the 160 ms hold. */
            const rows = Array.isArray(log) ? log : [];
            const held = rows.filter((r) => r.present && r.op >= 0.35 && r.veil === "1" && r.calm == null);
            const fade = rows.findIndex((r, i) => i > 0 && held.length && r.t > held[0].t && (!r.present || r.op < held[0].op - 0.15));
            console.log("  veil", where, "iris hold/fade (e)", "log", rows.length, "held", held.length, "calm=null", "fadeAt", fade);
            if (!held.length || fade < 0) failures.push("phone veil missing " + where + " log " + JSON.stringify({ n: rows.length, held: held.length, fade: fade, tail: rows.slice(-3) }));
          });
        }
        function veilRead() {
          return page.evaluate(() => {
            const root = document.documentElement;
            const held = root.classList.contains("ori-arriving") || root.classList.contains("ori-held");
            let best = null;
            document.querySelectorAll(".ori-iris, .ori-arrive").forEach((el) => {
              const s = getComputedStyle(el);
              const op = parseFloat(s.opacity) || 0;
              const r = el.getBoundingClientRect();
              if (!best || op > best.op) best = { op: op, w: r.width, h: r.height, display: s.display, name: el.className, fade: el.getAttribute("data-calm-fade"), calm: el.getAttribute("data-calm"), veil: el.getAttribute("data-ori-veil") };
            });
            if (best && best.op >= 0.35) return best;
            if (held) return { op: 1, w: innerWidth, h: innerHeight, display: "pseudo", name: "held" };
            return best;
          });
        }
        console.log("check phone veil");
        await page.goto("http://127.0.0.1:" + PORT + "/sheet-index.html", { waitUntil: "domcontentloaded", timeout: 90000 });
        await prepare(page, "sheet-index.html");
        await page.evaluate(() => {
          const a = document.querySelector("a.tile.month");
          if (a) a.click();
        });
        await veilAt("home-to-month", 2000);
        await page.waitForFunction(() => /month\.html/.test(location.pathname) && document.documentElement.getAttribute("data-ori-veil") === "1", { timeout: 8000, polling: 250 }).catch((err) => console.log("  arrive-month wait", err.message));
        await veilAt("arrive-month");
        await page.evaluate(() => history.back());
        await page.waitForFunction(() => /sheet-index\.html/.test(location.pathname), { timeout: 8000, polling: 250 }).catch((err) => {
          failures.push("phone back did not return home " + err.message);
        });
        await new Promise((r) => setTimeout(r, 160));
        await veilAt("back-home");
        await page.goto("http://127.0.0.1:" + PORT + "/sheet-index.html", { waitUntil: "domcontentloaded", timeout: 90000 });
        await prepare(page, "sheet-index.html");
        await page.evaluate(() => {
          const a = document.querySelector("a.hub-lights-more");
          if (a) a.click();
        });
        await veilAt("home-to-lights", 2000);
        await page.waitForFunction(() => /sheet-lights\.html/.test(location.pathname) && document.documentElement.getAttribute("data-ori-veil") === "1", { timeout: 8000, polling: 250 }).catch((err) => console.log("  arrive-lights wait", err.message));
        await veilAt("arrive-lights");
      }
      await page.close();
    }
    if (process.env.GATE3_VEIL_ONLY === "1") {
      if (failures.length) {
        console.log("GATE 3 FAIL " + failures.length);
        for (const f of failures) console.log(" - " + f);
        process.exitCode = 1;
      } else console.log("GATE 3 PASS");
      return;
    }
    /* FOLLOWUP3 · kid pages on phones, unpaired: the pairing chip must not cover any visible control or text
       (name, sound toggle, clock). Only what is really on top at that point counts (hit test). */
    /* FOLLOWUP5/6 · the notice must never cover content. Phones (440, 390): sheet-dan and the three kid worlds every
       10px of scroll (the -pre-theme copies at rest, 50% and bottom). Wall (1080x1920 and 1920x1080): every board,
       every 10px where the page scrolls. Kid worlds again with the My Week drawer open and with kid-world.js blocked
       (classic page). One paint-order probe (below) covers text, tap-through or not, and controls. */
    const KID_PAGES = ["kid-hayes.html", "kid-harris.html", "kid-ainsley.html", "kid-hayes-pre-theme.html", "kid-harris-pre-theme.html", "kid-ainsley-pre-theme.html", "sheet-dan.html"];
    /* FOLLOWUP6 · every board (all top-level pages) on both wall shapes, every 10px where the page scrolls */
    const ALL_BOARDS = fs.readdirSync(ROOT).filter((f) => /\.html$/.test(f)).sort();
    const KID_SIZES = [
      { name: "440", width: 440, height: 956, deviceScaleFactor: 1, isMobile: true, hasTouch: true, pages: KID_PAGES },
      { name: "390", width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true, pages: KID_PAGES },
      { name: "wall", width: 1080, height: 1920, deviceScaleFactor: 1, isMobile: false, hasTouch: false, pages: ALL_BOARDS },
      { name: "wall-land", width: 1920, height: 1080, deviceScaleFactor: 1, isMobile: false, hasTouch: false, pages: ALL_BOARDS }
    ];
    if (process.env.GATE3_SIZES) { const keep = process.env.GATE3_SIZES.split(","); KID_SIZES.splice(0, KID_SIZES.length, ...KID_SIZES.filter((z) => keep.includes(z.name))); }
    let noticeCovers = 0;
    for (const size of KID_SIZES) {
      /* FOLLOWUP6 · a board that never answers (a modal dialog, a hung main thread) must not stall the gate: dialogs are
         dismissed, and a board that takes longer than GATE3_PAGE_MS (default 15 min) fails as timed out and gets a
         fresh tab */
      const newTab = async () => {
        const t = await browser.newPage();
        t.on("dialog", (d) => d.dismiss().catch(() => {}));
        await t.setViewport({ width: size.width, height: size.height, deviceScaleFactor: size.deviceScaleFactor, isMobile: size.isMobile, hasTouch: size.hasTouch });
        return t;
      };
      let page = await newTab();
      /* GATE3_PAGES=a.html,b.html scopes a local loop to some boards (the full gate stays the gate) */
      const only = process.env.GATE3_PAGES ? process.env.GATE3_PAGES.split(",") : null;
      for (const file of size.pages.filter((f) => !only || only.includes(f))) {
        console.log("check kid chip", size.name, file);
        let timedOut = false;
        const dog = setTimeout(() => { timedOut = true; page.close().catch(() => {}); }, Number(process.env.GATE3_PAGE_MS || 900000));
        try {
        await page.goto("http://127.0.0.1:" + PORT + "/" + file, { waitUntil: "domcontentloaded", timeout: 90000 }); await new Promise((r) => setTimeout(r, 3000)); /* HALLOWEEN1 G3LOAD: wall sheet-status/today never fire load */
        await new Promise((r) => setTimeout(r, 3000));
        /* PFFLAG2 (0011, Alfred 0010 #6 / Atlas 3:31 PM Dec 4): the three notice probes (cover sweep, chip-to-badge gap, open
           drawer) looked for [data-private-feed-flag], which nothing writes (0 on every route), so they measured nothing. They
           now look at the one chip private-feed.js builds, .pf-flag--pair (the PFCHIP1 chip; there is no #wardos-pair-chip id). */
        const probe = () => page.evaluate(() => {
          /* FOLLOWUP6 · paint-order probe. With every element taking hits for a moment, elementsFromPoint gives the
             full stack at a point, top first. On a grid over the notice (every 6px), anything painted BELOW the notice
             that is content counts as covered: a text box at that point (any visible text, tap-through or not) or a
             control (button, link, input, image). Hidden content (display:none, visibility:hidden, opacity 0, clipped
             away by an ancestor) is skipped; background canvases are not content. */
          const c = document.querySelector(".pf-flag--pair");
          if (!c || getComputedStyle(c).display === "none") return { chip: false, hits: [] };
          const cr = c.getBoundingClientRect();
          if (cr.width < 2 || cr.height < 2) return { chip: false, hits: [] };
          const hits = [];
          const memo = new Map();
          const shown = (el) => {
            if (memo.has(el)) return memo.get(el);
            let ok = getComputedStyle(el).visibility !== "hidden";
            for (let a = el; ok && a && a !== document.documentElement; a = a.parentElement) {
              const s = getComputedStyle(a);
              if (s.display === "none" || parseFloat(s.opacity) === 0) ok = false;
              else if ((s.position === "absolute" || s.position === "fixed") && /rect\(\s*0px,?\s*0px,?\s*0px,?\s*0px\s*\)/.test(s.clip || "")) ok = false;
              else if (s.clipPath && /inset\(\s*50%/.test(s.clipPath)) ok = false;
            }
            memo.set(el, ok);
            return ok;
          };
          const inClip = (el, x, y) => {
            for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
              const s = getComputedStyle(a);
              if (/(hidden|clip|scroll|auto)/.test(s.overflowX + s.overflowY)) { const b = a.getBoundingClientRect(); if (x < b.left || x > b.right || y < b.top || y > b.bottom) return false; }
            }
            return true;
          };
          const textAt = (el, x, y) => {
            for (const n of el.childNodes) {
              if (n.nodeType !== 3 || !n.nodeValue.trim()) continue;
              const rg = document.createRange(); rg.selectNodeContents(n);
              for (const r of rg.getClientRects()) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return n.nodeValue.trim();
            }
            return null;
          };
          const lock = document.createElement("style");
          lock.textContent = "*{pointer-events:auto!important}";
          document.head.appendChild(lock);
          const seen = new Set();
          try {
            for (let y = cr.top + 3; y < cr.bottom - 2; y += 6) {
              for (let x = cr.left + 3; x < cr.right - 2; x += 6) {
                if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
                const stack = document.elementsFromPoint(x, y);
                const at = stack.findIndex((e) => e === c || c.contains(e));
                if (at < 0) continue; /* something paints over the notice here: the notice covers nothing at this point */
                for (const e of stack.slice(at + 1)) {
                  if (c.contains(e) || e === document.body || e === document.documentElement || /^(CANVAS|svg|VIDEO)$/i.test(e.tagName)) continue;
                  if (seen.has(e) || !shown(e)) continue;
                  const t = textAt(e, x, y);
                  const ctl = !t && /^(BUTTON|A|INPUT|SELECT|TEXTAREA|IMG)$/.test(e.tagName) && (e.tagName !== "A" || (e.textContent || "").trim() || e.querySelector("img"));
                  if (!t && !ctl) continue;
                  if (!inClip(e, x, y)) continue;
                  seen.add(e);
                  hits.push("under notice " + String(e.className && e.className.baseVal === undefined ? e.className : e.tagName).split(" ")[0].slice(0, 24) + " " + (t || e.getAttribute("aria-label") || (e.textContent || "").trim() || e.tagName).slice(0, 20));
                }
              }
            }
          } finally { lock.remove(); }
          return { chip: true, hits, onScreen: cr.bottom > 0 && cr.top < innerHeight && cr.right > 0 && cr.left < innerWidth };
        });
        const dense = !size.isMobile || file === "sheet-dan.html" || /^kid-(hayes|harris|ainsley)\.html$/.test(file);
        /* FOLLOWUP6 · a board that keeps the page still and scrolls an inner box (body overflow hidden) is swept on
           its largest visible inner scroller instead, so "every 10px where the page scrolls" holds there too */
        await page.evaluate(() => {
          window.__g3s = null;
          if (document.documentElement.scrollHeight - innerHeight > 0) return;
          let best = null, area = 0;
          for (const e of document.querySelectorAll("body *")) {
            const s = getComputedStyle(e);
            if (!/(auto|scroll)/.test(s.overflowY) || e.scrollHeight - e.clientHeight < 10 || s.display === "none" || s.visibility === "hidden") continue;
            const r = e.getBoundingClientRect(); const a = r.width * r.height;
            if (a > area) { area = a; best = e; }
          }
          window.__g3s = best;
        });
        const sweep = async (state) => {
          const max = await page.evaluate(() => window.__g3s ? Math.max(0, window.__g3s.scrollHeight - window.__g3s.clientHeight) : Math.max(0, document.documentElement.scrollHeight - innerHeight));
          const stops = [0];
          if (dense) { for (let y = 10; y < max; y += 10) stops.push(y); if (max > 0) stops.push(max); }
          else if (max >= 40) stops.push(Math.round(max * 0.5), max);
          const out = { chipSeen: false, onScreen: false, hits: [], probes: 0, max };
          const seen = new Set();
          for (const y of stops) {
            /* FOLLOWUP6 · a busy animated board on a loaded box can take seconds per frame; the probe forces layout itself,
               so wait for two frames OR 60ms, whichever is first */
            await page.evaluate((v) => new Promise((ok) => { if (window.__g3s) window.__g3s.scrollTop = v; else scrollTo(0, v); requestAnimationFrame(() => requestAnimationFrame(ok)); setTimeout(ok, 60); }), y);
            if (!dense) await new Promise((r) => setTimeout(r, 250));
            const r = await probe(); out.probes++;
            /* FOLLOWUP6 · no notice on the board at the top means none at any scroll (it does not depend on scroll) */
            if (!r.chip && y === stops[0] && !out.chipSeen) break;
            if (r.chip) out.chipSeen = true;
            if (r.onScreen) out.onScreen = true;
            for (const h of r.hits) { if (seen.has(h)) continue; seen.add(h); out.hits.push(h + " (" + state + ", scroll " + y + "px)"); }
          }
          await page.evaluate(() => { if (window.__g3s) window.__g3s.scrollTop = 0; scrollTo(0, 0); });
          return out;
        };
        const res = await sweep("closed");
        console.log("  kid chip probes", size.name, file, res.probes, "max scroll", res.max);
        if (res.chipSeen && res.max > 0) {
          /* report the visible gap between the in-flow chip and the fixed badge at the bottom of the page (margin is not the gap) */
          await page.evaluate((v) => new Promise((ok) => { scrollTo(0, v); requestAnimationFrame(() => requestAnimationFrame(ok)); }), res.max);
          const gap = await page.evaluate(() => {
            const c = document.querySelector(".pf-flag--pair");
            const b = [...document.querySelectorAll("body *")].find((e) => getComputedStyle(e).position === "fixed" && /this device only/.test(e.textContent || ""));
            if (!c || !b || getComputedStyle(c).position === "fixed" || getComputedStyle(b).display === "none") return null;
            return Math.round(b.getBoundingClientRect().top - c.getBoundingClientRect().bottom);
          });
          if (gap !== null) console.log("  kid chip to badge gap at bottom", size.name, file, gap + "px");
          await page.evaluate(() => scrollTo(0, 0));
        }
        /* WGQUIET1 (Atlas P1, d8701b02) · no offline / pairing pill on any board: an unpaired kid page is silent and says so
           on <html data-feed-status="unpaired">. A visible pill is a failure (its cover probes still run); a page
           that does not report unpaired is a failure too. */
        const fst = await page.evaluate(() => document.documentElement.getAttribute("data-feed-status"));
        if (KID_PAGES.includes(file) && fst !== "unpaired") failures.push("kid page not reporting unpaired " + size.name + " " + file + " (" + fst + ")");
        /* PFFLAG2 (0011) · with the probes now real, the rule is the shipped one: WGQUIET1 (d8701b024, Oct 23) keeps every kid
           board silent, and HUBPAIR1 (433899614, Oct 24, "Dad screens say Needs pairing") shows the pairing chip on non-kid
           screens only (private-feed.js needsPairing() is false on a kid board). So a visible chip fails on a KID_PAGES board;
           on any other page it is the HUBPAIR1 nudge and must cover nothing (the cover sweeps above and below still fail it). */
        /* GATE3KID1 (0015, Alfred PR22 P2c via Atlas Dec 5): sheet-dan is Dad's screen, not a kid board, so it keeps the
           HUBPAIR1 chip (KIDCHIP4); it stays in KID_PAGES for the phone cover sweeps and the unpaired check only */
        if (res.chipSeen && KID_PAGES.includes(file) && file !== "sheet-dan.html") failures.push("WGQUIET1 pill visible " + size.name + " " + file);
        else if (res.chipSeen) console.log("  HUBPAIR1 chip shown (non-kid page)", size.name, file);
        if (res.hits.length) for (const h of res.hits) { noticeCovers++; failures.push("kid chip covers " + size.name + " " + file + " :: " + h); }
        else if (!res.chipSeen) console.log("  no notice", size.name, file);
        else console.log("  clean kid chip", size.name, file, res.onScreen ? "" : "(notice below a board that does not scroll: not on screen)");
        /* open My Week: the chip must not sit over the open drawer, nor over any text with the drawer open */
        const opened = await page.evaluate(() => { const b = document.querySelector("[data-kw-path]"); if (!b) return false; b.click(); return true; });
        if (opened) {
          await new Promise((r) => setTimeout(r, 600));
          const dr = await page.evaluate(() => {
            const d = document.getElementById("kw-cal");
            const c = document.querySelector(".pf-flag--pair");
            if (!d || d.hidden) return { open: false };
            if (!c || getComputedStyle(c).display === "none") return { open: true, over: false };
            const a = d.getBoundingClientRect(), b = c.getBoundingClientRect();
            const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            return { open: true, over: ix > 2 && iy > 2 };
          });
          if (dr.open && dr.over) failures.push("kid chip over open My Week drawer " + size.name + " " + file);
          if (dr.open) {
            const ro = await sweep("drawer open");
            for (const h of ro.hits) { noticeCovers++; failures.push("kid chip covers " + size.name + " " + file + " :: " + h); }
            if (!dr.over && !ro.hits.length) console.log("  clean kid drawer", size.name, file, "open", ro.probes, "probes");
          } else console.log("  clean kid drawer", size.name, file, "no drawer");
        }
        /* world off: if kid-world.js never runs, the classic page shows; the notice must still cover nothing */
        if (/^kid-(hayes|harris|ainsley)\.html$/.test(file)) {
          const block = (req) => (/\/kid-world\.js(\?|$)/.test(req.url()) ? req.abort() : req.continue());
          await page.setRequestInterception(true);
          page.on("request", block);
          try {
            await page.goto("http://127.0.0.1:" + PORT + "/" + file, { waitUntil: "domcontentloaded", timeout: 90000 }); await new Promise((r) => setTimeout(r, 3000)); /* HALLOWEEN1 G3LOAD: wall sheet-status/today never fire load */
            await new Promise((r) => setTimeout(r, 3000));
            const kwOn = await page.evaluate(() => document.body.classList.contains("kw-on"));
            const rw = await sweep("world off");
            if (kwOn) failures.push("kid world off did not take " + size.name + " " + file);
            for (const h of rw.hits) { noticeCovers++; failures.push("kid chip covers " + size.name + " " + file + " :: " + h); }
            if (!rw.hits.length) console.log("  clean kid chip world off", size.name, file, rw.probes, "probes, max scroll", rw.max);
          } finally {
            page.off("request", block);
            await page.setRequestInterception(false);
          }
        }
        } catch (e) {
          failures.push("notice check " + (timedOut ? "timed out" : "error") + " " + size.name + " " + file + " :: " + String(e && e.message || e).slice(0, 80));
          try { await page.close(); } catch { /* already closed */ }
          page = await newTab();
        } finally { clearTimeout(dog); }
      }
      await page.close();
    }
    console.log("notice covers " + noticeCovers + " (sizes " + KID_SIZES.map((z) => z.name).join(",") + ")");
  } finally {
    await browser.close();
    server.close();
  }
  const clip = process.env.ORI_CLIP || "/opt/cursor/artifacts/ori-run9/home-phone-overworld-hq.mp4";
  if (fs.existsSync(clip)) {
    console.log("check video", clip);
    try {
      const info = await analyzeVideo(clip);
      console.log("  video frames " + info.n + " duration " + info.duration.toFixed(2) + "s");
      reportVideo(info, failures);
    } catch (err) {
      failures.push("video analyze " + err.message);
    }
  } else if (process.env.ORI_REQUIRE_VIDEO === "1") {
    failures.push("video missing " + clip);
  } else {
    console.log("check video skipped (no clip yet)");
  }
  const stillDir = path.dirname(clip);
  const stills = [
    "home-map-phone.jpg", "pool-open-phone.jpg", "month-top-phone.jpg",
    "month-scrolled-phone.jpg", "lights-top-phone.jpg", "lights-bottom-phone.jpg"
  ];
  for (const name of stills) {
    const file = path.join(stillDir, name);
    if (!fs.existsSync(file)) {
      if (process.env.ORI_REQUIRE_VIDEO === "1") failures.push("still missing " + file);
      continue;
    }
    const edge = edgeRuns(fs.readFileSync(file), "still-" + name, 1);
    console.log("  still edge", name, edge);
    if (edge !== "clean") failures.push("still edge " + name + " " + edge);
    if (name === "home-map-phone.jpg") {
      const seams = seamRuns(file);
      console.log("  still seams", name, seams);
      if (seams !== "clean") failures.push("still seams " + name + " " + seams);
    }
  }
  if (failures.length) {
    console.error("GATE 3 FAIL " + failures.length);
    for (const f of failures) console.error(" - " + f);
    process.exit(1);
  }
  console.log("GATE 3 PASS");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
