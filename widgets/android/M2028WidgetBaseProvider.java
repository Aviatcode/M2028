package com.aviatcode.m2028;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import org.json.JSONObject;

/**
 * Shared base for the 5 native M2028 widgets (Pomodoro Clock, Daily Tasks,
 * Daily Habits, Daily Check, Notes). Handles option changes, refresh,
 * pending-action routing and the offline-first cloud pull lifecycle.
 */
abstract class M2028WidgetBaseProvider extends AppWidgetProvider {

    static final String KIND_POMODORO = "pomodoro";
    static final String KIND_TASKS = "tasks";
    static final String KIND_HABITS = "habits";
    static final String KIND_DAILYCHECK = "dailycheck";
    static final String KIND_NOTES = "notes";

    public static final String ACTION_WIDGET = "com.aviatcode.m2028.WIDGET_ACTION";
    public static final String EXTRA_WIDGET_ACTION = "m2028_widget_action";
    public static final String EXTRA_WIDGET_ARG = "m2028_widget_arg";

    protected abstract String widgetKind();

    protected abstract int layoutRes();

    /** Refresh every placed instance of this widget type from a snapshot. */
    protected static void refreshAllFor(Context ctx, JSONObject snap, String kind, int layoutRes, Class<?> cls) {
        if (ctx == null) return;
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, cls));
        if (ids == null || ids.length == 0) return;
        JSONObject snapshot = snap != null ? snap : M2028WidgetStore.getSnapshot(ctx);
        for (int id : ids) {
            M2028WidgetRenderer.update(ctx, mgr, id, kind, layoutRes, snapshot, mgr.getAppWidgetOptions(id));
        }
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] appWidgetIds) {
        if (appWidgetIds == null) return;
        JSONObject snap = M2028WidgetStore.getSnapshot(ctx);
        for (int id : appWidgetIds) {
            M2028WidgetRenderer.update(ctx, mgr, id, widgetKind(), layoutRes(), snap, mgr.getAppWidgetOptions(id));
        }
        final PendingResult pr = goAsync();
        final Context appCtx = ctx.getApplicationContext();
        final String kind = widgetKind();
        final int layout = layoutRes();
        final Class<?> cls = getClass();
        M2028WidgetStore.pullSnapshotFromSupabaseAsync(appCtx, () -> {
            try {
                refreshAllFor(appCtx, M2028WidgetStore.getSnapshot(appCtx), kind, layout, cls);
            } finally {
                pr.finish();
            }
        });
    }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager mgr, int appWidgetId, Bundle newOptions) {
        super.onAppWidgetOptionsChanged(ctx, mgr, appWidgetId, newOptions);
        M2028WidgetRenderer.update(ctx, mgr, appWidgetId, widgetKind(), layoutRes(),
                M2028WidgetStore.getSnapshot(ctx), newOptions);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        super.onReceive(ctx, intent);
        if (intent == null) return;
        if (M2028PomoNotifier.ACTION_POMO_DONE.equals(intent.getAction())) {
            M2028PomoNotifier.onPhaseDone(ctx);
            return;
        }
        if (!ACTION_WIDGET.equals(intent.getAction())) return;
        String act = intent.getStringExtra(EXTRA_WIDGET_ACTION);
        String arg = intent.getStringExtra(EXTRA_WIDGET_ARG);
        if (act == null || act.isEmpty()) return;

        JSONObject snap = null;
        if ("toggle-daily".equals(act)) {
            if ("ex".equals(arg) || "workout".equals(arg) || "food".equals(arg)) {
                snap = M2028WidgetStore.toggleDaily(ctx, arg);
                JSONObject dc = snap != null ? snap.optJSONObject("dailyCheck") : null;
                M2028WidgetStore.syncDailyCheckToSupabaseAsync(ctx, arg, dc != null && dc.optBoolean(arg, false));
            }
        } else if ("toggle-habit".equals(act)) {
            if (arg != null && !arg.isEmpty()) {
                snap = M2028WidgetStore.toggleHabit(ctx, arg);
                M2028WidgetStore.syncHabitToSupabaseAsync(ctx, arg, findHabitDone(snap, arg));
            }
        } else if ("toggle-task".equals(act)) {
            if (arg != null && !arg.isEmpty()) {
                snap = M2028WidgetStore.toggleTask(ctx, arg);
                M2028WidgetStore.syncTaskToSupabaseAsync(ctx, arg, findTaskDone(snap, arg));
            }
        } else if ("delete-task".equals(act)) {
            if (arg != null && !arg.isEmpty()) {
                snap = M2028WidgetStore.deleteTask(ctx, arg);
                M2028WidgetStore.syncTaskToSupabaseAsync(ctx, arg, false);
            }
        } else if ("pomo-toggle".equals(act)) {
            snap = M2028WidgetStore.togglePomo(ctx);
            M2028PomoNotifier.sync(ctx, snap);
        } else if ("pomo-end".equals(act)) {
            snap = M2028WidgetStore.endPomo(ctx);
            M2028PomoNotifier.sync(ctx, snap);
        } else if ("pomo-subject".equals(act)) {
            if (arg != null && !arg.isEmpty()) {
                snap = M2028WidgetStore.setPomoSubject(ctx, arg);
                M2028PomoNotifier.sync(ctx, snap);
            }
        } else if (isLaunchAction(act)) {
            launchFromWidget(ctx, act, arg);
            return;
        }
        if (snap != null) M2028WidgetProvider.refreshAll(ctx, snap);
    }

    private static boolean isLaunchAction(String act) {
        return "open-note".equals(act) || "new-note".equals(act) || "open-notes".equals(act)
                || "open-tasks".equals(act) || "open-habits".equals(act)
                || "open-pomo".equals(act) || "add-task".equals(act);
    }

    /** Open the M2028 app with a launch action (used by ListView row clicks). */
    private static void launchFromWidget(Context ctx, String action, String id) {
        try {
            Intent i = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
            if (i == null) {
                i = new Intent(Intent.ACTION_MAIN);
                i.addCategory(Intent.CATEGORY_LAUNCHER);
                i.setPackage(ctx.getPackageName());
            }
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            i.putExtra(M2028WidgetProvider.EXTRA_LAUNCH_ACTION, action);
            if (id != null && !id.isEmpty()) i.putExtra(M2028WidgetProvider.EXTRA_LAUNCH_ID, id);
            ctx.startActivity(i);
        } catch (Exception ignored) {}
    }

    private static boolean findHabitDone(JSONObject snap, String id) {
        if (snap == null) return false;
        org.json.JSONArray a = snap.optJSONArray("habits");
        if (a != null) for (int i = 0; i < a.length(); i++) {
            JSONObject h = a.optJSONObject(i);
            if (h != null && id.equals(h.optString("id"))) return h.optBoolean("done", false);
        }
        return false;
    }

    private static boolean findTaskDone(JSONObject snap, String id) {
        if (snap == null) return false;
        org.json.JSONArray a = snap.optJSONArray("tasks");
        if (a != null) for (int i = 0; i < a.length(); i++) {
            JSONObject t = a.optJSONObject(i);
            if (t != null && id.equals(t.optString("id"))) return t.optBoolean("done", false);
        }
        return false;
    }
}
