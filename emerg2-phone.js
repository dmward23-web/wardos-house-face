/* EMERG2 · phone layout helper. Loaded by wardos-stage.js on staged boards. It only reports the
   viewport check (CSS width <= 500 and portrait); wardos-stage.js owns the phone placement. */
(function (global) {
  "use strict";
  function isPhone() {
    var w = global.innerWidth || 0, h = global.innerHeight || 0;
    return w > 0 && w <= 500 && h > w;
  }
  global.Emerg2Phone = { isPhone: isPhone };
})(window);
