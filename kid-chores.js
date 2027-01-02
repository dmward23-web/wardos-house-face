/* KIDCHORE1 r2 · kid-chores.js · Kid Chore Law + Cash Law engine, renderer, sync writers, paydays() & summary() APIs.
   Spec: SPEC-KIDCHORE1-r2-v3r-REBUILT.md (a3f6ae13) + ERRATUM-KIDCHORE1-r2-v3r-N1-REBUILT.md (3b372340).
   Requires kid-chore-law.js loaded before this file. Never edits kids-data.js. */
(function (g) {
  "use strict";
  var L = g.KidChoreLaw;
  if (!L) return;

  var calMonths = null;
  var calLive = null;
  var kidsWeek = null;
  var selectedDayIdx = null;
  var selectedDayUser = false;
  var selectedWeekIso = null;
  var kwReadyFired = false;
  var legacyObserver = null;
  var renderScheduled = false;

  var DAY_NAMES = ["Fri", "Sat", "Sun", "Mon", "Tue", "Wed", "Thu"];
  var MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function lsGet(k) { try { return g.localStorage ? g.localStorage.getItem(k) : null; } catch (e) { return null; } }
  function lsSet(k, v) { try { if (g.localStorage) g.localStorage.setItem(k, v); } catch (e) { /* */ } }
  function jget(k, d) {
    try {
      var raw = lsGet(k);
      if (!raw) return d;
      var p = JSON.parse(raw);
      return p !== null && typeof p === "object" ? p : d;
    } catch (e) { return d; }
  }

  function isPaired() { return !!lsGet("wardos-lights-proxy-token"); }
  function hubNow() {
    try { return g.HouseTapSync && typeof g.HouseTapSync.hubNow === "function" ? g.HouseTapSync.hubNow() : null; } catch (e) { return null; }
  }
  function lastPullHub() {
    try { return g.HouseTapSync && typeof g.HouseTapSync.lastPullHub === "function" ? g.HouseTapSync.lastPullHub() : null; } catch (e) { return null; }
  }
  function hubstBroken() {
    try { return !!(g.HouseTapSync && typeof g.HouseTapSync.hubstBroken === "function" && g.HouseTapSync.hubstBroken()); } catch (e) { return false; }
  }
  function clockNowMs() {
    var hn = hubNow();
    return hn !== null ? hn : Date.now();
  }

  function lawOpts() {
    var hn = hubNow();
    return {
      storage: g.localStorage,
      paired: isPaired(),
      pulled: hn !== null,
      hubNow: hn,
      lastPullHubMs: lastPullHub(),
      broken: hubstBroken()
    };
  }

  function fmtCents(c) {
    if (typeof c !== "number" || !isFinite(c)) return "";
    var whole = Math.floor(c / 100);
    var rem = Math.abs(c % 100);
    return rem === 0 ? "$" + whole : "$" + whole + "." + (rem < 10 ? "0" + rem : String(rem));
  }

  function fmtDateShort(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!m) return String(iso || "");
    return MONTH_NAMES[(+m[2]) - 1] + " " + (+m[3]);
  }

  function writeBool(key, id, val) {
    if (L.isDadReservedId(id)) return; /* §0e D3: never write kc-sick or kcdx- */
    var obj = jget(key, {});
    var b = !!val;
    if (obj[id] === b) return;
    obj[id] = b;
    lsSet(key, JSON.stringify(obj));
  }

  /* §0j J3 · KidChores.paydays(kid) — pure read, oldest first */
  function paydays(kid) {
    if (!L.LISTS[kid]) return [];
    var nowMs = clockNowMs();
    var fresh = L.custodyFresh(calMonths, nowMs);
    if (!fresh.ok) {
      var fw = L.fallbackWeek(nowMs);
      return [{ weekStartIso: fw.weekStartIso, revealCT: null, revealAt: null }];
    }
    var weeks = L.danWeeks(calMonths);
    var openWeek = g.KID_CASH_OPEN_WEEK || L.OPEN_WEEK || null; /* KIDFIX1 · the floor was never wired (cap-60 on pre-launch weeks) */
    var out = [];
    for (var i = 0; i < weeks.length; i++) {
      var w = weeks[i];
      if (openWeek && w.weekStartIso < openWeek) continue;
      if (w.startMs > nowMs) continue;
      var rev = L.revealForWeek(kid, w, calMonths, calLive);
      out.push({ weekStartIso: w.weekStartIso, revealCT: rev.revealCT, revealAt: rev.revealAt });
    }
    return out;
  }

  /* §L9 / §0d D4a · KidChores.summary(kid, weekIso) — pure read */
  function summary(kid, weekIso) {
    if (!L.LISTS[kid]) return null;
    var nowMs = clockNowMs();
    var act = L.activeWeekAt(calMonths, nowMs);
    if (act.custody !== "known") {
      return {
        kid: kid,
        custody: "unknown",
        onWeek: true,
        weekStartIso: act.week ? act.week.weekStartIso : null,
        revealCT: null,
        revealAt: null,
        state: "unknown",
        locked: false,
        unitless: false,
        earned: null,
        possible: null,
        payCents: null,
        split: null,
        conflict: false,
        dadLine: ""
      };
    }
    var targetWeek = null;
    if (weekIso) {
      var weeks = L.danWeeks(calMonths);
      for (var i = 0; i < weeks.length; i++) {
        if (weeks[i].weekStartIso === weekIso) { targetWeek = weeks[i]; break; }
      }
    } else {
      targetWeek = act.week;
    }
    if (!targetWeek) {
      return {
        kid: kid,
        custody: "known",
        onWeek: false,
        weekStartIso: null,
        revealCT: null,
        revealAt: null,
        state: "off-week",
        locked: false,
        unitless: false,
        earned: 0,
        possible: 0,
        payCents: 0,
        split: L.SPLITS_CENTS[kid].zero,
        conflict: false,
        dadLine: ""
      };
    }
    var rev = L.revealForWeek(kid, targetWeek, calMonths, calLive);
    var opts = lawOpts();
    var tally = L.computeWeekTally(kid, targetWeek, rev.revealAt, calMonths, calLive, opts);
    return {
      kid: kid,
      custody: "known",
      onWeek: true,
      weekStartIso: targetWeek.weekStartIso,
      revealCT: rev.revealCT,
      revealAt: rev.revealAt,
      state: tally.state,
      locked: tally.locked,
      unitless: tally.unitless,
      earned: tally.earned,
      possible: tally.possible,
      payCents: tally.pay ? tally.pay.payCents : null,
      split: tally.pay ? tally.pay.split : null,
      conflict: tally.conflict,
      dadLine: tally.unitless ? L.DAD_UNITLESS_COPY : ""
    };
  }

  /* Run lock, kcfz freeze, and kcfzx conflict sink writers (hub time only, strictly paired) */
  function runWritersForKid(kid) {
    var nowMs = clockNowMs();
    var act = L.activeWeekAt(calMonths, nowMs);
    if (act.custody !== "known") return;
    var opts = lawOpts();
    if (!opts.paired || opts.hubNow === null) return;

    var weeks = L.danWeeks(calMonths);
    for (var i = 0; i < weeks.length; i++) {
      var w = weeks[i];
      if (w.startMs > opts.hubNow) continue;
      var rev = L.revealForWeek(kid, w, calMonths, calLive);
      if (rev.revealAt === null) continue;
      var wk = L.weekKey(kid, w.weekStartIso);

      /* 1. kc-lock writer (§L4, §0e DA, §0f D2): hub time only */
      if (opts.hubNow >= rev.revealAt) {
        var wkObj = jget(wk, {});
        if (wkObj[L.LOCK_ID] !== true) {
          writeBool(wk, L.LOCK_ID, true);
        }
      }

      /* 2. kcfz writer (§0r R-1 conditions 1-6, condition 6 re-read every attempt) */
      if (L.canWriteKcfz(kid, w.weekStartIso, rev.revealAt, opts)) {
        var tally = L.computeWeekTally(kid, w, rev.revealAt, calMonths, calLive, opts);
        if (tally.state === "gap" || tally.state === "open") {
          var fzId = L.kcfzId(kid, w.weekStartIso, tally.bits, tally.earned || 0, tally.possible || 0);
          if (fzId) writeBool(wk, fzId, true);
        }
      }

      /* 3. kcfzx sink writer (§0k K4, §0q Q-1/Q-1b, M86: once per date on conflict, skip UNITLESS) */
      if (L.canWriteKcfzx(kid, w.weekStartIso, opts)) {
        var xid = L.kcfzxId(w.weekStartIso);
        if (xid) writeBool(wk, xid, true);
      }
    }
  }

  /* §L2 / §L9 · Remove (never just hide) legacy star/quest/jar nodes on kid boards */
  var LEGACY_SELECTORS = [
    "[data-mount-quests]",
    "#sec-musts .sec-hdr",
    "#sec-jar",
    ".day-tap",
    ".quest",
    "[data-jar-state]",
    "[data-bank-fill]",
    ".week-stars",
    "#jar-hero",
    ".hotbar-note"
  ];

  function purgeLegacyKidNodes() {
    if (!g.document || !g.document.body) return;
    for (var i = 0; i < LEGACY_SELECTORS.length; i++) {
      var nodes = g.document.querySelectorAll(LEGACY_SELECTORS[i]);
      for (var j = 0; j < nodes.length; j++) {
        var el = nodes[j];
        if (el.closest && el.closest("#sec-kc")) continue;
        if (el.parentNode) el.parentNode.removeChild(el);
      }
    }
  }

  function installLegacyObserver() {
    if (legacyObserver || !g.document || !g.document.body || typeof MutationObserver !== "function") return;
    legacyObserver = new MutationObserver(function () {
      purgeLegacyKidNodes();
    });
    legacyObserver.observe(g.document.body, { childList: true, subtree: true });
  }

  function clearEl(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function h(tag, attrs, children) {
    var el = g.document.createElement(tag);
    if (attrs) {
      var ks = Object.keys(attrs);
      for (var i = 0; i < ks.length; i++) {
        var k = ks[i], v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === "class") el.className = String(v);
        else if (k === "text") el.textContent = String(v);
        else if (k === "disabled") el.disabled = true;
        else el.setAttribute(k, v === true ? "" : String(v));
      }
    }
    if (children) {
      for (var j = 0; j < children.length; j++) {
        if (children[j]) el.appendChild(children[j]);
      }
    }
    return el;
  }

  function daySchedFor(kid, dateIso) {
    var fresh = L.custodyFresh(calMonths, clockNowMs()).ok;
    return L.choreDaySched(kid, dateIso, fresh ? calMonths : null, fresh ? calLive : null, fresh ? kidsWeek : null);
  }

  function renderKidBoard(kid) {
    var host = g.document.getElementById("sec-musts");
    if (!host) return;
    if (host.getAttribute("aria-label") === "Musts") host.setAttribute("aria-label", "Chores");
    g.document.documentElement.setAttribute("data-kc", "1");
    purgeLegacyKidNodes();
    installLegacyObserver();

    runWritersForKid(kid);

    var sec = g.document.getElementById("sec-kc");
    if (!sec) {
      sec = h("section", { id: "sec-kc", "aria-label": "Chores" });
      host.appendChild(sec);
    }
    clearEl(sec);
    sec.removeAttribute("data-bug");

    var nowMs = clockNowMs();
    var pNow = L.ctParts(nowMs);
    var act = L.activeWeekAt(calMonths, nowMs);
    sec.setAttribute("data-kc-custody", act.custody);

    /* EMERG3A · Standing rule: all three chore groups (Morning on top, Evening, This week) with checkboxes
       stay visible at all times, including before Friday 3:00 PM handoff. Off-week keeps its Back Friday banner above them. */
    var isOffWeek = (act.custody === "known" && !act.onWeek);
    if (isOffWeek) {
      var backMsg = "Back Friday";
      if (act.nextHandoff) {
        backMsg = "Back Friday · " + fmtDateShort(act.nextHandoff.dateIso) + " at " + L.format12h(act.nextHandoff.min);
      }
      sec.appendChild(h("div", { class: "kc-offweek", text: backMsg }));
    }

    var week = act.week || L.fallbackWeek(nowMs);
    var rev = (act.custody === "known" && act.week) ? L.revealForWeek(kid, week, calMonths, calLive) : { revealCT: null, revealAt: null };
    var opts = lawOpts();
    var tally = L.computeWeekTally(kid, week, rev.revealAt, calMonths, calLive, opts);

    /* Invisible data-bug markers (§0k K4, §0p P-1, §0q Q-1b) */
    if (tally.unitless) sec.setAttribute("data-bug", "unitless");
    else if (tally.conflict) sec.setAttribute("data-bug", "kcfz-conflict");

    /* Determine today's strip index (0..6); on payday Friday (endDateIso === weekStart + 7), day 0 is the payday cell */
    var rawDiff = L.diffDaysIso(week.weekStartIso, pNow.date);
    var todayIdx = act.isPayday ? 0 : Math.max(0, Math.min(6, rawDiff));
    if (selectedWeekIso !== week.weekStartIso) { selectedWeekIso = week.weekStartIso; selectedDayUser = false; }
    if (!selectedDayUser || selectedDayIdx === null || selectedDayIdx < 0 || selectedDayIdx > 6 || (!act.isPayday && selectedDayIdx > todayIdx)) {
      selectedDayIdx = todayIdx;
    }

    /* Header: stars + own money node (only when custody is known) */
    var hdrChildren = [h("div", { class: "kc-title", text: "Chores" })];
    if (act.custody === "known") {
      if (tally.earned !== null && tally.possible !== null) {
        hdrChildren.push(h("div", { class: "kc-stars", "data-kc-stars": "1", text: tally.earned + " of " + tally.possible + " stars" }));
      } else {
        hdrChildren.push(h("div", { class: "kc-stars", "data-kc-stars": "unknown", text: L.UNKNOWN_MONEY_COPY }));
      }
      var moneyNode = h("div", { class: "kc-money", "data-kc-money": "1", "data-kc-kid": kid });
      if ((tally.state === "open" || tally.state === "frozen") && tally.pay) {
        /* EMERG1A · no currency on a kid board: the stars line says it; this node stays as the Bank of Dad mount */
        hdrChildren.push(moneyNode);
      } else if (tally.state === "unitless" || tally.state === "unknown") {
        moneyNode.textContent = L.UNKNOWN_MONEY_COPY;
        hdrChildren.push(moneyNode);
      } else if (tally.state === "gap") {
        /* §0h H4: NO money figure from recompute in lock->kcfz gap */
        hdrChildren.push(moneyNode);
      }
    }
    sec.appendChild(h("div", { class: "kc-hdr" }, hdrChildren));

    /* Payday handoff line from reveal until handoff minute (§L2) */
    if (act.custody === "known" && act.isPayday && tally.locked && act.nextHandoff) {
      sec.appendChild(h("div", { class: "kc-handoff", text: "New week at " + L.format12h(act.nextHandoff.min) }));
    }

    /* Fri->Thu 7-day strip: button.kc-day, NEVER .day-tap (§L2) */
    var strip = h("div", { class: "kc-strip", role: "group", "aria-label": "Chore week" });
    for (var d = 0; d < 7; d++) {
      var dotInfo = tally.dayDots[d];
      var isToday = d === todayIdx;
      var isFuture = !act.isPayday && d > todayIdx;
      var cls = "kc-day" + (isToday ? " is-today" : "") + (isFuture ? " is-future" : "") + (d === selectedDayIdx ? " is-selected" : "");
      var cellKids = [h("span", { class: "kc-day-lbl", text: DAY_NAMES[d] })];
      if (act.custody === "known" && dotInfo && dotInfo.inWeek && tally.earned !== null) {
        var dotsWrap = h("span", { class: "kc-dots", "aria-hidden": "true" });
        for (var di = 0; di < dotInfo.possible; di++) {
          dotsWrap.appendChild(h("span", { class: "kc-dot" + (di < dotInfo.earned ? " is-on" : "") }));
        }
        cellKids.push(dotsWrap);
      }
      var btn = h("button", {
        type: "button",
        class: cls,
        "data-day-iso": dotInfo ? dotInfo.date : L.addDaysIso(week.weekStartIso, d),
        disabled: isFuture || tally.locked
      }, cellKids);
      (function (idx, blocked) {
        btn.addEventListener("click", function () {
          if (blocked) return;
          selectedDayIdx = idx;
          selectedDayUser = true;
          renderKidBoard(kid);
        });
      })(d, isFuture || tally.locked);
      strip.appendChild(btn);
    }
    sec.appendChild(strip);

    /* Determine live block: Morning from 00:00 until morningEndMin; Evening at/after morningEndMin (§L2) */
    var selDate = L.addDaysIso(week.weekStartIso, selectedDayIdx);
    var amEnd = L.morningEndMin(kid, act.isPayday ? week.endDateIso : pNow.date, calMonths, calLive);
    var isEveningLive = !act.isPayday && (pNow.min >= amEnd);
    var amMissed = (selectedDayIdx < todayIdx) || (selectedDayIdx === todayIdx && !act.isPayday && pNow.min >= amEnd);
    var wkMissed = act.isPayday; /* after Thu 23:59 */

    var cfg = L.LISTS[kid];
    var dayStorageKey = L.dayKey(kid, selDate);
    var dayObj = jget(dayStorageKey, {});
    var wkStorageKey = L.weekKey(kid, week.weekStartIso);
    var wkObj = jget(wkStorageKey, {});

    /* DAYLABEL1 · the selected day's school / activity picks the text of six rows; ids and counts are untouched */
    var daySched = daySchedFor(kid, selDate);
    function dayItems(items) {
      return items.map(function (it) { return { id: it.id, label: L.choreLabelForDay(kid, it, daySched), stars: it.stars }; });
    }

    function buildBlock(title, subtitle, items, storageKey, stateObj, isLive, isMissedGroup, isWeekly) {
      var rowsWrap = h("div", { class: "kc-rows" });
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var checked = stateObj[it.id] === true;
        var late = !!tally.lateSlots[storageKey + "|" + it.id];
        var missed = !checked && isMissedGroup;
        var lateId = late ? ("kc-late-" + it.id + "-" + selectedDayIdx) : null;

        var starSrc = checked ? "kidboards/svg/star-earned.svg" : "kidboards/svg/star-empty.svg";
        var starIcons = [];
        for (var si = 0; si < (it.stars || 1); si++) {
          starIcons.push(h("img", { class: "kc-star-ico", src: starSrc, alt: "", width: "22", height: "22" }));
        }
        var checkBtn = h("button", {
          type: "button",
          role: "checkbox",
          class: "kc-check",
          "aria-checked": checked ? "true" : "false",
          "aria-describedby": lateId,
          "data-kc-id": it.id,
          disabled: tally.locked
        }, [
          h("span", { class: "kc-check-left" }, [
            h("span", { class: "kc-box", "aria-hidden": "true", text: checked ? "\u2713" : "" }),
            h("span", { class: "kc-lbl", text: it.label })
          ]),
          h("span", { class: "kc-star-tag", "aria-hidden": "true" }, starIcons)
        ]);
        (function (sKey, itemId, curVal, isLockedNow) {
          checkBtn.addEventListener("click", function () {
            if (isLockedNow) return;
            writeBool(sKey, itemId, !curVal);
            renderKidBoard(kid);
          });
        })(storageKey, it.id, checked, tally.locked);

        var rowKids = [checkBtn];
        if (late) {
          rowKids.push(h("div", { class: "kc-late-line", id: lateId, text: L.LATE_COPY }));
        }
        var rowEl = h("div", {
          class: "kc-row" + (checked ? " is-done" : ""),
          "data-kc": missed ? "missed" : null,
          "data-kc-late": late ? "1" : null
        }, rowKids);
        rowsWrap.appendChild(rowEl);
      }
      var hdr = h("div", { class: "kc-block-hdr" }, [
        h("div", { class: "kc-block-title", text: title }),
        subtitle ? h("div", { class: "kc-block-sub", text: subtitle }) : null
      ]);
      var cls = "kc-block" + (isWeekly ? " kc-block--weekly" : isLive ? " kc-block--live" : " kc-block--other");
      return h("div", { class: cls }, [hdr, rowsWrap]);
    }

    var morningBlock = buildBlock("Morning", "By " + L.format12h(amEnd), dayItems(cfg.am), dayStorageKey, dayObj, !isEveningLive, amMissed, false);
    var eveningBlock = buildBlock("Evening", null, dayItems(cfg.pm), dayStorageKey, dayObj, isEveningLive, selectedDayIdx < todayIdx, false);
    var weeklyBlock = buildBlock("This week", "Due Thursday night", cfg.wk, wkStorageKey, wkObj, false, wkMissed, true);

    /* MORNINGLOCK1 (Dan, Tue Dec 22 2026) · Morning stays above Evening all day; only the live highlight follows the clock */
    /* Live block ALWAYS first, other daily block below, then This week (§L2) */
    /* EMERG1A (Dan Dec 23 2026) · Morning always sits above Evening; which block is live only changes its look */
    sec.appendChild(morningBlock);
    sec.appendChild(eveningBlock);
    sec.appendChild(weeklyBlock);

    restoreBank();
    reliftStage();
    fireKwReady();
  }

  /* IL-199 · clearEl(#sec-kc) drops .kb-bank. kid-bank.js puts it back from a MutationObserver
     on a later task, so a redraw leaves the kid bank empty for a moment. Put it back in this
     same turn, before the redraw returns. Off-week has no money node, so it stays without a bank. */
  function restoreBank() {
    var sec = g.document.getElementById("sec-kc");
    if (!sec || sec.querySelector(".kb-bank")) return;
    try { if (g.KidBank && typeof g.KidBank.refresh === "function") g.KidBank.refresh(); } catch (e) { /* bank script absent */ }
  }

  function fireKwReady() {
    if (kwReadyFired) return;
    kwReadyFired = true;
    try { if (typeof CustomEvent === "function") g.dispatchEvent(new CustomEvent("kw-ready")); } catch (e) { /* */ }
  }

  /* §L9 · sheet-chores.html: replace legacy rows with kc star counts & items, 0 $ */
  function renderSheetChores() {
    var cols = g.document.querySelectorAll("section.col");
    if (!cols.length) return;
    for (var i = 0; i < cols.length; i++) {
      var col = cols[i];
      var nameEl = col.querySelector(".col-name");
      if (!nameEl) continue;
      var kid = String(nameEl.textContent || "").trim().toLowerCase().split(/\s+/)[0];
      if (!L.LISTS[kid]) continue;
      runWritersForKid(kid);
      var sum = summary(kid);

      var oldList = col.querySelector(".chore-list");
      if (oldList && oldList.parentNode) oldList.parentNode.removeChild(oldList);
      /* EMERG1 · one count per kid: the star line below. The old row tally ("0 of 6") counted rows this sheet replaces */
      var oldCount = col.querySelector(".col-count");
      if (oldCount && oldCount.parentNode) oldCount.parentNode.removeChild(oldCount);
      var oldHint = col.querySelector(".tap-hint");
      if (oldHint && oldHint.parentNode) oldHint.parentNode.removeChild(oldHint);

      var box = col.querySelector(".kc-sheet-summary");
      if (!box) {
        box = h("div", { class: "kc-sheet-summary", "data-kc-sheet-kid": kid });
        col.appendChild(box);
      }
      clearEl(box);

      var nowMsS = clockNowMs();
      var todayIsoS = L.ctParts(nowMsS).date;
      var actS = L.activeWeekAt(calMonths, nowMsS);
      var wkS = (sum && sum.weekStartIso) ? sum.weekStartIso : ((actS.week && actS.week.weekStartIso) || L.fallbackWeek(nowMsS).weekStartIso);
      if (!sum || sum.custody !== "known") {
        box.setAttribute("data-kc-custody", "unknown");
        box.appendChild(h("div", { class: "kc-sheet-stars", text: "Chores" }));
      } else if (!sum.onWeek) {
        box.setAttribute("data-kc-custody", "known");
        var owTxt = "Off-week";
        if (actS.nextHandoff) owTxt = "Back Friday · " + fmtDateShort(actS.nextHandoff.dateIso) + " at " + L.format12h(actS.nextHandoff.min);
        box.appendChild(h("div", { class: "kc-sheet-stars", text: owTxt }));
      } else {
        box.setAttribute("data-kc-custody", "known");
        var starTxt = (sum.earned !== null && sum.possible !== null)
          ? (sum.earned + " of " + sum.possible + " stars")
          : L.UNKNOWN_MONEY_COPY;
        box.appendChild(h("div", { class: "kc-sheet-stars", "data-kc-stars": "1", text: starTxt }));
      }
      var listEl = h("div", { class: "kc-sheet-list" });
      var wkKeyS = L.weekKey(kid, wkS);
      var wkObj = jget(wkKeyS, {});
      var todayKey = L.dayKey(kid, todayIsoS);
      var dayObj = jget(todayKey, {});
      var cfgS = L.LISTS[kid];
      var todaySched = daySchedFor(kid, todayIsoS);
      var groupsS = [
        { key: "am", title: "Morning", items: cfgS.am, sKey: todayKey, state: dayObj },
        { key: "pm", title: "Evening", items: cfgS.pm, sKey: todayKey, state: dayObj },
        { key: "wk", title: "This week", items: cfgS.wk, sKey: wkKeyS, state: wkObj }
      ];
      for (var gi = 0; gi < groupsS.length; gi++) {
        var grp = groupsS[gi];
        var gWrap = h("div", { class: "kc-sheet-group", "data-kc-group": grp.key });
        gWrap.appendChild(h("div", { class: "kc-sheet-gtitle", text: grp.title }));
        for (var j = 0; j < grp.items.length; j++) {
          var it = grp.items[j];
          var done = grp.state[it.id] === true;
          var btnS = h("button", {
            type: "button",
            role: "checkbox",
            class: "kc-check kc-sheet-check" + (done ? " is-done" : ""),
            "aria-checked": done ? "true" : "false",
            "data-kc-id": it.id
          }, [
            h("span", { class: "kc-box", "aria-hidden": "true", text: done ? "\u2713" : "" }),
            h("span", { class: "kc-lbl", text: L.choreLabelForDay(kid, it, todaySched) })
          ]);
          (function (sk, itemId, cur) {
            btnS.addEventListener("click", function () {
              writeBool(sk, itemId, !cur);
              renderSheetChores();
            });
          })(grp.sKey, it.id, done);
          gWrap.appendChild(btnS);
        }
        listEl.appendChild(gWrap);
      }
      box.appendChild(listEl);
    }
  }

  /* §L9 · Dad bank sheet: Dad pays from KidChores.summary() (same stars & pay cents; unknown hides $ and stars) */
  function renderDadBankSheet() {
    var banks = g.document.querySelectorAll("section.bank[data-bank-kid]");
    if (!banks.length) return;
    var isDadMoney = !!(g.document.querySelector('meta[name="ward-money"][content="dad"]'));
    for (var i = 0; i < banks.length; i++) {
      var bank = banks[i];
      var kid = String(bank.getAttribute("data-bank-kid") || "").toLowerCase();
      if (!L.LISTS[kid]) continue;
      runWritersForKid(kid);
      var sum = summary(kid);
      var big = bank.querySelector(".star-big");
      var lbl = bank.querySelector(".star-label");
      var jst = bank.querySelector(".jar-state");

      var ulNode = bank.querySelector(".kc-dad-unitless");
      if (ulNode && ulNode.parentNode) ulNode.parentNode.removeChild(ulNode);

      if (!sum || sum.custody !== "known") {
        bank.setAttribute("data-kc-custody", "unknown");
        if (big) big.textContent = "—";
        if (lbl) lbl.textContent = "Custody loading";
        if (jst) jst.textContent = "";
        continue;
      }
      bank.setAttribute("data-kc-custody", "known");
      if (!sum.onWeek) {
        if (big) big.textContent = isDadMoney ? "$0" : "0";
        if (lbl) lbl.textContent = "Off-week";
        if (jst) jst.textContent = "";
        continue;
      }

      if (sum.earned !== null && sum.possible !== null) {
        if (lbl) lbl.textContent = sum.earned + " of " + sum.possible + " stars";
      } else {
        if (lbl) lbl.textContent = L.UNKNOWN_MONEY_COPY;
      }

      if (isDadMoney && sum.payCents !== null && sum.split) {
        if (big) big.textContent = fmtCents(sum.payCents);
        if (jst) jst.textContent = "Save " + fmtCents(sum.split.save) + " · Spend " + fmtCents(sum.split.spend) + " · Give " + fmtCents(sum.split.give);
      } else {
        if (big) big.textContent = "—";
        if (jst) jst.textContent = sum.state === "gap" ? "Settling..." : L.UNKNOWN_MONEY_COPY;
      }

      if (sum.dadLine) {
        var countBox = bank.querySelector(".star-count") || bank;
        countBox.appendChild(h("div", { class: "kc-dad-unitless", "data-kc-dad-unitless": "1", text: sum.dadLine }));
      }
    }
  }

  /* PACKLIST1 r2 · the feeds redraw replaces #sec-kc (and its .kc-stars) after wardos-stage liftType's last pass
     (place() and +400/+1200 ms), so the new stars stayed 16 px. Re-run the stage placement, which re-runs liftType. */
  function reliftStage() {
    try { if (g.WardosStage && typeof g.WardosStage.place === "function") g.WardosStage.place(); } catch (e) { /* stage absent */ }
  }

  function renderAll() {
    renderScheduled = false;
    if (!g.document || !g.document.body) return;
    var bodyKid = g.document.body.getAttribute("data-kid");
    if (bodyKid && L.LISTS[bodyKid]) {
      renderKidBoard(bodyKid);
      return;
    }
    if (g.document.querySelector("section.col .col-name")) {
      renderSheetChores();
    }
    if (g.document.querySelector("section.bank[data-bank-kid]")) {
      renderDadBankSheet();
    }
  }

  function scheduleRender() {
    if (renderScheduled) return;
    renderScheduled = true;
    setTimeout(renderAll, 0);
  }

  function loadFeeds() {
    if (!g.PrivateFeed || typeof g.PrivateFeed.get !== "function") {
      scheduleRender();
      return;
    }
    Promise.all([
      g.PrivateFeed.get("cal-months").catch(function () { return null; }),
      g.PrivateFeed.get("cal-live").catch(function () { return null; }),
      g.PrivateFeed.get("kids-week").catch(function () { return null; })
    ]).then(function (res) {
      if (res[0] && res[0].data) calMonths = res[0].data;
      if (res[1] && res[1].data) calLive = res[1].data;
      if (res[2] && res[2].data) kidsWeek = res[2].data;
      scheduleRender();
    });
  }

  function boot() {
    renderAll();
    loadFeeds();
    g.addEventListener("privatefeed:drop", function (ev) {
      var feed = ev && ev.detail && ev.detail.feed;
      if (!feed || feed === "cal-months") calMonths = null;
      if (!feed || feed === "cal-live") calLive = null;
      if (!feed || feed === "kids-week") kidsWeek = null;
      scheduleRender();
    });
    g.addEventListener("tapsync:pull", function () { scheduleRender(); });
    g.addEventListener("storage", function () { scheduleRender(); });
    setInterval(function () { scheduleRender(); }, 30000);
  }

  g.KidChores = {
    paydays: paydays,
    summary: summary,
    refresh: renderAll,
    _setFeeds: function (cm, cl, kw) { calMonths = cm || null; calLive = cl || null; kidsWeek = kw || null; }
  };

  if (g.document) {
    if (g.document.readyState === "loading") g.document.addEventListener("DOMContentLoaded", boot, { once: true });
    else boot();
  }
})(typeof window !== "undefined" ? window : globalThis);
