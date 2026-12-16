package com.aviatcode.m2028;   // <- matches mobile-app/capacitor.config.json appId

import android.content.Context;
import android.content.SharedPreferences;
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
import java.util.Date;
import java.util.Locale;

/**
 * Shared local store + pending action queue + optional Supabase REST sync
 * for M2028 Android AppWidget and Capacitor WidgetBridgePlugin.
 */
public final class M2028WidgetStore {
    private static final String PREFS = "m2028_widget_prefs";
    private static final String KEY_SNAPSHOT = "snapshot_json";
    private static final String KEY_QUEUE = "pending_actions_json";
    private static final String KEY_AUTH = "auth_config_json";

    private M2028WidgetStore() {}

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static String todayKey() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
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

    public static void saveSnapshotRaw(Context ctx, String rawJson) {
        if (rawJson == null || rawJson.isEmpty()) return;
        prefs(ctx).edit().putString(KEY_SNAPSHOT, rawJson).apply();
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
            String raw = prefs(ctx).getString(KEY_QUEUE, "[]");
            return new JSONArray(raw);
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static synchronized void clearPendingActions(Context ctx) {
        prefs(ctx).edit().putString(KEY_QUEUE, "[]").apply();
    }

    /** Toggle Daily Check item locally and queue it for the WebView on next open. */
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

    /** Toggle habit completion locally and queue it for the WebView on next open. */
    public static JSONObject toggleHabit(Context ctx, String habitId) {
        JSONObject snap = getSnapshot(ctx);
        try {
            JSONArray habs = snap.optJSONArray("habits");
            int doneCount = 0;
            if (habs != null) {
                for (int i = 0; i < habs.length(); i++) {
                    JSONObject h = habs.optJSONObject(i);
                    if (h == null) continue;
                    if (habitId.equals(h.optString("id"))) {
                        h.put("done", !h.optBoolean("done", false));
                    }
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

    /** Toggle task completion locally and queue it for the WebView on next open. */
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

    /** Toggle Pomodoro running state locally and queue it for the WebView on next open. */
    public static JSONObject togglePomo(Context ctx) {
        JSONObject snap = getSnapshot(ctx);
        try {
            JSONObject p = snap.optJSONObject("pomo");
            if (p == null) p = new JSONObject();
            boolean nextRun = !p.optBoolean("run", false);
            p.put("run", nextRun);
            int rem = p.optInt("remainingSec", 1500);
            p.put("endTs", nextRun ? System.currentTimeMillis() + rem * 1000L : JSONObject.NULL);
            snap.put("pomo", p);
            saveSnapshot(ctx, snap);

            JSONObject act = new JSONObject();
            act.put("action", "pomo-toggle");
            queueAction(ctx, act);
        } catch (Exception ignored) {}
        return snap;
    }

    /** Optional background push of Daily Check / habit / task changes directly to Supabase REST. */
    public static void syncDailyCheckToSupabaseAsync(Context ctx, String key, boolean val) {
        JSONObject auth = getAuthConfig(ctx);
        if (auth == null) return;
        String url = auth.optString("url");
        String anon = auth.optString("anonKey");
        String token = auth.optString("accessToken");
        String uid = auth.optString("userId");
        if (url.isEmpty() || anon.isEmpty() || token.isEmpty() || uid.isEmpty()) return;

        new Thread(() -> {
            try {
                String qUrl = url + "/rest/v1/user_data?select=data_value&user_id=eq."
                        + URLEncoder.encode(uid, "UTF-8") + "&data_key=eq.dailyCheck";
                HttpURLConnection get = (HttpURLConnection) new URL(qUrl).openConnection();
                get.setRequestProperty("apikey", anon);
                get.setRequestProperty("Authorization", "Bearer " + token);
                JSONObject map = new JSONObject();
                if (get.getResponseCode() == 200) {
                    try (BufferedReader br = new BufferedReader(new InputStreamReader(get.getInputStream(), StandardCharsets.UTF_8))) {
                        StringBuilder sb = new StringBuilder();
                        String line;
                        while ((line = br.readLine()) != null) sb.append(line);
                        JSONArray rows = new JSONArray(sb.toString());
                        if (rows.length() > 0) {
                            Object dv = rows.getJSONObject(0).opt("data_value");
                            if (dv instanceof String) map = new JSONObject((String) dv);
                            else if (dv instanceof JSONObject) map = (JSONObject) dv;
                        }
                    }
                }
                String ds = todayKey();
                JSONObject row = map.optJSONObject(ds);
                if (row == null) row = new JSONObject();
                row.put(key, val);
                if (!row.optBoolean("ex") && !row.optBoolean("workout") && !row.optBoolean("food")) map.remove(ds);
                else map.put(ds, row);

                JSONObject payload = new JSONObject();
                payload.put("user_id", uid);
                payload.put("data_key", "dailyCheck");
                payload.put("data_value", map.toString());
                payload.put("updated_at", new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).format(new Date()));

                HttpURLConnection post = (HttpURLConnection) new URL(url + "/rest/v1/user_data?on_conflict=user_id,data_key").openConnection();
                post.setRequestMethod("POST");
                post.setDoOutput(true);
                post.setRequestProperty("apikey", anon);
                post.setRequestProperty("Authorization", "Bearer " + token);
                post.setRequestProperty("Content-Type", "application/json");
                post.setRequestProperty("Prefer", "resolution=merge-duplicates,return=minimal");
                try (OutputStream os = post.getOutputStream()) {
                    os.write(new JSONArray().put(payload).toString().getBytes(StandardCharsets.UTF_8));
                }
                post.getResponseCode();
            } catch (Exception ignored) {
                // Offline or expired token: the queued action still reconciles when M2028 opens.
            }
        }).start();
    }
}
