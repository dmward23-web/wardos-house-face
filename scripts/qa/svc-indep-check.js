/* WALLFIX1 r5 (Alfred 15:07 #4) · an INDEPENDENT services counter for replays and install tests. It shares no code and no
   pattern with house-face-law.js: it folds on its own (NFKC, then NFKD with every mark and format char removed, then its own
   look-alike table), splits text into word tokens on spaces and separators, glues each token's inner punctuation away
   (S.P.E.D. -> sped, pull-outs -> pullouts), joins runs of single letters (I E P -> iep), and looks words up in fixed sets.
   r6 (Alfred 15:50 #1): a pair phrase glued by punctuation (special-ed, resource + non-breaking hyphen + room) reads as one token,
   so the pair sets are also kept glued; two neighbour tokens that join into a set word (IE P -> iep) count too.
   Browser: window.SvcIndep. Node: module.exports. Counts only; it never returns the text it matched. */
(function (g) {
  "use strict";
  var LOOK = { "\u0391": "a", "\u0392": "b", "\u0395": "e", "\u0396": "z", "\u0397": "h", "\u0399": "i", "\u039a": "k", "\u039c": "m",
    "\u039d": "n", "\u039f": "o", "\u03a1": "p", "\u03a4": "t", "\u03a5": "y", "\u03a7": "x", "\u03b9": "i", "\u03bf": "o", "\u03c1": "p",
    "\u03b5": "e", "\u0410": "a", "\u0412": "b", "\u0415": "e", "\u041a": "k", "\u041c": "m", "\u041d": "h", "\u041e": "o", "\u0420": "p",
    "\u0421": "c", "\u0422": "t", "\u0425": "x", "\u0405": "s", "\u0406": "i", "\u0408": "j", "\u04c0": "i", "\u0430": "a", "\u0435": "e",
    "\u043e": "o", "\u0440": "p", "\u0441": "c", "\u0443": "y", "\u0445": "x", "\u0455": "s", "\u0456": "i", "\u0458": "j", "\u0501": "d",
    "\u0475": "v" };
  var ONE = { iep: 1, ieps: 1, sped: 1, pullout: 1, pullouts: 1, pushin: 1, pushins: 1, intervention: 1, interventions: 1 };
  var PAIR = { "pull out": 1, "pull outs": 1, "push in": 1, "push ins": 1, "sp ed": 1, "resource room": 1, "special ed": 1,
    "special education": 1 };
  var SVC_LEAD = { special: 1, support: 1, related: 1, resource: 1, sped: 1 };
  var GLUED = {};
  Object.keys(PAIR).forEach(function (k) { GLUED[k.replace(/ /g, "")] = 1; });
  function fold(s) {
    var t = String(s);
    try { t = t.normalize("NFKC").normalize("NFKD"); } catch (e) {}
    var o = "";
    for (var i = 0; i < t.length; i++) {
      var c = t.charAt(i), k = t.charCodeAt(i);
      if ((k >= 0x300 && k <= 0x36f) || k === 0xad || (k >= 0x200b && k <= 0x200f) || (k >= 0x2060 && k <= 0x2064) || k === 0xfeff || k === 0x34f || k === 0x180e) continue;
      try { if (/[\p{M}\p{Cf}]/u.test(c)) continue; } catch (e) {}
      o += LOOK[c] || c;
    }
    return o.toLowerCase();
  }
  function words(s) {
    var raw = fold(s).split(/[\s\u00b7|;,:/\\()\[\]{}<>"!?+&=*#@~\u2013\u2014\u2022\u2026]+/);
    var w = [], i;
    for (i = 0; i < raw.length; i++) { var x = raw[i].replace(/[^a-z0-9]/g, ""); if (x) w.push(x); }
    var j = [], run = "";
    for (i = 0; i < w.length; i++) {
      if (w[i].length === 1 && /[a-z]/.test(w[i])) { run += w[i]; continue; }
      if (run) { j.push(run); run = ""; }
      j.push(w[i]);
    }
    if (run) j.push(run);
    return j;
  }
  function isServices(s) {
    if (typeof s !== "string" || !s) return false;
    var w = words(s), i;
    for (i = 0; i < w.length; i++) {
      if (ONE[w[i]] || GLUED[w[i]]) return true;
      if (i + 1 < w.length) {
        if (ONE[w[i] + w[i + 1]] || GLUED[w[i] + w[i + 1]]) return true;
        if (PAIR[w[i] + " " + w[i + 1]]) return true;
        if (SVC_LEAD[w[i]] && (w[i + 1] === "service" || w[i + 1] === "services")) return true;
      }
    }
    return false;
  }
  function countDeep(v) {
    var n = 0;
    (function walk(x) {
      if (typeof x === "string") { if (isServices(x)) n++; return; }
      if (Array.isArray(x)) { x.forEach(walk); return; }
      if (x && typeof x === "object") Object.keys(x).forEach(function (k) { walk(x[k]); });
    })(v);
    return n;
  }
  var api = { isServices: isServices, countDeep: countDeep, kind: "indep" };
  if (typeof module === "object" && module && module.exports) module.exports = api;
  if (g) g.SvcIndep = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
