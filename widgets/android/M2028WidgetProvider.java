package com.aviatcode.m2028;   // <- matches mobile-app/capacitor.config.json appId

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Paint;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Interactive M2028 Android Home-Screen Widget (phones & Android tablets).
 * - Crisp vector icons, rounded glass pill cards, horizontal progress bar
 * - Live <Chronometer> countdown on the Home Screen while Focus runs
 * - Real Supabase REST pull + push with automatic token refresh
 * - Dynamic resizing: 2 habits + 1 task on compact phones up to 5 habits + 3 tasks on tablets
 */
public class M2028WidgetProvider extends AppWidgetProvider {
    public static final String ACTION_TOGGLE_DAILY = "com.aviatcode.m2028.WIDGET_TOGGLE_DAILY";
    public static final String ACTION_TOGGLE_HABIT = "com.aviatcode.m2028.WIDGET_TOGGLE_HABIT";
    public static final String ACTION_TOGGLE_TASK  = "com.aviatcode.m2028.WIDGET_TOGGLE_TASK";
    public static final String ACTION_TOGGLE_POMO  = "com.aviatcode.m2028.WIDGET_TOGGLE_POMO";
    public static final String ACTION_REFRESH      = "com.aviatcode.m2028.WIDGET_REFRESH";
    public static final String EXTRA_LAUNCH_ACTION = "m2028_action";

    private static final String APP_BASE_URL = "https://aviatcode.github.io/M2028/index.html";

    private static final int[] HABIT_WRAP = { R.id.w_h1, R.id.w_h2, R.id.w_h3, R.id.w_h4, R.id.w_h5 };
    private static final int[] HABIT_IC   = { R.id.w_h1_ic, R.id.w_h2_ic, R.id.w_h3_ic, R.id.w_h4_ic, R.id.w_h5_ic };
    private static final int[] HABIT_TX   = { R.id.w_h1_tx, R.id.w_h2_tx, R.id.w_h3_tx, R.id.w_h4_tx, R.id.w_h5_tx };

    private static final int[] TASK_WRAP = { R.id.w_t1, R.id.w_t2, R.id.w_t3 };
    private static final int[] TASK_IC   = { R.id.w_t1_ic, R.id.w_t2_ic, R.id.w_t3_ic };
    private static final int[] TASK_TX   = { R.id.w_t1_tx, R.id.w_t2_tx, R.id.w_t3_tx };

    private static final int COL_INK    = 0xFFF5F7FA;
    private static final int COL_MUTED  = 0xFF96A0B4;
    private static final int COL_TASK   = 0xFFE1E6F0;
    private static final int COL_ACCENT = 0xFF4FD8A0;

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        JSONObject snap = M2028WidgetStore.getSnapshot(ctx);
        for (int id : ids) updateOne(ctx, mgr, id, snap, mgr.getAppWidgetOptions(id));
        final PendingResult pr = goAsync();
        final Context appCtx = ctx.getApplicationContext();
        M2028WidgetStore.pullSnapshotFromSupabaseAsync(appCtx, () -> {
            try { refreshAll(appCtx, M2028WidgetStore.getSnapshot(appCtx)); }
            finally { pr.finish(); }
        });
    }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager mgr, int appWidgetId, Bundle newOptions) {
        super.onAppWidgetOptionsChanged(ctx, mgr, appWidgetId, newOptions);
        updateOne(ctx, mgr, appWidgetId, M2028WidgetStore.getSnapshot(ctx), newOptions);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        super.onReceive(ctx, intent);
        String act = intent.getAction();
        if (act == null) return;

        JSONObject snap = null;
        if (ACTION_TOGGLE_DAILY.equals(act)) {
            String k = intent.getStringExtra("k");
            if (k != null) {
                snap = M2028WidgetStore.toggleDaily(ctx, k);
                JSONObject dc = snap.optJSONObject("dailyCheck");
                M2028WidgetStore.syncDailyCheckToSupabaseAsync(ctx, k, dc != null && dc.optBoolean(k, false));
            }
        } else if (ACTION_TOGGLE_HABIT.equals(act)) {
            String id = intent.getStringExtra("id");
            if (id != null && !id.isEmpty()) {
                snap = M2028WidgetStore.toggleHabit(ctx, id);
                M2028WidgetStore.syncHabitToSupabaseAsync(ctx, id, findHabitDone(snap, id));
            }
        } else if (ACTION_TOGGLE_TASK.equals(act)) {
            String id = intent.getStringExtra("id");
            if (id != null && !id.isEmpty()) {
                snap = M2028WidgetStore.toggleTask(ctx, id);
                M2028WidgetStore.syncTaskToSupabaseAsync(ctx, id, findTaskDone(snap, id));
            }
        } else if (ACTION_TOGGLE_POMO.equals(act)) {
            snap = M2028WidgetStore.togglePomo(ctx);
        } else if (ACTION_REFRESH.equals(act)) {
            snap = M2028WidgetStore.getSnapshot(ctx);
            refreshAll(ctx, snap);
            final PendingResult pr = goAsync();
            final Context appCtx = ctx.getApplicationContext();
            M2028WidgetStore.pullSnapshotFromSupabaseAsync(appCtx, () -> {
                try { refreshAll(appCtx, M2028WidgetStore.getSnapshot(appCtx)); }
                finally { pr.finish(); }
            });
            return;
        }

        if (snap != null) refreshAll(ctx, snap);
    }

    private static boolean findHabitDone(JSONObject snap, String id) {
        JSONArray a = snap.optJSONArray("habits");
        if (a != null) for (int i = 0; i < a.length(); i++) {
            JSONObject h = a.optJSONObject(i);
            if (h != null && id.equals(h.optString("id"))) return h.optBoolean("done", false);
        }
        return false;
    }

    private static boolean findTaskDone(JSONObject snap, String id) {
        JSONArray a = snap.optJSONArray("tasks");
        if (a != null) for (int i = 0; i < a.length(); i++) {
            JSONObject t = a.optJSONObject(i);
            if (t != null && id.equals(t.optString("id"))) return t.optBoolean("done", false);
        }
        return false;
    }

    public static void refreshAll(Context ctx, JSONObject snap) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, M2028WidgetProvider.class));
        for (int id : ids) updateOne(ctx, mgr, id, snap, mgr.getAppWidgetOptions(id));
    }

    private static PendingIntent broadcastIntent(Context ctx, String action, int reqCode, String extraKey, String extraVal) {
        Intent i = new Intent(ctx, M2028WidgetProvider.class);
        i.setAction(action);
        if (extraKey != null) i.putExtra(extraKey, extraVal);
        return PendingIntent.getBroadcast(
                ctx, reqCode, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static PendingIntent launchAppIntent(Context ctx, String launchAction, int reqCode) {
        Intent i = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (i != null) {
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            if (launchAction != null && !launchAction.isEmpty()) i.putExtra(EXTRA_LAUNCH_ACTION, launchAction);
        } else {
            String url = APP_BASE_URL + ((launchAction != null && !launchAction.isEmpty()) ? "?action=" + launchAction : "");
            i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        }
        return PendingIntent.getActivity(
                ctx, reqCode, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static void updateOne(Context ctx, AppWidgetManager mgr, int appWidgetId, JSONObject snap, Bundle opts) {
        RemoteViews rv = new RemoteViews(ctx.getPackageName(), R.layout.m2028_widget);

        boolean landscape = ctx.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        int heightDp = 180;
        int widthDp = 276;
        if (opts != null) {
            int minH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 180);
            int maxH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minH);
            int minW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 276);
            int maxW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minW);
            heightDp = landscape ? minH : maxH;
            widthDp = landscape ? maxW : minW;
        }

        int maxHabits = 1;
        int maxTasks = 0;
        if (heightDp >= 460) {
            maxHabits = 5; maxTasks = 3;
        } else if (heightDp >= 390) {
            maxHabits = 4; maxTasks = 2;
        } else if (heightDp >= 355) {
            maxHabits = 3; maxTasks = 2;
        } else if (heightDp >= 315) {
            maxHabits = 3; maxTasks = 1;
        } else if (heightDp >= 275) {
            maxHabits = 2; maxTasks = 1;
        } else if (heightDp >= 240) {
            maxHabits = 2; maxTasks = 0;
        }
        boolean narrow = widthDp < 220;

        // Header & streak badge
        int streak = snap.optInt("streak", 0);
        int habitsDone = snap.optInt("habitsDone", 0);
        int habitsTotal = snap.optInt("habitsTotal", 0);
        JSONObject dc = snap.optJSONObject("dailyCheck");
        boolean ex = dc != null && dc.optBoolean("ex", false);
        boolean gym = dc != null && dc.optBoolean("workout", false);
        boolean food = dc != null && dc.optBoolean("food", false);
        int dcDone = (ex ? 1 : 0) + (gym ? 1 : 0) + (food ? 1 : 0);

        rv.setTextViewText(R.id.w_title, "Today");
        rv.setTextViewText(R.id.w_subtitle, M2028WidgetStore.prettyDate());
        rv.setTextViewText(R.id.w_streak, streak + "d");

        rv.setOnClickPendingIntent(R.id.w_root, launchAppIntent(ctx, null, 100));
        rv.setOnClickPendingIntent(R.id.w_refresh, broadcastIntent(ctx, ACTION_REFRESH, 101, null, null));

        // Combined progress bar
        int totalGoal = Math.max(1, habitsTotal + 3);
        int totalDone = habitsDone + dcDone;
        int pct = Math.min(100, Math.round(totalDone * 100f / totalGoal));
        rv.setProgressBar(R.id.w_prog, 100, pct, false);
        rv.setTextViewText(R.id.w_prog_txt, totalDone + "/" + totalGoal);

        // Daily Check pills (with real vector check icons)
        bindPill(rv, R.id.w_pill_ex, R.id.w_pill_ex_ic, R.id.w_pill_ex_tx, ex, "Ex");
        bindPill(rv, R.id.w_pill_gym, R.id.w_pill_gym_ic, R.id.w_pill_gym_tx, gym, "Gym");
        bindPill(rv, R.id.w_pill_food, R.id.w_pill_food_ic, R.id.w_pill_food_tx, food, "Food");

        rv.setOnClickPendingIntent(R.id.w_pill_ex, broadcastIntent(ctx, ACTION_TOGGLE_DAILY, 201, "k", "ex"));
        rv.setOnClickPendingIntent(R.id.w_pill_gym, broadcastIntent(ctx, ACTION_TOGGLE_DAILY, 202, "k", "workout"));
        rv.setOnClickPendingIntent(R.id.w_pill_food, broadcastIntent(ctx, ACTION_TOGGLE_DAILY, 203, "k", "food"));

        // Habits & tasks
        JSONArray habits = snap.optJSONArray("habits");
        JSONArray tasks = snap.optJSONArray("tasks");
        int shown = 0;

        for (int i = 0; i < HABIT_WRAP.length; i++) {
            JSONObject h = (i < maxHabits && habits != null && habits.length() > i) ? habits.optJSONObject(i) : null;
            if (h == null) {
                rv.setViewVisibility(HABIT_WRAP[i], View.GONE);
            } else {
                boolean done = h.optBoolean("done", false);
                rv.setViewVisibility(HABIT_WRAP[i], View.VISIBLE);
                rv.setInt(HABIT_WRAP[i], "setBackgroundResource", done ? R.drawable.m2028_widget_row_done : R.drawable.m2028_widget_row);
                rv.setImageViewResource(HABIT_IC[i], done ? R.drawable.m2028_ic_check_circle : R.drawable.m2028_ic_circle);
                rv.setTextViewText(HABIT_TX[i], h.optString("label", "Habit"));
                rv.setTextColor(HABIT_TX[i], done ? COL_MUTED : COL_INK);
                rv.setInt(HABIT_TX[i], "setPaintFlags", done ? (Paint.STRIKE_THRU_TEXT_FLAG | Paint.ANTI_ALIAS_FLAG) : Paint.ANTI_ALIAS_FLAG);
                rv.setOnClickPendingIntent(HABIT_WRAP[i], broadcastIntent(ctx, ACTION_TOGGLE_HABIT, 301 + i, "id", h.optString("id")));
                shown++;
            }
        }

        for (int i = 0; i < TASK_WRAP.length; i++) {
            JSONObject t = (i < maxTasks && tasks != null && tasks.length() > i) ? tasks.optJSONObject(i) : null;
            if (t == null || t.optString("text").isEmpty()) {
                rv.setViewVisibility(TASK_WRAP[i], View.GONE);
            } else {
                boolean done = t.optBoolean("done", false);
                rv.setViewVisibility(TASK_WRAP[i], View.VISIBLE);
                rv.setInt(TASK_WRAP[i], "setBackgroundResource", done ? R.drawable.m2028_widget_row_done : R.drawable.m2028_widget_row);
                rv.setImageViewResource(TASK_IC[i], done ? R.drawable.m2028_ic_check_circle : R.drawable.m2028_ic_square);
                rv.setTextViewText(TASK_TX[i], t.optString("text"));
                rv.setTextColor(TASK_TX[i], done ? COL_MUTED : COL_TASK);
                rv.setInt(TASK_TX[i], "setPaintFlags", done ? (Paint.STRIKE_THRU_TEXT_FLAG | Paint.ANTI_ALIAS_FLAG) : Paint.ANTI_ALIAS_FLAG);
                rv.setOnClickPendingIntent(TASK_WRAP[i], broadcastIntent(ctx, ACTION_TOGGLE_TASK, 311 + i, "id", t.optString("id")));
                shown++;
            }
        }

        rv.setViewVisibility(R.id.w_empty, shown == 0 ? View.VISIBLE : View.GONE);

        // Action footer: Add Task + LIVE Chronometer Focus Timer
        rv.setTextViewText(R.id.w_btn_add_tx, narrow ? "Task" : "Add Task");
        rv.setOnClickPendingIntent(R.id.w_btn_add, launchAppIntent(ctx, "add-task", 401));

        JSONObject pomo = snap.optJSONObject("pomo");
        long now = System.currentTimeMillis();
        long endTs = pomo != null ? pomo.optLong("endTs", 0L) : 0L;
        boolean running = pomo != null && pomo.optBoolean("run", false) && endTs > now;

        if (running) {
            long remainingMs = Math.max(1000L, endTs - now);
            rv.setImageViewResource(R.id.w_pomo_ic, R.drawable.m2028_ic_pause);
            rv.setViewVisibility(R.id.w_pomo_tx, View.GONE);
            rv.setViewVisibility(R.id.w_pomo_chrono, View.VISIBLE);
            rv.setChronometerCountDown(R.id.w_pomo_chrono, true);
            rv.setChronometer(R.id.w_pomo_chrono, SystemClock.elapsedRealtime() + remainingMs, null, true);
        } else {
            int remMin = Math.max(1, Math.round((pomo != null ? pomo.optInt("remainingSec", 1500) : 1500) / 60f));
            rv.setImageViewResource(R.id.w_pomo_ic, R.drawable.m2028_ic_play);
            rv.setViewVisibility(R.id.w_pomo_chrono, View.GONE);
            rv.setViewVisibility(R.id.w_pomo_tx, View.VISIBLE);
            rv.setChronometer(R.id.w_pomo_chrono, SystemClock.elapsedRealtime(), null, false);
            rv.setTextViewText(R.id.w_pomo_tx, narrow ? "Focus" : ("Focus " + remMin + "m"));
            rv.setTextColor(R.id.w_pomo_tx, COL_INK);
        }
        rv.setOnClickPendingIntent(R.id.w_btn_pomo, broadcastIntent(ctx, ACTION_TOGGLE_POMO, 402, null, null));

        mgr.updateAppWidget(appWidgetId, rv);
    }

    private static void bindPill(RemoteViews rv, int wrapId, int icId, int txId, boolean on, String label) {
        rv.setInt(wrapId, "setBackgroundResource", on ? R.drawable.m2028_widget_pill_on : R.drawable.m2028_widget_pill);
        rv.setViewVisibility(icId, on ? View.VISIBLE : View.GONE);
        rv.setTextViewText(txId, label);
        rv.setTextColor(txId, on ? COL_ACCENT : COL_INK);
    }
}
