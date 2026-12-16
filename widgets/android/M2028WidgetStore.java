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
        try {
            String raw = prefs(ctx).getString(KEY_SNAPSHOT, null);
            if (raw != null && !raw.isEmpty()) return new JSONObject(raw);
        } catch (Exception ignored) {}
        return defaultSnapshot();
    }

    public static void saveSnapshot(Context ctx, JSONObject snap) {
        prefs(ctx).edit().putString(KEY_SNAPSHOT, snap.toString()).apply();
    }

    public static JSONObject defaultSnapshot() {
        JSONObject o = new JSONObject();
        try {
            o.put("version", 1);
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
            o.put("pomo", p);
        } catch (Exception ignored) {}
        return o;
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

    private static synchronized void removeSyncedActions(Context ctx, String action, String keyField, String keyVal) {
        try {
            JSONArray q = getPendingActions(ctx);
            if (q.length() == 0) return;
            JSONArray keep = new JSONArray();
            for (int i = 0; i < q.length(); i++) {
                JSONObject it = q.optJSONObject(i);
                if (it == null) continue;
                boolean match = action.equals(it.optString("action"))
                        && (keyField == null || keyVal.equals(it.optString(keyField)));
                if (!match) keep.put(it);
            }
            prefs(ctx).edit().putString(KEY_QUEUE, keep.toString()).apply();
        } catch (Exception ignored) {}
    }

    private static synchronized void keepOnlyActions(Context ctx, Set<String> keepActions) {
        try {
            JSONArray q = getPendingActions(ctx);
            if (q.length() == 0) return;
            JSONArray keep = new JSONArray();
            for (int i = 0; i < q.length(); i++) {
                JSONObject it = q.optJSONObject(i);
                if (it != null && keepActions.contains(it.optString("action"))) keep.put(it);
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
            saveSnapshot(ctx, snap);

            JSONObject act = new JSONObject();
            act.put("action", "toggle-daily");
            act.put("k", key);
            queueAction(ctx, act);
        } catch (Exception ignored) {}
        return snap;
    }

    public static JSONObject toggleHabit(Context ctx, String habitId) {
        JSONObject snap = getSnapshot(ctx);
        try {
            JSONArray habs = snap.optJSONArray("habits");
            int doneCount = 0;
            if (habs != null) {
                for (int i = 0; i < habs.length(); i++) {
                    JSONObject h = habs.optJSONObject(i);
                    if (h == null) continue;
                    if (habitId.equals(h.optString("id"))) h.put("done", !h.optBoolean("done", false));
                    if (h.optBoolean("done", false)) doneCount++;
                }
                snap.put("habitsDone", doneCount);
                snap.put("habits", habs);
                saveSnapshot(ctx, snap);
            }
            JSONObject act = new JSONObject();
            act.put("action", "toggle-habit");
            act.put("id", habitId);
            queueAction(ctx, act);
        } catch (Exception ignored) {}
        return snap;
    }

    public static JSONObject toggleTask(Context ctx, String taskId) {
        JSONObject snap = getSnapshot(ctx);
        try {
            JSONArray tasks = snap.optJSONArray("tasks");
            if (tasks != null) {
                for (int i = 0; i < tasks.length(); i++) {
                    JSONObject t = tasks.optJSONObject(i);
                    if (t != null && taskId.equals(t.optString("id"))) {
                        boolean nextDone = !t.optBoolean("done", false);
                        t.put("done", nextDone);
                        int pending = snap.optInt("tasksPending", 0);
                        snap.put("tasksPending", Math.max(0, pending + (nextDone ? -1 : 1)));
                        break;
                    }
                }
                snap.put("tasks", tasks);
                saveSnapshot(ctx, snap);
            }
            JSONObject act = new JSONObject();
            act.put("action", "toggle-task");
            act.put("id", taskId);
            queueAction(ctx, act);
        } catch (Exception ignored) {}
        return snap;
    }

    public static JSONObject togglePomo(Context ctx) {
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
            saveSnapshot(ctx, snap);

            JSONObject act = new JSONObject();
            act.put("action", "pomo-toggle");
            queueAction(ctx, act);
        } catch (Exception ignored) {}
        return snap;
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

    private static JSONObject refreshAuthIfNeeded(Context ctx, JSONObject auth) {
        if (auth == null) return null;
        String url = auth.optString("url");
        String anon = auth.optString("anonKey");
        String refresh = auth.optString("refreshToken");
        if (url.isEmpty() || anon.isEmpty()) return null;
        if (refresh.isEmpty()) return auth;

        try {
            HttpURLConnection conn = (HttpURLConnection) new URL(url + "/auth/v1/token?grant_type=refresh_token").openConnection();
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
            if (conn.getResponseCode() == 200) {
                JSONObject res = new JSONObject(readBody(conn));
                String newAccess = res.optString("access_token");
                if (!newAccess.isEmpty()) {
                    auth.put("accessToken", newAccess);
                    String newRefresh = res.optString("refresh_token");
                    if (!newRefresh.isEmpty()) auth.put("refreshToken", newRefresh);
                    saveAuthConfig(ctx, auth);
                }
            }
        } catch (Exception ignored) {}
        return auth;
    }

    private static Object fetchKeyValue(Context ctx, JSONObject auth, String dataKey) throws Exception {
        String url = auth.optString("url");
        String anon = auth.optString("anonKey");
        String uid = auth.optString("userId");
        String qUrl = url + "/rest/v1/user_data?select=data_value&user_id=eq."
                + URLEncoder.encode(uid, "UTF-8") + "&data_key=eq." + URLEncoder.encode(dataKey, "UTF-8");
        HttpURLConnection conn = (HttpURLConnection) new URL(qUrl).openConnection();
        conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
        conn.setReadTimeout(READ_TIMEOUT_MS);
        conn.setRequestProperty("apikey", anon);
        conn.setRequestProperty("Authorization", "Bearer " + auth.optString("accessToken"));
        if (conn.getResponseCode() == 401) {
            auth = refreshAuthIfNeeded(ctx, auth);
            if (auth == null) return null;
            conn = (HttpURLConnection) new URL(qUrl).openConnection();
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("apikey", anon);
            conn.setRequestProperty("Authorization", "Bearer " + auth.optString("accessToken"));
        }
        if (conn.getResponseCode() != 200) return null;
        JSONArray rows = new JSONArray(readBody(conn));
        if (rows.length() == 0) return null;
        return rows.getJSONObject(0).opt("data_value");
    }

    private static boolean upsertKeyValue(JSONObject auth, String dataKey, String jsonString) throws Exception {
        if (auth == null) return false;
        JSONObject payload = new JSONObject();
        payload.put("user_id", auth.optString("userId"));
        payload.put("data_key", dataKey);
        payload.put("data_value", jsonString);
        payload.put("updated_at", new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).format(new Date()));

        HttpURLConnection post = (HttpURLConnection) new URL(auth.optString("url") + "/rest/v1/user_data?on_conflict=user_id,data_key").openConnection();
        post.setRequestMethod("POST");
        post.setConnectTimeout(CONNECT_TIMEOUT_MS);
        post.setReadTimeout(READ_TIMEOUT_MS);
        post.setDoOutput(true);
        post.setRequestProperty("apikey", auth.optString("anonKey"));
        post.setRequestProperty("Authorization", "Bearer " + auth.optString("accessToken"));
        post.setRequestProperty("Content-Type", "application/json");
        post.setRequestProperty("Prefer", "resolution=merge-duplicates,return=minimal");
        try (OutputStream os = post.getOutputStream()) {
            os.write(new JSONArray().put(payload).toString().getBytes(StandardCharsets.UTF_8));
        }
        int code = post.getResponseCode();
        return code >= 200 && code < 300;
    }

    private static JSONObject parseObj(Object dv) {
        try {
            if (dv instanceof JSONObject) return (JSONObject) dv;
            if (dv instanceof String && !((String) dv).isEmpty()) return new JSONObject((String) dv);
        } catch (Exception ignored) {}
        return new JSONObject();
    }

    private static JSONArray parseArr(Object dv) {
        try {
            if (dv instanceof JSONArray) return (JSONArray) dv;
            if (dv instanceof String && !((String) dv).isEmpty()) return new JSONArray((String) dv);
        } catch (Exception ignored) {}
        return new JSONArray();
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

    private static int calcStreak(JSONObject hdAll) {
        int streak = 0;
        Calendar c = Calendar.getInstance();
        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        JSONObject td = hdAll.optJSONObject(fmt.format(c.getTime()));
        if (!hasAnyTrue(td)) c.add(Calendar.DAY_OF_MONTH, -1);
        for (int i = 0; i < 366; i++) {
            JSONObject day = hdAll.optJSONObject(fmt.format(c.getTime()));
            if (hasAnyTrue(day)) {
                streak++;
                c.add(Calendar.DAY_OF_MONTH, -1);
            } else {
                break;
            }
        }
        return streak;
    }

    private static boolean hasAnyTrue(JSONObject obj) {
        if (obj == null) return false;
        Iterator<String> keys = obj.keys();
        while (keys.hasNext()) if (obj.optBoolean(keys.next(), false)) return true;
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
        for (int i = 0; i < q.length(); i++) {
            JSONObject it = q.optJSONObject(i);
            if (it == null) continue;
            String act = it.optString("action");
            if ("toggle-daily".equals(act)) dcKeys.add(it.optString("k"));
            else if ("toggle-habit".equals(act)) habIds.add(it.optString("id"));
            else if ("toggle-task".equals(act)) taskIds.add(it.optString("id"));
        }
        if (dcKeys.isEmpty() && habIds.isEmpty() && taskIds.isEmpty()) return true;

        try {
            JSONObject auth = getAuthConfig(ctx);
            JSONObject snap = getSnapshot(ctx);
            String ds = todayKey();
            boolean ok = true;

            if (!dcKeys.isEmpty()) {
                JSONObject map = parseObj(fetchKeyValue(ctx, auth, "dailyCheck"));
                JSONObject snapDc = snap.optJSONObject("dailyCheck");
                JSONObject row = map.optJSONObject(ds);
                if (row == null) row = new JSONObject();
                for (String k : dcKeys) row.put(k, snapDc != null && snapDc.optBoolean(k, false));
                if (!row.optBoolean("ex") && !row.optBoolean("workout") && !row.optBoolean("food")) map.remove(ds);
                else map.put(ds, row);
                ok = ok && upsertKeyValue(getAuthConfig(ctx), "dailyCheck", map.toString());
            }

            if (!habIds.isEmpty()) {
                JSONObject map = parseObj(fetchKeyValue(ctx, auth, "hd"));
                JSONObject row = map.optJSONObject(ds);
                if (row == null) row = new JSONObject();
                JSONArray habs = snap.optJSONArray("habits");
                if (habs != null) {
                    for (int i = 0; i < habs.length(); i++) {
                        JSONObject h = habs.optJSONObject(i);
                        if (h != null && habIds.contains(h.optString("id"))) {
                            row.put(h.optString("id"), h.optBoolean("done", false));
                        }
                    }
                }
                map.put(ds, row);
                ok = ok && upsertKeyValue(getAuthConfig(ctx), "hd", map.toString());
            }

            if (!taskIds.isEmpty()) {
                JSONArray list = parseArr(fetchKeyValue(ctx, auth, "tasks"));
                JSONArray snapTasks = snap.optJSONArray("tasks");
                Map<String, Boolean> want = new HashMap<>();
                if (snapTasks != null) {
                    for (int i = 0; i < snapTasks.length(); i++) {
                        JSONObject t = snapTasks.optJSONObject(i);
                        if (t != null && taskIds.contains(t.optString("id"))) {
                            want.put(t.optString("id"), t.optBoolean("done", false));
                        }
                    }
                }
                for (int i = 0; i < list.length(); i++) {
                    JSONObject t = list.optJSONObject(i);
                    if (t != null && want.containsKey(t.optString("id"))) {
                        t.put("done", Boolean.TRUE.equals(want.get(t.optString("id"))));
                    }
                }
                ok = ok && upsertKeyValue(getAuthConfig(ctx), "tasks", list.toString());
            }

            if (ok) {
                // Keep pomo-toggle for the app to reconcile; clear the synced data toggles
                Set<String> keep = new HashSet<>();
                keep.add("pomo-toggle");
                keepOnlyActions(ctx, keep);
            }
            return ok;
        } catch (Exception ignored) {
            return false;
        }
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
                // Push offline toggles first; if still unreachable, keep local cache intact
                if (!flushPendingActionsToSupabase(ctx)) return;

                JSONObject auth = getAuthConfig(ctx);
                String url = auth.optString("url");
                String anon = auth.optString("anonKey");
                String uid = auth.optString("userId");
                String inExpr = "\"habs\",\"hd\",\"tasks\",\"dailyCheck\",\"pomLive\"";
                String qUrl = url + "/rest/v1/user_data?select=data_key,data_value&user_id=eq."
                        + URLEncoder.encode(uid, "UTF-8") + "&data_key=in.(" + URLEncoder.encode(inExpr, "UTF-8") + ")";

                HttpURLConnection conn = (HttpURLConnection) new URL(qUrl).openConnection();
                conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
                conn.setReadTimeout(READ_TIMEOUT_MS);
                conn.setRequestProperty("apikey", anon);
                conn.setRequestProperty("Authorization", "Bearer " + auth.optString("accessToken"));
                if (conn.getResponseCode() == 401) {
                    auth = refreshAuthIfNeeded(ctx, auth);
                    conn = (HttpURLConnection) new URL(qUrl).openConnection();
                    conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
                    conn.setReadTimeout(READ_TIMEOUT_MS);
                    conn.setRequestProperty("apikey", anon);
                    conn.setRequestProperty("Authorization", "Bearer " + auth.optString("accessToken"));
                }
                if (conn.getResponseCode() != 200) return;

                JSONArray rows = new JSONArray(readBody(conn));
                Map<String, Object> map = new HashMap<>();
                for (int i = 0; i < rows.length(); i++) {
                    JSONObject r = rows.getJSONObject(i);
                    map.put(r.optString("data_key"), r.opt("data_value"));
                }

                String ds = todayKey();
                int dow = Calendar.getInstance().get(Calendar.DAY_OF_WEEK);
                JSONArray habs = map.containsKey("habs") ? parseArr(map.get("habs")) : defaultHabits();
                if (habs.length() == 0) habs = defaultHabits();
                JSONObject hdAll = parseObj(map.get("hd"));
                JSONObject hdToday = hdAll.optJSONObject(ds);
                if (hdToday == null) hdToday = new JSONObject();

                JSONArray todayHabs = new JSONArray();
                int hDone = 0;
                for (int i = 0; i < habs.length(); i++) {
                    JSONObject h = habs.optJSONObject(i);
                    if (h == null || !habitScheduledToday(h, dow)) continue;
                    boolean done = hdToday.optBoolean(h.optString("id"), false);
                    if (done) hDone++;
                    todayHabs.put(new JSONObject()
                            .put("id", h.optString("id"))
                            .put("label", h.optString("label", "Habit"))
                            .put("done", done));
                }

                JSONObject dcAll = parseObj(map.get("dailyCheck"));
                JSONObject dcRow = dcAll.optJSONObject(ds);
                boolean ex = dcRow != null && dcRow.optBoolean("ex", false);
                boolean gym = dcRow != null && dcRow.optBoolean("workout", false);
                boolean food = dcRow != null && dcRow.optBoolean("food", false);

                JSONArray rawTasks = parseArr(map.get("tasks"));
                JSONArray pendingTasks = new JSONArray();
                int totalPending = 0;
                for (int i = 0; i < rawTasks.length(); i++) {
                    JSONObject t = rawTasks.optJSONObject(i);
                    if (t == null || t.optBoolean("done", false)) continue;
                    totalPending++;
                    if (pendingTasks.length() < 8) {
                        pendingTasks.put(new JSONObject()
                                .put("id", t.optString("id"))
                                .put("text", t.optString("text"))
                                .put("done", false));
                    }
                }

                JSONObject pom = parseObj(map.get("pomLive"));
                long now = System.currentTimeMillis();
                long endTs = pom.optLong("endTs", 0L);
                boolean pomRun = pom.optBoolean("run", false) && endTs > now;
                int rem = pomRun ? Math.max(1, (int) Math.round((endTs - now) / 1000.0)) : pom.optInt("rem", 1500);

                JSONObject snap = getSnapshot(ctx);
                snap.put("version", 1);
                snap.put("date", ds);
                snap.put("streak", calcStreak(hdAll));
                snap.put("habitsDone", hDone);
                snap.put("habitsTotal", todayHabs.length());
                snap.put("habits", todayHabs);
                snap.put("dailyCheck", new JSONObject()
                        .put("ex", ex).put("workout", gym).put("food", food)
                        .put("done", (ex ? 1 : 0) + (gym ? 1 : 0) + (food ? 1 : 0))
                        .put("total", 3));
                snap.put("tasksPending", totalPending);
                snap.put("tasks", pendingTasks);
                if (!hasPendingAction(ctx, "pomo-toggle")) {
                    snap.put("pomo", new JSONObject()
                            .put("run", pomRun)
                            .put("mode", pom.optString("mode", "focus"))
                            .put("remainingSec", rem)
                            .put("endTs", pomRun ? endTs : JSONObject.NULL));
                }
                saveSnapshot(ctx, snap);
            } catch (Exception ignored) {
            } finally {
                if (onDone != null) onDone.run();
            }
        }).start();
    }

    public static void syncDailyCheckToSupabaseAsync(Context ctx, String key, boolean val) {
        JSONObject auth0 = getAuthConfig(ctx);
        if (auth0 == null || auth0.optString("userId").isEmpty() || !isOnline(ctx)) return;
        new Thread(() -> {
            try {
                JSONObject auth = getAuthConfig(ctx);
                JSONObject map = parseObj(fetchKeyValue(ctx, auth, "dailyCheck"));
                String ds = todayKey();
                JSONObject row = map.optJSONObject(ds);
                if (row == null) row = new JSONObject();
                row.put(key, val);
                if (!row.optBoolean("ex") && !row.optBoolean("workout") && !row.optBoolean("food")) map.remove(ds);
                else map.put(ds, row);
                if (upsertKeyValue(getAuthConfig(ctx), "dailyCheck", map.toString())) {
                    removeSyncedActions(ctx, "toggle-daily", "k", key);
                }
            } catch (Exception ignored) {}
        }).start();
    }

    public static void syncHabitToSupabaseAsync(Context ctx, String habitId, boolean val) {
        JSONObject auth0 = getAuthConfig(ctx);
        if (auth0 == null || auth0.optString("userId").isEmpty() || !isOnline(ctx)) return;
        new Thread(() -> {
            try {
                JSONObject auth = getAuthConfig(ctx);
                JSONObject map = parseObj(fetchKeyValue(ctx, auth, "hd"));
                String ds = todayKey();
                JSONObject row = map.optJSONObject(ds);
                if (row == null) row = new JSONObject();
                row.put(habitId, val);
                map.put(ds, row);
                if (upsertKeyValue(getAuthConfig(ctx), "hd", map.toString())) {
                    removeSyncedActions(ctx, "toggle-habit", "id", habitId);
                }
            } catch (Exception ignored) {}
        }).start();
    }

    public static void syncTaskToSupabaseAsync(Context ctx, String taskId, boolean done) {
        JSONObject auth0 = getAuthConfig(ctx);
        if (auth0 == null || auth0.optString("userId").isEmpty() || !isOnline(ctx)) return;
        new Thread(() -> {
            try {
                JSONObject auth = getAuthConfig(ctx);
                JSONArray list = parseArr(fetchKeyValue(ctx, auth, "tasks"));
                for (int i = 0; i < list.length(); i++) {
                    JSONObject t = list.optJSONObject(i);
                    if (t != null && taskId.equals(t.optString("id"))) {
                        t.put("done", done);
                        if (upsertKeyValue(getAuthConfig(ctx), "tasks", list.toString())) {
                            removeSyncedActions(ctx, "toggle-task", "id", taskId);
                        }
                        break;
                    }
                }
            } catch (Exception ignored) {}
        }).start();
    }
}
