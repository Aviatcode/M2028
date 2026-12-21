package com.aviatcode.m2028;   // <- matches mobile-app/capacitor.config.json appId

import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Shared local store + pending action queue + full Supabase REST sync
 * (with offline-first caching, automatic reconnect flush, & refresh_token renewal)
 * for M2028 Android Home-Screen Widget.
 */
public final class M2028WidgetStore {
    private static final String PREFS = "m2028_widget_prefs";
    private static final String KEY_SNAPSHOT = "snapshot_json";
    private static final String KEY_QUEUE = "pending_actions_json";
    private static final String KEY_AUTH = "auth_config_json";
    private static final int CONNECT_TIMEOUT_MS = 3500;
    private static final int READ_TIMEOUT_MS = 4500;
    private static final Object AUTH_LOCK = new Object();
    private static final Object SYNC_LOCK = new Object();
    private static final Object STATE_LOCK = new Object();

    private static final Map<String, Integer> DOW_MAP = new HashMap<>();
    static {
        DOW_MAP.put("sun", Calendar.SUNDAY);
        DOW_MAP.put("mon", Calendar.MONDAY);
        DOW_MAP.put("tue", Calendar.TUESDAY);
        DOW_MAP.put("wed", Calendar.WEDNESDAY);
        DOW_MAP.put("thu", Calendar.THURSDAY);
        DOW_MAP.put("fri", Calendar.FRIDAY);
        DOW_MAP.put("sat", Calendar.SATURDAY);
    }

    private M2028WidgetStore() {}

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static String todayKey() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    public static String prettyDate() {
        return new SimpleDateFormat("EEE, d MMM", Locale.ENGLISH).format(new Date());
    }

    public static JSONObject getSnapshot(Context ctx) {
        synchronized (STATE_LOCK) {
            try {
                String raw = prefs(ctx).getString(KEY_SNAPSHOT, null);
                if (raw != null && !raw.isEmpty()) return new JSONObject(raw);
            } catch (Exception ignored) {}
            return defaultSnapshot();
        }
    }

    public static void saveSnapshot(Context ctx, JSONObject snap) {
        synchronized (STATE_LOCK) {
            prefs(ctx).edit().putString(KEY_SNAPSHOT, snap.toString()).apply();
        }
    }

    public static JSONObject defaultSnapshot() {
        JSONObject o = new JSONObject();
        try {
            o.put("version", 3);
            o.put("date", todayKey());
            o.put("streak", 0);
            o.put("habitsDone", 0);
            o.put("habitsTotal", 0);
            o.put("habits", new JSONArray());
            JSONObject dc = new JSONObject();
            dc.put("ex", false); dc.put("workout", false); dc.put("food", false);
            dc.put("done", 0); dc.put("total", 3);
            o.put("dailyCheck", dc);
            o.put("tasksPending", 0);
            o.put("tasks", new JSONArray());
            JSONObject p = new JSONObject();
            p.put("run", false); p.put("mode", "focus"); p.put("remainingSec", 1500);
            p.put("phaseLengthSec", 1500); p.put("endTs", JSONObject.NULL);
            p.put("cur", 0); p.put("total", 4); p.put("subject", JSONObject.NULL);
            o.put("pomo", p);
            o.put("subjects", defaultSubjects());
            JSONObject notes = new JSONObject();
            notes.put("count", 0); notes.put("items", new JSONArray());
            o.put("notes", notes);
        } catch (Exception ignored) {}
        return o;
    }

    private static JSONArray defaultSubjects() {
        JSONArray a = new JSONArray();
        a.put("AI/Python");
        a.put("Polity");
        a.put("History");
        a.put("Economics");
        a.put("Geography");
        a.put("Other");
        return a;
    }

    public static void saveAuthConfig(Context ctx, JSONObject cfg) {
        prefs(ctx).edit().putString(KEY_AUTH, cfg.toString()).apply();
    }

    public static JSONObject getAuthConfig(Context ctx) {
        try {
            String raw = prefs(ctx).getString(KEY_AUTH, null);
            if (raw != null && !raw.isEmpty()) return new JSONObject(raw);
        } catch (Exception ignored) {}
        return null;
    }

    public static synchronized void queueAction(Context ctx, JSONObject act) {
        try {
            JSONArray q = getPendingActions(ctx);
            act.put("queuedAt", System.currentTimeMillis());
            q.put(act);
            prefs(ctx).edit().putString(KEY_QUEUE, q.toString()).apply();
        } catch (Exception ignored) {}
    }

    public static synchronized JSONArray getPendingActions(Context ctx) {
        try {
            return new JSONArray(prefs(ctx).getString(KEY_QUEUE, "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static synchronized void clearPendingActions(Context ctx) {
        prefs(ctx).edit().putString(KEY_QUEUE, "[]").apply();
    }

    /** Remove exactly the queued actions the web app reports as applied (matched by signature). */
    public static synchronized void ackActions(Context ctx, JSONArray applied) {
        if (applied == null || applied.length() == 0) return;
        Map<String, Integer> processed = new HashMap<>();
        for (int i = 0; i < applied.length(); i++) {
            JSONObject it = applied.optJSONObject(i);
            if (it == null) continue;
            String sig = actionSignature(it);
            Integer n = processed.get(sig);
            processed.put(sig, n == null ? 1 : n + 1);
        }
        removeProcessedActions(ctx, processed);
    }

    /** Fast offline guard so widget threads exit immediately with cached data instead of blocking. */
    @SuppressWarnings("deprecation")
    public static boolean isOnline(Context ctx) {
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network n = cm.getActiveNetwork();
                if (n == null) return false;
                NetworkCapabilities nc = cm.getNetworkCapabilities(n);
                return nc != null && nc.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
            }
            android.net.NetworkInfo info = cm.getActiveNetworkInfo();
            return info != null && info.isConnected();
        } catch (Throwable ignored) {
            return true;
        }
    }

    private static String actionSignature(JSONObject it) {
        return it.optString("action") + "|" + it.optString("k") + "|" + it.optString("id")
                + "|" + it.optLong("queuedAt", 0L);
    }

    /**
     * Remove exactly the queue entries that were flushed, keeping any toggles queued by
     * newer taps while the network request was in flight.
     */
    private static synchronized void removeProcessedActions(Context ctx, Map<String, Integer> processed) {
        if (processed == null || processed.isEmpty()) return;
        try {
            JSONArray q = getPendingActions(ctx);
            JSONArray keep = new JSONArray();
            for (int i = 0; i < q.length(); i++) {
                JSONObject it = q.optJSONObject(i);
                if (it == null) continue;
                String sig = actionSignature(it);
                Integer left = processed.get(sig);
                if (left != null && left > 0) {
                    processed.put(sig, left - 1);
                    continue;
                }
                keep.put(it);
            }
            prefs(ctx).edit().putString(KEY_QUEUE, keep.toString()).apply();
        } catch (Exception ignored) {}
    }

    private static synchronized boolean hasPendingAction(Context ctx, String action) {
        try {
            JSONArray q = getPendingActions(ctx);
            for (int i = 0; i < q.length(); i++) {
                JSONObject it = q.optJSONObject(i);
                if (it != null && action.equals(it.optString("action"))) return true;
            }
        } catch (Exception ignored) {}
        return false;
    }

    public static JSONObject toggleDaily(Context ctx, String key) {
        synchronized (STATE_LOCK) {
            JSONObject snap = getSnapshot(ctx);
            try {
                JSONObject dc = snap.optJSONObject("dailyCheck");
                if (dc == null) dc = new JSONObject();
                boolean next = !dc.optBoolean(key, false);
                dc.put(key, next);
                int done = (dc.optBoolean("ex") ? 1 : 0) + (dc.optBoolean("workout") ? 1 : 0) + (dc.optBoolean("food") ? 1 : 0);
                dc.put("done", done);
                dc.put("total", 3);
                snap.put("dailyCheck", dc);

                JSONObject act = new JSONObject();
                act.put("action", "toggle-daily");
                act.put("k", key);
                act.put("done", next);
                queueAction(ctx, act);
                saveSnapshot(ctx, snap);
            } catch (Exception ignored) {}
            return snap;
        }
    }

    public static JSONObject toggleHabit(Context ctx, String habitId) {
        synchronized (STATE_LOCK) {
            JSONObject snap = getSnapshot(ctx);
            try {
                JSONArray habs = snap.optJSONArray("habits");
                int doneCount = 0;
                boolean next = false;
                if (habs != null) {
                    for (int i = 0; i < habs.length(); i++) {
                        JSONObject h = habs.optJSONObject(i);
                        if (h == null) continue;
                        if (habitId.equals(h.optString("id"))) {
                            next = !Boolean.TRUE.equals(h.opt("done"));
                            h.put("done", next);
                        }
                        if (Boolean.TRUE.equals(h.opt("done"))) doneCount++;
                    }
                    snap.put("habitsDone", doneCount);
                    snap.put("habits", habs);
                }
                JSONObject act = new JSONObject();
                act.put("action", "toggle-habit");
                act.put("id", habitId);
                act.put("done", next);
                queueAction(ctx, act);
                saveSnapshot(ctx, snap);
            } catch (Exception ignored) {}
            return snap;
        }
    }

    public static JSONObject toggleTask(Context ctx, String taskId) {
        synchronized (STATE_LOCK) {
            JSONObject snap = getSnapshot(ctx);
            try {
                JSONArray tasks = snap.optJSONArray("tasks");
                boolean nextDone = false;
                if (tasks != null) {
                    for (int i = 0; i < tasks.length(); i++) {
                        JSONObject t = tasks.optJSONObject(i);
                        if (t != null && taskId.equals(t.optString("id"))) {
                            nextDone = !Boolean.TRUE.equals(t.opt("done"));
                            t.put("done", nextDone);
                            int pending = snap.optInt("tasksPending", 0);
                            snap.put("tasksPending", Math.max(0, pending + (nextDone ? -1 : 1)));
                            break;
                        }
                    }
                    snap.put("tasks", tasks);
                }
                JSONObject act = new JSONObject();
                act.put("action", "toggle-task");
                act.put("id", taskId);
                act.put("done", nextDone);
                queueAction(ctx, act);
                saveSnapshot(ctx, snap);
            } catch (Exception ignored) {}
            return snap;
        }
    }

    public static JSONObject togglePomo(Context ctx) {
        synchronized (STATE_LOCK) {
            JSONObject snap = getSnapshot(ctx);
            try {
                JSONObject p = snap.optJSONObject("pomo");
                if (p == null) p = new JSONObject();
                boolean nextRun = !p.optBoolean("run", false);
                long now = System.currentTimeMillis();
                if (nextRun) {
                    int rem = Math.max(60, p.optInt("remainingSec", 1500));
                    p.put("run", true);
                    p.put("remainingSec", rem);
                    p.put("endTs", now + rem * 1000L);
                } else {
                    long endTs = p.optLong("endTs", 0L);
                    int rem = endTs > now ? Math.max(1, (int) Math.round((endTs - now) / 1000.0)) : p.optInt("remainingSec", 1500);
                    p.put("run", false);
                    p.put("remainingSec", rem);
                    p.put("endTs", JSONObject.NULL);
                }
                snap.put("pomo", p);

                JSONObject act = new JSONObject();
                act.put("action", "pomo-toggle");
                act.put("run", nextRun);
                queueAction(ctx, act);
                saveSnapshot(ctx, snap);
            } catch (Exception ignored) {}
            return snap;
        }
    }

    /** Set the Pomodoro subject from the widget, queueing pomo-subject for the app. */
    public static JSONObject setPomoSubject(Context ctx, String subject) {
        synchronized (STATE_LOCK) {
            JSONObject snap = getSnapshot(ctx);
            try {
                String name = subject == null ? "" : subject.trim();
                JSONObject p = snap.optJSONObject("pomo");
                if (p == null) p = new JSONObject();
                if (name.isEmpty()) p.put("subject", JSONObject.NULL);
                else p.put("subject", name);
                snap.put("pomo", p);

                JSONObject act = new JSONObject();
                act.put("action", "pomo-subject");
                act.put("subject", name);
                queueAction(ctx, act);
                saveSnapshot(ctx, snap);
            } catch (Exception ignored) {}
            return snap;
        }
    }

    /** Remove the top pending task from the widget snapshot and queue a cloud delete. */
    public static JSONObject deleteTask(Context ctx, String taskId) {
        synchronized (STATE_LOCK) {
            JSONObject snap = getSnapshot(ctx);
            try {
                JSONArray tasks = snap.optJSONArray("tasks");
                JSONArray keep = new JSONArray();
                boolean removed = false;
                if (tasks != null) {
                    for (int i = 0; i < tasks.length(); i++) {
                        JSONObject t = tasks.optJSONObject(i);
                        if (t != null && taskId.equals(t.optString("id"))) {
                            removed = true;
                            continue;
                        }
                        if (t != null) keep.put(t);
                    }
                }
                if (removed) {
                    snap.put("tasks", keep);
                    snap.put("tasksPending", Math.max(0, snap.optInt("tasksPending", keep.length()) - 1));
                    JSONObject act = new JSONObject();
                    act.put("action", "delete-task");
                    act.put("id", taskId);
                    queueAction(ctx, act);
                    saveSnapshot(ctx, snap);
                }
            } catch (Exception ignored) {}
            return snap;
        }
    }

    /** Stop & reset the Pomodoro widget timer locally, queueing pomo-end for the app. */
    public static JSONObject endPomo(Context ctx) {
        synchronized (STATE_LOCK) {
            JSONObject snap = getSnapshot(ctx);
            try {
                JSONObject p = snap.optJSONObject("pomo");
                if (p == null) p = new JSONObject();
                String mode = p.optString("mode", "focus");
                int phase = p.optInt("phaseLengthSec", 0);
                if (phase <= 0 || !"focus".equals(mode)) phase = 1500;
                p.put("run", false);
                p.put("mode", "focus");
                p.put("remainingSec", phase);
                p.put("phaseLengthSec", phase);
                p.put("endTs", JSONObject.NULL);
                snap.put("pomo", p);

                JSONObject act = new JSONObject();
                act.put("action", "pomo-end");
                queueAction(ctx, act);
                saveSnapshot(ctx, snap);
            } catch (Exception ignored) {}
            return snap;
        }
    }

    /* ---------------- Supabase REST Sync with Refresh Token ---------------- */

    private static String readBody(HttpURLConnection conn) throws Exception {
        int code = conn.getResponseCode();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(
                code >= 400 ? conn.getErrorStream() : conn.getInputStream(), StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            return sb.toString();
        }
    }

    private static JSONObject refreshAuthIfNeeded(Context ctx, JSONObject failedAuth) {
        if (failedAuth == null) return null;
        synchronized (AUTH_LOCK) {
            JSONObject current = getAuthConfig(ctx);
            if (current == null) return null;
            String failedAccess = failedAuth.optString("accessToken");
            String failedRefresh = failedAuth.optString("refreshToken");
            String curAccess = current.optString("accessToken");
            String curRefresh = current.optString("refreshToken");
            // Another thread may already have rotated the refresh token; reuse its result.
            if ((!curAccess.isEmpty() && !curAccess.equals(failedAccess))
                    || (!curRefresh.isEmpty() && !curRefresh.equals(failedRefresh))) {
                return current;
            }
            String url = current.optString("url");
            String anon = current.optString("anonKey");
            String refresh = current.optString("refreshToken");
            if (url.isEmpty() || anon.isEmpty() || refresh.isEmpty()) return null;
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(url + "/auth/v1/token?grant_type=refresh_token").openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
                conn.setReadTimeout(READ_TIMEOUT_MS);
                conn.setDoOutput(true);
                conn.setRequestProperty("apikey", anon);
                conn.setRequestProperty("Content-Type", "application/json");
                JSONObject body = new JSONObject().put("refresh_token", refresh);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
                if (conn.getResponseCode() != 200) return null;
                JSONObject res = new JSONObject(readBody(conn));
                String newAccess = res.optString("access_token");
                if (newAccess.isEmpty()) return null;
                current.put("accessToken", newAccess);
                String newRefresh = res.optString("refresh_token");
                if (!newRefresh.isEmpty()) current.put("refreshToken", newRefresh);
                saveAuthConfig(ctx, current);
                return current;
            } catch (Exception ignored) {
                return null;
            } finally {
                if (conn != null) try { conn.disconnect(); } catch (Exception ignored) {}
            }
        }
    }

    private static final class FetchResult {
        final boolean ok;
        final boolean found;
        final Object value;
        FetchResult(boolean ok, boolean found, Object value) {
            this.ok = ok;
            this.found = found;
            this.value = value;
        }
        static FetchResult success(boolean found, Object value) {
            return new FetchResult(true, found, value);
        }
        static FetchResult failure() {
            return new FetchResult(false, false, null);
        }
    }

    /** Fetch one cloud row. ok=false means the request/response failed (never treat as empty data). */
    private static FetchResult fetchKeyValue(Context ctx, JSONObject auth, String dataKey) {
        if (auth == null) return FetchResult.failure();
        String url = auth.optString("url");
        String anon = auth.optString("anonKey");
        String uid = auth.optString("userId");
        if (url.isEmpty() || anon.isEmpty() || uid.isEmpty()) return FetchResult.failure();
        JSONObject curAuth = auth;
        for (int attempt = 0; attempt < 2; attempt++) {
            HttpURLConnection conn = null;
            try {
                String qUrl = url + "/rest/v1/user_data?select=data_value&user_id=eq."
                        + URLEncoder.encode(uid, "UTF-8") + "&data_key=eq." + URLEncoder.encode(dataKey, "UTF-8");
                conn = (HttpURLConnection) new URL(qUrl).openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
                conn.setReadTimeout(READ_TIMEOUT_MS);
                conn.setRequestProperty("apikey", anon);
                conn.setRequestProperty("Authorization", "Bearer " + curAuth.optString("accessToken"));
                int code = conn.getResponseCode();
                if (code == 401 && attempt == 0) {
                    curAuth = refreshAuthIfNeeded(ctx, curAuth);
                    if (curAuth == null) return FetchResult.failure();
                    continue;
                }
                if (code != 200) return FetchResult.failure();
                JSONArray rows = new JSONArray(readBody(conn));
                if (rows.length() == 0) return FetchResult.success(false, null);
                JSONObject row = rows.optJSONObject(0);
                if (row == null || !row.has("data_value")) return FetchResult.failure();
                Object val = row.opt("data_value");
                if (val == JSONObject.NULL) val = null;
                return FetchResult.success(true, val);
            } catch (Exception ignored) {
                return FetchResult.failure();
            } finally {
                if (conn != null) try { conn.disconnect(); } catch (Exception ignored) {}
            }
        }
        return FetchResult.failure();
    }

    /** Upsert a row with its native JSON type (object/array/number/bool), never a stringified JSON blob. */
    private static boolean upsertKeyValue(Context ctx, JSONObject auth, String dataKey, Object dataValue) {
        if (auth == null) return false;
        JSONObject curAuth = auth;
        for (int attempt = 0; attempt < 2; attempt++) {
            HttpURLConnection post = null;
            try {
                post = (HttpURLConnection) new URL(curAuth.optString("url") + "/rest/v1/user_data?on_conflict=user_id,data_key").openConnection();
                post.setRequestMethod("POST");
                post.setConnectTimeout(CONNECT_TIMEOUT_MS);
                post.setReadTimeout(READ_TIMEOUT_MS);
                post.setDoOutput(true);
                post.setRequestProperty("apikey", curAuth.optString("anonKey"));
                post.setRequestProperty("Authorization", "Bearer " + curAuth.optString("accessToken"));
                post.setRequestProperty("Content-Type", "application/json");
                post.setRequestProperty("Prefer", "resolution=merge-duplicates,return=minimal");
                JSONObject payload = new JSONObject();
                payload.put("user_id", curAuth.optString("userId"));
                payload.put("data_key", dataKey);
                payload.put("data_value", dataValue);
                payload.put("updated_at", new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).format(new Date()));
                try (OutputStream os = post.getOutputStream()) {
                    os.write(new JSONArray().put(payload).toString().getBytes(StandardCharsets.UTF_8));
                }
                int code = post.getResponseCode();
                if (code == 401 && attempt == 0) {
                    curAuth = refreshAuthIfNeeded(ctx, curAuth);
                    if (curAuth == null) return false;
                    continue;
                }
                return code >= 200 && code < 300;
            } catch (Exception ignored) {
                return false;
            } finally {
                if (post != null) try { post.disconnect(); } catch (Exception ignored) {}
            }
        }
        return false;
    }

    /** Strict JSON object parser: null means malformed/unexpected cloud data (abort, never overwrite). */
    private static JSONObject parseObj(Object dv) {
        if (dv == null || dv == JSONObject.NULL) return new JSONObject();
        try {
            if (dv instanceof JSONObject) return (JSONObject) dv;
            if (dv instanceof String) {
                String s = ((String) dv).trim();
                if (s.isEmpty()) return new JSONObject();
                if (s.charAt(0) != '{') return null;
                return new JSONObject(s);
            }
        } catch (Exception ignored) {}
        return null;
    }

    /** Strict JSON array parser: null means malformed/unexpected cloud data (abort, never overwrite). */
    private static JSONArray parseArr(Object dv) {
        if (dv == null || dv == JSONObject.NULL) return new JSONArray();
        try {
            if (dv instanceof JSONArray) return (JSONArray) dv;
            if (dv instanceof String) {
                String s = ((String) dv).trim();
                if (s.isEmpty()) return new JSONArray();
                if (s.charAt(0) != '[') return null;
                return new JSONArray(s);
            }
        } catch (Exception ignored) {}
        return null;
    }

    private static boolean habitScheduledToday(JSONObject h, int dow) {
        String days = h.optString("days", "daily").toLowerCase(Locale.US).trim();
        if (days.isEmpty() || "daily".equals(days)) return true;
        if ("mwf".equals(days)) return dow == Calendar.MONDAY || dow == Calendar.WEDNESDAY || dow == Calendar.FRIDAY;
        if ("sat".equals(days)) return dow == Calendar.SATURDAY;
        for (String part : days.split(",")) {
            Integer d = DOW_MAP.get(part.trim());
            if (d != null && d == dow) return true;
        }
        return false;
    }

    /** Day row inside a map (object or stringified object); null if missing OR malformed. */
    private static JSONObject dayObj(JSONObject map, String ds) {
        if (map == null || ds == null || !map.has(ds)) return null;
        Object v = map.opt(ds);
        if (v == null || v == JSONObject.NULL) return new JSONObject();
        JSONObject parsed = parseObj(v);
        return parsed;
    }

    private static int calcStreak(JSONObject hdAll) {
        if (hdAll == null) return 0;
        int streak = 0;
        Calendar c = Calendar.getInstance();
        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        String today = fmt.format(c.getTime());
        JSONObject td = dayObj(hdAll, today);
        if (!hasAnyTrue(td)) c.add(Calendar.DAY_OF_MONTH, -1);
        for (int i = 0; i < 366; i++) {
            JSONObject day = dayObj(hdAll, fmt.format(c.getTime()));
            if (hasAnyTrue(day)) {
                streak++;
                c.add(Calendar.DAY_OF_MONTH, -1);
            } else {
                break;
            }
        }
        return streak;
    }

    /** Consecutive scheduled days completed for one habit, mirroring the web app's calcHabitStreak. */
    private static int calcHabitStreak(JSONObject hdAll, JSONObject h) {
        if (hdAll == null || h == null) return 0;
        String id = h.optString("id");
        if (id.isEmpty()) return 0;
        int streak = 0;
        Calendar c = Calendar.getInstance();
        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        JSONObject today = dayObj(hdAll, fmt.format(c.getTime()));
        boolean scheduledToday = habitScheduledToday(h, c.get(Calendar.DAY_OF_WEEK));
        if (!scheduledToday || today == null || !Boolean.TRUE.equals(today.opt(id))) {
            c.add(Calendar.DAY_OF_MONTH, -1);
        }
        for (int i = 0; i < 366; i++) {
            if (habitScheduledToday(h, c.get(Calendar.DAY_OF_WEEK))) {
                JSONObject day = dayObj(hdAll, fmt.format(c.getTime()));
                if (day == null || !Boolean.TRUE.equals(day.opt(id))) break;
                streak++;
            }
            c.add(Calendar.DAY_OF_MONTH, -1);
        }
        return streak;
    }

    private static boolean hasAnyTrue(JSONObject obj) {
        if (obj == null) return false;
        Iterator<String> keys = obj.keys();
        while (keys.hasNext()) if (Boolean.TRUE.equals(obj.opt(keys.next()))) return true;
        return false;
    }

    private static boolean hdHasAnyTrue(JSONObject hdAll) {
        if (hdAll == null) return false;
        Iterator<String> days = hdAll.keys();
        while (days.hasNext()) {
            JSONObject day = dayObj(hdAll, days.next());
            if (day != null && hasAnyTrue(day)) return true;
        }
        return false;
    }

    private static JSONArray defaultHabits() {
        JSONArray a = new JSONArray();
        try {
            a.put(new JSONObject().put("id", "hindu").put("label", "Read The Hindu").put("days", "daily"));
            a.put(new JSONObject().put("id", "ai").put("label", "AI/Python — 1 Pomodoro").put("days", "daily"));
            a.put(new JSONObject().put("id", "ncert").put("label", "NCERT — 1 Pomodoro").put("days", "daily"));
            a.put(new JSONObject().put("id", "rev").put("label", "Revise yesterday notes").put("days", "daily"));
            a.put(new JSONObject().put("id", "workout").put("label", "Workout").put("days", "mwf"));
            a.put(new JSONObject().put("id", "film").put("label", "Max 1 film").put("days", "sat"));
        } catch (Exception ignored) {}
        return a;
    }

    /**
     * Flush queued offline widget toggles to Supabase BEFORE pulling fresh data so offline taps
     * are never overwritten by stale server state. Returns true if safe to pull.
     */
    private static boolean flushPendingActionsToSupabase(Context ctx) {
        JSONArray q = getPendingActions(ctx);
        if (q.length() == 0) return true;
        Set<String> dcKeys = new HashSet<>();
        Set<String> habIds = new HashSet<>();
        Set<String> taskIds = new HashSet<>();
        Set<String> taskDeleteIds = new HashSet<>();
        Map<String, Integer> processed = new HashMap<>();
        for (int i = 0; i < q.length(); i++) {
            JSONObject it = q.optJSONObject(i);
            if (it == null) continue;
            String act = it.optString("action");
            boolean known = false;
            if ("toggle-daily".equals(act)) {
                dcKeys.add(it.optString("k"));
                known = true;
            } else if ("toggle-habit".equals(act)) {
                habIds.add(it.optString("id"));
                known = true;
            } else if ("toggle-task".equals(act)) {
                taskIds.add(it.optString("id"));
                known = true;
            } else if ("delete-task".equals(act)) {
                taskDeleteIds.add(it.optString("id"));
                known = true;
            }
            if (known) {
                String sig = actionSignature(it);
                Integer n = processed.get(sig);
                processed.put(sig, n == null ? 1 : n + 1);
            }
        }
        if (dcKeys.isEmpty() && habIds.isEmpty() && taskIds.isEmpty() && taskDeleteIds.isEmpty()) return true;

        JSONObject auth = getAuthConfig(ctx);
        if (auth == null || auth.optString("userId").isEmpty()) return false;
        String ds = todayKey();
        try {
            if (!dcKeys.isEmpty()) {
                auth = getAuthConfig(ctx);
                FetchResult fr = fetchKeyValue(ctx, auth, "dailyCheck");
                if (!fr.ok) return false;
                JSONObject map = parseObj(fr.found ? fr.value : null);
                if (map == null || !fr.found) return false;
                JSONObject snap = getSnapshot(ctx);
                JSONObject snapDc = snap.optJSONObject("dailyCheck");
                if (snapDc == null) snapDc = new JSONObject();
                JSONObject row;
                if (map.has(ds)) {
                    row = dayObj(map, ds);
                    if (row == null) return false;
                } else {
                    row = new JSONObject();
                }
                for (String k : dcKeys) {
                    if (!"ex".equals(k) && !"workout".equals(k) && !"food".equals(k)) continue;
                    row.put(k, Boolean.TRUE.equals(snapDc.opt(k)));
                }
                if (!Boolean.TRUE.equals(row.opt("ex"))
                        && !Boolean.TRUE.equals(row.opt("workout"))
                        && !Boolean.TRUE.equals(row.opt("food"))) map.remove(ds);
                else map.put(ds, row);
                auth = getAuthConfig(ctx);
                if (!upsertKeyValue(ctx, auth, "dailyCheck", map)) return false;
            }

            if (!habIds.isEmpty()) {
                auth = getAuthConfig(ctx);
                FetchResult fr = fetchKeyValue(ctx, auth, "hd");
                if (!fr.ok || !fr.found) return false;
                JSONObject map = parseObj(fr.value);
                // Never create/upsert a partial hd map from a widget tap: only merge into a
                // valid cloud history that actually contains habit ticks.
                if (map == null || !hdHasAnyTrue(map)) return false;
                JSONObject snap = getSnapshot(ctx);
                JSONObject row;
                if (map.has(ds)) {
                    row = dayObj(map, ds);
                    if (row == null) return false;
                } else {
                    row = new JSONObject();
                }
                JSONArray habs = snap.optJSONArray("habits");
                if (habs != null) {
                    for (int i = 0; i < habs.length(); i++) {
                        JSONObject h = habs.optJSONObject(i);
                        if (h == null) continue;
                        String hid = h.optString("id");
                        if (habIds.contains(hid)) row.put(hid, Boolean.TRUE.equals(h.opt("done")));
                    }
                }
                map.put(ds, row);
                auth = getAuthConfig(ctx);
                if (!upsertKeyValue(ctx, auth, "hd", map)) return false;
            }

            if (!taskIds.isEmpty() || !taskDeleteIds.isEmpty()) {
                auth = getAuthConfig(ctx);
                FetchResult fr = fetchKeyValue(ctx, auth, "tasks");
                if (!fr.ok) return false;
                JSONArray list = parseArr(fr.found ? fr.value : null);
                if (list == null) return false;
                if (fr.found || !taskIds.isEmpty()) {
                    JSONObject snap = getSnapshot(ctx);
                    JSONArray snapTasks = snap.optJSONArray("tasks");
                    Map<String, Boolean> want = new HashMap<>();
                    if (snapTasks != null) {
                        for (int i = 0; i < snapTasks.length(); i++) {
                            JSONObject t = snapTasks.optJSONObject(i);
                            if (t != null && taskIds.contains(t.optString("id"))) {
                                want.put(t.optString("id"), Boolean.TRUE.equals(t.opt("done")));
                            }
                        }
                    }
                    JSONArray out = new JSONArray();
                    for (int i = 0; i < list.length(); i++) {
                        JSONObject t = list.optJSONObject(i);
                        if (t == null) continue;
                        String tid = t.optString("id");
                        if (taskDeleteIds.contains(tid)) continue;
                        if (want.containsKey(tid)) {
                            t.put("done", Boolean.TRUE.equals(want.get(tid)));
                        }
                        out.put(t);
                    }
                    if (!out.toString().equals(list.toString()) || !taskIds.isEmpty()) {
                        auth = getAuthConfig(ctx);
                        if (!upsertKeyValue(ctx, auth, "tasks", out)) return false;
                    }
                }
            }

            // Remove only the queued toggles we actually flushed; newer taps stay queued.
            removeProcessedActions(ctx, processed);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private static JSONArray fetchWidgetRows(Context ctx, JSONObject auth) {
        if (auth == null) return null;
        String url = auth.optString("url");
        String anon = auth.optString("anonKey");
        String uid = auth.optString("userId");
        if (url.isEmpty() || anon.isEmpty() || uid.isEmpty()) return null;
        JSONObject curAuth = auth;
        for (int attempt = 0; attempt < 2; attempt++) {
            HttpURLConnection conn = null;
            try {
                String inExpr = "\"habs\",\"hd\",\"tasks\",\"dailyCheck\",\"pomLive\"";
                String qUrl = url + "/rest/v1/user_data?select=data_key,data_value&user_id=eq."
                        + URLEncoder.encode(uid, "UTF-8") + "&data_key=in.(" + URLEncoder.encode(inExpr, "UTF-8") + ")";
                conn = (HttpURLConnection) new URL(qUrl).openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
                conn.setReadTimeout(READ_TIMEOUT_MS);
                conn.setRequestProperty("apikey", anon);
                conn.setRequestProperty("Authorization", "Bearer " + curAuth.optString("accessToken"));
                int code = conn.getResponseCode();
                if (code == 401 && attempt == 0) {
                    curAuth = refreshAuthIfNeeded(ctx, curAuth);
                    if (curAuth == null) return null;
                    continue;
                }
                if (code != 200) return null;
                return new JSONArray(readBody(conn));
            } catch (Exception ignored) {
                return null;
            } finally {
                if (conn != null) try { conn.disconnect(); } catch (Exception ignored) {}
            }
        }
        return null;
    }

    /** Pull fresh data directly from Supabase REST after silently flushing any offline toggles. */
    public static void pullSnapshotFromSupabaseAsync(Context ctx, Runnable onDone) {
        JSONObject initialAuth = getAuthConfig(ctx);
        if (initialAuth == null || initialAuth.optString("userId").isEmpty() || !isOnline(ctx)) {
            if (onDone != null) onDone.run();
            return;
        }
        new Thread(() -> {
            try {
                synchronized (SYNC_LOCK) {
                    // Push offline toggles first; if still unreachable, keep local cache intact
                    if (!flushPendingActionsToSupabase(ctx)) return;

                    JSONObject auth = getAuthConfig(ctx);
                    JSONArray rows = fetchWidgetRows(ctx, auth);
                    if (rows == null) return;

                    JSONObject oldSnap = getSnapshot(ctx);
                    boolean oldHasData = oldSnap.optInt("streak", 0) > 0
                            || oldSnap.optInt("habitsTotal", 0) > 0
                            || (oldSnap.optJSONArray("habits") != null && oldSnap.optJSONArray("habits").length() > 0)
                            || (oldSnap.optJSONArray("tasks") != null && oldSnap.optJSONArray("tasks").length() > 0);
                    if (rows.length() == 0 && oldHasData) return;

                    Map<String, Object> map = new HashMap<>();
                    for (int i = 0; i < rows.length(); i++) {
                        JSONObject r = rows.optJSONObject(i);
                        if (r == null) continue;
                        String key = r.optString("data_key");
                        if (key.isEmpty()) continue;
                        Object v = r.opt("data_value");
                        if (v == JSONObject.NULL) v = null;
                        map.put(key, v);
                    }

                    JSONArray habs;
                    if (map.containsKey("habs")) {
                        habs = parseArr(map.get("habs"));
                        if (habs == null) return; // malformed row: keep cached snapshot
                    } else habs = defaultHabits();
                    if (habs.length() == 0) habs = defaultHabits();

                    JSONObject hdAll;
                    if (map.containsKey("hd")) {
                        hdAll = parseObj(map.get("hd"));
                        if (hdAll == null) return;
                    } else hdAll = new JSONObject();

                    JSONObject dcAll;
                    if (map.containsKey("dailyCheck")) {
                        dcAll = parseObj(map.get("dailyCheck"));
                        if (dcAll == null) return;
                    } else dcAll = new JSONObject();

                    JSONArray rawTasks;
                    if (map.containsKey("tasks")) {
                        rawTasks = parseArr(map.get("tasks"));
                        if (rawTasks == null) return;
                    } else rawTasks = new JSONArray();

                    JSONObject pom = new JSONObject();
                    if (map.containsKey("pomLive")) {
                        JSONObject parsedPom = parseObj(map.get("pomLive"));
                        if (parsedPom != null) pom = parsedPom;
                    }

                    String ds = todayKey();
                    if (hdAll.has(ds) && dayObj(hdAll, ds) == null) return;
                    if (dcAll.has(ds) && dayObj(dcAll, ds) == null) return;
                    JSONObject hdToday = dayObj(hdAll, ds);
                    if (hdToday == null) hdToday = new JSONObject();
                    JSONObject dcRow = dayObj(dcAll, ds);

                    synchronized (STATE_LOCK) {
                        JSONObject cached = getSnapshot(ctx);
                        JSONArray cachedHabits = cached.optJSONArray("habits");
                        JSONArray cachedTasks = cached.optJSONArray("tasks");
                        JSONObject cachedDc = cached.optJSONObject("dailyCheck");
                        JSONArray pending = getPendingActions(ctx);
                        Set<String> pendingHabits = new HashSet<>();
                        Set<String> pendingDc = new HashSet<>();
                        Set<String> pendingTaskIds = new HashSet<>();
                        Set<String> pendingTaskDeletes = new HashSet<>();
                        boolean pendingPomo = false;
                        for (int i = 0; i < pending.length(); i++) {
                            JSONObject it = pending.optJSONObject(i);
                            if (it == null) continue;
                            String act = it.optString("action");
                            if ("toggle-habit".equals(act)) pendingHabits.add(it.optString("id"));
                            else if ("toggle-daily".equals(act)) pendingDc.add(it.optString("k"));
                            else if ("toggle-task".equals(act)) pendingTaskIds.add(it.optString("id"));
                            else if ("delete-task".equals(act)) pendingTaskDeletes.add(it.optString("id"));
                            else if (act.startsWith("pomo-")) pendingPomo = true;
                        }
                        boolean hdTodayApplied = false;
                        if (!pendingHabits.isEmpty() && cachedHabits != null) {
                            for (int i = 0; i < cachedHabits.length(); i++) {
                                JSONObject h = cachedHabits.optJSONObject(i);
                                if (h != null && pendingHabits.contains(h.optString("id"))) {
                                    hdToday.put(h.optString("id"), Boolean.TRUE.equals(h.opt("done")));
                                    hdTodayApplied = true;
                                }
                            }
                        }
                        if (hdTodayApplied) hdAll.put(ds, hdToday);
                        if (!pendingDc.isEmpty()) {
                            if (dcRow == null) dcRow = new JSONObject();
                            for (String k : pendingDc) {
                                if (!"ex".equals(k) && !"workout".equals(k) && !"food".equals(k)) continue;
                                dcRow.put(k, cachedDc != null && Boolean.TRUE.equals(cachedDc.opt(k)));
                            }
                        }
                        if (!pendingTaskIds.isEmpty() && cachedTasks != null) {
                            for (int i = 0; i < rawTasks.length(); i++) {
                                JSONObject t = rawTasks.optJSONObject(i);
                                if (t == null) continue;
                                String tid = t.optString("id");
                                if (!pendingTaskIds.contains(tid)) continue;
                                for (int j = 0; j < cachedTasks.length(); j++) {
                                    JSONObject ct = cachedTasks.optJSONObject(j);
                                    if (ct != null && tid.equals(ct.optString("id"))) {
                                        t.put("done", Boolean.TRUE.equals(ct.opt("done")));
                                        break;
                                    }
                                }
                            }
                        }

                        int dow = Calendar.getInstance().get(Calendar.DAY_OF_WEEK);
                        JSONArray todayHabs = new JSONArray();
                        int hDone = 0;
                        for (int i = 0; i < habs.length(); i++) {
                            JSONObject h = habs.optJSONObject(i);
                            if (h == null || !habitScheduledToday(h, dow)) continue;
                            boolean done = Boolean.TRUE.equals(hdToday.opt(h.optString("id")));
                            if (done) hDone++;
                            todayHabs.put(new JSONObject()
                                    .put("id", h.optString("id"))
                                    .put("label", h.optString("label", "Habit"))
                                    .put("done", done)
                                    .put("streak", calcHabitStreak(hdAll, h)));
                        }

                        boolean ex = dcRow != null && Boolean.TRUE.equals(dcRow.opt("ex"));
                        boolean gym = dcRow != null && Boolean.TRUE.equals(dcRow.opt("workout"));
                        boolean food = dcRow != null && Boolean.TRUE.equals(dcRow.opt("food"));

                        JSONArray pendingTasks = new JSONArray();
                        int totalPending = 0;
                        for (int i = 0; i < rawTasks.length(); i++) {
                            JSONObject t = rawTasks.optJSONObject(i);
                            if (t == null || Boolean.TRUE.equals(t.opt("done"))) continue;
                            String tid = t.optString("id");
                            if (pendingTaskDeletes.contains(tid) || pendingTaskIds.contains(tid)) continue;
                            totalPending++;
                            if (pendingTasks.length() < 50) {
                                pendingTasks.put(new JSONObject()
                                        .put("id", t.optString("id"))
                                        .put("text", t.optString("text"))
                                        .put("date", t.isNull("date") ? "" : t.optString("date", ""))
                                        .put("done", false));
                            }
                        }

                        long now = System.currentTimeMillis();
                        long endTs = pom.optLong("endTs", 0L);
                        boolean pomRun = pom.optBoolean("run", false) && endTs > now;
                        int rem = pomRun ? Math.max(1, (int) Math.round((endTs - now) / 1000.0)) : pom.optInt("rem", 1500);

                        int streak = calcStreak(hdAll);
                        int cachedStreak = cached.optInt("streak", 0);
                        boolean keepCachedHabits = false;
                        boolean cachedSameDay = ds.equals(cached.optString("date", ""));
                        // Never let a partial/empty cloud hd map overwrite a positive cached streak
                        // that was still current on this device (same day or the day before).
                        Calendar yc = Calendar.getInstance();
                        yc.add(Calendar.DAY_OF_MONTH, -1);
                        String yds = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(yc.getTime());
                        boolean cachedRecent = cachedSameDay || yds.equals(cached.optString("date", ""));
                        if (streak == 0 && cachedStreak > 0 && (hdAll.length() == 0 || cachedRecent)) {
                            streak = cachedStreak;
                            keepCachedHabits = cachedSameDay && cachedHabits != null;
                        }

                        JSONObject snap;
                        try {
                            snap = new JSONObject(cached.toString());
                        } catch (Exception ignored) {
                            snap = cached;
                        }
                        snap.put("version", 3);
                        snap.put("date", ds);
                        snap.put("streak", streak);
                        if (!snap.has("subjects") || snap.optJSONArray("subjects") == null) {
                            snap.put("subjects", defaultSubjects());
                        }
                        if (keepCachedHabits) {
                            snap.put("habitsDone", cached.optInt("habitsDone", 0));
                            snap.put("habitsTotal", cached.optInt("habitsTotal", 0));
                            snap.put("habits", cachedHabits);
                        } else {
                            snap.put("habitsDone", hDone);
                            snap.put("habitsTotal", todayHabs.length());
                            snap.put("habits", todayHabs);
                        }
                        snap.put("dailyCheck", new JSONObject()
                                .put("ex", ex).put("workout", gym).put("food", food)
                                .put("done", (ex ? 1 : 0) + (gym ? 1 : 0) + (food ? 1 : 0))
                                .put("total", 3));
                        snap.put("tasksPending", totalPending);
                        snap.put("tasks", pendingTasks);
                        if (!pendingPomo) {
                            JSONObject cachedPomo = cached.optJSONObject("pomo");
                            JSONObject freshPomo = new JSONObject()
                                    .put("run", pomRun)
                                    .put("mode", pom.optString("mode", "focus"))
                                    .put("remainingSec", rem)
                                    .put("endTs", pomRun ? endTs : JSONObject.NULL)
                                    .put("phaseLengthSec", pom.optInt("phaseLengthSec",
                                            cachedPomo != null ? cachedPomo.optInt("phaseLengthSec", 1500) : 1500))
                                    .put("cur", cachedPomo != null ? cachedPomo.optInt("cur", 0) : 0)
                                    .put("total", cachedPomo != null ? cachedPomo.optInt("total", 4) : 4);
                            if (cachedPomo != null && cachedPomo.has("subject")) {
                                freshPomo.put("subject", cachedPomo.opt("subject"));
                            }
                            snap.put("pomo", freshPomo);
                        }
                        saveSnapshot(ctx, snap);
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (onDone != null) onDone.run();
            }
        }).start();
    }

    /**
     * Immediate write path for widget taps. Serialized with pull/flush under SYNC_LOCK and
     * driven from the pending-action queue + latest snapshot so rapid taps cannot apply stale values.
     */
    private static void flushQueuedActionsAsync(Context ctx) {
        JSONObject auth0 = getAuthConfig(ctx);
        if (auth0 == null || auth0.optString("userId").isEmpty() || !isOnline(ctx)) return;
        new Thread(() -> {
            synchronized (SYNC_LOCK) {
                try {
                    flushPendingActionsToSupabase(ctx);
                } catch (Exception ignored) {}
            }
        }).start();
    }

    public static void syncDailyCheckToSupabaseAsync(Context ctx, String key, boolean val) {
        flushQueuedActionsAsync(ctx);
    }

    public static void syncHabitToSupabaseAsync(Context ctx, String habitId, boolean val) {
        flushQueuedActionsAsync(ctx);
    }

    public static void syncTaskToSupabaseAsync(Context ctx, String taskId, boolean done) {
        flushQueuedActionsAsync(ctx);
    }

    /**
     * Immediately prepend a quick note or shared item into the local widget snapshot
     * (so the home-screen Notes widget updates without launching MainActivity) and
     * optionally queue a create-note action so 55-notes.js persists it to IndexedDB.
     */
    public static JSONObject addQuickNote(Context ctx, String noteId, String title, String body, String url, boolean queueCreate) {
        synchronized (STATE_LOCK) {
            JSONObject snap = getSnapshot(ctx);
            try {
                String id = (noteId == null || noteId.isEmpty()) ? ("qn_" + System.currentTimeMillis()) : noteId;
                String t = title == null ? "" : title.trim();
                String b = body == null ? "" : body.trim();
                String u = url == null ? "" : url.trim();
                String dispBody = !b.isEmpty() ? b : u;
                String preview = (!t.isEmpty() && !dispBody.isEmpty()) ? (t + " \u2014 " + dispBody) : (!t.isEmpty() ? t : dispBody);
                preview = preview.replaceAll("\\s+", " ").trim();
                if (preview.length() > 220) preview = preview.substring(0, 220);
                if (preview.isEmpty()) preview = "Shared note";

                JSONObject notes = snap.optJSONObject("notes");
                if (notes == null) notes = new JSONObject();
                JSONArray oldItems = notes.optJSONArray("items");
                JSONArray newItems = new JSONArray();
                JSONObject item = new JSONObject();
                item.put("id", id);
                item.put("title", t.length() > 100 ? t.substring(0, 100) : t);
                item.put("body", dispBody.length() > 180 ? dispBody.substring(0, 180) : dispBody);
                item.put("preview", preview);
                item.put("pinned", false);
                item.put("updated", System.currentTimeMillis());
                newItems.put(item);
                boolean existed = false;
                if (oldItems != null) {
                    for (int i = 0; i < oldItems.length() && newItems.length() < 60; i++) {
                        JSONObject ex = oldItems.optJSONObject(i);
                        if (ex == null) continue;
                        if (id.equals(ex.optString("id"))) { existed = true; continue; }
                        newItems.put(ex);
                    }
                }
                int count = notes.optInt("count", oldItems != null ? oldItems.length() : 0);
                notes.put("count", existed ? Math.max(count, newItems.length()) : (count + 1));
                notes.put("items", newItems);
                snap.put("notes", notes);

                if (queueCreate) {
                    JSONObject act = new JSONObject();
                    act.put("action", "create-note");
                    act.put("id", id);
                    act.put("title", t);
                    act.put("body", b);
                    act.put("url", u);
                    queueAction(ctx, act);
                }
                saveSnapshot(ctx, snap);
            } catch (Exception ignored) {}
            return snap;
        }
    }

    /** Push a quick note/link created outside the WebView straight into public.notes when signed in. */
    public static void syncNewNoteToSupabaseAsync(Context ctx, String noteId, String title, String body, String url) {
        JSONObject auth0 = getAuthConfig(ctx);
        if (auth0 == null || auth0.optString("userId").isEmpty() || !isOnline(ctx)) return;
        new Thread(() -> {
            JSONObject curAuth = getAuthConfig(ctx);
            if (curAuth == null) return;
            long now = System.currentTimeMillis();
            for (int attempt = 0; attempt < 2; attempt++) {
                HttpURLConnection post = null;
                try {
                    String uid = curAuth.optString("userId");
                    String base = curAuth.optString("url");
                    String anon = curAuth.optString("anonKey");
                    if (uid.isEmpty() || base.isEmpty() || anon.isEmpty()) return;

                    JSONObject data = new JSONObject();
                    data.put("id", noteId);
                    data.put("title", title == null ? "" : title);
                    data.put("body", body == null ? "" : body);
                    data.put("listStyle", "none");
                    data.put("items", new JSONArray());
                    data.put("url", url == null ? "" : url);
                    data.put("attachments", new JSONArray());
                    data.put("folderId", "inbox");
                    data.put("labels", new JSONArray());
                    data.put("pinned", false);
                    data.put("starred", false);
                    data.put("archived", false);
                    data.put("trashed", false);
                    data.put("reminder", "");
                    data.put("remFired", false);
                    data.put("dest", "cloud");
                    data.put("sync", "synced");
                    data.put("err", "");
                    data.put("created", now);
                    data.put("updated", now);
                    data.put("source", "widget");

                    JSONObject row = new JSONObject();
                    row.put("id", noteId);
                    row.put("user_id", uid);
                    row.put("data", data);
                    row.put("updated_at", new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).format(new Date(now)));
                    row.put("deleted", false);

                    post = (HttpURLConnection) new URL(base + "/rest/v1/notes?on_conflict=user_id,id").openConnection();
                    post.setRequestMethod("POST");
                    post.setConnectTimeout(CONNECT_TIMEOUT_MS);
                    post.setReadTimeout(READ_TIMEOUT_MS);
                    post.setDoOutput(true);
                    post.setRequestProperty("apikey", anon);
                    post.setRequestProperty("Authorization", "Bearer " + curAuth.optString("accessToken"));
                    post.setRequestProperty("Content-Type", "application/json");
                    post.setRequestProperty("Prefer", "resolution=merge-duplicates,return=minimal");
                    try (OutputStream os = post.getOutputStream()) {
                        os.write(new JSONArray().put(row).toString().getBytes(StandardCharsets.UTF_8));
                    }
                    int code = post.getResponseCode();
                    if (code == 401 && attempt == 0) {
                        curAuth = refreshAuthIfNeeded(ctx, curAuth);
                        if (curAuth == null) return;
                        continue;
                    }
                    return;
                } catch (Exception ignored) {
                    return;
                } finally {
                    if (post != null) try { post.disconnect(); } catch (Exception ignored) {}
                }
            }
        }).start();
    }
}
