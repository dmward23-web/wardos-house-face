/* EMERG1 (Atlas sweep Dec 23 2026) · two wall rules shared by the month page. dadPrivate: Dad's travel, booking/planning and
   errand rows never paint on shared glass. kidRow: the month page opened from a kid board shows only that kid's rows.
   This is a generic stand-in on the page; the publish-side calendar filter (private terms) is a separate release. */
(function (g) {
  "use strict";
  var KID = /\b(ainsley|hayes|harris|boys|kids)\b/i, DAD = /\b(dan|daniel|dad)\b/i;
  var TRAVEL = /\u2708|\b(flights?|hotel|(?<!field )trip|resort|airport|rental car|refund|vacation|cruise|airbnb|cabin|to book|booking|choosing it|free cancellation|cancel by|(?:WN|AA|DL|UA)\s?\d{2,4})\b/i;
  var ERRAND = /^\s*(dan|dad)\b.*\b(errands?|run)\b/i;
  var NAME = { ainsley: /\b(ainsley|kids)\b/i, hayes: /\b(hayes|boys|kids)\b/i, harris: /\b(harris|boys|kids)\b/i };
  function dadPrivate(label) {
    var s = String(label || "");
    if (ERRAND.test(s) && !KID.test(s)) return true;
    return TRAVEL.test(s) && !(KID.test(s) && !DAD.test(s));
  }
  function kidRow(label, kid) { var s = String(label || ""); return !!NAME[kid] && NAME[kid].test(s) && !/^\s*(dan|dad)\b/i.test(s) && !dadPrivate(s); }
  function kidView(search) { var m = /[?&]kid=(ainsley|hayes|harris)(?:&|$)/.exec(String(search || "")); return m ? m[1] : ""; }
  var api = { dadPrivate: dadPrivate, kidRow: kidRow, kidView: kidView };
  g.WardWall = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
