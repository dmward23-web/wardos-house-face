#!/usr/bin/env node
/* VERBUMP1 + FRESH1 (IL-003, IL-021, IL-044) · the release step. Every ship runs this ONCE, last, on the final tree:
 *   node scripts/release-stamp.mjs ship <TOKEN> [--retoken a.js,b.css]   bump version.json + every house-build meta to TOKEN,
 *                                                                          re-token every asset whose bytes changed since the last ship
 *   node scripts/release-stamp.mjs verify                                  exit 1 unless the tree matches the last ship and the stamp moved
 *   node scripts/release-stamp.mjs init                                    first use only: record the tree as the previous ship
 * Why: a wall only reloads onto a new build when its page meta token differs from version.json (house-fresh.js) or when a page
 * carries a ?v= stamp the running copy lacks. HOTFIX1 r3-r7 reused one token, so nothing reloaded (IL-003, IL-044).
 * scripts/release-manifest.json is the record: { used[], prev:{token,assets}, cur:{token,retoken[],assets} }, assets = path -> { sha (8 hex), tags[] }.
 * Git-free on purpose (the qa suite also runs in a git-archive tree). Nothing here touches the network or the hub. */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(HERE, "..");
const MANIFEST = "scripts/release-manifest.json";
const SKIP = /^(scripts|tests?|plates|plates-receipt|vendor|node_modules|\..*)$/;
const REF = /((?:src|href)\s*=\s*["'])([A-Za-z0-9_./-]+\.(?:js|css))\?v=([A-Za-z0-9_.-]+)(["'])/g;
const META = /(<meta\s+name="house-build"\s+content=")([^"]*)(")/g;
const TOKEN_OK = /^[A-Za-z0-9_.-]{2,40}$/;

export function pages(root, dir = root, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP.test(e.name)) pages(root, path.join(dir, e.name), out); }
    else if (e.name.endsWith(".html")) out.push(path.join(dir, e.name));
  }
  return out.sort();
}
const sha8 = (f) => (fs.existsSync(f) ? crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex").slice(0, 8) : "missing");

/* path -> { sha, tags[] } for every asset a served page loads with a ?v= stamp, plus the house-build metas found */
export function scan(root) {
  const assets = {}, metas = [];
  for (const f of pages(root)) {
    const s = fs.readFileSync(f, "utf8"), rel = path.relative(root, f);
    for (const m of s.matchAll(REF)) {
      const a = path.relative(root, path.resolve(path.dirname(f), m[2]));
      const e = assets[a] || (assets[a] = { sha: sha8(path.join(root, a)), tags: [] });
      if (!e.tags.includes(m[3])) e.tags.push(m[3]);
    }
    for (const m of s.matchAll(META)) metas.push({ page: rel, token: m[2] });
  }
  for (const e of Object.values(assets)) e.tags.sort();
  return { assets: Object.fromEntries(Object.keys(assets).sort().map((k) => [k, assets[k]])), metas };
}
export function versionToken(root) {
  try { return String(JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8")).token || ""); } catch { return ""; }
}
function readManifest(root) {
  try { return JSON.parse(fs.readFileSync(path.join(root, MANIFEST), "utf8")); } catch { return null; }
}
function writeManifest(root, m) { fs.writeFileSync(path.join(root, MANIFEST), JSON.stringify(m, null, 1) + "\n"); }
const snap = (root, token, retoken) => ({ token, retoken: retoken || [], assets: scan(root).assets });

export function init(root = DEFAULT_ROOT) {
  const tok = versionToken(root), s = snap(root, tok);
  const used = new Set([tok]);
  for (const e of Object.values(s.assets)) for (const t of e.tags) used.add(t);
  writeManifest(root, { used: [...used].sort(), prev: s, cur: s });
}

/* The release step. Throws (and writes nothing) when the token is not fresh. */
export function ship(root, token, retoken = []) {
  if (!TOKEN_OK.test(token) || /@/.test(token) || /\d{3}[-.]\d{3}/.test(token)) throw new Error("token must be 2-40 of A-Za-z0-9_.- and not look like an address or phone");
  const m = readManifest(root);
  if (!m || !m.cur) throw new Error("no " + MANIFEST + " (run init once on the previous ship)");
  if (token === versionToken(root) || m.used.includes(token)) throw new Error("token " + token + " was already used: every ship needs a fresh token");
  const now = scan(root).assets;
  for (const r of retoken) if (!now[r]) throw new Error("--retoken " + r + " is not an asset any page loads with ?v=");
  const touched = new Set(Object.keys(now).filter((a) => !m.cur.assets[a] || m.cur.assets[a].sha !== now[a].sha || retoken.includes(a)));
  const writes = [];
  for (const f of pages(root)) {
    const s = fs.readFileSync(f, "utf8");
    const t = s.replace(REF, (all, pre, src, tag, post) => (touched.has(path.relative(root, path.resolve(path.dirname(f), src))) ? pre + src + "?v=" + token + post : all))
      .replace(META, (all, pre, old, post) => pre + token + post);
    if (t !== s) writes.push([f, t]);
  }
  for (const [f, t] of writes) fs.writeFileSync(f, t);
  fs.writeFileSync(path.join(root, "version.json"), JSON.stringify({ token }) + "\n");
  m.prev = m.cur;
  m.cur = snap(root, token, [...retoken].sort());
  m.used = [...new Set([...m.used, token])].sort();
  writeManifest(root, m);
  return { token, touched: [...touched].sort() };
}

/* [] when the tree is a clean ship that moved the stamp; otherwise one line per problem */
export function verify(root = DEFAULT_ROOT) {
  const bad = [], m = readManifest(root);
  if (!m || !m.cur || !m.prev || !Array.isArray(m.used)) return ["no usable " + MANIFEST];
  const cur = m.cur, prev = m.prev, now = scan(root);
  if (versionToken(root) !== cur.token) bad.push("version.json token " + JSON.stringify(versionToken(root)) + " is not the shipped token " + cur.token);
  if (!now.metas.length) bad.push("no house-build meta on any page");
  for (const x of now.metas) if (x.token !== cur.token) bad.push(x.page + " house-build meta " + JSON.stringify(x.token) + " is not the shipped token " + cur.token);
  for (const a of new Set([...Object.keys(now.assets), ...Object.keys(cur.assets)])) {
    const n = now.assets[a], c = cur.assets[a];
    if (!n || !c) bad.push(a + (n ? " is new since the ship record" : " left the pages since the ship record"));
    else if (n.sha !== c.sha) bad.push(a + " changed after the ship record: run the release step");
    else if (n.tags.join() !== c.tags.join()) bad.push(a + " ?v= " + n.tags.join("+") + " is not the shipped " + c.tags.join("+"));
  }
  if (cur.token === prev.token) bad.push("stamp did not change: token " + cur.token + " is the previous ship's");
  if (m.used.filter((t) => t === cur.token).length !== 1 || (prev.token !== cur.token && !m.used.includes(prev.token))) bad.push("token history is inconsistent");
  for (const a of Object.keys(cur.assets)) {
    const c = cur.assets[a], p = prev.assets[a];
    const moved = !p || p.sha !== c.sha || (cur.retoken || []).includes(a);
    if (moved && p && p.tags.some((t) => c.tags.includes(t))) bad.push(a + " changed (or was re-tokened) but still carries a ?v= it shipped with before: " + p.tags.filter((t) => c.tags.includes(t)).join("+"));
  }
  return bad;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, a, ...rest] = process.argv.slice(2), root = DEFAULT_ROOT;
  try {
    if (cmd === "init") { init(root); console.log("release-stamp: recorded the tree as the previous ship"); }
    else if (cmd === "ship") {
      const i = rest.indexOf("--retoken"), rt = i >= 0 ? String(rest[i + 1] || "").split(",").filter(Boolean) : [];
      const r = ship(root, a || "", rt);
      console.log("release-stamp: shipped " + r.token + "; re-tokened " + r.touched.length + " asset(s): " + r.touched.join(" "));
      const bad = verify(root);
      if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
    } else if (cmd === "verify") {
      const bad = verify(root);
      if (bad.length) { console.error("release-stamp: FAIL\n" + bad.join("\n")); process.exit(1); }
      console.log("release-stamp: ok");
    } else { console.error("usage: release-stamp.mjs init | ship <TOKEN> [--retoken a.js,b.css] | verify"); process.exit(2); }
  } catch (e) { console.error("release-stamp: " + e.message); process.exit(1); }
}
