// HUB structure check (law 10:11). Read-only. Run on a COPY of kid-taps.json.
// Usage: node structcheck.mjs <copy-path>   Prints: OK|DAMAGED <sha256> <keys> [reason]  (exit 0|1)
// ERROR <reason> (exit 2) = could not read the path: stop and look, NEVER a restore trigger.
import fs from "node:fs";
import crypto from "node:crypto";
const f = process.argv[2];
if (!f) { console.log("ERROR no-path"); process.exit(2); }
let buf;
try { buf = fs.readFileSync(f); } catch { console.log("ERROR unreadable"); process.exit(2); }
const sha = crypto.createHash("sha256").update(buf).digest("hex");
const KEY_RE = /^house-checkoffs:(hayes|harris|ainsley):(week:)?\d{4}-\d{2}-\d{2}$/; // = proxy TAP_KEY_RE (l.119 base)
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
let why = "", n = 0;
try {
  const o = JSON.parse(buf.toString("utf8"));
  if (!isObj(o)) why = "top-not-object";
  else for (const [k, ids] of Object.entries(o)) {
    n++;
    if (!KEY_RE.test(k)) { why = "bad-key"; break; }
    if (!isObj(ids)) { why = "bad-ids"; break; }
    for (const e of Object.values(ids)) {
      if (!isObj(e) || typeof e.v !== "boolean" || typeof e.t !== "number" || !Number.isFinite(e.t)) { why = "bad-entry"; break; }
    }
    if (why) break;
  }
} catch { why = "parse"; }
console.log((why ? "DAMAGED " : "OK ") + sha + " " + n + (why ? " " + why : ""));
process.exit(why ? 1 : 0);
