package com.aviatcode.m2028;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Paint;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Binds the 5 M2028 home-screen widgets (Pomodoro, Tasks, Habits, Daily Check, Notes)
 * to their native RemoteViews layouts using the active M2028 theme palette.
 */
final class M2028WidgetRenderer {

    private M2028WidgetRenderer() {}

    static final int REQ_FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    private static final int[] HABIT_WRAP = {
            R.id.wg_habit1, R.id.wg_habit2, R.id.wg_habit3, R.id.wg_habit4, R.id.wg_habit5
    };
    private static final int[] HABIT_BG = {
            R.id.wg_habit1_bg, R.id.wg_habit2_bg, R.id.wg_habit3_bg, R.id.wg_habit4_bg, R.id.wg_habit5_bg
    };
    private static final int[] HABIT_DOT = {
            R.id.wg_habit1_dot, R.id.wg_habit2_dot, R.id.wg_habit3_dot, R.id.wg_habit4_dot, R.id.wg_habit5_dot
    };
    private static final int[] HABIT_IC = {
            R.id.wg_habit1_ic, R.id.wg_habit2_ic, R.id.wg_habit3_ic, R.id.wg_habit4_ic, R.id.wg_habit5_ic
    };
    private static final int[] HABIT_TX = {
            R.id.wg_habit1_tx, R.id.wg_habit2_tx, R.id.wg_habit3_tx, R.id.wg_habit4_tx, R.id.wg_habit5_tx
    };
    private static final int[] HABIT_ST = {
            R.id.wg_habit1_st, R.id.wg_habit2_st, R.id.wg_habit3_st, R.id.wg_habit4_st, R.id.wg_habit5_st
    };

    private static final int[] DC_WRAP = { R.id.wg_dc1, R.id.wg_dc2, R.id.wg_dc3 };
    private static final int[] DC_BG = { R.id.wg_dc1_bg, R.id.wg_dc2_bg, R.id.wg_dc3_bg };
    private static final int[] DC_DOT = { R.id.wg_dc1_dot, R.id.wg_dc2_dot, R.id.wg_dc3_dot };
    private static final int[] DC_IC = { R.id.wg_dc1_ic, R.id.wg_dc2_ic, R.id.wg_dc3_ic };
    private static final int[] DC_TX = { R.id.wg_dc1_tx, R.id.wg_dc2_tx, R.id.wg_dc3_tx };
    private static final int[] DC_SUB = { R.id.wg_dc1_sub, R.id.wg_dc2_sub, R.id.wg_dc3_sub };
    private static final String[] DC_KEYS = { "ex", "workout", "food" };
    private static final String[] DC_TITLES = { "Exercise done", "Workout done", "Food clean" };
    private static final String[] DC_SUBS = { "Walk/cardio", "Gym or strength", "Home-cooked" };

    /* ---------------- RemoteViews helpers ---------------- */

    private static void tintShape(RemoteViews rv, int imgId, int rgb, int alpha) {
        rv.setInt(imgId, "setColorFilter", rgb | 0xFF000000);
        rv.setInt(imgId, "setImageAlpha", Math.max(0, Math.min(255, alpha)));
    }

    private static void tintIcon(RemoteViews rv, int imgId, int color) {
        rv.setInt(imgId, "setColorFilter", color | 0xFF000000);
        rv.setInt(imgId, "setImageAlpha", 255);
    }

    private static void applyStrike(RemoteViews rv, int txId, boolean strike) {
        rv.setInt(txId, "setPaintFlags", strike
                ? (Paint.STRIKE_THRU_TEXT_FLAG | Paint.ANTI_ALIAS_FLAG)
                : Paint.ANTI_ALIAS_FLAG);
    }

    private static PendingIntent actionIntent(Context ctx, Class<?> receiver, String action, String arg, int reqCode) {
        Intent i = new Intent(ctx, receiver);
        i.setAction(M2028WidgetBaseProvider.ACTION_WIDGET);
        i.putExtra(M2028WidgetBaseProvider.EXTRA_WIDGET_ACTION, action);
        if (arg != null) i.putExtra(M2028WidgetBaseProvider.EXTRA_WIDGET_ARG, arg);
        return PendingIntent.getBroadcast(ctx, reqCode, i, REQ_FLAGS);
    }

    private static PendingIntent launchIntent(Context ctx, String launchAction, String launchId, int reqCode) {
        Intent i = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (i == null) {
            i = new Intent(Intent.ACTION_MAIN);
            i.addCategory(Intent.CATEGORY_LAUNCHER);
            i.setPackage(ctx.getPackageName());
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (launchAction != null && !launchAction.isEmpty()) {
            i.putExtra(M2028WidgetProvider.EXTRA_LAUNCH_ACTION, launchAction);
        }
        if (launchId != null && !launchId.isEmpty()) {
            i.putExtra(M2028WidgetProvider.EXTRA_LAUNCH_ID, launchId);
        }
        return PendingIntent.getActivity(ctx, reqCode, i, REQ_FLAGS);
    }

    private static int req(int widgetId, int slot) {
        return (widgetId & 0x0FFFFFFF) * 100 + slot;
    }

    private static String str(JSONObject o, String key, String fallback) {
        if (o == null) return fallback;
        String v = o.optString(key, "");
        return v.isEmpty() || "null".equals(v) ? fallback : v;
    }

    /* ---------------- entry point ---------------- */

    static void update(Context ctx, AppWidgetManager mgr, int widgetId, String kind,
                       int layoutRes, JSONObject snap, Bundle opts) {
        RemoteViews rv = new RemoteViews(ctx.getPackageName(), layoutRes);
        M2028WidgetArt.Palette p = M2028WidgetArt.palette(snap);

        boolean notes = M2028WidgetBaseProvider.KIND_NOTES.equals(kind);
        int defW = notes ? 250 : 140;
        int defH = 140;
        int widthDp = defW;
        int heightDp = defH;
        boolean landscape = ctx.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        if (opts != null) {
            int minH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, defH);
            int maxH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minH);
            int minW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, defW);
            int maxW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minW);
            if (minH <= 0) minH = defH;
            if (maxH <= 0) maxH = minH;
            if (minW <= 0) minW = defW;
            if (maxW <= 0) maxW = minW;
            heightDp = landscape ? minH : maxH;
            widthDp = landscape ? maxW : minW;
        }
        widthDp = Math.max(100, Math.min(620, widthDp));
        heightDp = Math.max(90, Math.min(520, heightDp));

        rv.setImageViewBitmap(R.id.wg_bg, M2028WidgetArt.renderBackground(kind, p, widthDp, heightDp));

        if (M2028WidgetBaseProvider.KIND_POMODORO.equals(kind)) {
            bindPomodoro(ctx, rv, p, snap, widgetId, widthDp, heightDp);
        } else if (M2028WidgetBaseProvider.KIND_TASKS.equals(kind)) {
            bindTasks(ctx, rv, p, snap, widgetId, widthDp, heightDp);
        } else if (M2028WidgetBaseProvider.KIND_HABITS.equals(kind)) {
            bindHabits(ctx, rv, p, snap, widgetId, widthDp, heightDp);
        } else if (M2028WidgetBaseProvider.KIND_DAILYCHECK.equals(kind)) {
            bindDailyCheck(ctx, rv, p, snap, widgetId, widthDp, heightDp);
        } else {
            bindNotes(ctx, rv, p, snap, widgetId, widthDp, heightDp);
        }
        mgr.updateAppWidget(widgetId, rv);
    }

    /* ---------------- Pomodoro Clock ---------------- */

    private static void bindPomodoro(Context ctx, RemoteViews rv, M2028WidgetArt.Palette p,
                                     JSONObject snap, int widgetId, int widthDp, int heightDp) {
        JSONObject pomo = snap != null ? snap.optJSONObject("pomo") : null;
        boolean run = pomo != null && pomo.optBoolean("run", false);
        long endTs = pomo != null ? pomo.optLong("endTs", 0L) : 0L;
        long now = System.currentTimeMillis();
        boolean active = run && endTs > now;

        int phase = pomo != null ? pomo.optInt("phaseLengthSec", 0) : 0;
        if (phase <= 0) phase = 1500;
        int rem = pomo != null ? pomo.optInt("remainingSec", phase) : phase;
        if (active) rem = (int) Math.max(1L, Math.round((endTs - now) / 1000.0));
        rem = Math.max(0, Math.min(phase, rem));

        String mode = pomo != null ? pomo.optString("mode", "focus") : "focus";
        String pillText;
        if (mode.startsWith("long")) pillText = "LONG BREAK";
        else if (mode.startsWith("break") || mode.startsWith("short")) pillText = "SHORT BREAK";
        else pillText = "FOCUS SESSION";

        tintShape(rv, R.id.wg_pomo_pill_bg, p.accentSoft, 255);
        rv.setTextColor(R.id.wg_pomo_pill_dot, p.accent);
        rv.setTextViewText(R.id.wg_pomo_pill_tx, pillText);
        rv.setTextColor(R.id.wg_pomo_pill_tx, p.accent);

        rv.setImageViewBitmap(R.id.wg_clock_img, M2028WidgetArt.renderClock(p, rem, phase));
        rv.setTextColor(R.id.wg_clock_time, p.clockInk);
        rv.setChronometerCountDown(R.id.wg_clock_time, true);
        rv.setChronometer(R.id.wg_clock_time, SystemClock.elapsedRealtime() + rem * 1000L, null, active);

        String subject = str(pomo, "subject", "");
        int total = pomo != null ? Math.max(1, pomo.optInt("total", 4)) : 4;
        int cur = pomo != null ? Math.max(0, pomo.optInt("cur", 0)) : 0;
        int sessionNo = Math.min(total, cur + 1);
        boolean isBreak = mode.startsWith("break") || mode.startsWith("short") || mode.startsWith("long");
        String session;
        if (!subject.isEmpty()) session = subject;
        else if (isBreak) session = "Break " + sessionNo + "/" + total;
        else session = "Session " + sessionNo + "/" + total;
        rv.setTextViewText(R.id.wg_pomo_session, session);
        rv.setTextColor(R.id.wg_pomo_session, p.muted);

        tintShape(rv, R.id.wg_pomo_btn_bg, p.accent, 255);
        rv.setImageViewResource(R.id.wg_pomo_btn_ic, active ? R.drawable.m2028_ic_pause : R.drawable.m2028_ic_play);
        tintIcon(rv, R.id.wg_pomo_btn_ic, p.onAccent);
        String btnLabel = active ? "Pause" : (rem < phase ? "Resume" : "Start");
        rv.setTextViewText(R.id.wg_pomo_btn_tx, btnLabel);
        rv.setTextColor(R.id.wg_pomo_btn_tx, p.onAccent);
        rv.setOnClickPendingIntent(R.id.wg_pomo_btn,
                actionIntent(ctx, M2028PomodoroWidgetProvider.class, "pomo-toggle", null, req(widgetId, 2)));

        rv.setTextViewText(R.id.wg_pomo_end, "End session");
        rv.setTextColor(R.id.wg_pomo_end, p.muted);
        rv.setOnClickPendingIntent(R.id.wg_pomo_end,
                actionIntent(ctx, M2028PomodoroWidgetProvider.class, "pomo-end", null, req(widgetId, 3)));

        PendingIntent open = launchIntent(ctx, "open-pomo", null, req(widgetId, 1));
        rv.setOnClickPendingIntent(R.id.wg_clock_wrap, open);
        rv.setOnClickPendingIntent(R.id.wg_pomo_pill, open);
    }

    /* ---------------- Daily Tasks ---------------- */

    private static void bindTasks(Context ctx, RemoteViews rv, M2028WidgetArt.Palette p,
                                  JSONObject snap, int widgetId, int widthDp, int heightDp) {
        rv.setImageViewResource(R.id.wg_icon, R.drawable.m2028_ic_tasks);
        tintIcon(rv, R.id.wg_icon, p.accent);
        rv.setTextViewText(R.id.wg_title, "Tasks");
        rv.setTextColor(R.id.wg_title, p.ink);

        JSONArray tasks = snap != null ? snap.optJSONArray("tasks") : null;
        int pending = snap != null ? snap.optInt("tasksPending", tasks != null ? tasks.length() : 0)
                : (tasks != null ? tasks.length() : 0);
        if (pending <= 0 && tasks != null && tasks.length() > 0) pending = tasks.length();
        rv.setTextViewText(R.id.wg_meta, pending <= 0 ? "All clear" : (pending + " to do"));
        rv.setTextColor(R.id.wg_meta, p.muted);

        tintShape(rv, R.id.wg_task_input_border, p.inputStroke, 255);
        tintShape(rv, R.id.wg_task_input_fill, p.inputBg, 255);
        rv.setTextViewText(R.id.wg_task_input_tx, "Add a task...");
        rv.setTextColor(R.id.wg_task_input_tx, p.muted);
        tintShape(rv, R.id.wg_task_add_bg, p.accent, 255);
        rv.setTextViewText(R.id.wg_task_add_tx, "Add");
        rv.setTextColor(R.id.wg_task_add_tx, p.onAccent);

        PendingIntent add = launchIntent(ctx, "add-task", null, req(widgetId, 10));
        rv.setOnClickPendingIntent(R.id.wg_task_input_btn, add);
        rv.setOnClickPendingIntent(R.id.wg_task_add_btn, add);

        JSONObject task = (tasks != null && tasks.length() > 0) ? tasks.optJSONObject(0) : null;
        boolean has = task != null && !task.optString("text", "").isEmpty();
        rv.setViewVisibility(R.id.wg_task_row, has ? View.VISIBLE : View.GONE);
        rv.setViewVisibility(R.id.wg_task_empty, has ? View.GONE : View.VISIBLE);
        rv.setTextColor(R.id.wg_task_empty, p.muted);

        if (has) {
            boolean done = task.optBoolean("done", false);
            String id = task.optString("id", "");
            tintShape(rv, R.id.wg_task_row_bg, done ? p.rowDoneBg : p.rowBg, 255);
            if (done) {
                rv.setViewVisibility(R.id.wg_task_dot, View.VISIBLE);
                tintShape(rv, R.id.wg_task_dot, p.accent, 255);
                rv.setImageViewResource(R.id.wg_task_ck, R.drawable.m2028_ic_check);
                tintIcon(rv, R.id.wg_task_ck, p.onAccent);
            } else {
                rv.setViewVisibility(R.id.wg_task_dot, View.GONE);
                rv.setImageViewResource(R.id.wg_task_ck, R.drawable.m2028_ic_square);
                tintIcon(rv, R.id.wg_task_ck, p.muted);
            }
            rv.setTextViewText(R.id.wg_task_text, task.optString("text", ""));
            rv.setTextColor(R.id.wg_task_text, done ? p.muted : p.ink);
            applyStrike(rv, R.id.wg_task_text, done);

            tintShape(rv, R.id.wg_task_date_bg, p.accentSoft, 255);
            String due = str(task, "date", "");
            if (due.isEmpty()) due = "+ Add date";
            else if (due.length() >= 10) due = "Due " + due.substring(5);
            rv.setTextViewText(R.id.wg_task_date_tx, due);
            rv.setTextColor(R.id.wg_task_date_tx, p.accent);

            rv.setTextColor(R.id.wg_task_del, p.muted);

            rv.setOnClickPendingIntent(R.id.wg_task_main,
                    actionIntent(ctx, M2028TasksWidgetProvider.class, "toggle-task", id, req(widgetId, 14)));
            rv.setOnClickPendingIntent(R.id.wg_task_del,
                    actionIntent(ctx, M2028TasksWidgetProvider.class, "delete-task", id, req(widgetId, 16)));
            rv.setOnClickPendingIntent(R.id.wg_task_date_btn,
                    launchIntent(ctx, "open-tasks", null, req(widgetId, 15)));
        }
    }

    /* ---------------- Daily Habits ---------------- */

    private static void bindHabits(Context ctx, RemoteViews rv, M2028WidgetArt.Palette p,
                                   JSONObject snap, int widgetId, int widthDp, int heightDp) {
        rv.setImageViewResource(R.id.wg_icon, R.drawable.m2028_ic_habits);
        tintIcon(rv, R.id.wg_icon, p.accent);
        rv.setTextViewText(R.id.wg_title, "Daily Habits");
        rv.setTextColor(R.id.wg_title, p.ink);

        JSONArray habits = snap != null ? snap.optJSONArray("habits") : null;
        int total = snap != null ? snap.optInt("habitsTotal", habits != null ? habits.length() : 0) : 0;
        int done = snap != null ? snap.optInt("habitsDone", 0) : 0;
        if (total <= 0 && habits != null) total = habits.length();
        int len = habits != null ? habits.length() : 0;

        rv.setTextViewText(R.id.wg_meta, done + "/" + total + " done");
        rv.setTextColor(R.id.wg_meta, p.muted);

        int pct = total > 0 ? Math.round(done * 100f / total) : 0;
        rv.setImageViewBitmap(R.id.wg_habits_prog,
                M2028WidgetArt.renderProgress(pct, M2028WidgetArt.withAlpha(p.ink, p.isLight ? 26 : 34), p.accent));

        int fit = Math.max(1, Math.min(5, (heightDp - 40) / 27));
        for (int i = 0; i < HABIT_WRAP.length; i++) {
            JSONObject h = (i < fit && i < len) ? habits.optJSONObject(i) : null;
            if (h == null) {
                rv.setViewVisibility(HABIT_WRAP[i], View.GONE);
                continue;
            }
            String id = h.optString("id", "");
            boolean hDone = h.optBoolean("done", false);
            int streak = h.optInt("streak", 0);
            rv.setViewVisibility(HABIT_WRAP[i], View.VISIBLE);
            tintShape(rv, HABIT_BG[i], hDone ? p.rowDoneBg : p.rowBg, 255);
            if (hDone) {
                rv.setViewVisibility(HABIT_DOT[i], View.VISIBLE);
                tintShape(rv, HABIT_DOT[i], p.accent, 255);
                rv.setImageViewResource(HABIT_IC[i], R.drawable.m2028_ic_check);
                tintIcon(rv, HABIT_IC[i], p.onAccent);
            } else {
                rv.setViewVisibility(HABIT_DOT[i], View.GONE);
                rv.setImageViewResource(HABIT_IC[i], R.drawable.m2028_ic_square);
                tintIcon(rv, HABIT_IC[i], p.muted);
            }
            rv.setTextViewText(HABIT_TX[i], h.optString("label", "Habit"));
            rv.setTextColor(HABIT_TX[i], hDone ? p.muted : p.ink);
            applyStrike(rv, HABIT_TX[i], hDone);
            rv.setTextViewText(HABIT_ST[i], streak > 0 ? ("[" + streak + "]") : "[0]");
            rv.setTextColor(HABIT_ST[i], streak > 0 ? p.accent : p.muted);
            rv.setOnClickPendingIntent(HABIT_WRAP[i],
                    actionIntent(ctx, M2028HabitsWidgetProvider.class, "toggle-habit", id, req(widgetId, 20 + i)));
        }

        rv.setTextViewText(R.id.wg_habits_more, "Show all \u2304");
        rv.setTextColor(R.id.wg_habits_more, p.accent);
        rv.setViewVisibility(R.id.wg_habits_more, len > 0 ? View.VISIBLE : View.GONE);
        rv.setOnClickPendingIntent(R.id.wg_habits_more,
                launchIntent(ctx, "open-habits", null, req(widgetId, 30)));

        rv.setTextViewText(R.id.wg_habits_empty, "No habits scheduled today");
        rv.setTextColor(R.id.wg_habits_empty, p.muted);
        rv.setViewVisibility(R.id.wg_habits_empty, len == 0 ? View.VISIBLE : View.GONE);
    }

    /* ---------------- Daily Check ---------------- */

    private static void bindDailyCheck(Context ctx, RemoteViews rv, M2028WidgetArt.Palette p,
                                       JSONObject snap, int widgetId, int widthDp, int heightDp) {
        rv.setImageViewResource(R.id.wg_icon, R.drawable.m2028_ic_check_circle);
        tintIcon(rv, R.id.wg_icon, p.accent);
        rv.setTextViewText(R.id.wg_title, "Daily Check");
        rv.setTextColor(R.id.wg_title, p.ink);

        JSONObject dc = snap != null ? snap.optJSONObject("dailyCheck") : null;
        boolean[] on = new boolean[3];
        int done = 0;
        for (int i = 0; i < 3; i++) {
            on[i] = dc != null && dc.optBoolean(DC_KEYS[i], false);
            if (on[i]) done++;
        }
        rv.setTextViewText(R.id.wg_meta, done + "/3");
        rv.setTextColor(R.id.wg_meta, p.muted);
        rv.setImageViewBitmap(R.id.wg_dc_prog,
                M2028WidgetArt.renderProgress(Math.round(done * 100f / 3f),
                        M2028WidgetArt.withAlpha(p.ink, p.isLight ? 26 : 34), p.accent));

        for (int i = 0; i < 3; i++) {
            boolean checked = on[i];
            tintShape(rv, DC_BG[i], checked ? p.rowDoneBg : p.rowBg, 255);
            if (checked) {
                rv.setViewVisibility(DC_DOT[i], View.VISIBLE);
                tintShape(rv, DC_DOT[i], p.accent, 255);
                rv.setImageViewResource(DC_IC[i], R.drawable.m2028_ic_check);
                tintIcon(rv, DC_IC[i], p.onAccent);
            } else {
                rv.setViewVisibility(DC_DOT[i], View.GONE);
                rv.setImageViewResource(DC_IC[i], R.drawable.m2028_ic_circle);
                tintIcon(rv, DC_IC[i], p.muted);
            }
            rv.setTextViewText(DC_TX[i], DC_TITLES[i]);
            rv.setTextColor(DC_TX[i], checked ? p.muted : p.ink);
            applyStrike(rv, DC_TX[i], checked);
            rv.setTextViewText(DC_SUB[i], DC_SUBS[i]);
            rv.setTextColor(DC_SUB[i], p.muted);
            rv.setOnClickPendingIntent(DC_WRAP[i],
                    actionIntent(ctx, M2028DailyCheckWidgetProvider.class, "toggle-daily", DC_KEYS[i], req(widgetId, 40 + i)));
        }
    }

    /* ---------------- Notes ---------------- */

    private static void bindNotes(Context ctx, RemoteViews rv, M2028WidgetArt.Palette p,
                                  JSONObject snap, int widgetId, int widthDp, int heightDp) {
        rv.setImageViewResource(R.id.wg_icon, R.drawable.m2028_ic_note);
        tintIcon(rv, R.id.wg_icon, p.accent);
        rv.setTextViewText(R.id.wg_title, "Notes");
        rv.setTextColor(R.id.wg_title, p.ink);

        JSONObject notes = snap != null ? snap.optJSONObject("notes") : null;
        JSONArray items = notes != null ? notes.optJSONArray("items") : null;
        int count = notes != null ? notes.optInt("count", items != null ? items.length() : 0) : 0;
        rv.setTextViewText(R.id.wg_meta, count + (count == 1 ? " note" : " notes"));
        rv.setTextColor(R.id.wg_meta, p.muted);

        tintShape(rv, R.id.wg_note_input_border, p.inputStroke, 255);
        tintShape(rv, R.id.wg_note_input_fill, p.inputBg, 255);
        rv.setTextViewText(R.id.wg_note_input_tx, "Take a note...");
        rv.setTextColor(R.id.wg_note_input_tx, p.muted);
        PendingIntent add = launchIntent(ctx, "new-note", null, req(widgetId, 50));
        rv.setOnClickPendingIntent(R.id.wg_note_new_btn, add);
        rv.setOnClickPendingIntent(R.id.wg_note_add, add);
        rv.setTextViewText(R.id.wg_note_add, "+ Add note");
        rv.setTextColor(R.id.wg_note_add, p.accent);

        JSONObject latest = (items != null && items.length() > 0) ? items.optJSONObject(0) : null;
        String preview = str(latest, "preview", "");
        String noteId = str(latest, "id", "");
        if (preview.isEmpty()) preview = "Your latest note will appear here";
        rv.setTextViewText(R.id.wg_note_paper_tx, preview);
        rv.setTextColor(R.id.wg_note_paper_tx, p.previewInk);

        int paperW = Math.max(80, widthDp - 22);
        int paperH = Math.max(26, heightDp - 78);
        rv.setImageViewBitmap(R.id.wg_note_paper_bg, M2028WidgetArt.renderNotePaper(p, paperW, paperH));
        rv.setOnClickPendingIntent(R.id.wg_note_paper_wrap,
                noteId.isEmpty()
                        ? launchIntent(ctx, "new-note", null, req(widgetId, 52))
                        : launchIntent(ctx, "open-note", noteId, req(widgetId, 52)));
    }
}
