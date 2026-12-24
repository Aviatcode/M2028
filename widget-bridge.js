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
  var _wgShowAllHabits = false;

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

  function wgObj(v) {
    if (typeof v === "string") {
      var s = v.trim();
      if (s && (s.charAt(0) === "{" || s.charAt(0) === "[")) {
        try { v = JSON.parse(s); } catch (e) { return null; }
      }
    }
    return (v && typeof v === "object" && !Array.isArray(v)) ? v : null;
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

  var THEME_STYLES = {
    light: {
      label: "White Mode", isLight: true,
      bg: "#f2fbf8", surface: "#ffffff", rowBg: "#e8f5f0", rowDoneBg: "#cfefe4",
      stroke: "#c4e4da", ink: "#122c25", muted: "#5b7b72", accent: "#0e9c84",
      onAccent: "#ffffff", accentSoft: "#d6f2e8", inputBg: "#ffffff", inputStroke: "#b8dcd1",
      previewBg: "#e3f3ff", previewInk: "#1d3a52", previewStroke: "#b5d8f0",
      decor: "#0e9c84", decor2: "#7fd3c1", decor3: "#b8e6db"
    },
    pink: {
      label: "Girl Mode", isLight: true,
      bg: "#ffd6e6", surface: "#ffeaf2", rowBg: "#ffcde1", rowDoneBg: "#ffc0da",
      stroke: "#ff9bc3", ink: "#4a1d37", muted: "#945274", accent: "#e8478f",
      onAccent: "#ffffff", accentSoft: "#ffc4dd", inputBg: "#fff5fa", inputStroke: "#ffb0ce",
      previewBg: "#fff2c6", previewInk: "#593927", previewStroke: "#f0d08a",
      decor: "#ffffff", decor2: "#ff7fb2", decor3: "#ffe27a"
    },
    dark: {
      label: "Black Mode", isLight: false,
      bg: "#070a0e", surface: "#0b1218", rowBg: "#0e1a22", rowDoneBg: "#0c2930",
      stroke: "#1c7e93", ink: "#eaf6fa", muted: "#7e9da9", accent: "#22d3e6",
      onAccent: "#031a1f", accentSoft: "#0d3039", inputBg: "#091117", inputStroke: "#1d5362",
      previewBg: "#10212b", previewInk: "#d8ecf2", previewStroke: "#2b7e94",
      decor: "#22d3e6", decor2: "#175968", decor3: "#0e3a45"
    },
    journal: {
      label: "Journal Mode", isLight: true,
      bg: "#f6ecd6", surface: "#fcf4e2", rowBg: "#efe1c4", rowDoneBg: "#e8d4ad",
      stroke: "#c8a56b", ink: "#3e2b1c", muted: "#896e54", accent: "#a45e2e",
      onAccent: "#fff8e9", accentSoft: "#ebd6b0", inputBg: "#fff9ec", inputStroke: "#c9a97a",
      previewBg: "#fbf0ce", previewInk: "#4b3724", previewStroke: "#d6ba86",
      decor: "#b58a55", decor2: "#d7c096", decor3: "#c99a4e"
    }
  };

  function detectThemeMode() {
    var cls = "";
    try { cls = String((document.body && document.body.className) || ""); } catch (e) { }
    if (/\bjournal\b/.test(cls)) return "journal";
    if (/\bpink\b/.test(cls)) return "pink";
    if (/\blight\b/.test(cls)) return "light";
    var raw = "";
    try { if (typeof S === "object" && S && typeof S.go === "function") raw = String(S.go("theme", "") || ""); } catch (e) { }
    if (!raw) try { raw = String(document.documentElement.getAttribute("data-theme") || ""); } catch (e) { }
    raw = raw.toLowerCase();
    if (raw.indexOf("journal") >= 0) return "journal";
    if (raw.indexOf("pink") >= 0 || raw.indexOf("girl") >= 0) return "pink";
    if (raw.indexOf("light") >= 0 || raw.indexOf("white") >= 0) return "light";
    return "dark";
  }

  function getThemePalette() {
    var mode = detectThemeMode();
    var glass = "translucent";
    try { glass = document.documentElement.getAttribute("data-glass") || "translucent"; } catch (e) { }
    var t = THEME_STYLES[mode] || THEME_STYLES.dark;
    return {
      name: mode,
      mode: mode,
      label: t.label,
      glass: glass,
      bg: t.bg,
      surface: t.surface,
      rowBg: t.rowBg,
      rowDoneBg: t.rowDoneBg,
      stroke: t.stroke,
      ink: t.ink,
      muted: t.muted,
      accent: t.accent,
      onAccent: t.onAccent,
      accentSoft: t.accentSoft,
      inputBg: t.inputBg,
      inputStroke: t.inputStroke,
      previewBg: t.previewBg,
      previewInk: t.previewInk,
      previewStroke: t.previewStroke,
      decor: t.decor,
      decor2: t.decor2,
      decor3: t.decor3,
      isLight: t.isLight
    };
  }

  function getNotesPreview() {
    var live = [];
    try {
      var ns = window.M2028Notes && window.M2028Notes.state;
      if (ns && Array.isArray(ns.notes)) {
        live = ns.notes.filter(function (n) { return n && !n.trashed && !n.archived; });
        live.sort(function (a, b) {
          var pa = a && a.pinned ? 1 : 0, pb = b && b.pinned ? 1 : 0;
          if (pa !== pb) return pb - pa;
          return (Number(b && b.updated) || 0) - (Number(a && a.updated) || 0);
        });
      }
    } catch (e) { }
    var items = [];
    for (var i = 0; i < live.length && items.length < 60; i++) {
      var n = live[i] || {};
      var title = String(n.title || "").trim();
      var body = String(n.body || "").trim();
      if (!title && !body && Array.isArray(n.items)) {
        body = n.items.map(function (it) { return it && it.text ? String(it.text).trim() : ""; }).filter(Boolean).join(" · ");
      }
      if (!body && n.url) body = String(n.url);
      var preview = (title && body) ? (title + " — " + body) : (title || body);
      preview = preview.replace(/\s+/g, " ").trim().slice(0, 220);
      if (!preview) preview = "Untitled note";
      items.push({
        id: String(n.id || ""),
        title: title.slice(0, 100),
        body: body.slice(0, 180),
        preview: preview,
        pinned: !!n.pinned,
        updated: Number(n.updated) || 0
      });
    }
    return { count: live.length, items: items };
  }

  function getSnapshot() {
    var ds = todayKey();
    var allHabits = [];
    var todayHabits = [];
    try { if (typeof getHabs === "function") allHabits = getHabs() || []; } catch (e) { }
    try { if (typeof getTHabs === "function") todayHabits = getTHabs() || []; } catch (e) { todayHabits = allHabits; }
    var hdAll = wgObj(safeStoreGet("hd", {})) || {};
    var hdToday = wgObj(hdAll[ds]) || {};

    var habits = todayHabits.map(function (h) {
      var st = 0;
      try { if (typeof calcHabitStreak === "function") st = calcHabitStreak(h.id) || 0; } catch (e) { }
      return {
        id: String(h.id || ""),
        label: String(h.label || "Habit"),
        done: hdToday[h.id] === true,
        streak: st
      };
    });
    var habitsDone = habits.filter(function (h) { return h.done; }).length;

    var dc = { ex: false, workout: false, food: false };
    try {
      if (typeof window.getDailyCheck === "function") {
        var r = wgObj(window.getDailyCheck(ds)) || {};
        dc = { ex: r.ex === true, workout: r.workout === true, food: r.food === true };
      } else {
        var dcMap = wgObj(safeStoreGet("dailyCheck", {})) || {};
        var r2 = wgObj(dcMap[ds]) || {};
        dc = { ex: r2.ex === true, workout: r2.workout === true, food: r2.food === true };
      }
    } catch (e) { }
    var dcDone = (dc.ex ? 1 : 0) + (dc.workout ? 1 : 0) + (dc.food ? 1 : 0);

    var tasksRaw = [];
    try {
      if (typeof getPendingTasks === "function") tasksRaw = getPendingTasks() || [];
      else if (typeof getTasks === "function") tasksRaw = (getTasks() || []).filter(function (t) { return t && !t.done; });
      else tasksRaw = (safeStoreGet("tasks", []) || []).filter(function (t) { return t && !t.done; });
    } catch (e) { }
    var tasks = tasksRaw.slice(0, 50).map(function (t) {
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

    var subjects = ["AI/Python", "Polity", "History", "Economics", "Geography", "Other"];
    try {
      var liveSubs = (window.M2028Pom && typeof window.M2028Pom.getState === "function")
        ? window.M2028Pom.getState().subjects : null;
      if (Array.isArray(liveSubs) && liveSubs.length) {
        subjects = liveSubs.map(function (x) { return String(x == null ? "" : x).trim(); }).filter(Boolean).slice(0, 20);
      }
    } catch (e) { }

    var streak = 0;
    try { if (typeof calcStreak === "function") streak = calcStreak() || 0; } catch (e) { }

    return {
      version: 3,
      updatedAt: new Date().toISOString(),
      date: ds,
      streak: streak,
      habitsDone: habitsDone,
      habitsTotal: habits.length,
      habits: habits.slice(0, 40),
      dailyCheck: { ex: dc.ex, workout: dc.workout, food: dc.food, done: dcDone, total: 3 },
      tasksPending: tasksRaw.length,
      tasks: tasks,
      pomo: pomo,
      subjects: subjects,
      notes: getNotesPreview(),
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
    syncNativeAuth();
    var snap = getSnapshot();
    var h = JSON.stringify({
      d: snap.date, s: snap.streak, dc: snap.dailyCheck,
      hd: [snap.habitsDone, snap.habitsTotal], hb: snap.habits, tk: snap.tasks, tp: snap.tasksPending,
      pr: snap.pomo.run, pm: snap.pomo.mode, pe: snap.pomo.endTs, pp: snap.pomo.phaseLengthSec, pc: [snap.pomo.cur, snap.pomo.total], psub: snap.pomo.subject, psubs: snap.subjects,
      nt: snap.notes, th: snap.theme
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

  var _lastNativeAuthSig = null;

  function readWidgetSession() {
    var storeKey = "sb-" + SUPA_URL.replace("https://", "").split(".")[0] + "-auth-token";
    var keys = [storeKey, "m2028_session_backup"];
    for (var i = 0; i < keys.length; i++) {
      try {
        var raw = localStorage.getItem(keys[i]);
        if (!raw) continue;
        var parsed = JSON.parse(raw);
        var sess = parsed && (parsed.currentSession || parsed);
        if (sess && sess.access_token) return sess;
      } catch (e) { }
    }
    return null;
  }

  /* The web app is the only owner of the refresh token. Native gets just the short-lived
     access token (and user id) so widget requests can never rotate/invalidate the session. */
  function syncNativeAuth() {
    var plugin = nativePlugin();
    if (!plugin || typeof plugin.setAuthConfig !== "function") return;
    try {
      if (typeof SUPA_URL === "undefined" || typeof SUPA_KEY === "undefined") return;
      var sess = readWidgetSession();
      var tok = sess && sess.access_token ? sess.access_token : "";
      var uid = "";
      if (sess) {
        uid = (sess.user && sess.user.id) ? sess.user.id : "";
        if (!uid) { try { uid = localStorage.getItem("m2028_uid") || ""; } catch (e) { } }
      }
      var sig = SUPA_URL + "|" + SUPA_KEY + "|" + tok + "|" + uid;
      if (sig === _lastNativeAuthSig) return;
      _lastNativeAuthSig = sig;
      Promise.resolve(plugin.setAuthConfig({
        url: SUPA_URL,
        anonKey: SUPA_KEY,
        accessToken: tok,
        userId: uid
      })).catch(function () { _lastNativeAuthSig = null; });
    } catch (e) { _lastNativeAuthSig = null; }
  }

  function whenNotesReady(fn, tries) {
    tries = (tries == null) ? 20 : tries;
    var done = false;
    try { done = !!fn(); } catch (e) { }
    if (done || tries <= 0) return;
    setTimeout(function () { whenNotesReady(fn, tries - 1); }, 160);
  }

  function openNotesTab() {
    try {
      if (window.M2028Notes && typeof window.M2028Notes.open === "function") {
        window.M2028Notes.open();
        return;
      }
    } catch (e) { }
    try { if (typeof showV === "function") showV("notes"); } catch (e) { }
  }

  function openNotesQuickAdd() {
    openNotesTab();
    var attempts = 0;
    whenNotesReady(function () {
      attempts++;
      var el = document.getElementById("nt-new");
      if (!el) {
        if (attempts === 4) openNotesTab();
        return false;
      }
      try { el.focus(); } catch (e) { }
      return true;
    }, 28);
  }

  function openNoteById(noteId) {
    if (!noteId) { openNotesQuickAdd(); return; }
    openNotesTab();
    var attempts = 0;
    whenNotesReady(function () {
      attempts++;
      var cards = document.querySelectorAll(".nt-card[data-id]");
      for (var i = 0; i < cards.length; i++) {
        if (cards[i].getAttribute("data-id") === noteId) {
          try { cards[i].click(); } catch (e) { }
          return true;
        }
      }
      if (attempts === 5) openNotesTab();
      if (attempts > 18) {
        var inp = document.getElementById("nt-new");
        if (inp) { try { inp.focus(); } catch (e) { } return true; }
      }
      return false;
    }, 30);
  }

  function applyAction(action, params, opts) {
    opts = opts || {};
    var p = params || {};
    var get = function (k) { return (p && typeof p.get === "function") ? p.get(k) : p[k]; };
    action = String(action || "").toLowerCase().trim();
    if (!action) return false;

    try {
      if (action === "add-task") {
        var addText = String(get("text") || "");
        var openQuickAdd = function () {
          if (typeof window.m2028QuickAdd === "function") { window.m2028QuickAdd(addText); return true; }
          return false;
        };
        if (openQuickAdd()) return true;
        // Deferred PWA module may still be loading: retry briefly instead of dropping the tap.
        var qaTries = 0;
        var qaTimer = setInterval(function () {
          if (openQuickAdd() || ++qaTries >= 40) clearInterval(qaTimer);
        }, 100);
        return true;
      }
      if (action === "delete-task") {
        var did = String(get("id") || "");
        if (!did || typeof getTasks !== "function" || typeof saveTasks !== "function") return false;
        var allTasks = getTasks() || [];
        var hit = allTasks.find(function (x) { return String(x.id) === did; });
        if (!hit) return false;
        saveTasks(allTasks.filter(function (x) { return String(x.id) !== did; }));
        try { if (typeof renderTasks === "function") renderTasks(); } catch (e) { }
        if (!opts.silent) showToast("Deleted: " + hit.text);
        schedulePush();
        return true;
      }
      if (action === "toggle-daily") {
        var k = String(get("k") || "").toLowerCase();
        if (["ex", "workout", "food"].indexOf(k) < 0) return false;
        if (typeof window.toggleDailyCheck !== "function") return false;
        var curDc = window.getDailyCheck ? (wgObj(window.getDailyCheck(todayKey())) || {}) : {};
        var wantDc = get("done");
        // Queued widget taps carry the intended state: never flip a value the app already has.
        if (typeof wantDc === "boolean" && (curDc[k] === true) === wantDc) return true;
        window.toggleDailyCheck(k);
        var labels = { ex: "Exercise", workout: "Workout", food: "Food clean" };
        var st = window.getDailyCheck ? (wgObj(window.getDailyCheck()) || {}) : {};
        if (!opts.silent) showToast((st[k] === true ? "✓ " : "Unchecked ") + labels[k]);
        schedulePush();
        return true;
      }
      if (action === "toggle-habit") {
        var hid = String(get("id") || "");
        if (!hid || typeof togH !== "function") return false;
        var list = (typeof getHabs === "function") ? getHabs() : [];
        var h = list.find(function (x) { return String(x.id) === hid; });
        if (!h) return false;
        var hdMap = wgObj(safeStoreGet("hd", {})) || {};
        var hd = wgObj(hdMap[todayKey()]) || {};
        var wantH = get("done");
        if (typeof wantH === "boolean" && (hd[hid] === true) === wantH) return true;
        togH(hid);
        hdMap = wgObj(safeStoreGet("hd", {})) || {};
        hd = wgObj(hdMap[todayKey()]) || {};
        if (!opts.silent) showToast((hd[hid] === true ? "✓ " : "Unchecked ") + h.label);
        schedulePush();
        return true;
      }
      if (action === "toggle-task") {
        var tid = String(get("id") || "");
        if (!tid || typeof togTask !== "function") return false;
        var tasks = (typeof getTasks === "function") ? getTasks() : [];
        var t = tasks.find(function (x) { return String(x.id) === tid; });
        if (!t) return false;
        var wantT = get("done");
        if (typeof wantT === "boolean" && (t.done === true) === wantT) return true;
        togTask(tid);
        if (!opts.silent) showToast((!t.done ? "✓ Done: " : "Reopened: ") + t.text);
        schedulePush();
        return true;
      }
      if (action === "pomo-subject") {
        var subjName = String(get("subject") || get("sub") || "").trim();
        if (!subjName) return false;
        if (typeof window._setPomSubject === "function") window._setPomSubject(subjName);
        else if (window.M2028Pom && typeof window.M2028Pom.setSubject === "function") window.M2028Pom.setSubject(subjName);
        else return false;
        if (!opts.silent) showToast("Subject · " + subjName);
        schedulePush();
        return true;
      }
      if (action === "pomo-start" || action === "pomo-pause" || action === "pomo-resume" || action === "pomo-toggle" || action === "pomo-stop" || action === "pomo-end") {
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
          var wantRun = get("run");
          if (typeof wantRun === "boolean") {
            if (wantRun && !(cur && cur.run)) { window.M2028Pom.start({ resumeExisting: true }); if (!opts.silent) showToast("▶ Focus timer started"); }
            else if (!wantRun && cur && cur.run) { window.M2028Pom.pause(); if (!opts.silent) showToast("⏸ Focus timer paused"); }
          } else if (cur && cur.run) { window.M2028Pom.pause(); if (!opts.silent) showToast("⏸ Focus timer paused"); }
          else { window.M2028Pom.start({ resumeExisting: true }); if (!opts.silent) showToast("▶ Focus timer started"); }
        } else if (action === "pomo-stop" || action === "pomo-end") {
          window.M2028Pom.stop();
          if (!opts.silent) showToast("Focus timer ended");
        }
        schedulePush();
        return true;
      }
      if (action === "new-note" || action === "open-notes") {
        openNotesQuickAdd();
        return true;
      }
      if (action === "voice-note") {
        openNotesTab();
        whenNotesReady(function () {
          if (window.M2028Notes && typeof window.M2028Notes.newVoiceNote === "function") {
            window.M2028Notes.newVoiceNote();
            return true;
          }
          return false;
        }, 30);
        return true;
      }
      if (action === "note-camera") {
        openNotesTab();
        whenNotesReady(function () {
          if (window.M2028Notes && typeof window.M2028Notes.capturePhoto === "function") {
            window.M2028Notes.capturePhoto();
            return true;
          }
          return false;
        }, 30);
        return true;
      }
      if (action === "create-note") {
        if (!window.M2028Notes || typeof window.M2028Notes.createQuickNote !== "function") {
          // Ensure lazy Notes module loads silently without yanking away from current tab.
          try {
            var s = document.querySelector('script[src*="55-notes.js"]');
            if (!s) {
              s = document.createElement("script");
              s.src = "m2028-defer/55-notes.js?v=72";
              s.defer = true;
              document.head.appendChild(s);
            }
          } catch (e) { }
          return false;
        }
        window.M2028Notes.createQuickNote({
          id: String(get("id") || ""),
          title: String(get("title") || ""),
          body: String(get("body") || ""),
          url: String(get("url") || "")
        }).then(function () { schedulePush(); }).catch(function () { });
        return true;
      }
      if (action === "open-note") {
        openNoteById(String(get("id") || ""));
        return true;
      }
      if (action === "open-pomo") {
        if (typeof showV === "function") showV("pomo");
        return true;
      }
      if (action === "open-tasks") {
        if (typeof gotoTab === "function") gotoTab("tasks");
        else if (typeof showV === "function") showV("dash");
        return true;
      }
      if (action === "open-habits") {
        if (typeof gotoTab === "function") gotoTab("habits");
        else if (typeof showV === "function") showV("dash");
        return true;
      }
      if (action === "open-sched") {
        if (typeof showV === "function") showV("sched");
        return true;
      }
      if (action === "habits-toggle") {
        _wgShowAllHabits = !_wgShowAllHabits;
        renderPreview();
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

  function drainPendingActions(attempt) {
    var plugin = nativePlugin();
    if (_draining || !plugin || typeof plugin.drainPendingActions !== "function") return;
    _draining = true;
    Promise.resolve(plugin.drainPendingActions()).then(function (res) {
      var items = (res && Array.isArray(res.actions)) ? res.actions : [];
      if (!items.length) return;
      var applied = [], unhandled = [];
      items.forEach(function (it) {
        var ok = false;
        if (it && it.action) {
          try { ok = applyAction(it.action, it, { silent: true, fromQueue: true }); } catch (e) { ok = false; }
        }
        if (ok) applied.push(it); else unhandled.push(it);
      });
      // Ack only the actions actually applied (matched natively by signature), so taps
      // queued meanwhile or still waiting on deferred modules are kept and retried.
      if (applied.length && typeof plugin.ackPendingActions === "function") {
        try { Promise.resolve(plugin.ackPendingActions({ actions: JSON.stringify(applied) })).catch(function () { }); } catch (e) { }
      }
      pushToNative(true);
      var tries = (typeof attempt === "number") ? attempt : 0;
      if (unhandled.length) {
        if (tries < 25) setTimeout(function () { drainPendingActions(tries + 1); }, 400);
        else if (typeof plugin.ackPendingActions === "function") {
          // Never leave a permanently unapplicable action stuck in the native queue.
          try { Promise.resolve(plugin.ackPendingActions({ actions: JSON.stringify(unhandled) })).catch(function () { }); } catch (e) { }
        }
      }
    }).catch(function () { }).finally(function () { _draining = false; });
  }

  function wrapMutator(name, tries) {
    var orig = window[name];
    if (typeof orig !== "function") {
      // Deferred modules (e.g. 93-daily-check.js) can define their mutators after this
      // script boots; retry briefly so their changes still refresh the native widgets.
      if (tries == null) tries = 20;
      if (tries > 0) setTimeout(function () { wrapMutator(name, tries - 1); }, 150);
      return;
    }
    if (orig.__mwg) return;
    var w = function () {
      var r = orig.apply(this, arguments);
      try { schedulePush(); } catch (e) { }
      return r;
    };
    w.__mwg = 1;
    window[name] = w;
  }

  function installHooks() {
    ["togH", "markAll", "togTask", "saveTasks", "toggleDailyCheck", "applyTheme", "paintTheme", "ccPick", "ccReset", "ccOceanRed"].forEach(function (n) { wrapMutator(n, 20); });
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
    try {
      var origSubj = window._setPomSubject;
      if (typeof origSubj === "function" && !origSubj.__mwg) {
        var wSubj = function () {
          var r = origSubj.apply(this, arguments);
          try { schedulePush(); } catch (e) { }
          return r;
        };
        wSubj.__mwg = 1;
        window._setPomSubject = wSubj;
      }
    } catch (e) { }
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
      ".wg-url{width:100%;font:11px ui-monospace,monospace;padding:6px 8px;border-radius:8px;border:1px solid var(--b,#2c3242);background:var(--bg,#0d0f15);color:var(--tx,#fff);margin-top:5px}",
      ".wg-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}",
      ".wg-mini{border-radius:14px;padding:8px 8px 7px;display:flex;flex-direction:column;gap:4px;min-width:0;box-shadow:0 4px 14px rgba(0,0,0,.16)}",
      ".wg-mini-notes{grid-column:1/-1}",
      ".wg-mini-head{display:flex;align-items:center;justify-content:space-between;gap:5px}",
      ".wg-mini-title{font-size:11px;font-weight:800;letter-spacing:.01em}",
      ".wg-mini-meta{font-size:9.5px;font-weight:700;white-space:nowrap}",
      ".wg-mini-pill{align-self:center;font-size:8px;font-weight:800;letter-spacing:.07em;padding:2px 8px;border-radius:999px}",
      ".wg-mini-subj{align-self:center;border:0;cursor:pointer;letter-spacing:0;font-size:8.5px;font-weight:800;padding:3px 9px;border-radius:999px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.25}",
      ".wg-mini-notelist{display:flex;flex-direction:column;gap:4px}",
      ".wg-mini-note-card{border-radius:9px;padding:6px 8px;text-align:left;cursor:pointer;display:flex;flex-direction:column;gap:2px;min-width:0;width:100%}",
      ".wg-mini-note-title{font-size:9.5px;font-weight:800;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".wg-mini-note-body{font-size:9px;font-weight:500;line-height:1.25;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal}",
      ".wg-mini-clock{align-self:center;width:66px;height:66px;border-radius:50%;border:3px solid;display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:800;margin:2px 0 1px;background:radial-gradient(circle at 50% 45%,rgba(255,180,90,.14),transparent 62%)}",
      ".wg-mini-actions{display:flex;flex-direction:column;align-items:center;gap:3px}",
      ".wg-mini-btn{border:0;border-radius:999px;padding:4px 14px;font-size:9.5px;font-weight:800;cursor:pointer}",
      ".wg-mini-btn.alt{padding:2px 8px;font-size:8.5px;font-weight:600}",
      ".wg-mini-inputrow{display:flex;gap:4px}",
      ".wg-mini-input{flex:1;min-width:0;text-align:left;border-radius:9px;padding:5px 7px;font-size:9px;font-weight:600;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".wg-mini-inputfull{width:100%}",
      ".wg-mini-add{border:0;border-radius:9px;padding:5px 8px;font-size:9px;font-weight:800;cursor:pointer;flex:0 0 auto}",
      ".wg-mini-row{display:flex;align-items:center;gap:5px;border:0;background:transparent;padding:2px 1px;border-radius:7px;text-align:left;cursor:pointer;font-size:9.5px;font-weight:600;color:inherit;width:100%}",
      ".wg-mini-taskrow{padding:5px 6px;gap:5px;margin-top:1px;border-radius:9px}",
      ".wg-mini-taskbody{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}",
      ".wg-mini-lbl{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".wg-mini-taskbody .wg-mini-lbl{white-space:normal;line-height:1.2}",
      ".wg-mini-sub{font-size:8px;font-weight:700;white-space:nowrap}",
      ".wg-mini-subblock{display:block;font-weight:500;white-space:normal;line-height:1.15}",
      ".wg-mini-ck{flex:0 0 12px;width:12px;height:12px;border-radius:4px;border:1.5px solid;display:inline-flex;align-items:center;justify-content:center;font-size:8px;line-height:1}",
      ".wg-mini-dcrow{align-items:flex-start}",
      ".wg-mini-dcrow .wg-mini-ck{margin-top:2px;border-radius:50%}",
      ".wg-mini-dcbody{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}",
      ".wg-mini-x{flex:0 0 auto;font-size:13px;line-height:1;opacity:.65;padding:0 2px}",
      ".wg-mini-list{display:flex;flex-direction:column;gap:2px}",
      ".wg-mini-prog{height:4px;border-radius:999px;background:rgba(127,127,127,.22);overflow:hidden}",
      ".wg-mini-prog>span{display:block;height:100%;border-radius:999px}",
      ".wg-mini-more{border:0;background:transparent;font-size:9px;font-weight:700;cursor:pointer;padding:2px 0;text-align:center}",
      ".wg-mini-note{border-radius:9px;padding:7px 8px;font-size:9.5px;font-weight:600;line-height:1.3;text-align:left;cursor:pointer;min-height:38px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}",
      ".wg-mini-empty{font-size:9px;opacity:.65;padding:4px 1px;text-align:center}"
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

  function cssHex(v, fallback) {
    var s = String(v || "").trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback;
  }

  function renderPreview() {
    var box = $("wgPreview");
    if (!box) return;
    var s = getSnapshot();
    var th = s.theme || getThemePalette();
    var dc = s.dailyCheck;
    var C = {
      surface: cssHex(th.surface, "#181c26"), stroke: cssHex(th.stroke, "#2a3040"),
      row: cssHex(th.rowBg, "#1f2433"), ink: cssHex(th.ink, "#f5f7fa"),
      muted: cssHex(th.muted, "#96a0b4"), accent: cssHex(th.accent, "#4fd8a0"),
      onAccent: cssHex(th.onAccent, "#07150f"), input: cssHex(th.inputBg, th.surface || "#181c26"),
      inputStroke: cssHex(th.inputStroke, th.stroke || "#2a3040"),
      prev: cssHex(th.previewBg, "#f7efc7"), prevInk: cssHex(th.previewInk, "#3c3328"),
      prevStroke: cssHex(th.previewStroke, "#d8c58f")
    };
    var cardStyle = "background:" + C.surface + ";border:1px solid " + C.stroke + ";color:" + C.ink;
    var accentBtn = "background:" + C.accent + ";color:" + C.onAccent;
    var inputStyle = "background:" + C.input + ";border:1px solid " + C.inputStroke + ";color:" + C.muted;

    var pomo = s.pomo || {};
    var running = !!pomo.run;
    var totalSessions = Math.max(1, Number(pomo.total) || 4);
    var sessionNo = Math.min((Number(pomo.cur) || 0) + 1, totalSessions);
    var subjects = (s.subjects && s.subjects.length) ? s.subjects : ["AI/Python", "Polity", "History", "Economics", "Geography", "Other"];
    var curSubject = String(pomo.subject || "").trim();
    var subjIdx = subjects.indexOf(curSubject);
    var nextSubject = subjects[(subjIdx + 1) % subjects.length] || "Other";
    var subjLabel = curSubject ? ("Subject · " + curSubject + " ⌄") : "Pick subject ⌄";
    var pomoHtml = '<div class="wg-mini" style="' + cardStyle + '">' +
      '<div class="wg-mini-head"><span class="wg-mini-title">Pomodoro Clock</span><span class="wg-mini-meta" style="color:' + C.muted + '">Session ' + sessionNo + '/' + totalSessions + '</span></div>' +
      '<div class="wg-mini-pill" style="background:' + C.row + ';color:' + C.accent + '">● FOCUS SESSION</div>' +
      '<div class="wg-mini-clock" style="border-color:' + C.accent + ';color:' + C.ink + '">' + esc(fmtSec(pomo.remainingSec || 1500)) + '</div>' +
      '<button type="button" class="wg-mini-subj" style="background:' + (curSubject ? C.row : "transparent") + ';color:' + (curSubject ? C.accent : C.muted) + ';border:1px solid ' + (curSubject ? C.accent : C.inputStroke) + '" data-wg-act="pomo-subject" data-wg-subject="' + esc(nextSubject) + '">' + esc(subjLabel) + '</button>' +
      '<div class="wg-mini-actions">' +
      '<button type="button" class="wg-mini-btn" style="' + accentBtn + '" data-wg-act="pomo-toggle">' + (running ? "Pause" : "Resume") + '</button>' +
      '<button type="button" class="wg-mini-btn alt" style="background:transparent;color:' + C.muted + '" data-wg-act="pomo-end">End session</button>' +
      '</div></div>';

    var taskList = (s.tasks || []).slice(0, 3);
    var taskRows = taskList.map(function (task) {
      var dueRaw = task && task.date ? String(task.date).trim() : "";
      var due = dueRaw ? (dueRaw.length >= 10 ? "Due " + dueRaw.slice(5) : "Due " + dueRaw) : "+ Add date";
      return '<div class="wg-mini-taskrow" style="background:' + C.row + ';border-radius:9px;padding:5px 6px;margin-top:1px;display:flex;align-items:center;gap:5px">' +
        '<button type="button" class="wg-mini-row" style="flex:1;min-width:0;padding:0" data-wg-act="toggle-task" data-wg-id="' + esc(task.id) + '">' +
          '<span class="wg-mini-ck" style="border-color:' + C.muted + '"></span>' +
          '<span class="wg-mini-taskbody"><span class="wg-mini-lbl">' + esc(task.text) + '</span>' +
          '<span class="wg-mini-sub" style="color:' + C.accent + '">' + esc(due) + '</span></span></button>' +
        '<button type="button" class="wg-mini-x" aria-label="Delete task" style="border:0;background:transparent;color:inherit;cursor:pointer" data-wg-act="delete-task" data-wg-id="' + esc(task.id) + '">×</button></div>';
    }).join("");
    if (!taskRows) taskRows = '<div class="wg-mini-empty" style="color:' + C.muted + '">No pending tasks</div>';
    var tasksHtml = '<div class="wg-mini" style="' + cardStyle + '">' +
      '<div class="wg-mini-head"><span class="wg-mini-title">Daily Tasks</span><span class="wg-mini-meta" style="color:' + C.muted + '">' + (s.tasksPending || 0) + ' to do</span></div>' +
      '<div class="wg-mini-inputrow"><button type="button" class="wg-mini-input" style="' + inputStyle + '" data-wg-act="add-task">Add a task...</button>' +
      '<button type="button" class="wg-mini-add" style="' + accentBtn + '" data-wg-act="add-task">Add</button></div>' +
      '<div class="wg-mini-list">' + taskRows + '</div></div>';

    var habits = s.habits || [];
    var shownHabits = _wgShowAllHabits ? habits : habits.slice(0, 3);
    var hRows = shownHabits.map(function (h) {
      return '<button type="button" class="wg-mini-row" data-wg-act="toggle-habit" data-wg-id="' + esc(h.id) + '">' +
        '<span class="wg-mini-ck" style="border-color:' + (h.done ? C.accent : C.muted) + ';background:' + (h.done ? C.accent : "transparent") + ';color:' + C.onAccent + '">' + (h.done ? "✓" : "") + '</span>' +
        '<span class="wg-mini-lbl" style="' + (h.done ? "text-decoration:line-through;opacity:.7;" : "") + '">' + esc(h.label) + '</span>' +
        '<span class="wg-mini-sub" style="color:' + C.muted + '">[' + (Number(h.streak) || 0) + ']</span></button>';
    }).join("") || '<div class="wg-mini-empty" style="color:' + C.muted + '">No habits scheduled today</div>';
    var hPct = s.habitsTotal ? Math.round(s.habitsDone * 100 / s.habitsTotal) : 0;
    var habitsHtml = '<div class="wg-mini" style="' + cardStyle + '">' +
      '<div class="wg-mini-head"><span class="wg-mini-title">Daily Habits</span><span class="wg-mini-meta" style="color:' + C.muted + '">' + s.habitsDone + '/' + s.habitsTotal + ' done</span></div>' +
      '<div class="wg-mini-prog"><span style="width:' + hPct + '%;background:' + C.accent + '"></span></div>' +
      '<div class="wg-mini-list">' + hRows + '</div>' +
      '<button type="button" class="wg-mini-more" style="color:' + C.accent + '" data-wg-act="habits-toggle">' + (_wgShowAllHabits ? "Show less" : "Show all") + ' ⌄</button>' +
      '</div>';

    var dcRows = [
      ["ex", "Exercise done", "Walk, cardio or any movement"],
      ["workout", "Workout done", "Gym or strength session"],
      ["food", "Food clean", "Home-cooked · no packaged or outside food"]
    ].map(function (x) {
      var isDone = !!dc[x[0]];
      return '<button type="button" class="wg-mini-row wg-mini-dcrow" data-wg-act="toggle-daily" data-wg-k="' + x[0] + '">' +
        '<span class="wg-mini-ck" style="border-color:' + (isDone ? C.accent : C.muted) + ';background:' + (isDone ? C.accent : "transparent") + ';color:' + C.onAccent + '">' + (isDone ? "✓" : "") + '</span>' +
        '<span class="wg-mini-dcbody"><span class="wg-mini-lbl">' + x[1] + '</span><span class="wg-mini-sub" style="color:' + C.muted + '">' + esc(x[2]) + '</span></span></button>';
    }).join("");
    var checkHtml = '<div class="wg-mini" style="' + cardStyle + '">' +
      '<div class="wg-mini-head"><span class="wg-mini-title">Daily Check</span><span class="wg-mini-meta" style="color:' + C.muted + '">' + dc.done + '/3</span></div>' +
      '<div class="wg-mini-list">' + dcRows + '</div></div>';

    var notes = s.notes || { count: 0, items: [] };
    var noteItems = (notes.items || []).slice(0, 3);
    var notesRows = noteItems.map(function (n) {
      var hasTitle = !!(n && n.title && String(n.title).trim());
      var body = n && n.body ? String(n.body) : (!hasTitle && n ? String(n.preview || "") : "");
      if (!hasTitle && !body) body = "Untitled note";
      return '<button type="button" class="wg-mini-note-card" style="background:' + C.prev + ';color:' + C.prevInk + ';border:1px solid ' + C.prevStroke + '" data-wg-act="open-note" data-wg-id="' + esc(n && n.id) + '">' +
        (hasTitle ? '<span class="wg-mini-note-title">' + esc(n.title) + (n.pinned ? " ●" : "") + '</span>' : '') +
        (body ? '<span class="wg-mini-note-body">' + esc(body) + '</span>' : '') + '</button>';
    }).join("");
    if (!notesRows) notesRows = '<button type="button" class="wg-mini-note" style="background:' + C.prev + ';color:' + C.prevInk + ';border:1px solid ' + C.prevStroke + '" data-wg-act="new-note">No notes yet — take one above</button>';
    var notesHtml = '<div class="wg-mini wg-mini-notes" style="' + cardStyle + '">' +
      '<div class="wg-mini-head"><span class="wg-mini-title">Notes</span><span class="wg-mini-meta" style="color:' + C.muted + '">' + (notes.count || 0) + (Number(notes.count) === 1 ? " note" : " notes") + '</span></div>' +
      '<button type="button" class="wg-mini-input wg-mini-inputfull" style="' + inputStyle + '" data-wg-act="new-note">Take a note...</button>' +
      '<div class="wg-mini-notelist">' + notesRows + '</div>' +
      '<button type="button" class="wg-mini-more" style="color:' + C.accent + '" data-wg-act="new-note">+ Add note</button>' +
      '</div>';

    box.innerHTML = '<div class="wg-grid">' + pomoHtml + tasksHtml + habitsHtml + checkHtml + notesHtml + '</div>' +
      '<div class="wg-note" style="margin-top:5px">Theme: ' + esc(th.label || th.name || "Black Mode") + ' · 5 native widgets update live from your real data.</div>';
  }

  function stepHtml(num, body, isDone) {
    return '<div class="wg-step"><span class="wg-num' + (isDone ? " done" : "") + '">' + (isDone ? "✓" : num) + '</span><div class="wg-step-b">' + body + '</div></div>';
  }

  function deviceIcon(platform) {
    var p = platform === "desktop"
      ? "<rect x='3.5' y='5' width='17' height='11' rx='2'/><path d='M8 20h8M12 16v4'/>"
      : "<rect x='7' y='2.5' width='10' height='19' rx='2.2'/><path d='M11 18.5h2'/>";
    return "<span class='ei' aria-hidden='true'><svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' style='display:inline-block;width:1.05em;height:1.05em;vertical-align:-.18em;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round'>" + p + "</svg></span>";
  }

  function renderDetectedBanner(d) {
    var box = $("wgDetected");
    if (!box) return;
    var icon = deviceIcon(d.platform);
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
        stepHtml(3, "Pick any of the 5 widgets — <strong>Pomodoro Clock</strong>, <strong>Daily Tasks</strong>, <strong>Daily Habits</strong>, <strong>Daily Check</strong> or <strong>Notes</strong> — and drag it onto your Home Screen. The picker shows a live preview for each widget.") +
        stepHtml(4, "Tap buttons and rows right in place; Notes, Tasks and Habits scroll inside the widget when there are more items, and the Pomodoro subject pill cycles subjects on tap.") +
        stepHtml(5, "To remove a widget, long-press it on the Home Screen and tap <strong>Remove</strong> (or drag it to the Remove zone at the top).")
        : stepHtml(1, "Go to your Home Screen and <strong>long-press an empty space</strong>.") +
        stepHtml(2, d.iosVersion && d.iosVersion >= 18 ? "Tap <strong>Edit → Add Widget</strong> and search <strong>M2028</strong>." : "Tap <strong>+</strong> (top-left) and search <strong>M2028</strong>.") +
        stepHtml(3, "Pick <strong>Small, Medium, or Large</strong> → tap <strong>Add Widget</strong>. " + (d.iosVersion && d.iosVersion < 17 ? "Upgrade to iOS 17+ for in-place button toggles." : "Buttons toggle right in place without opening the app.")) +
        stepHtml(4, "To remove a widget, long-press it on the Home Screen and tap <strong>Remove Widget</strong>.");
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
        stepHtml(3, "Want a <strong>real resizable M2028 widget</strong> (phones &amp; Android tablets)? Install the <strong>M2028 APK</strong> from GitHub Actions, open it once, then long-press your Home Screen → <strong>Widgets → M2028</strong> and pick from 5 widgets: <strong>Pomodoro Clock, Daily Tasks, Daily Habits, Daily Check, Notes</strong> (each with a preview). Lists scroll inside Notes, Tasks and Habits. To remove one, long-press it on the Home Screen → <strong>Remove</strong>. Or use <strong>HTTP Shortcuts</strong> / <strong>KWGT</strong> with these action links:") +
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
      applyAction(act, { k: btn.getAttribute("data-wg-k"), id: btn.getAttribute("data-wg-id"), subject: btn.getAttribute("data-wg-subject") });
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
    btn.innerHTML = "<span class='ei' aria-hidden='true'><svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' style='display:inline-block;width:1.05em;height:1.05em;vertical-align:-.18em;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round'><rect x='3.5' y='3.5' width='7' height='7' rx='1.6'/><rect x='13.5' y='3.5' width='7' height='7' rx='1.6'/><rect x='3.5' y='13.5' width='7' height='7' rx='1.6'/><rect x='13.5' y='13.5' width='7' height='7' rx='1.6'/></svg></span> Home Screen Widgets";
    btn.onclick = openSetup;
    grid.appendChild(btn);
  }

  window.M2028Widget = {
    detectDevice: detectDevice,
    getSnapshot: getSnapshot,
    pushToNative: pushToNative,
    syncNativeAuth: syncNativeAuth,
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
  // Keep the widget's access token fresh while the app is visible (deduped, so
  // this only calls the native plugin when the stored session actually changes).
  setInterval(function () {
    if (!document.hidden) syncNativeAuth();
  }, 30000);

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
