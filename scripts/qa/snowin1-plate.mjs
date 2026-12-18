/* SNOWIN1 plate speck check (Atlas 6:32 PM Dec 15 2026, option (a) clean plate). Counts small moving bright blobs over the ROOM of a
   December plate: per frame, pixels that stand above both the 7-frame temporal median (same pixel, k-3..k+3) and the 5x5 spatial median of
   that frame, are near-neutral (snow/dust white, not the gold tree lights), sit outside the glass (Prism pane mask), the sill band and a
   dilated gold-light mask, grouped into 8-connected blobs of 1..16 px. Twinkling lights fall in the gold mask; grain and the slow camera push
   stay under the thresholds. The poster has no time axis: a blob there stands above the 7x7 spatial median instead.
   Decodes with /usr/bin/ffmpeg (raw rgb24 on a pipe, no temp files). Usage: node snowin1-plate.mjs <file.mp4|file.png> <mask.png> -> JSON. */
import { spawnSync } from "node:child_process";
import process from "node:process";

const W = 1920, H = 1080, NPX = W * H;
const SILL = [482, 765, 694, 706];
/* poster thresholds (tuned Dec 15 on the original f795c1ce: 640 blobs, and the clean poster: 11): excess over the 7x7 median, floor luma, max channel spread, max area, min peak */
const PE = 25, PL = 90, PN = 60, PA = 9, PK = 35;
export const LIMIT = { video: 20, poster: 40 };   /* poster: wall-strip + left-wall tophat blobs (Prism measure); original poster 418, Prism poster 12 */   /* green at or under: video blobs per frame, poster blobs */
function decode(file, args) {
  const r = spawnSync("/usr/bin/ffmpeg", ["-nostdin", "-loglevel", "error", ...args.pre, "-i", file, ...args.post, "-f", "rawvideo", "-pix_fmt", args.fmt, "-"], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error("ffmpeg " + file + ": " + String(r.stderr).slice(0, 200));
  return r.stdout;
}
function room(maskFile) {
  const m = decode(maskFile, { pre: [], post: ["-frames:v", "1"], fmt: "gray" }), out = new Uint8Array(NPX);
  for (let i = 0; i < NPX; i++) { const x = i % W, y = (i / W) | 0; out[i] = m[i] > 127 || (x >= SILL[0] && x < SILL[1] && y >= SILL[2] && y < SILL[3]) ? 0 : 1; }
  return out;
}
const lumOf = (rgb) => { const l = new Uint8Array(NPX); for (let i = 0; i < NPX; i++) l[i] = (rgb[i * 3] * 54 + rgb[i * 3 + 1] * 183 + rgb[i * 3 + 2] * 19) >> 8; return l; };
function goldMask(rgb, rad) { /* gold tree lights, dilated by rad (box) */
  const g = new Uint8Array(NPX), d = new Uint8Array(NPX);
  for (let i = 0; i < NPX; i++) { const r = rgb[i * 3], gg = rgb[i * 3 + 1], b = rgb[i * 3 + 2]; if (r > 170 && r - b > 60 && gg > 90) g[i] = 1; }
  const tmp = new Uint8Array(NPX);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y * W + x]) for (let dx = -rad; dx <= rad; dx++) { const xx = x + dx; if (xx >= 0 && xx < W) tmp[y * W + xx] = 1; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (tmp[y * W + x]) for (let dy = -rad; dy <= rad; dy++) { const yy = y + dy; if (yy >= 0 && yy < H) d[yy * W + x] = 1; }
  return d;
}
function spatialMedian(l, rad) { /* median of a (2rad+1)^2 box via a per-row histogram-free approach: sample the box sparsely (corners, edges, centre) */
  const out = new Uint8Array(NPX), v = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    v.length = 0;
    for (let dy = -rad; dy <= rad; dy += rad) for (let dx = -rad; dx <= rad; dx += rad) { const yy = Math.min(H - 1, Math.max(0, y + dy)), xx = Math.min(W - 1, Math.max(0, x + dx)); if (dx || dy) v.push(l[yy * W + xx]); }
    for (let dy = -1; dy <= 1; dy += 2) for (let dx = -1; dx <= 1; dx += 2) { const yy = Math.min(H - 1, Math.max(0, y + dy * 2)), xx = Math.min(W - 1, Math.max(0, x + dx * 2)); v.push(l[yy * W + xx]); }
    v.sort((a, b) => a - b); out[y * W + x] = v[v.length >> 1];
  }
  return out;
}
function blobs(cand, peak) { /* 8-connected blobs of 1..16 px whose peak excess is at least 25 */
  const seen = new Uint8Array(NPX), st = []; let n = 0;
  for (let i = 0; i < NPX; i++) {
    if (!cand[i] || seen[i]) continue;
    let area = 0, pk = 0; st.push(i); seen[i] = 1;
    while (st.length) { const j = st.pop(); area++; if (peak[j] > pk) pk = peak[j]; const x = j % W, y = (j / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const k = yy * W + xx; if (cand[k] && !seen[k]) { seen[k] = 1; st.push(k); } } }
    if (area <= (peak.va ? 16 : PA) && pk >= (peak.va ? 25 : PK)) n++;
  }
  return n;
}
/* Poster (Prism review, Dec 15 2026 9:28 PM: the old poster count, a sparse 7x7 median with peak >= 35, scored Wright's poster 11 although
   the wall and left wall still carried the specks, and it scores Prism's clean re-render 482 because it counts the tree lights). The poster
   count is now Prism's wall measure: white tophat with a 9x9 ellipse (grey = cv2 RGB2GRAY), threshold 10, 8-connected blobs of area <= 60 and
   at most 12x12, counted on the smooth interior wall strip x795-875 y20-420 and the dark left wall x20-200 y150-700. The poster has no time
   axis, so a still poster screen is counted the same way. */
const K9 = (() => { const rows = [1, 7, 7, 9, 9, 9, 7, 7, 1], k = []; for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (Math.abs(x - 4) <= (rows[y] - 1) / 2) k.push([x - 4, y - 4]); return k; })();
const WALLS = [[795, 20, 875, 420], [20, 150, 200, 700]];
const PT = 10;
function morph(l, dilate) {
  const o = new Float32Array(NPX);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = dilate ? -Infinity : Infinity;
    for (const [dx, dy] of K9) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const u = l[yy * W + xx]; v = dilate ? (u > v ? u : v) : (u < v ? u : v); }
    o[y * W + x] = v;
  }
  return o;
}
function posterWalls(file) {
  const rgb = decode(file, { pre: [], post: ["-frames:v", "1"], fmt: "rgb24" });
  if (rgb.length !== NPX * 3) throw new Error("poster is not 1920x1080: " + file);
  const l = new Float32Array(NPX);
  for (let i = 0; i < NPX; i++) l[i] = Math.round(rgb[i * 3] * 0.299 + rgb[i * 3 + 1] * 0.587 + rgb[i * 3 + 2] * 0.114);
  const op = morph(morph(l, false), true), cand = new Uint8Array(NPX);
  for (let i = 0; i < NPX; i++) if (l[i] - op[i] > PT) cand[i] = 1;
  const seen = new Uint8Array(NPX), st = [], out = { wallstrip: 0, leftwall: 0 };
  const names = ["wallstrip", "leftwall"];
  for (let i = 0; i < NPX; i++) {
    if (!cand[i] || seen[i]) continue;
    let area = 0, x0 = W, x1 = 0, y0 = H, y1 = 0; st.push(i); seen[i] = 1;
    while (st.length) {
      const j = st.pop(), x = j % W, y = (j / W) | 0; area++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const k = yy * W + xx; if (cand[k] && !seen[k]) { seen[k] = 1; st.push(k); } }
    }
    if (area > 60 || x1 - x0 + 1 > 12 || y1 - y0 + 1 > 12) continue;
    WALLS.forEach(([a, b, c, d], wi) => { if (x0 >= a && x1 < c && y0 >= b && y1 < d) out[names[wi]]++; });
  }
  const n = out.wallstrip + out.leftwall;
  return { kind: "poster", frames: 1, blobs: n, perFrame: n, wallstrip: out.wallstrip, leftwall: out.leftwall };
}
export function plateSpecks(file, maskFile) {
  const R = room(maskFile);
  if (/\.png$/i.test(file)) return posterWalls(file);
  let total = 0, frames = 0;
  for (const t of [2, 10, 18]) {
    const raw = decode(file, { pre: ["-ss", String(t)], post: ["-frames:v", "13"], fmt: "rgb24" }), F = [];
    for (let k = 0; (k + 1) * NPX * 3 <= raw.length; k++) F.push(raw.subarray(k * NPX * 3, (k + 1) * NPX * 3));
    if (F.length < 13) throw new Error("short decode at " + t);
    for (let k = 3; k < 10; k += 2) { total += temporal(F, k, R); frames++; }
  }
  return { kind: "video", frames: frames, blobs: total, perFrame: Math.round(total / frames) };
}
/* frame k of F (rgb24 1920x1080 buffers) against its 7-frame temporal median k-3..k+3 */
function temporal(F, k, R) {
  const L = F.slice(k - 3, k + 4).map(lumOf), l = L[3], rgb = F[k], v = new Uint8Array(7);
  const sm = spatialMedian(l, 2), gm = goldMask(rgb, 3), cand = new Uint8Array(NPX), pk = new Uint8Array(NPX); pk.va = 1;
  for (let i = 0; i < NPX; i++) {
    if (!R[i] || gm[i]) continue;
    for (let j = 0; j < 7; j++) v[j] = L[j][i];
    v.sort(); const e = l[i] - v[3], s = l[i] - sm[i];
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    if (e > 14 && s > 12 && Math.max(r, g, b) - Math.min(r, g, b) < 80) { cand[i] = 1; pk[i] = e; }
  }
  return blobs(cand, pk);
}
/* screen mode: 7 consecutive 1920x1080 screenshots (PNG) of the plate as served; counts frame 4 against the temporal median */
export function screenSpecks(pngs, maskFile) {
  const R = room(maskFile), F = pngs.map((p) => decode(p, { pre: [], post: ["-frames:v", "1"], fmt: "rgb24" }));
  if (F.length !== 7 || F.some((f) => f.length !== NPX * 3)) throw new Error("screen mode needs 7 1920x1080 frames");
  return { kind: "screen", frames: 1, blobs: temporal(F, 3, R), perFrame: temporal(F, 3, R) };
}
export function screenPoster(png, maskFile) { return posterWalls(png); }
if (process.argv[1] && process.argv[1].endsWith("snowin1-plate.mjs") && process.argv[2]) {
  const a = process.argv.slice(2);   /* <plate> <mask> | --screen <mask> <7 pngs> */
  console.log(JSON.stringify(a[0] === "--screen" ? screenSpecks(a.slice(2), a[1]) : plateSpecks(a[0], a[1])));
}
