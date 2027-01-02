// EMERG2 static checks. No browser. Run: node scripts/qa/emerg2_static.test.mjs
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
let n = 0, bad = 0;
function chk(name, fn) {
  n++;
  let ok = false;
  try { ok = !!fn(); } catch (e) { ok = false; }
  if (!ok) bad++;
  console.log((ok ? "ok   " : "FAIL ") + name);
}
const stage = rd("wardos-stage.js");
const css = rd("emerg2-phone.css");
const wall = rd("wall.html");

chk("stage enters phone mode only at <=500 CSS px and portrait", () =>
  /function phoneMode\(\)/.test(stage) && /w <= 500 && h > w/.test(stage) && /if \(phoneMode\(\)\) return placePhone\(\);/.test(stage));
chk("stage writes emerg2-phone.js and injects emerg2-phone.css only from placePhone", () =>
  stage.includes("emerg2-phone.js") && /function placePhone\(\)[\s\S]*emerg2-phone\.css/.test(stage));
chk("wall media is restored on phone and reapplied when leaving phone", () =>
  stage.includes("function wallMediaRestore") && stage.includes("function wallMediaRewall") && /if \(phoneMode\(\)\) return;/.test(stage) && stage.includes("wallMediaRewall()"));
chk("inline !important wall pins are lifted on phone and restored on leave", () =>
  stage.includes("function liftPins") && stage.includes("function restorePins") && stage.includes("savedPins") && /MutationObserver/.test(stage));
chk("phone home button is 48px and the wall home size is restored on leave", () =>
  stage.includes('width: "48px"') && stage.includes("phoneHome(false)") && stage.includes("data-emerg2-home"));
chk("phone stage keeps scale(1) so kid pages count it as staged", () =>
  /node\.style\.transform = "scale\(1\)"/.test(stage));
chk("every phone CSS rule is scoped to html[data-emerg2-phone]", () => {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const sels = [...body.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((s) => s && !s.startsWith("@"));
  return sels.length > 10 && sels.every((s) => s.split(",").every((one) => one.trim().startsWith('html[data-emerg2-phone="1"]')));
});
chk("kid jar host stays visible on phone", () =>
  /kw-jar-host[^{]*\{[^}]*display: block !important/.test(css) && !/kw-jar-host[^{]*\{[^}]*display: none/.test(css));
chk("phone CSS sets a 16px text floor and 44px tap floor", () =>
  css.includes("font-size: 16px !important") && css.includes("min-height: 44px !important"));
chk("wall.html phone portrait floor: date 16px, chip labels 16px, sound 44px", () =>
  /@media \(max-width:500px\) and \(orientation:portrait\)\{body\.phone #date\{font-size:16px !important\}body\.phone #chips \.chip span\{font-size:16px !important\}body\.phone #snd\{width:44px !important;height:44px !important/.test(wall));
const placePhone = (stage.match(/function placePhone\(\) \{[\s\S]*?return \{ s: 1/) || [""])[0];
chk("placePhone restores wall media before the phone stylesheet", () => /wallMediaRestore\(\);/.test(placePhone));
chk("placePhone lifts inline wall pins and keeps lifting them", () => /ensureHome\(node\);\s*liftPins\(\);/.test(placePhone) && /if \(phoneMode\(\)\) liftPins\(\);/.test(placePhone) && !/watchPins\(true\)/.test(stage));
chk("deck and prism-face skip their wall pins while phone mode is on", () =>
  /function pinAll\(\) \{\s*if \(d\.documentElement\.getAttribute\("data-emerg2-phone"\) === "1"\) return;/.test(rd("wardos-deck.js"))
  && /function placeHubHeader\(\) \{\s*if \(!onHub\) return;\s*if \(document\.documentElement\.getAttribute\("data-emerg2-phone"\) === "1"\) return;/.test(rd("prism-face.js"))
  && rd("prism-face.js").includes("if (hud && !emerg2Phone)") && rd("prism-face.js").includes("if (wall && !emerg2Phone)"));
chk("liftPins shrinks the home button to phone size", () => /st\.removeProperty\(PIN_PROPS\[k\]\);\s*\}\s*phoneHome\(true\);/.test(stage));

chk("sheet-index hub shortcut tiles stack in one column on phone", () => {
  const rules = [...css.matchAll(/([^{}]*hub-launch[^{]*)\{([^}]*)\}/g)];
  const cols = rules.filter((m) => /grid-template-columns/.test(m[2]));
  return cols.length >= 1 && cols.every((m) => /grid-template-columns:\s*minmax\(0,\s*1fr\)\s*!important/.test(m[2]) && !/repeat\(2/.test(m[2]));
});

chk("placePhone runs liftType so kid stars reach 20px", () => /liftType\(\);/.test(placePhone) && /if \(phoneMode\(\)\) liftType\(\);/.test(placePhone));

chk("phone hub schedule list grows so the as-of cue stays below its rows", () => /leaveby-layouts"\] \{[\s\S]*?flex:\s*none\s*!important;/.test(css) && /\.leaveby \.leaveby-body \{[\s\S]*?overflow:\s*visible\s*!important/.test(css));

chk("January phone welcome sizing in janroll1.css is untouched", () =>
  rd("janroll1/janroll1.css").includes("font-size: min(132px, 8vw);"));
chk("kids-data.js unchanged", () =>
  crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, "kids-data.js"))).digest("hex") === ("d2bb2c322296498b4b3bed5a5ec91ab9" + "d430a6d379fd804acf2d1e0518d4ceac"));

console.log((bad ? "EMERG2_STATIC_FAIL " : "EMERG2_STATIC_PASS ") + (n - bad) + "/" + n);
process.exit(bad ? 1 : 0);
