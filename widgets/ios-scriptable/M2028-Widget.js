// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: teal; icon-glyph: check-square;

/* M2028 Home Screen Widget for iPhone & iPad (Scriptable)
 * Works right now — NO Xcode, NO Mac, NO Apple Developer account needed.
 *
 * Setup:
 *  1. Install "Scriptable" from the App Store (free).
 *  2. Create a new script named "M2028" and paste this entire file.
 *  3. Tap Run once: sign in with your M2028 email + password (stored only in
 *     iOS Keychain on this device), OR choose "Skip (quick-link mode)".
 *  4. Home Screen -> long-press -> + -> Scriptable (Small / Medium / Large)
 *     -> edit widget -> Script: M2028.
 *
 * Optional Shortcuts background toggle:
 *  Pass a Shortcut Input / Widget Parameter like:
 *    toggle-daily:ex | toggle-daily:workout | toggle-daily:food
 *    toggle-habit:<habitId> | toggle-task:<taskId>
 */

const APP_URL = "https://aviatcode.github.io/M2028/index.html";
const SUPA_URL = "https://lvzcctsqcpikisdzztot.supabase.co";
// Public anon key (protected by Supabase RLS: users can only read/write their own rows).
const SUPA_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx2emNjdHNxY3Bpa2lzZHp6dG90Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3MDk4OTQsImV4cCI6MjA5NzI4NTg5NH0.Z1GejKEAkFuJmum-amd5zin8TFEIaeptroRtjFmojdw";
const KC_KEY = "m2028_supa_session_v1";
const CACHE_NAME = "m2028_widget_cache_v1.json";

const DEF_HABS = [
  { id: "hindu", label: "Read The Hindu", days: "daily" },
  { id: "ai", label: "AI/Python — 1 Pomodoro", days: "daily" },
  { id: "ncert", label: "NCERT — 1 Pomodoro", days: "daily" },
  { id: "rev", label: "Revise yesterday notes", days: "daily" },
  { id: "workout", label: "Workout", days: "mwf" },
  { id: "film", label: "Max 1 film", days: "sat" }
];
const DOW_MAP = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

function todayKey(d) {
  const dt = d || new Date();
  return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
}

function parseJsonValue(v, fallback) {
  if (v === null || v === undefined) return fallback;
  if (typeof v === "string") {
    try { return JSON.parse(v); } catch (e) { return fallback; }
  }
  return v;
}

function habitDows(h) {
  if (!h || !h.days || h.days === "daily") return [0, 1, 2, 3, 4, 5, 6];
  if (h.days === "mwf") return [1, 3, 5];
  if (h.days === "sat") return [6];
  return String(h.days).split(",").map(function (x) { return DOW_MAP[x.trim()]; }).filter(function (n) { return n >= 0 && n <= 6; });
}

function calcStreak(hdMap) {
  let streak = 0;
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const todayObj = hdMap[todayKey(d)] || {};
  if (!Object.values(todayObj).some(Boolean)) {
    d.setDate(d.getDate() - 1);
  }
  for (let i = 0; i < 366; i++) {
    const k = todayKey(d);
    const dayObj = hdMap[k];
    if (dayObj && Object.values(dayObj).some(Boolean)) {
      streak++;
      d.setDate(d.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

function actionUrl(action, params) {
  const parts = ["action=" + encodeURIComponent(action)];
  if (params) {
    Object.keys(params).forEach(function (k) {
      if (params[k] !== null && params[k] !== undefined && params[k] !== "") {
        parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(params[k])));
      }
    });
  }
  return APP_URL + "?" + parts.join("&");
}

function readCache() {
  try {
    const fm = FileManager.local();
    const p = fm.joinPath(fm.documentsDirectory(), CACHE_NAME);
    if (fm.fileExists(p)) return JSON.parse(fm.readString(p));
  } catch (e) {}
  return null;
}

function writeCache(snap) {
  try {
    const fm = FileManager.local();
    const p = fm.joinPath(fm.documentsDirectory(), CACHE_NAME);
    fm.writeString(p, JSON.stringify(snap));
  } catch (e) {}
}

function loadSession() {
  try {
    if (Keychain.contains(KC_KEY)) return JSON.parse(Keychain.get(KC_KEY));
  } catch (e) {}
  return null;
}

function saveSession(s) {
  try {
    Keychain.set(KC_KEY, JSON.stringify(s));
  } catch (e) {}
}

function clearSession() {
  try {
    if (Keychain.contains(KC_KEY)) Keychain.remove(KC_KEY);
  } catch (e) {}
}

async function signInWithPassword(email, password) {
  const req = new Request(SUPA_URL + "/auth/v1/token?grant_type=password");
  req.method = "POST";
  req.headers = { apikey: SUPA_ANON_KEY, "Content-Type": "application/json" };
  req.body = JSON.stringify({ email: email, password: password });
  const res = await req.loadJSON();
  if (!res || !res.access_token || !res.user) {
    throw new Error((res && (res.error_description || res.msg)) || "Sign-in failed");
  }
  const sess = {
    access_token: res.access_token,
    refresh_token: res.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + Number(res.expires_in || 3600) - 60,
    user_id: res.user.id,
    email: res.user.email || email
  };
  saveSession(sess);
  return sess;
}

async function ensureFreshSession() {
  const s = loadSession();
  if (!s || !s.refresh_token) return null;
  if (s.expires_at && Math.floor(Date.now() / 1000) < s.expires_at) return s;
  const req = new Request(SUPA_URL + "/auth/v1/token?grant_type=refresh_token");
  req.method = "POST";
  req.headers = { apikey: SUPA_ANON_KEY, "Content-Type": "application/json" };
  req.body = JSON.stringify({ refresh_token: s.refresh_token });
  const res = await req.loadJSON();
  if (!res || !res.access_token || !res.user) return null;
  const next = {
    access_token: res.access_token,
    refresh_token: res.refresh_token || s.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + Number(res.expires_in || 3600) - 60,
    user_id: res.user.id,
    email: res.user.email || s.email || ""
  };
  saveSession(next);
  return next;
}

async function fetchUserDataMap(sess, keys) {
  const inExpr = keys.map(function (k) { return '"' + k + '"'; }).join(",");
  const url = SUPA_URL + "/rest/v1/user_data?select=data_key,data_value,updated_at&user_id=eq." +
    encodeURIComponent(sess.user_id) + "&data_key=in.(" + encodeURIComponent(inExpr) + ")";
  const req = new Request(url);
  req.headers = { apikey: SUPA_ANON_KEY, Authorization: "Bearer " + sess.access_token };
  const rows = await req.loadJSON();
  if (!Array.isArray(rows)) throw new Error("Unexpected response");
  const out = {};
  rows.forEach(function (r) { out[r.data_key] = parseJsonValue(r.data_value, null); });
  return out;
}

async function upsertUserData(sess, key, value) {
  const req = new Request(SUPA_URL + "/rest/v1/user_data?on_conflict=user_id,data_key");
  req.method = "POST";
  req.headers = {
    apikey: SUPA_ANON_KEY,
    Authorization: "Bearer " + sess.access_token,
    "Content-Type": "application/json",
    Prefer: "resolution=merge-duplicates,return=minimal"
  };
  req.body = JSON.stringify([{
    user_id: sess.user_id,
    data_key: key,
    data_value: JSON.stringify(value),
    updated_at: new Date().toISOString()
  }]);
  await req.load();
}

function buildSnapshotFromMap(map, synced) {
  const ds = todayKey();
  const dow = new Date().getDay();
  const habs = Array.isArray(map.habs) && map.habs.length ? map.habs : DEF_HABS;
  const hdAll = map.hd && typeof map.hd === "object" ? map.hd : {};
  const hdToday = hdAll[ds] && typeof hdAll[ds] === "object" ? hdAll[ds] : {};
  const todayHabs = habs.filter(function (h) { return habitDows(h).indexOf(dow) >= 0; }).map(function (h) {
    return { id: String(h.id || ""), label: String(h.label || "Habit"), done: !!hdToday[h.id] };
  });

  const dcAll = map.dailyCheck && typeof map.dailyCheck === "object" ? map.dailyCheck : {};
  const dcRow = dcAll[ds] && typeof dcAll[ds] === "object" ? dcAll[ds] : {};
  const dc = { ex: !!dcRow.ex, workout: !!dcRow.workout, food: !!dcRow.food };

  const rawTasks = Array.isArray(map.tasks) ? map.tasks : [];
  const tasks = rawTasks.filter(function (t) { return t && !t.done; }).slice(0, 6).map(function (t) {
    return { id: String(t.id || ""), text: String(t.text || ""), done: false };
  });

  const p = map.pomLive && typeof map.pomLive === "object" ? map.pomLive : null;
  const pomoRun = !!(p && p.run && p.endTs && p.endTs > Date.now());
  const remSec = pomoRun ? Math.max(0, Math.round((p.endTs - Date.now()) / 1000)) : Number((p && p.rem) || 1500);

  return {
    synced: synced,
    updatedAt: new Date().toISOString(),
    streak: calcStreak(hdAll),
    habitsDone: todayHabs.filter(function (h) { return h.done; }).length,
    habitsTotal: todayHabs.length,
    habits: todayHabs,
    dailyCheck: dc,
    tasksPending: rawTasks.filter(function (t) { return t && !t.done; }).length,
    tasks: tasks,
    pomo: { run: pomoRun, remSec: remSec }
  };
}

async function handleShortcutParam(raw) {
  if (!raw || typeof raw !== "string") return false;
  const parts = raw.trim().split(":");
  const cmd = parts[0];
  const arg = parts.slice(1).join(":");
  if (["toggle-daily", "toggle-habit", "toggle-task"].indexOf(cmd) < 0 || !arg) return false;
  const sess = await ensureFreshSession();
  if (!sess) return false;
  const ds = todayKey();
  if (cmd === "toggle-daily" && ["ex", "workout", "food"].indexOf(arg) >= 0) {
    const m = await fetchUserDataMap(sess, ["dailyCheck"]);
    const all = m.dailyCheck && typeof m.dailyCheck === "object" ? m.dailyCheck : {};
    const row = all[ds] && typeof all[ds] === "object" ? all[ds] : {};
    row[arg] = !row[arg];
    if (!row.ex && !row.workout && !row.food) delete all[ds]; else all[ds] = row;
    await upsertUserData(sess, "dailyCheck", all);
    return true;
  }
  if (cmd === "toggle-habit") {
    const m = await fetchUserDataMap(sess, ["hd"]);
    const all = m.hd && typeof m.hd === "object" ? m.hd : {};
    const row = all[ds] && typeof all[ds] === "object" ? all[ds] : {};
    row[arg] = !row[arg];
    all[ds] = row;
    await upsertUserData(sess, "hd", all);
    return true;
  }
  if (cmd === "toggle-task") {
    const m = await fetchUserDataMap(sess, ["tasks"]);
    const list = Array.isArray(m.tasks) ? m.tasks : [];
    const hit = list.find(function (t) { return String(t.id) === arg; });
    if (hit) {
      hit.done = !hit.done;
      await upsertUserData(sess, "tasks", list);
      return true;
    }
  }
  return false;
}

async function promptSetup() {
  const existing = loadSession();
  const a = new Alert();
  a.title = "M2028 Widget Setup";
  a.message = existing
    ? ("Signed in as " + (existing.email || "M2028 user") + ". Preview widget, re-sign in, or sign out.")
    : "Sign in with your M2028 email & password to sync live habits, tasks & Daily Check. Your session stays only in iOS Keychain.";
  a.addAction(existing ? "Preview widget" : "Sign in");
  a.addAction(existing ? "Sign out" : "Skip (quick-link mode)");
  a.addCancelAction("Cancel");
  const idx = await a.present();
  if (idx === -1) return null;
  if (existing && idx === 1) { clearSession(); return null; }
  if (!existing && idx === 0) {
    const login = new Alert();
    login.title = "M2028 Sign In";
    login.message = "Stored locally in iOS Keychain only.";
    login.addTextField("Email", "");
    login.addSecureTextField("Password", "");
    login.addAction("Sign in");
    login.addCancelAction("Cancel");
    const ok = await login.present();
    if (ok === 0) {
      try {
        await signInWithPassword(login.textFieldValue(0).trim(), login.textFieldValue(1));
        const done = new Alert();
        done.title = "Connected";
        done.message = "Now add the Scriptable widget on your Home Screen and pick script 'M2028'.";
        done.addAction("OK");
        await done.present();
      } catch (err) {
        const fail = new Alert();
        fail.title = "Sign-in failed";
        fail.message = String(err && err.message ? err.message : err);
        fail.addAction("OK");
        await fail.present();
      }
    }
  }
  return true;
}

function fmtMin(sec) {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.max(0, sec) % 60;
  return m + ":" + String(s).padStart(2, "0");
}

function makeWidget(snap) {
  const family = config.widgetFamily || "medium";
  const w = new ListWidget();
  w.url = APP_URL;
  w.setPadding(12, 13, 12, 13);

  const grad = new LinearGradient();
  grad.colors = [new Color("#141926"), new Color("#0c0f18")];
  grad.locations = [0, 1];
  w.backgroundGradient = grad;

  const accent = new Color("#4fd8a0");
  const muted = new Color("#9aa3b5");
  const tx = new Color("#f3f5fa");
  const pillOff = new Color("#ffffff", 0.10);
  const pillOn = new Color("#4fd8a0", 0.24);

  // Header
  const head = w.addStack();
  head.layoutHorizontally();
  head.centerAlignContent();
  const title = head.addText(snap.synced ? ("M2028 · " + snap.habitsDone + "/" + snap.habitsTotal) : "M2028");
  title.font = Font.boldSystemFont(11);
  title.textColor = muted;
  head.addSpacer();
  const badge = head.addStack();
  badge.backgroundColor = pillOn;
  badge.cornerRadius = 9;
  badge.setPadding(2, 7, 2, 7);
  const bTxt = badge.addText(snap.synced ? ("🔥 " + snap.streak + "d") : "Quick");
  bTxt.font = Font.boldSystemFont(10);
  bTxt.textColor = accent;

  w.addSpacer(8);

  if (family === "small") {
    const dcCount = (snap.dailyCheck.ex ? 1 : 0) + (snap.dailyCheck.workout ? 1 : 0) + (snap.dailyCheck.food ? 1 : 0);
    const big = w.addText(snap.synced ? (dcCount + "/3 daily") : "Open app");
    big.font = Font.boldSystemFont(20);
    big.textColor = tx;
    const sub = w.addText(snap.synced ? (snap.tasksPending + " tasks pending") : "Tap to open M2028");
    sub.font = Font.mediumSystemFont(11);
    sub.textColor = muted;
    w.addSpacer();
    const row = w.addStack();
    row.layoutHorizontally();
    row.spacing = 6;
    const addBtn = row.addStack();
    addBtn.url = actionUrl("add-task");
    addBtn.backgroundColor = accent;
    addBtn.cornerRadius = 9;
    addBtn.setPadding(5, 8, 5, 8);
    const at = addBtn.addText("+ Task");
    at.font = Font.boldSystemFont(11);
    at.textColor = Color.black();
    return w;
  }

  // Daily Check pills (tappable deep links)
  const pills = w.addStack();
  pills.layoutHorizontally();
  pills.spacing = 6;
  [
    { k: "ex", label: "Ex", on: snap.dailyCheck.ex },
    { k: "workout", label: "Gym", on: snap.dailyCheck.workout },
    { k: "food", label: "Food", on: snap.dailyCheck.food }
  ].forEach(function (it) {
    const p = pills.addStack();
    p.url = actionUrl("toggle-daily", { k: it.k });
    p.backgroundColor = it.on ? pillOn : pillOff;
    p.borderColor = it.on ? accent : new Color("#ffffff", 0.14);
    p.borderWidth = 1;
    p.cornerRadius = 10;
    p.setPadding(5, 0, 5, 0);
    p.layoutHorizontally();
    p.addSpacer();
    const t = p.addText((it.on ? "✓ " : "") + it.label);
    t.font = Font.semiboldSystemFont(11);
    t.textColor = it.on ? accent : tx;
    p.addSpacer();
  });

  w.addSpacer(8);

  // Habits + Tasks rows
  const maxHabits = family === "large" ? 5 : 2;
  const maxTasks = family === "large" ? 4 : 1;
  if (snap.synced) {
    snap.habits.slice(0, maxHabits).forEach(function (h) {
      const r = w.addStack();
      r.url = actionUrl("toggle-habit", { id: h.id });
      r.layoutHorizontally();
      r.centerAlignContent();
      r.spacing = 6;
      const ck = r.addText(h.done ? "●" : "○");
      ck.font = Font.systemFont(12);
      ck.textColor = h.done ? accent : muted;
      const lb = r.addText(h.label);
      lb.font = Font.mediumSystemFont(12);
      lb.textColor = h.done ? muted : tx;
      lb.lineLimit = 1;
      r.addSpacer();
      w.addSpacer(4);
    });
    snap.tasks.slice(0, maxTasks).forEach(function (t) {
      const r = w.addStack();
      r.url = actionUrl("toggle-task", { id: t.id });
      r.layoutHorizontally();
      r.centerAlignContent();
      r.spacing = 6;
      const ck = r.addText("☐");
      ck.font = Font.systemFont(12);
      ck.textColor = muted;
      const lb = r.addText(t.text);
      lb.font = Font.mediumSystemFont(12);
      lb.textColor = tx;
      lb.lineLimit = 1;
      r.addSpacer();
      w.addSpacer(4);
    });
  } else {
    const info = w.addText("Run M2028 in Scriptable to sign in & show live habits and tasks.");
    info.font = Font.mediumSystemFont(11);
    info.textColor = muted;
  }

  w.addSpacer();

  // Footer action buttons
  const foot = w.addStack();
  foot.layoutHorizontally();
  foot.spacing = 8;

  const addBtn = foot.addStack();
  addBtn.url = actionUrl("add-task");
  addBtn.backgroundColor = accent;
  addBtn.cornerRadius = 10;
  addBtn.setPadding(6, 12, 6, 12);
  addBtn.addSpacer();
  const addTxt = addBtn.addText("+ Task");
  addTxt.font = Font.boldSystemFont(11);
  addTxt.textColor = Color.black();
  addBtn.addSpacer();

  const pomoBtn = foot.addStack();
  pomoBtn.url = actionUrl(snap.pomo && snap.pomo.run ? "pomo-pause" : "pomo-start");
  pomoBtn.backgroundColor = pillOff;
  pomoBtn.borderColor = new Color("#ffffff", 0.14);
  pomoBtn.borderWidth = 1;
  pomoBtn.cornerRadius = 10;
  pomoBtn.setPadding(6, 12, 6, 12);
  pomoBtn.addSpacer();
  const pTxt = pomoBtn.addText(snap.pomo && snap.pomo.run ? ("⏸ " + fmtMin(snap.pomo.remSec)) : "▶ Focus");
  pTxt.font = Font.semiboldSystemFont(11);
  pTxt.textColor = tx;
  pomoBtn.addSpacer();

  return w;
}

async function run() {
  const param = args.shortcutParameter || args.widgetParameter || "";
  if (typeof param === "string" && param.indexOf(":") > 0) {
    try { await handleShortcutParam(param); } catch (e) {}
  }

  if (config.runsInApp && !args.shortcutParameter) {
    await promptSetup();
  }

  let snap = null;
  try {
    const sess = await ensureFreshSession();
    if (sess) {
      const map = await fetchUserDataMap(sess, ["habs", "hd", "tasks", "dailyCheck", "pomLive"]);
      snap = buildSnapshotFromMap(map, true);
      writeCache(snap);
    }
  } catch (e) {}

  if (!snap) snap = readCache();
  if (!snap) {
    snap = {
      synced: false,
      streak: 0,
      habitsDone: 0,
      habitsTotal: 0,
      habits: [],
      dailyCheck: { ex: false, workout: false, food: false },
      tasksPending: 0,
      tasks: [],
      pomo: { run: false, remSec: 1500 }
    };
  }

  const widget = makeWidget(snap);
  if (config.runsInWidget) {
    Script.setWidget(widget);
  } else {
    await widget.presentMedium();
  }
  Script.complete();
}

run();
