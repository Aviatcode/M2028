/* M2028 Home-Screen Widget Bridge & Setup Hub
 * Works across:
 *  - Web / PWA: handles ?action= deep links from app-icon shortcuts, iOS Scriptable, Android KWGT / HTTP Shortcuts
 *  - Capacitor Native (Android AppWidget / iOS WidgetKit): pushes live snapshots & drains queued offline actions
 *  - In-app UI: injects a "Widgets" button in Settings (#acctMo) with live preview + copyable setup guides
 */
(function () {
  "use strict";

  var BASE_URL = (location.origin && /^https?:/i.test(location.origin))
    ? (location.origin + location.pathname.replace(/[^/]*$/, ""))
    : "https://aviatcode.github.io/M2028/";
  var SCRIPTABLE_REL = "widgets/ios-scriptable/M2028-Widget.js";
  var ACTIONS_TO_STRIP = ["action", "k", "id", "tab", "min"];
  var _pushTimer = null;
  var _lastSnapHash = "";
  var _draining = false;
  var _widgetTab = (/iP(hone|ad|od)/.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) ? "ios" : "android";
  var _toastTimer = null;
  var _cachedScriptable = "";

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function todayKey() {
    try { if (typeof TK === "function") return TK(); } catch (e) {}
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function showToast(msg) {
    try {
      var el = $("m2028WToast");
      if (!el) {
        el = document.createElement("div");
        el.id = "m2028WToast";
        el.setAttribute("role", "status");
        el.setAttribute("aria-live", "polite");
        document.body.appendChild(el);
      }
      el.textContent = msg;
      el.classList.add("on");
      clearTimeout(_toastTimer);
      _toastTimer = setTimeout(function () { el.classList.remove("on"); }, 2400);
    } catch (e) {}
  }

  function safeStoreGet(key, fallback) {
    try {
      if (typeof S === "object" && S && typeof S.go === "function") return S.go(key, fallback);
      var raw = localStorage.getItem("m_" + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }

  function getAccentHex() {
    try {
      var cs = getComputedStyle(document.documentElement);
      return (cs.getPropertyValue("--ai") || "#4fd8a0").trim() || "#4fd8a0";
    } catch (e) { return "#4fd8a0"; }
  }

  function getSnapshot() {
    var ds = todayKey();
    var allHabits = [];
    var todayHabits = [];
    try { if (typeof getHabs === "function") allHabits = getHabs() || []; } catch (e) {}
    try { if (typeof getTHabs === "function") todayHabits = getTHabs() || []; } catch (e) { todayHabits = allHabits; }
    var hdAll = safeStoreGet("hd", {});
    var hdToday = (hdAll && hdAll[ds] && typeof hdAll[ds] === "object") ? hdAll[ds] : {};

    var habits = todayHabits.map(function (h) {
      var st = 0;
      try { if (typeof calcHabitStreak === "function") st = calcHabitStreak(h.id) || 0; } catch (e) {}
      return {
        id: String(h.id || ""),
        label: String(h.label || "Habit"),
        done: !!hdToday[h.id],
        streak: st
      };
    });
    var habitsDone = habits.filter(function (h) { return h.done; }).length;

    var dc = { ex: false, workout: false, food: false };
    try {
      if (typeof window.getDailyCheck === "function") {
        var r = window.getDailyCheck(ds) || {};
        dc = { ex: !!r.ex, workout: !!r.workout, food: !!r.food };
      } else {
        var dcMap = safeStoreGet("dailyCheck", {});
        var r2 = (dcMap && dcMap[ds]) || {};
        dc = { ex: !!r2.ex, workout: !!r2.workout, food: !!r2.food };
      }
    } catch (e) {}
    var dcDone = (dc.ex ? 1 : 0) + (dc.workout ? 1 : 0) + (dc.food ? 1 : 0);

    var tasksRaw = [];
    try {
      if (typeof getPendingTasks === "function") tasksRaw = getPendingTasks() || [];
      else if (typeof getTasks === "function") tasksRaw = (getTasks() || []).filter(function (t) { return t && !t.done; });
      else tasksRaw = (safeStoreGet("tasks", []) || []).filter(function (t) { return t && !t.done; });
    } catch (e) {}
    var tasks = tasksRaw.slice(0, 8).map(function (t) {
      return {
        id: String(t.id || ""),
        text: String(t.text || ""),
        date: t.date || null,
        time: t.time || null,
        done: !!t.done
      };
    });

    var pomo = { run: false, mode: "focus", remainingSec: 1500, phaseLengthSec: 1500, endTs: null, cur: 0, total: 4, subject: null };
    try {
      if (window.M2028Pom && typeof window.M2028Pom.getState === "function") {
        var ps = window.M2028Pom.getState();
        if (ps) {
          pomo = {
            run: !!ps.run,
            mode: String(ps.mode || "focus"),
            remainingSec: Number(ps.remainingSec || 0),
            phaseLengthSec: Number(ps.phaseLengthSec || 1500),
            endTs: ps.run ? Date.now() + Number(ps.remainingSec || 0) * 1000 : null,
            cur: Number(ps.cur || 0),
            total: Number(ps.total || 4),
            subject: ps.subject || null
          };
        }
      } else {
        var rawP = JSON.parse(localStorage.getItem("pom_state") || "null");
        if (rawP) {
          var rem = rawP.run && rawP.endTs ? Math.max(0, Math.round((rawP.endTs - Date.now()) / 1000)) : Number(rawP.rem || 0);
          pomo = {
            run: !!rawP.run,
            mode: String(rawP.mode || "focus"),
            remainingSec: rem,
            phaseLengthSec: Number(rawP.phaseLen || 1500),
            endTs: rawP.endTs || null,
            cur: Number(rawP.cur || 0),
            total: Number(rawP.tot || 4),
            subject: rawP.sub || null
          };
        }
      }
    } catch (e) {}

    var streak = 0;
    try { if (typeof calcStreak === "function") streak = calcStreak() || 0; } catch (e) {}

    var theme = "dark";
    var glass = "translucent";
    try {
      theme = document.documentElement.getAttribute("data-theme") || document.body.className || "dark";
      glass = document.documentElement.getAttribute("data-glass") || "translucent";
    } catch (e) {}

    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      date: ds,
      streak: streak,
      habitsDone: habitsDone,
      habitsTotal: habits.length,
      habits: habits.slice(0, 8),
      dailyCheck: { ex: dc.ex, workout: dc.workout, food: dc.food, done: dcDone, total: 3 },
      tasksPending: tasksRaw.length,
      tasks: tasks,
      pomo: pomo,
      theme: { name: String(theme).split(" ")[0] || "dark", glass: glass, accent: getAccentHex() }
    };
  }

  function nativePlugin() {
    try {
      return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.WidgetBridge
        ? window.Capacitor.Plugins.WidgetBridge
        : null;
    } catch (e) { return null; }
  }

  function pushToNative(force) {
    var plugin = nativePlugin();
    if (!plugin || typeof plugin.updateSnapshot !== "function") return Promise.resolve(false);
    var snap = getSnapshot();
    var h = JSON.stringify({
      d: snap.date, s: snap.streak, dc: snap.dailyCheck,
      hb: snap.habits, tk: snap.tasks, tp: snap.tasksPending,
      pr: snap.pomo.run, pm: snap.pomo.mode, pe: snap.pomo.endTs, pg: snap.theme.glass
    });
    if (!force && h === _lastSnapHash) return Promise.resolve(false);
    _lastSnapHash = h;
    return Promise.resolve(plugin.updateSnapshot({ snapshot: JSON.stringify(snap) }))
      .then(function () { return true; })
      .catch(function () { return false; });
  }

  function schedulePush() {
    clearTimeout(_pushTimer);
    _pushTimer = setTimeout(function () {
      pushToNative(false);
      if ($("widgetMo") && $("widgetMo").classList.contains("op")) renderPreview();
    }, 180);
  }

  function syncNativeAuth() {
    var plugin = nativePlugin();
    if (!plugin || typeof plugin.setAuthConfig !== "function") return;
    try {
      if (typeof SUPA_URL === "undefined" || typeof SUPA_KEY === "undefined") return;
      var storeKey = "sb-" + SUPA_URL.replace("https://", "").split(".")[0] + "-auth-token";
      var raw = localStorage.getItem(storeKey);
      var parsed = raw ? JSON.parse(raw) : null;
      var sess = parsed && (parsed.currentSession || parsed);
      var tok = sess && sess.access_token ? sess.access_token : "";
      var ref = sess && sess.refresh_token ? sess.refresh_token : "";
      var uid = sess && sess.user && sess.user.id ? sess.user.id : "";
      plugin.setAuthConfig({
        url: SUPA_URL,
        anonKey: SUPA_KEY,
        accessToken: tok,
        refreshToken: ref,
        userId: uid
      }).catch(function () {});
    } catch (e) {}
  }

  function applyAction(action, params, opts) {
    opts = opts || {};
    var p = params || {};
    var get = function (k) { return (p && typeof p.get === "function") ? p.get(k) : p[k]; };
    action = String(action || "").toLowerCase().trim();
    if (!action) return false;

    try {
      if (action === "add-task") {
        if (typeof window.m2028QuickAdd === "function") {
          window.m2028QuickAdd(get("text") || "");
          return true;
        }
        return false;
      }
      if (action === "toggle-daily") {
        var k = String(get("k") || "").toLowerCase();
        if (["ex", "workout", "food"].indexOf(k) < 0) return false;
        if (typeof window.toggleDailyCheck !== "function") return false;
        window.toggleDailyCheck(k);
        var labels = { ex: "Exercise", workout: "Workout", food: "Food clean" };
        var st = window.getDailyCheck ? window.getDailyCheck() : {};
        if (!opts.silent) showToast((st[k] ? "✓ " : "Unchecked ") + labels[k]);
        schedulePush();
        return true;
      }
      if (action === "toggle-habit") {
        var hid = String(get("id") || "");
        if (!hid || typeof togH !== "function") return false;
        var list = (typeof getHabs === "function") ? getHabs() : [];
        var h = list.find(function (x) { return String(x.id) === hid; });
        if (!h) return false;
        togH(hid);
        var hd = (safeStoreGet("hd", {})[todayKey()] || {});
        if (!opts.silent) showToast((hd[hid] ? "✓ " : "Unchecked ") + h.label);
        schedulePush();
        return true;
      }
      if (action === "toggle-task") {
        var tid = String(get("id") || "");
        if (!tid || typeof togTask !== "function") return false;
        var tasks = (typeof getTasks === "function") ? getTasks() : [];
        var t = tasks.find(function (x) { return String(x.id) === tid; });
        if (!t) return false;
        togTask(tid);
        if (!opts.silent) showToast((!t.done ? "✓ Done: " : "Reopened: ") + t.text);
        schedulePush();
        return true;
      }
      if (action === "pomo-start" || action === "pomo-pause" || action === "pomo-resume" || action === "pomo-toggle" || action === "pomo-stop") {
        if (!window.M2028Pom) return false;
        var cur = window.M2028Pom.getState();
        if (action === "pomo-start") {
          var mins = Number(get("min") || 0);
          var startOpts = { resumeExisting: !(mins > 0) };
          if (mins > 0) startOpts.minutes = mins;
          window.M2028Pom.start(startOpts);
          if (!opts.fromQueue && typeof showV === "function") showV("pomo");
          if (!opts.silent) showToast("▶ Focus timer started");
        } else if (action === "pomo-pause") {
          window.M2028Pom.pause();
          if (!opts.silent) showToast("⏸ Focus timer paused");
        } else if (action === "pomo-resume") {
          window.M2028Pom.resume();
          if (!opts.silent) showToast("▶ Focus timer resumed");
        } else if (action === "pomo-toggle") {
          if (cur && cur.run) { window.M2028Pom.pause(); if (!opts.silent) showToast("⏸ Focus timer paused"); }
          else { window.M2028Pom.start({ resumeExisting: true }); if (!opts.silent) showToast("▶ Focus timer started"); }
        } else if (action === "pomo-stop") {
          window.M2028Pom.stop();
          if (!opts.silent) showToast("■ Focus timer stopped");
        }
        schedulePush();
        return true;
      }
      if (action === "open") {
        var tab = String(get("tab") || "dash").toLowerCase();
        var allowed = ["dash", "pomo", "wall", "upsc", "ai", "sched", "road", "block", "period", "body", "notes", "money", "draw"];
        if (allowed.indexOf(tab) < 0) tab = "dash";
        if (typeof showV === "function") showV(tab);
        return true;
      }
    } catch (e) {}
    return false;
  }

  function stripActionParams() {
    try {
      var u = new URL(location.href);
      var changed = false;
      ACTIONS_TO_STRIP.forEach(function (k) {
        if (u.searchParams.has(k)) { u.searchParams.delete(k); changed = true; }
      });
      if (changed) {
        var next = u.pathname + (u.searchParams.toString() ? "?" + u.searchParams.toString() : "") + u.hash;
        history.replaceState(null, "", next);
      }
    } catch (e) {}
  }

  function handleParams(params) {
    try {
      if (!params) return false;
      var action = (typeof params.get === "function") ? params.get("action") : params.action;
      if (!action || action === "add-task") return false; // add-task is already handled by qaFromParams
      var handled = applyAction(action, params);
      if (handled) stripActionParams();
      return handled;
    } catch (e) { return false; }
  }

  function handleUrlWithRetry(triesLeft) {
    var params;
    try { params = new URLSearchParams(location.search); } catch (e) { return; }
    var action = params.get("action");
    if (!action || action === "add-task") return;
    if (handleParams(params)) return;
    if (triesLeft > 0) setTimeout(function () { handleUrlWithRetry(triesLeft - 1); }, 180);
  }

  function drainPendingActions() {
    var plugin = nativePlugin();
    if (_draining || !plugin || typeof plugin.drainPendingActions !== "function") return;
    _draining = true;
    Promise.resolve(plugin.drainPendingActions()).then(function (res) {
      var items = (res && Array.isArray(res.actions)) ? res.actions : [];
      if (!items.length) return;
      items.forEach(function (it) {
        if (it && it.action) applyAction(it.action, it, { silent: true, fromQueue: true });
      });
      if (typeof plugin.ackPendingActions === "function") {
        plugin.ackPendingActions().catch(function () {});
      }
      pushToNative(true);
    }).catch(function () {}).finally(function () { _draining = false; });
  }

  function wrapMutator(name) {
    var orig = window[name];
    if (typeof orig !== "function" || orig.__mwg) return;
    var w = function () {
      var r = orig.apply(this, arguments);
      try { schedulePush(); } catch (e) {}
      return r;
    };
    w.__mwg = 1;
    window[name] = w;
  }

  function installHooks() {
    ["togH", "markAll", "togTask", "saveTasks", "toggleDailyCheck", "renderDash", "renderBody"].forEach(wrapMutator);
    if (window.M2028Pom && !window.M2028Pom.__mwg) {
      ["start", "pause", "resume", "stop"].forEach(function (m) {
        var orig = window.M2028Pom[m];
        if (typeof orig !== "function") return;
        window.M2028Pom[m] = function () {
          var r = orig.apply(this, arguments);
          try { schedulePush(); } catch (e) {}
          return r;
        };
      });
      window.M2028Pom.__mwg = 1;
    }
    var origGlass = window.m2028SetGlassMode;
    if (typeof origGlass === "function" && !origGlass.__mwg) {
      var wg = function () {
        var r = origGlass.apply(this, arguments);
        try { schedulePush(); } catch (e) {}
        return r;
      };
      wg.__mwg = 1;
      window.m2028SetGlassMode = wg;
    }
  }

  /* ---------------- Widget Setup Modal & Live Preview ---------------- */
  function injectStyles() {
    if ($("m2028WidgetCss")) return;
    var st = document.createElement("style");
    st.id = "m2028WidgetCss";
    st.textContent = [
      "#m2028WToast{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 22px);transform:translate(-50%,12px);opacity:0;pointer-events:none;z-index:99999;background:var(--s1,#12151d);color:var(--tx,#fff);border:1px solid var(--ai,#4fd8a0);border-radius:999px;padding:7px 15px;font:600 12.5px system-ui,-apple-system,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.45);transition:opacity .18s ease,transform .18s ease}",
      "#m2028WToast.on{opacity:1;transform:translate(-50%,0)}",
      "#widgetMo .mo{max-width:440px;width:calc(100vw - 24px);max-height:90vh;overflow-y:auto;padding:16px}",
      "#widgetMo .set-head{margin-bottom:8px}",
      ".wg-prev{border-radius:16px;padding:11px;background:color-mix(in srgb,var(--s1,#141722) 86%,transparent);border:1px solid color-mix(in srgb,var(--tx,#fff) 14%,transparent);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);box-shadow:0 10px 26px rgba(0,0,0,.35);margin-bottom:10px}",
      ".wg-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:7px}",
      ".wg-brand{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--m2,#9aa0b0)}",
      ".wg-streak{font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:color-mix(in srgb,var(--ai,#4fd8a0) 18%,transparent);color:var(--ai,#4fd8a0)}",
      ".wg-pills{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:7px}",
      ".wg-pill{border:1px solid color-mix(in srgb,var(--tx,#fff) 14%,transparent);background:color-mix(in srgb,var(--s2,#1f2433) 82%,transparent);color:var(--tx,#fff);border-radius:9px;padding:5px 4px;font:600 11px inherit;cursor:pointer;text-align:center;transition:background .15s,border-color .15s}",
      ".wg-pill.on{background:color-mix(in srgb,var(--ai,#4fd8a0) 24%,transparent);border-color:var(--ai,#4fd8a0);color:var(--ai,#4fd8a0)}",
      ".wg-list{display:flex;flex-direction:column;gap:4px;margin-bottom:8px}",
      ".wg-row{display:flex;align-items:center;gap:8px;border:0;background:color-mix(in srgb,var(--s2,#1f2433) 65%,transparent);color:var(--tx,#fff);border-radius:9px;padding:5px 8px;font:500 11.5px inherit;cursor:pointer;text-align:left;width:100%}",
      ".wg-row .wg-ck{width:15px;height:15px;border-radius:50%;border:1.5px solid var(--m2,#888);display:flex;align-items:center;justify-content:center;font-size:9.5px;flex:0 0 15px}",
      ".wg-row.on .wg-ck{background:var(--ai,#4fd8a0);border-color:var(--ai,#4fd8a0);color:#000}",
      ".wg-row.on .wg-lbl{text-decoration:line-through;opacity:.65}",
      ".wg-lbl{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".wg-foot{display:flex;gap:6px}",
      ".wg-act{flex:1;border:0;border-radius:9px;padding:6px 10px;font:700 11.5px inherit;cursor:pointer;background:var(--ai,#4fd8a0);color:#000}",
      ".wg-act.alt{background:color-mix(in srgb,var(--tx,#fff) 10%,transparent);color:var(--tx,#fff);border:1px solid color-mix(in srgb,var(--tx,#fff) 14%,transparent)}",
      ".wg-tabs{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px}",
      ".wg-tab{border:1px solid var(--b,#2b3040);background:var(--s2,#181c26);color:var(--m2,#9aa0b0);border-radius:9px;padding:6px 8px;font:600 12px inherit;cursor:pointer}",
      ".wg-tab.on{background:color-mix(in srgb,var(--ai,#4fd8a0) 18%,transparent);border-color:var(--ai,#4fd8a0);color:var(--tx,#fff)}",
      ".wg-card{background:var(--s2,#171b24);border:1px solid var(--b,#2a3040);border-radius:11px;padding:10px 11px;margin-bottom:8px;font-size:11.5px;line-height:1.4;color:var(--tx,#eee)}",
      ".wg-card > b{display:block;font-size:12px;margin-bottom:4px}",
      ".wg-card ol{margin:3px 0 0 17px;padding:0;color:var(--m2,#aab0c0)}",
      ".wg-card li{margin:2px 0}",
      ".wg-btnrow{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}",
      ".wg-note{font-size:11px;color:var(--m2,#9aa0b0);line-height:1.38;margin-top:3px}",
      ".wg-url{width:100%;font:11px ui-monospace,monospace;padding:6px 8px;border-radius:8px;border:1px solid var(--b,#2c3242);background:var(--bg,#0d0f15);color:var(--tx,#fff);margin-top:5px}"
    ].join("\n");
    document.head.appendChild(st);
  }

  function fmtSec(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ":" + String(s).padStart(2, "0");
  }

  function copyText(txt, msg) {
    var done = function () { showToast(msg || "Copied"); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(txt).then(done).catch(function () { fallbackCopy(txt, done); });
      }
    } catch (e) {}
    fallbackCopy(txt, done);
    return Promise.resolve();
  }

  function fallbackCopy(txt, cb) {
    try {
      var ta = document.createElement("textarea");
      ta.value = txt;
      ta.style.cssText = "position:fixed;opacity:0;pointer-events:none";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      if (cb) cb();
    } catch (e) { showToast("Copy failed"); }
  }

  function copyScriptableCode() {
    var load = _cachedScriptable
      ? Promise.resolve(_cachedScriptable)
      : fetch(new URL(SCRIPTABLE_REL, location.href).href, { cache: "no-cache" })
          .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
          .then(function (t) { _cachedScriptable = t; return t; });
    load.then(function (code) {
      copyText(code, "✓ Scriptable widget copied");
    }).catch(function () {
      window.open(new URL(SCRIPTABLE_REL, location.href).href, "_blank", "noopener");
      showToast("Opened script file");
    });
  }

  function renderPreview() {
    var box = $("wgPreview");
    if (!box) return;
    var s = getSnapshot();
    var dc = s.dailyCheck;
    var topHabits = s.habits.slice(0, 2);
    var topTask = s.tasks[0] || null;
    var pLabel = s.pomo.run ? ("⏸ " + fmtSec(s.pomo.remainingSec)) : ("▶ Focus " + Math.round((s.pomo.remainingSec || 1500) / 60) + "m");
    var rows = "";
    topHabits.forEach(function (h) {
      rows += '<button type="button" class="wg-row' + (h.done ? " on" : "") + '" data-wg-act="toggle-habit" data-wg-id="' + esc(h.id) + '">' +
        '<span class="wg-ck">' + (h.done ? "✓" : "") + '</span><span class="wg-lbl">' + esc(h.label) + '</span></button>';
    });
    if (topTask) {
      rows += '<button type="button" class="wg-row' + (topTask.done ? " on" : "") + '" data-wg-act="toggle-task" data-wg-id="' + esc(topTask.id) + '">' +
        '<span class="wg-ck">' + (topTask.done ? "✓" : "") + '</span><span class="wg-lbl">☐ ' + esc(topTask.text) + '</span></button>';
    }
    if (!rows) rows = '<div class="wg-note" style="padding:4px 2px">No habits or pending tasks yet.</div>';

    box.innerHTML =
      '<div class="wg-top">' +
        '<span class="wg-brand">M2028 · ' + s.habitsDone + '/' + s.habitsTotal + ' habits</span>' +
        '<span class="wg-streak">🔥 ' + s.streak + 'd</span>' +
      '</div>' +
      '<div class="wg-pills">' +
        '<button type="button" class="wg-pill' + (dc.ex ? " on" : "") + '" data-wg-act="toggle-daily" data-wg-k="ex">' + (dc.ex ? "✓ " : "") + 'Ex</button>' +
        '<button type="button" class="wg-pill' + (dc.workout ? " on" : "") + '" data-wg-act="toggle-daily" data-wg-k="workout">' + (dc.workout ? "✓ " : "") + 'Gym</button>' +
        '<button type="button" class="wg-pill' + (dc.food ? " on" : "") + '" data-wg-act="toggle-daily" data-wg-k="food">' + (dc.food ? "✓ " : "") + 'Food</button>' +
      '</div>' +
      '<div class="wg-list">' + rows + '</div>' +
      '<div class="wg-foot">' +
        '<button type="button" class="wg-act" data-wg-act="add-task">+ Task</button>' +
        '<button type="button" class="wg-act alt" data-wg-act="pomo-toggle">' + esc(pLabel) + '</button>' +
      '</div>';
  }

  function renderPanel() {
    var body = $("wgPanel");
    if (!body) return;
    $("wgTabIos").classList.toggle("on", _widgetTab === "ios");
    $("wgTabAnd").classList.toggle("on", _widgetTab === "android");
    var addUrl = BASE_URL + "index.html?action=add-task";
    var exUrl = BASE_URL + "index.html?action=toggle-daily&k=ex";
    var pomoUrl = BASE_URL + "index.html?action=pomo-start";

    if (_widgetTab === "ios") {
      body.innerHTML =
        '<div class="wg-card">' +
          '<b>Option 1 · Ready now (free Scriptable app)</b>' +
          '<ol>' +
            '<li>Install <b>Scriptable</b> from the App Store.</li>' +
            '<li>Tap <b>Copy Script</b> below, open Scriptable, tap <b>+</b>, and paste it.</li>' +
            '<li>Name it <b>M2028</b>. Run it once to sign in with your M2028 account (stored safely in iOS Keychain) — or skip sign-in for quick buttons only.</li>' +
            '<li>Long-press your Home Screen → <b>+</b> → <b>Scriptable</b> (Medium or Large) → choose script <b>M2028</b>.</li>' +
          '</ol>' +
          '<div class="wg-btnrow">' +
            '<button type="button" class="btn b-ai sm" id="wgCopyScript">Copy Scriptable code</button>' +
            '<button type="button" class="btn b-gh sm" id="wgCopyAddUrl">Copy +Task link</button>' +
          '</div>' +
        '</div>' +
        '<div class="wg-card">' +
          '<b>Option 2 · Native WidgetKit (in-place toggles)</b>' +
          '<div class="wg-note">For true iOS 17+ interactive buttons that tick habits and Daily Check without opening the app, drop <code>widgets/ios-widgetkit/</code> into a Capacitor iOS build in Xcode (macOS required). It uses the same App Group (<code>group.com.example.m2028</code>) as the existing Share Extension.</div>' +
        '</div>';
      $("wgCopyScript").onclick = copyScriptableCode;
      $("wgCopyAddUrl").onclick = function () { copyText(addUrl, "Copied +Task link"); };
    } else {
      body.innerHTML =
        '<div class="wg-card">' +
          '<b>Option 1 · Works right now (PWA icon shortcuts)</b>' +
          '<ol>' +
            '<li>Install M2028 to your home screen from Chrome (<b>⋮ → Install app</b>).</li>' +
            '<li>Long-press the M2028 icon for instant shortcuts: <b>Add task</b>, <b>Daily check</b>, <b>Start Focus</b>, and <b>Exercise ✓</b>.</li>' +
          '</ol>' +
          '<div class="wg-note" style="margin-top:6px">Want a live widget box today? Use <b>HTTP Shortcuts</b> or <b>KWGT</b> with these action links:</div>' +
          '<input class="wg-url" readonly value="' + esc(addUrl) + '" aria-label="Add task URL">' +
          '<div class="wg-btnrow">' +
            '<button type="button" class="btn b-gh sm" id="wgCopyAddUrl">Copy +Task</button>' +
            '<button type="button" class="btn b-gh sm" id="wgCopyExUrl">Copy Exercise ✓</button>' +
            '<button type="button" class="btn b-gh sm" id="wgCopyPomoUrl">Copy Focus ▶</button>' +
          '</div>' +
        '</div>' +
        '<div class="wg-card">' +
          '<b>Option 2 · Native Android AppWidget (in-place toggles)</b>' +
          '<div class="wg-note">Pure websites cannot install Android home-screen widgets directly. Drop <code>widgets/android/</code> into a Capacitor Android project to get a resizable home-screen widget with live Daily Check, Habit, Task, Pomodoro, and +Task buttons that work without opening the app.</div>' +
        '</div>';
      $("wgCopyAddUrl").onclick = function () { copyText(addUrl, "Copied +Task link"); };
      $("wgCopyExUrl").onclick = function () { copyText(exUrl, "Copied Exercise link"); };
      $("wgCopyPomoUrl").onclick = function () { copyText(pomoUrl, "Copied Focus link"); };
    }
  }

  function ensureModal() {
    if ($("widgetMo")) return $("widgetMo");
    injectStyles();
    var ov = document.createElement("div");
    ov.className = "ov";
    ov.id = "widgetMo";
    ov.onclick = function (e) { if (e.target === ov && typeof closeMo === "function") closeMo("widgetMo"); else if (e.target === ov) ov.classList.remove("op"); };
    ov.innerHTML =
      '<div class="mo">' +
        '<div class="set-head"><div class="mot">Home Screen Widgets</div>' +
        '<button type="button" class="set-x" id="wgCloseBtn" aria-label="Close">✕</button></div>' +
        '<div class="wg-note" style="margin-bottom:8px">Live preview (tap any button to test it on your real data):</div>' +
        '<div class="wg-prev" id="wgPreview"></div>' +
        '<div class="wg-tabs">' +
          '<button type="button" class="wg-tab" id="wgTabIos">iPhone / iPad</button>' +
          '<button type="button" class="wg-tab" id="wgTabAnd">Android</button>' +
        '</div>' +
        '<div id="wgPanel"></div>' +
      '</div>';
    document.body.appendChild(ov);
    $("wgCloseBtn").onclick = function () {
      if (typeof closeMo === "function") closeMo("widgetMo");
      else ov.classList.remove("op");
    };
    $("wgTabIos").onclick = function () { _widgetTab = "ios"; renderPanel(); };
    $("wgTabAnd").onclick = function () { _widgetTab = "android"; renderPanel(); };
    $("wgPreview").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-wg-act]");
      if (!btn) return;
      var act = btn.getAttribute("data-wg-act");
      if (act === "add-task") {
        if (typeof closeMo === "function") closeMo("widgetMo");
        else ov.classList.remove("op");
      }
      applyAction(act, { k: btn.getAttribute("data-wg-k"), id: btn.getAttribute("data-wg-id") });
      setTimeout(renderPreview, 60);
    });
    return ov;
  }

  function openSetup() {
    ensureModal();
    renderPreview();
    renderPanel();
    if (typeof closeMo === "function") closeMo("acctMo");
    if (typeof openMo === "function") openMo("widgetMo");
    else $("widgetMo").classList.add("op");
  }

  function injectSettingsButton() {
    if ($("widgetsSetupBtn")) return;
    var acct = $("acctMo");
    if (!acct) return;
    var grid = acct.querySelector(".set-grid");
    if (!grid) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "widgetsSetupBtn";
    btn.className = "btn b-gh set-btn";
    btn.style.gridColumn = "1 / -1";
    btn.title = "Add M2028 widgets to your Android or iPhone home screen";
    btn.textContent = "🧩 Home Screen Widgets";
    btn.onclick = openSetup;
    grid.appendChild(btn);
  }

  window.M2028Widget = {
    getSnapshot: getSnapshot,
    pushToNative: pushToNative,
    drainPendingActions: drainPendingActions,
    handleAction: applyAction,
    handleParams: handleParams,
    openSetup: openSetup
  };

  function boot() {
    injectStyles();
    injectSettingsButton();
    installHooks();
    syncNativeAuth();
    pushToNative(true);
    drainPendingActions();
    handleUrlWithRetry(10);
  }

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) {
      drainPendingActions();
      syncNativeAuth();
      pushToNative(false);
    }
  });
  window.addEventListener("pageshow", function (e) {
    if (e.persisted) handleUrlWithRetry(5);
  });
  window.addEventListener("focus", function () {
    drainPendingActions();
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
