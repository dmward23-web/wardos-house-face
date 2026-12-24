#!/usr/bin/env node
/* PACKLIST1 · validate a kids pack list and publish it as the private feed kids-pack.json.
 *   node scripts/kids-pack-publish.mjs <source.json> <private-dir> [--now <ISO>]
 * Any problem: exit 1, one line saying why, and the existing target is left untouched. */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { classifyTitle } from "./wall-dan-private-filter.mjs";
import { insideRepo } from "./private-dir.mjs";

export const KIDS = ["ainsley", "hayes", "harris"];
export const MAX_ITEMS = 8, MAX_LEN = 40;
export const VINYL_UNTIL = Date.parse("2026-12-24T20:00:00-06:00"); /* Ainsley Christmas guardrail */
const VINYL = /vinyl|record|victrola|turn[\s-]*table/i;
const MONEY = /\$|\uFF04|\b(?:dollars?|bucks?|usd)\b/i;
const TRAVEL = /\b(?:flights?|fly(?:ing)?|airport|airlines?|boarding pass(?:es)?|passports?|southwest|hotels?|motels?|airbnb|vrbo|resort|trips?|travel|itinerary|reservations?|bel(?:ize)|nashville|cruise)\b|\u2708/i;
const MEDICAL = /\b(?:meds?|medicines?|medications?|rx|prescriptions?|refills?|pills?|pharmacy|doctors?|dr\.|therapy|therapists?|counsel(?:or|ing)|psych\w*|appointments?|inhalers?|epi-?pens?|insulin)\b/i;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/* -> { ok:true, feed } | { ok:false, reason } · items are copied through unchanged (trimmed), never added */
export function validatePack(src, nowMs = Date.now()) {
  const no = (reason) => ({ ok: false, reason });
  if (!plain(src)) return no("schema: top level must be an object");
  if (Object.keys(src).sort().join(",") !== "dropoff,kids") return no("schema: top-level keys must be exactly dropoff and kids");
  if (typeof src.dropoff !== "string" || !ISO.test(src.dropoff) || !Number.isFinite(Date.parse(src.dropoff))) return no("schema: dropoff must be ISO 8601 with an offset");
  if (!plain(src.kids) || Object.keys(src.kids).sort().join(",") !== [...KIDS].sort().join(",")) return no("schema: kids must be exactly ainsley, hayes, harris");
  const kids = {};
  for (const kid of KIDS) {
    const list = src.kids[kid];
    if (!Array.isArray(list)) return no(`schema: ${kid} must be a list`);
    if (list.length > MAX_ITEMS) return no(`${kid}: ${list.length} items, the limit is ${MAX_ITEMS}`);
    kids[kid] = [];
    for (let i = 0; i < list.length; i++) {
      const at = `${kid} item ${i + 1}`;
      if (typeof list[i] !== "string" || !list[i].trim()) return no(`${at}: must be non-empty text`);
      const t = list[i].trim();
      if (t.length > MAX_LEN) return no(`${at}: longer than ${MAX_LEN} characters`);
      if (/[\u0000-\u001f\u007f]/.test(t)) return no(`${at}: control characters`);
      if (MONEY.test(t)) return no(`${at}: money is not allowed`);
      const held = kid === "ainsley" && nowMs < VINYL_UNTIL;
      if (held && VINYL.test(t)) return no(`${at}: held for the Christmas surprise until Dec 24 8:00 PM CT`);
      /* CALFILTER1 r3 default-deny lists the Christmas-surprise words as private. From Dec 24 8:00 PM CT (and for the boys any time)
       * those words are allowed again, so the private filter judges the item with the vinyl words taken out. */
      const c = classifyTitle(held ? t : t.replace(new RegExp(VINYL.source, "gi"), " "));
      if (c) return no(`${at}: wall private filter says ${c}`);
      if (TRAVEL.test(t)) return no(`${at}: travel word`);
      if (MEDICAL.test(t)) return no(`${at}: medical word`);
      if (kids[kid].includes(t)) return no(`${at}: duplicate`);
      kids[kid].push(t);
    }
  }
  return { ok: true, feed: { dropoff: src.dropoff, kids } };
}

export function publishPack(source, dir, nowMs = Date.now()) {
  let src;
  try { src = JSON.parse(fs.readFileSync(source, "utf8")); } catch { return { ok: false, reason: "source is missing or not valid JSON" }; }
  const v = validatePack(src, nowMs);
  if (!v.ok) return v;
  let st;
  try { st = fs.statSync(dir); } catch { st = null; }
  if (!st || !st.isDirectory()) return { ok: false, reason: "target private dir does not exist" };
  if (insideRepo(dir)) return { ok: false, reason: "target dir is inside the repo (private data never goes in git)" };
  const target = path.join(dir, "kids-pack.json");
  const tmp = path.join(dir, `.kids-pack.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`);
  try {
    fs.writeFileSync(tmp, JSON.stringify(v.feed) + "\n", { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, target);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    return { ok: false, reason: "write failed: " + (e.code || "error") };
  }
  return { ok: true, target, feed: v.feed };
}

function main(argv) {
  const a = argv.slice();
  let nowMs = Date.now();
  const i = a.indexOf("--now");
  if (i >= 0) { nowMs = Date.parse(a[i + 1] || ""); a.splice(i, 2); }
  if (a.length !== 2 || !Number.isFinite(nowMs)) { console.error("usage: kids-pack-publish.mjs <source.json> <private-dir> [--now <ISO>]"); return 2; }
  const r = publishPack(a[0], a[1], nowMs);
  if (!r.ok) { console.error("kids-pack rejected: " + r.reason); return 1; }
  console.log(`kids-pack published: ${r.target} (${KIDS.map((k) => k + " " + r.feed.kids[k].length).join(", ")}; dropoff ${r.feed.dropoff})`);
  return 0;
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
