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
  var _widgetTab = "auto";
  var _toastTimer = null;
  var _cachedScriptable = "";

  function detectDevice() {
    var ua = navigator.userAgent || "";
    var plat = navigator.platform || "";
    var touch = navigator.maxTouchPoints || 0;
    var isIPad = /iPad/.test(ua) || (plat === "MacIntel" && touch > 1);
    var isIPhone = /iPhone|iPod/.test(ua);
    var isIOS = isIPad || isIPhone;
    var isAndroid = /Android/i.test(ua);
    var isLinuxTouchTablet = !isIOS && !isAndroid && /Linux/i.test(ua) && touch > 1 && Math.min(screen.width || 0, screen.height || 0) >= 600;
    if (isLinuxTouchTablet) isAndroid = true;
    var isTablet = isIPad || (isAndroid && (!/Mobile/i.test(ua) || isLinuxTouchTablet));
    var platform = isIOS ? "ios" : (isAndroid ? "android" : "desktop");

    var deviceLabel = "Desktop / Laptop";
    if (isIPhone) deviceLabel = "iPhone";
    else if (isIPad) deviceLabel = "iPad";
    else if (isAndroid) deviceLabel = isTablet ? (isLinuxTouchTablet ? "Android Tablet (Desktop mode)" : "Android Tablet") : "Android Phone";
    else if (/Windows/i.test(ua)) deviceLabel = "Windows PC";
    else if (/Mac/i.test(ua) || plat === "MacIntel") deviceLabel = "Mac";
    else if (/Linux/i.test(ua)) deviceLabel = "Linux PC";

    var browser = "Browser";
    if (/EdgA?\/|EdgiOS\//i.test(ua)) browser = "Edge";
    else if (/SamsungBrowser\//i.test(ua)) browser = "Samsung Internet";
    else if (/CriOS\/|Chrome\//i.test(ua) && !/OPR\//i.test(ua)) browser = "Chrome";
    else if (/FxiOS\/|Firefox\//i.test(ua)) browser = "Firefox";
    else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
    else if (/Safari\//i.test(ua) && !/Chrome|CriOS|FxiOS|EdgiOS/i.test(ua)) browser = "Safari";

    var standalone = false;
    try {
      standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    } catch (e) { }

    var cap = window.Capacitor;
    var nativePluginObj = nativePlugin();
    var nativeApp = !!(cap && ((typeof cap.isNativePlatform === "function" && cap.isNativePlatform()) || nativePluginObj));

    var iosMatch = ua.match(/OS (\d+)_/);
    var iosVersion = isIOS && iosMatch ? parseInt(iosMatch[1], 10) : null;
    var andMatch = ua.match(/Android (\d+)/i);
    var androidVersion = isAndroid && andMatch ? parseInt(andMatch[1], 10) : null;

    var signedIn = false;
    try {
      if (typeof _user !== "undefined" && _user && _user.id) signedIn = true;
      else if (typeof SUPA_URL !== "undefined") {
        var sk = "sb-" + SUPA_URL.replace("https://", "").split(".")[0] + "-auth-token";
        var raw = localStorage.getItem(sk);
        var p = raw ? JSON.parse(raw) : null;
        var sess = p && (p.currentSession || p);
        signedIn = !!(sess && sess.user && sess.user.id);
      }
    } catch (e) { }

    var canInstall = !!(window.__m2028Bip && typeof window.__m2028Bip.prompt === "function");

    return {
      platform: platform,
      deviceLabel: deviceLabel,
      browser: browser,
      standalone: standalone,
      nativeApp: nativeApp,
      iosVersion: iosVersion,
      androidVersion: androidVersion,
      signedIn: signedIn,
      canInstall: canInstall
    };
  }

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function todayKey() {
    try { if (typeof TK === "function") return TK(); } catch (e) { }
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
    } catch (e) { }
  }

  function safeStoreGet(key, fallback) {
    try {
      if (typeof S === "object" && S && typeof S.go === "function") return S.go(key, fallback);
      var raw = localStorage.getItem("m_" + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }

  function getAccentHex() {
    return resolveColorHex("--ai-solid") || resolveColorHex("--ai") || "#4fd8a0";
  }

  var _colorCanvasCtx = null;
  function cssColorToHex(val) {
    if (!val) return "";
    val = String(val).trim();
    if (!val || val === "transparent" || val === "none") return "";
    var hm = val.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
    if (hm) {
      var h = hm[1];
      if (h.length === 3) return "#" + h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      return "#" + h.slice(0, 6);
    }
    var rm = val.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
    if (rm) {
      var r = Math.max(0, Math.min(255, Math.round(Number(rm[1]))));
      var g = Math.max(0, Math.min(255, Math.round(Number(rm[2]))));
      var b = Math.max(0, Math.min(255, Math.round(Number(rm[3]))));
      return "#" + [r, g, b].map(function (n) { return n.toString(16).padStart(2, "0"); }).join("");
    }
    try {
      if (!_colorCanvasCtx) {
        var cv = document.createElement("canvas");
        cv.width = 1; cv.height = 1;
        _colorCanvasCtx = cv.getContext("2d", { willReadFrequently: true });
      }
      _colorCanvasCtx.clearRect(0, 0, 1, 1);
      _colorCanvasCtx.fillStyle = "#010203";
      _colorCanvasCtx.fillStyle = val;
      _colorCanvasCtx.fillRect(0, 0, 1, 1);
      var d = _colorCanvasCtx.getImageData(0, 0, 1, 1).data;
      if (d[3] === 0) return "";
      return "#" + [d[0], d[1], d[2]].map(function (n) { return n.toString(16).padStart(2, "0"); }).join("");
    } catch (e) { return ""; }
  }

  function resolveColorHex(cssVar) {
    try {
      var cs = getComputedStyle(document.body || document.documentElement);
      var raw = cs.getPropertyValue(cssVar);
      if (!raw || !raw.trim()) raw = getComputedStyle(document.documentElement).getPropertyValue(cssVar);
      return cssColorToHex(raw);
    } catch (e) { return ""; }
  }

  function hexLuminance(hex) {
    hex = String(hex || "").replace("#", "");
    if (hex.length !== 6) return 0.1;
    var vals = [0, 2, 4].map(function (i) {
      var v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2];
  }

  function getThemePalette() {
    var name = "dark";
    var glass = "translucent";
    try {
      name = document.documentElement.getAttribute("data-theme") || document.body.className || "dark";
      glass = document.documentElement.getAttribute("data-glass") || "translucent";
    } catch (e) { }
    var bg = resolveColorHex("--bg") || "#0c0c0f";
    var surface = resolveColorHex("--s1") || bg;
    var rowBg = resolveColorHex("--s2") || surface;
    var ink = resolveColorHex("--tx") || "#f5f7fa";
    var muted = resolveColorHex("--m2") || resolveColorHex("--mt") || "#96a0b4";
    var accent = resolveColorHex("--ai-solid") || resolveColorHex("--ai") || "#4fd8a0";
    var isLight = hexLuminance(surface) >= 0.42;
    var onAccent = hexLuminance(accent) >= 0.42 ? "#0b1110" : "#ffffff";
    return {
      name: String(name).split(" ")[0] || "dark",
      glass: glass,
      bg: bg,
      surface: surface,
      rowBg: rowBg,
      ink: ink,
      muted: muted,
      accent: accent,
      onAccent: onAccent,
      isLight: isLight
    };
  }

  function getSnapshot() {
    var ds = todayKey();
    var allHabits = [];
    var todayHabits = [];
    try { if (typeof getHabs === "function") allHabits = getHabs() || []; } catch (e) { }
    try { if (typeof getTHabs === "function") todayHabits = getTHabs() || []; } catch (e) { todayHabits = allHabits; }
    var hdAll = safeStoreGet("hd", {});
    var hdToday = (hdAll && hdAll[ds] && typeof hdAll[ds] === "object") ? hdAll[ds] : {};

    var habits = todayHabits.map(function (h) {
      var st = 0;
      try { if (typeof calcHabitStreak === "function") st = calcHabitStreak(h.id) || 0; } catch (e) { }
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
    } catch (e) { }
    var dcDone = (dc.ex ? 1 : 0) + (dc.workout ? 1 : 0) + (dc.food ? 1 : 0);

    var tasksRaw = [];
    try {
      if (typeof getPendingTasks === "function") tasksRaw = getPendingTasks() || [];
      else if (typeof getTasks === "function") tasksRaw = (getTasks() || []).filter(function (t) { return t && !t.done; });
      else tasksRaw = (safeStoreGet("tasks", []) || []).filter(function (t) { return t && !t.done; });
    } catch (e) { }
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
    } catch (e) { }

    var streak = 0;
    try { if (typeof calcStreak === "function") streak = calcStreak() || 0; } catch (e) { }

    return {
      version: 2,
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
      theme: getThemePalette()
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
      pr: snap.pomo.run, pm: snap.pomo.mode, pe: snap.pomo.endTs,
      th: snap.theme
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
    }, 600);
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
      }).catch(function () { });
    } catch (e) { }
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
    } catch (e) { }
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
    } catch (e) { }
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
        plugin.ackPendingActions().catch(function () { });
      }
      pushToNative(true);
    }).catch(function () { }).finally(function () { _draining = false; });
  }

  function wrapMutator(name) {
    var orig = window[name];
    if (typeof orig !== "function" || orig.__mwg) return;
    var w = function () {
      var r = orig.apply(this, arguments);
      try { schedulePush(); } catch (e) { }
      return r;
    };
    w.__mwg = 1;
    window[name] = w;
  }

  function installHooks() {
    ["togH", "markAll", "togTask", "saveTasks", "toggleDailyCheck", "applyTheme", "paintTheme", "ccPick", "ccReset", "ccOceanRed"].forEach(wrapMutator);
    try {
      if (typeof MutationObserver === "function" && nativePlugin()) {
        var _lastThSig = "";
        var checkThemeObs = function () {
          var cs = $("ccStyle"), po = $("palOverride");
          var sig = (document.documentElement.getAttribute("data-theme") || "") + "|" +
            (document.documentElement.getAttribute("data-glass") || "") + "|" +
            (document.body ? document.body.className : "") + "|" +
            (cs ? cs.textContent.length : 0) + "|" + (po ? po.textContent.length : 0);
          if (sig === _lastThSig) return;
          _lastThSig = sig;
          schedulePush();
        };
        var thObs = new MutationObserver(checkThemeObs);
        thObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-glass"] });
        if (document.body) thObs.observe(document.body, { attributes: true, attributeFilter: ["class"] });
      }
    } catch (e) { }
    if (window.M2028Pom && !window.M2028Pom.__mwg) {
      ["start", "pause", "resume", "stop"].forEach(function (m) {
        var orig = window.M2028Pom[m];
        if (typeof orig !== "function") return;
        window.M2028Pom[m] = function () {
          var r = orig.apply(this, arguments);
          try { schedulePush(); } catch (e) { }
          return r;
        };
      });
      window.M2028Pom.__mwg = 1;
    }
    var origGlass = window.m2028SetGlassMode;
    if (typeof origGlass === "function" && !origGlass.__mwg) {
      var wg = function () {
        var r = origGlass.apply(this, arguments);
        try { schedulePush(); } catch (e) { }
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
      ".wg-tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px}",
      ".wg-tab{border:1px solid var(--b,#2b3040);background:var(--s2,#181c26);color:var(--m2,#9aa0b0);border-radius:9px;padding:6px 5px;font:600 11px inherit;cursor:pointer;white-space:nowrap}",
      ".wg-tab.on{background:color-mix(in srgb,var(--ai,#4fd8a0) 18%,transparent);border-color:var(--ai,#4fd8a0);color:var(--tx,#fff)}",
      ".wg-det{background:color-mix(in srgb,var(--ai,#4fd8a0) 10%,var(--s2,#171b24));border:1px solid color-mix(in srgb,var(--ai,#4fd8a0) 35%,transparent);border-radius:11px;padding:9px 11px;margin-bottom:9px;font-size:11.5px;line-height:1.35;color:var(--tx,#eee)}",
      ".wg-det-t{font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--ai,#4fd8a0);margin-bottom:3px}",
      ".wg-det-main{font-size:12.5px;font-weight:700;margin-bottom:5px}",
      ".wg-chips{display:flex;flex-wrap:wrap;gap:5px}",
      ".wg-chip{font-size:10px;font-weight:600;padding:2px 7px;border-radius:999px;background:color-mix(in srgb,var(--tx,#fff) 9%,transparent);color:var(--m2,#cbd1df)}",
      ".wg-chip.ok{background:color-mix(in srgb,var(--ai,#4fd8a0) 22%,transparent);color:var(--ai,#4fd8a0)}",
      ".wg-step{display:flex;gap:8px;align-items:flex-start;margin:6px 0;font-size:11.5px;line-height:1.4;color:var(--m2,#b6bdcc)}",
      ".wg-num{flex:0 0 18px;width:18px;height:18px;border-radius:50%;background:color-mix(in srgb,var(--ai,#4fd8a0) 22%,transparent);color:var(--ai,#4fd8a0);font:700 10.5px/18px inherit;text-align:center;margin-top:1px}",
      ".wg-num.done{background:var(--ai,#4fd8a0);color:#000}",
      ".wg-step-b{flex:1;min-width:0}",
      ".wg-step-b strong{color:var(--tx,#fff)}",
      ".wg-more{margin-top:7px;font-size:11px;color:var(--m2,#9aa0b0)}",
      ".wg-more summary{cursor:pointer;font-weight:600;color:var(--tx,#e4e8f2);padding:3px 0}",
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
    } catch (e) { }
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

  function stepHtml(num, body, isDone) {
    return '<div class="wg-step"><span class="wg-num' + (isDone ? " done" : "") + '">' + (isDone ? "✓" : num) + '</span><div class="wg-step-b">' + body + '</div></div>';
  }

  function renderDetectedBanner(d) {
    var box = $("wgDetected");
    if (!box) return;
    var icon = d.platform === "ios" ? "📱" : (d.platform === "android" ? "🤖" : "💻");
    var ver = d.iosVersion ? (" · iOS " + d.iosVersion) : (d.androidVersion ? (" (" + d.androidVersion + ")") : "");
    var env = d.nativeApp ? "Native M2028 app" : (d.standalone ? "Installed app (PWA)" : d.browser);
    box.innerHTML =
      '<div class="wg-det">' +
      '<div class="wg-det-t">Step 1 · Detected on this device</div>' +
      '<div class="wg-det-main">' + icon + " " + esc(d.deviceLabel + ver) + " · " + esc(env) + '</div>' +
      '<div class="wg-chips">' +
      '<span class="wg-chip' + (d.nativeApp || d.standalone ? " ok" : "") + '">' + (d.nativeApp ? "Native app" : (d.standalone ? "Installed on Home Screen" : "Browser (not installed yet)")) + '</span>' +
      '<span class="wg-chip' + (d.signedIn ? " ok" : "") + '">' + (d.signedIn ? "Signed in · live sync ready" : "Guest mode · quick links") + '</span>' +
      (d.nativeApp ? '<span class="wg-chip ok">WidgetBridge connected</span>' : "") +
      '</div>' +
      '</div>';
  }

  function renderPanel() {
    var body = $("wgPanel");
    if (!body) return;
    var d = detectDevice();
    renderDetectedBanner(d);

    var target = _widgetTab === "auto" ? d.platform : _widgetTab;
    $("wgTabAuto").classList.toggle("on", _widgetTab === "auto");
    $("wgTabIos").classList.toggle("on", _widgetTab === "ios");
    $("wgTabAnd").classList.toggle("on", _widgetTab === "android");

    var addUrl = BASE_URL + "index.html?action=add-task";
    var exUrl = BASE_URL + "index.html?action=toggle-daily&k=ex";
    var gymUrl = BASE_URL + "index.html?action=toggle-daily&k=workout";
    var foodUrl = BASE_URL + "index.html?action=toggle-daily&k=food";
    var pomoUrl = BASE_URL + "index.html?action=pomo-start";

    if (d.nativeApp && _widgetTab === "auto" && (d.platform === "android" || d.platform === "ios")) {
      var steps = d.platform === "android"
        ? stepHtml(1, "Go to your Android Home Screen and <strong>long-press an empty space</strong>.") +
        stepHtml(2, "Tap <strong>Widgets</strong> → scroll to <strong>M2028</strong>.") +
        stepHtml(3, "Drag <strong>M2028 Tracker</strong> onto your Home Screen. Buttons toggle Daily Check, habits, tasks, and Pomodoro right in place.")
        : stepHtml(1, "Go to your Home Screen and <strong>long-press an empty space</strong>.") +
        stepHtml(2, d.iosVersion && d.iosVersion >= 18 ? "Tap <strong>Edit → Add Widget</strong> and search <strong>M2028</strong>." : "Tap <strong>+</strong> (top-left) and search <strong>M2028</strong>.") +
        stepHtml(3, "Pick <strong>Small, Medium, or Large</strong> → tap <strong>Add Widget</strong>. " + (d.iosVersion && d.iosVersion < 17 ? "Upgrade to iOS 17+ for in-place button toggles." : "Buttons toggle right in place without opening the app."));
      body.innerHTML =
        '<div class="wg-card"><b>Step 2 · Add your native ' + (d.platform === "ios" ? "iPhone / iPad" : "Android") + ' widget</b>' +
        steps +
        '<div class="wg-btnrow"><button type="button" class="btn b-ai sm" id="wgRefreshNow">Refresh widget now</button></div></div>';
      $("wgRefreshNow").onclick = function () { pushToNative(true).then(function () { showToast("✓ Widget refreshed"); }); };
      return;
    }

    if (target === "ios") {
      var isHereIos = d.platform === "ios";
      var installStep = (isHereIos && d.standalone)
        ? stepHtml(1, "<strong>M2028 is already installed</strong> on your Home Screen.", true)
        : (isHereIos && d.browser !== "Safari")
          ? stepHtml(1, "Open this page in <strong>Safari</strong> (tap Share → Open in Safari), then tap <strong>Share (□↑) → Add to Home Screen → Add</strong>.")
          : stepHtml(1, "In <strong>Safari</strong>, tap <strong>Share (□↑) → Add to Home Screen → Add</strong> so action buttons open M2028 cleanly as an app.");
      var addWidgetHint = (isHereIos && d.iosVersion && d.iosVersion >= 18)
        ? "Long-press your Home Screen → <strong>Edit → Add Widget</strong> → search <strong>Scriptable</strong> (Medium or Large)."
        : "Long-press your Home Screen → tap <strong>+</strong> → search <strong>Scriptable</strong> (Medium or Large).";
      var signInHint = isHereIos
        ? (d.signedIn
          ? "Tap <strong>▶ Run</strong> once inside Scriptable and sign in with your M2028 email & password (stored only in iOS Keychain)."
          : "Tap <strong>▶ Run</strong> once inside Scriptable → choose <strong>Skip (quick-link mode)</strong> (or sign in later with an M2028 account for live sync).")
        : "Tap <strong>▶ Run</strong> once inside Scriptable to sign in with your M2028 account (stored only in iOS Keychain) — or pick <strong>Skip</strong> for quick-link mode.";

      body.innerHTML =
        '<div class="wg-card">' +
        '<b>Step 2 · Steps for ' + (isHereIos ? esc(d.deviceLabel) : "iPhone / iPad") + ' (works now, no Mac/Xcode)</b>' +
        installStep +
        stepHtml(2, "Install <strong>Scriptable</strong> from the App Store (free).") +
        stepHtml(3, "Tap <strong>Copy Scriptable code</strong> below, open Scriptable → tap <strong>+</strong> → paste → rename the script to <strong>M2028</strong>.") +
        stepHtml(4, signInHint) +
        stepHtml(5, addWidgetHint) +
        stepHtml(6, "Long-press the widget → <strong>Edit Widget</strong> → set <strong>Script</strong> to <strong>M2028</strong>.") +
        '<div class="wg-btnrow">' +
        '<button type="button" class="btn b-ai sm" id="wgCopyScript">Copy Scriptable code</button>' +
        '<button type="button" class="btn b-gh sm" id="wgCopyAddUrl">Copy +Task link</button>' +
        '</div>' +
        '<details class="wg-more"><summary>Optional: silent toggles & native WidgetKit</summary>' +
        '<div class="wg-note">• <strong>iOS Shortcuts:</strong> run Scriptable script <code>M2028</code> with input <code>toggle-daily:ex</code>, <code>toggle-habit:&lt;id&gt;</code>, or <code>toggle-task:&lt;id&gt;</code> to update Supabase without opening the app.<br>• <strong>Native WidgetKit:</strong> for true iOS 17+ in-place buttons, add <code>widgets/ios-widgetkit/</code> to a Capacitor iOS build in Xcode (App Group <code>group.com.example.m2028</code>).</div>' +
        '</details>' +
        '</div>';
      $("wgCopyScript").onclick = copyScriptableCode;
      $("wgCopyAddUrl").onclick = function () { copyText(addUrl, "Copied +Task link"); };
      return;
    }

    if (target === "android") {
      var isHereAnd = d.platform === "android";
      var andInstallTxt = "In <strong>Chrome</strong>, tap <strong>⋮ → Install app</strong> (or Add to Home screen).";
      if (isHereAnd && d.browser === "Edge") andInstallTxt = "In <strong>Edge</strong>, tap <strong>≡ → Add to phone / Install</strong>.";
      else if (isHereAnd && d.browser === "Samsung Internet") andInstallTxt = "In <strong>Samsung Internet</strong>, tap <strong>≡ → Add page to → Home screen</strong>.";
      else if (isHereAnd && d.browser === "Firefox") andInstallTxt = "In <strong>Firefox</strong>, tap <strong>⋮ → Install</strong>.";

      var andStep1 = (isHereAnd && d.standalone)
        ? stepHtml(1, "<strong>M2028 is already installed</strong> on your Android Home Screen.", true)
        : stepHtml(1, andInstallTxt + (isHereAnd && d.canInstall ? ' <button type="button" class="btn b-ai sm" id="wgInstallNow" style="margin-left:4px;padding:3px 9px;font-size:10.5px">Install now</button>' : ""));

      body.innerHTML =
        '<div class="wg-card">' +
        '<b>Step 2 · Steps for ' + (isHereAnd ? esc(d.deviceLabel) : "Android Phone / Tablet") + ' (works now)</b>' +
        andStep1 +
        stepHtml(2, "Long-press the <strong>M2028 icon</strong> on your Home Screen for 4 instant actions: <strong>Add task</strong>, <strong>Focus</strong>, <strong>Exercise</strong>, and <strong>Body</strong>.") +
        stepHtml(3, "Want a <strong>real resizable M2028 Tracker widget</strong> (phones &amp; Android tablets)? Install the <strong>M2028 APK</strong> from GitHub Actions, open it once, then long-press your Home Screen → <strong>Widgets → M2028</strong> (resize taller on tablets to show up to 5 habits &amp; 3 tasks). Or use <strong>HTTP Shortcuts</strong> / <strong>KWGT</strong> with these action links:") +
        '<input class="wg-url" readonly value="' + esc(addUrl) + '" aria-label="Add task URL">' +
        '<div class="wg-btnrow">' +
        '<button type="button" class="btn b-gh sm" id="wgCopyAddUrl">+ Task</button>' +
        '<button type="button" class="btn b-gh sm" id="wgCopyExUrl">Ex ✓</button>' +
        '<button type="button" class="btn b-gh sm" id="wgCopyGymUrl">Gym ✓</button>' +
        '<button type="button" class="btn b-gh sm" id="wgCopyFoodUrl">Food ✓</button>' +
        '<button type="button" class="btn b-gh sm" id="wgCopyPomoUrl">Focus ▶</button>' +
        '</div>' +
        '<details class="wg-more"><summary>Optional: true native Android AppWidget</summary>' +
        '<div class="wg-note">Drop <code>widgets/android/</code> into a Capacitor Android project to get a resizable home-screen widget with live Daily Check, habit, task, Pomodoro, and +Task buttons that work without opening the app.</div>' +
        '</details>' +
        '</div>';
      if ($("wgInstallNow")) {
        $("wgInstallNow").onclick = function () {
          try { window.__m2028Bip.prompt(); } catch (e) { }
        };
      }
      $("wgCopyAddUrl").onclick = function () { copyText(addUrl, "Copied +Task link"); };
      $("wgCopyExUrl").onclick = function () { copyText(exUrl, "Copied Exercise link"); };
      $("wgCopyGymUrl").onclick = function () { copyText(gymUrl, "Copied Workout link"); };
      $("wgCopyFoodUrl").onclick = function () { copyText(foodUrl, "Copied Food link"); };
      $("wgCopyPomoUrl").onclick = function () { copyText(pomoUrl, "Copied Focus link"); };
      return;
    }

    // Desktop / Laptop detected view
    body.innerHTML =
      '<div class="wg-card">' +
      '<b>Step 2 · Home-screen widgets are for phones & tablets</b>' +
      stepHtml(1, d.standalone
        ? "<strong>M2028 is installed</strong> here — right-click the pinned app icon for <strong>Add task / Focus / Exercise / Body</strong> shortcuts."
        : "Install M2028 on this " + esc(d.deviceLabel) + " for right-click taskbar/dock shortcuts (<strong>Add task, Focus, Exercise, Body</strong>)." + (d.canInstall ? ' <button type="button" class="btn b-ai sm" id="wgInstallNow" style="margin-left:4px;padding:3px 9px;font-size:10.5px">Install app</button>' : ""), d.standalone) +
      stepHtml(2, "To put a widget on your phone, open M2028 on your phone (it auto-detects it!), or pick your phone below to preview its steps now:") +
      '<div class="wg-btnrow">' +
      '<button type="button" class="btn b-ai sm" id="wgPickIos">Show iPhone / iPad steps</button>' +
      '<button type="button" class="btn b-gh sm" id="wgPickAnd">Show Android steps</button>' +
      '</div>' +
      '</div>';
    if ($("wgInstallNow")) {
      $("wgInstallNow").onclick = function () {
        try { window.__m2028Bip.prompt(); } catch (e) { }
      };
    }
    $("wgPickIos").onclick = function () { _widgetTab = "ios"; renderPanel(); };
    $("wgPickAnd").onclick = function () { _widgetTab = "android"; renderPanel(); };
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
      '<div id="wgDetected"></div>' +
      '<div class="wg-tabs">' +
      '<button type="button" class="wg-tab" id="wgTabAuto">This device</button>' +
      '<button type="button" class="wg-tab" id="wgTabIos">iPhone / iPad</button>' +
      '<button type="button" class="wg-tab" id="wgTabAnd">Android</button>' +
      '</div>' +
      '<div id="wgPanel"></div>' +
      '<div class="wg-note" style="margin:6px 0 5px">Live preview (tap any button to test it on your real data):</div>' +
      '<div class="wg-prev" id="wgPreview"></div>' +
      '</div>';
    document.body.appendChild(ov);
    $("wgCloseBtn").onclick = function () {
      if (typeof closeMo === "function") closeMo("widgetMo");
      else ov.classList.remove("op");
    };
    $("wgTabAuto").onclick = function () { _widgetTab = "auto"; renderPanel(); };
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
    _widgetTab = "auto";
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
    detectDevice: detectDevice,
    getSnapshot: getSnapshot,
    pushToNative: pushToNative,
    drainPendingActions: drainPendingActions,
    handleAction: applyAction,
    handleParams: handleParams,
    openSetup: openSetup
  };

  function installScrollPerfGuard() {
    var scrollTimer = null;
    var scrolling = false;
    var root = document.documentElement;
    window.addEventListener("scroll", function () {
      if (!scrolling) {
        scrolling = true;
        root.classList.add("m2028-scrolling");
      }
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(function () {
        scrolling = false;
        root.classList.remove("m2028-scrolling");
      }, 160);
    }, { passive: true, capture: true });
  }

  function boot() {
    injectStyles();
    injectSettingsButton();
    installHooks();
    installScrollPerfGuard();
    if (nativePlugin()) drainPendingActions();
    handleUrlWithRetry(10);
    // Defer initial native sync until after first paint so startup stays instant
    var deferred = function () {
      syncNativeAuth();
      pushToNative(true);
    };
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(deferred, { timeout: 2000 });
    else setTimeout(deferred, 1200);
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
  window.addEventListener("online", function () {
    drainPendingActions();
    syncNativeAuth();
    pushToNative(false);
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
