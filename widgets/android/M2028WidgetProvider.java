package com.aviatcode.m2028;   // <- matches mobile-app/capacitor.config.json appId

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Interactive M2028 Android Home-Screen Widget (phones & Android tablets).
 * Automatically expands to show more habits and tasks when resized taller on tablets.
 */
public class M2028WidgetProvider extends AppWidgetProvider {
    public static final String ACTION_TOGGLE_DAILY = "com.aviatcode.m2028.WIDGET_TOGGLE_DAILY";
    public static final String ACTION_TOGGLE_HABIT = "com.aviatcode.m2028.WIDGET_TOGGLE_HABIT";
    public static final String ACTION_TOGGLE_TASK  = "com.aviatcode.m2028.WIDGET_TOGGLE_TASK";
    public static final String ACTION_TOGGLE_POMO  = "com.aviatcode.m2028.WIDGET_TOGGLE_POMO";
    public static final String ACTION_REFRESH      = "com.aviatcode.m2028.WIDGET_REFRESH";
    public static final String EXTRA_LAUNCH_ACTION = "m2028_action";

    private static final String APP_BASE_URL = "https://aviatcode.github.io/M2028/index.html";

    private static final int[] HABIT_ROW_IDS = {
            R.id.w_row_1, R.id.w_row_2, R.id.w_row_3, R.id.w_row_4, R.id.w_row_5
    };
    private static final int[] TASK_ROW_IDS = {
            R.id.w_row_task, R.id.w_row_task_2, R.id.w_row_task_3
    };

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        JSONObject snap = M2028WidgetStore.getSnapshot(ctx);
        for (int id : ids) updateOne(ctx, mgr, id, snap, mgr.getAppWidgetOptions(id));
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
                boolean on = dc != null && dc.optBoolean(k, false);
                M2028WidgetStore.syncDailyCheckToSupabaseAsync(ctx, k, on);
            }
        } else if (ACTION_TOGGLE_HABIT.equals(act)) {
            String id = intent.getStringExtra("id");
            if (id != null && !id.isEmpty()) snap = M2028WidgetStore.toggleHabit(ctx, id);
        } else if (ACTION_TOGGLE_TASK.equals(act)) {
            String id = intent.getStringExtra("id");
            if (id != null && !id.isEmpty()) snap = M2028WidgetStore.toggleTask(ctx, id);
        } else if (ACTION_TOGGLE_POMO.equals(act)) {
            snap = M2028WidgetStore.togglePomo(ctx);
        } else if (ACTION_REFRESH.equals(act)) {
            snap = M2028WidgetStore.getSnapshot(ctx);
        }

        if (snap != null) refreshAll(ctx, snap);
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
            if (launchAction != null && !launchAction.isEmpty()) {
                i.putExtra(EXTRA_LAUNCH_ACTION, launchAction);
            }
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
        int heightDp = 130;
        int widthDp = 250;
        if (opts != null) {
            int minH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 130);
            int maxH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minH);
            int minW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250);
            int maxW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minW);
            heightDp = landscape ? minH : maxH;
            widthDp = landscape ? maxW : minW;
        }

        int maxHabits = 2;
        int maxTasks = 1;
        if (heightDp >= 260) {
            maxHabits = 5;
            maxTasks = 3;
        } else if (heightDp >= 210) {
            maxHabits = 4;
            maxTasks = 2;
        } else if (heightDp >= 170) {
            maxHabits = 3;
            maxTasks = 2;
        }

        boolean narrow = widthDp < 210;

        int habitsDone = snap.optInt("habitsDone", 0);
        int habitsTotal = snap.optInt("habitsTotal", 0);
        int streak = snap.optInt("streak", 0);
        rv.setTextViewText(R.id.w_title, narrow ? "M2028" : ("M2028 · " + habitsDone + "/" + habitsTotal));
        rv.setTextViewText(R.id.w_streak, "\uD83D\uDD25 " + streak + "d");

        rv.setOnClickPendingIntent(R.id.w_root, launchAppIntent(ctx, null, 100));
        rv.setOnClickPendingIntent(R.id.w_refresh, broadcastIntent(ctx, ACTION_REFRESH, 101, null, null));

        // Daily Check pills
        JSONObject dc = snap.optJSONObject("dailyCheck");
        boolean ex = dc != null && dc.optBoolean("ex", false);
        boolean gym = dc != null && dc.optBoolean("workout", false);
        boolean food = dc != null && dc.optBoolean("food", false);

        bindPill(rv, R.id.w_pill_ex, ex, "Ex");
        bindPill(rv, R.id.w_pill_gym, gym, "Gym");
        bindPill(rv, R.id.w_pill_food, food, "Food");

        rv.setOnClickPendingIntent(R.id.w_pill_ex, broadcastIntent(ctx, ACTION_TOGGLE_DAILY, 201, "k", "ex"));
        rv.setOnClickPendingIntent(R.id.w_pill_gym, broadcastIntent(ctx, ACTION_TOGGLE_DAILY, 202, "k", "workout"));
        rv.setOnClickPendingIntent(R.id.w_pill_food, broadcastIntent(ctx, ACTION_TOGGLE_DAILY, 203, "k", "food"));

        // Dynamic habit rows (2 on compact phones, up to 5 on resized tablets)
        JSONArray habits = snap.optJSONArray("habits");
        for (int i = 0; i < HABIT_ROW_IDS.length; i++) {
            if (i < maxHabits) bindHabitRow(ctx, rv, HABIT_ROW_IDS[i], habits, i, 301 + i);
            else rv.setViewVisibility(HABIT_ROW_IDS[i], View.GONE);
        }

        // Dynamic task rows (1 on compact phones, up to 3 on resized tablets)
        JSONArray tasks = snap.optJSONArray("tasks");
        for (int i = 0; i < TASK_ROW_IDS.length; i++) {
            if (i < maxTasks) bindTaskRow(ctx, rv, TASK_ROW_IDS[i], tasks, i, 311 + i);
            else rv.setViewVisibility(TASK_ROW_IDS[i], View.GONE);
        }

        // Footer buttons
        rv.setOnClickPendingIntent(R.id.w_btn_add, launchAppIntent(ctx, "add-task", 401));
        JSONObject pomo = snap.optJSONObject("pomo");
        boolean running = pomo != null && pomo.optBoolean("run", false);
        int remMin = Math.max(1, Math.round((pomo != null ? pomo.optInt("remainingSec", 1500) : 1500) / 60f));
        String pomoLabel = running
                ? (narrow ? "⏸" : "⏸ Pause")
                : (narrow ? "▶ Focus" : ("▶ Focus " + remMin + "m"));
        rv.setTextViewText(R.id.w_btn_pomo, pomoLabel);
        rv.setOnClickPendingIntent(R.id.w_btn_pomo, broadcastIntent(ctx, ACTION_TOGGLE_POMO, 402, null, null));

        mgr.updateAppWidget(appWidgetId, rv);
    }

    private static void bindPill(RemoteViews rv, int viewId, boolean on, String label) {
        rv.setTextViewText(viewId, (on ? "✓ " : "") + label);
        rv.setInt(viewId, "setBackgroundResource", on ? R.drawable.m2028_widget_pill_on : R.drawable.m2028_widget_pill);
        rv.setTextColor(viewId, on ? 0xFF4FD8A0 : 0xFFF3F5FA);
    }

    private static void bindHabitRow(Context ctx, RemoteViews rv, int viewId, JSONArray habits, int index, int reqCode) {
        JSONObject h = (habits != null && habits.length() > index) ? habits.optJSONObject(index) : null;
        if (h == null) {
            rv.setViewVisibility(viewId, View.GONE);
            return;
        }
        boolean done = h.optBoolean("done", false);
        rv.setViewVisibility(viewId, View.VISIBLE);
        rv.setTextViewText(viewId, (done ? "● " : "○ ") + h.optString("label", "Habit"));
        rv.setTextColor(viewId, done ? 0xFF9AA3B5 : 0xFFF3F5FA);
        rv.setOnClickPendingIntent(viewId, broadcastIntent(ctx, ACTION_TOGGLE_HABIT, reqCode, "id", h.optString("id")));
    }

    private static void bindTaskRow(Context ctx, RemoteViews rv, int viewId, JSONArray tasks, int index, int reqCode) {
        JSONObject t = (tasks != null && tasks.length() > index) ? tasks.optJSONObject(index) : null;
        if (t == null || t.optString("text").isEmpty()) {
            rv.setViewVisibility(viewId, View.GONE);
            return;
        }
        boolean done = t.optBoolean("done", false);
        rv.setViewVisibility(viewId, View.VISIBLE);
        rv.setTextViewText(viewId, (done ? "✓ " : "☐ ") + t.optString("text"));
        rv.setTextColor(viewId, done ? 0xFF9AA3B5 : 0xFFD0D6E4);
        rv.setOnClickPendingIntent(viewId, broadcastIntent(ctx, ACTION_TOGGLE_TASK, reqCode, "id", t.optString("id")));
    }
}
