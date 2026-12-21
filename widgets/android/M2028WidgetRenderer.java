package com.aviatcode.m2028;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Paint;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Binds the 5 M2028 home-screen widgets (Pomodoro, Tasks, Habits, Daily Check, Notes)
 * to their native RemoteViews layouts using the active M2028 theme palette.
 * Notes, Tasks and Habits use a RemoteViewsService-backed ListView so long lists
 * scroll in place while the header / footer stay pinned.
 */
final class M2028WidgetRenderer {

    private M2028WidgetRenderer() {}

    static final int REQ_FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    static final int TEMPLATE_FLAGS = PendingIntent.FLAG_UPDATE_CURRENT
            | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);

    private static final int[] DC_WRAP = { R.id.wg_dc1, R.id.wg_dc2, R.id.wg_dc3 };
    private static final int[] DC_BG = { R.id.wg_dc1_bg, R.id.wg_dc2_bg, R.id.wg_dc3_bg };
    private static final int[] DC_DOT = { R.id.wg_dc1_dot, R.id.wg_dc2_dot, R.id.wg_dc3_dot };
    private static final int[] DC_IC = { R.id.wg_dc1_ic, R.id.wg_dc2_ic, R.id.wg_dc3_ic };
    private static final int[] DC_TX = { R.id.wg_dc1_tx, R.id.wg_dc2_tx, R.id.wg_dc3_tx };
    private static final int[] DC_SUB = { R.id.wg_dc1_sub, R.id.wg_dc2_sub, R.id.wg_dc3_sub };
    private static final String[] DC_KEYS = { "ex", "workout", "food" };
    private static final String[] DC_TITLES = { "Exercise done", "Workout done", "Food clean" };
    private static final String[] DC_SUBS = { "Walk/cardio", "Gym or strength", "Home-cooked" };
    private static final String[] DEFAULT_SUBJECTS = { "AI/Python", "Polity", "History", "Economics", "Geography", "Other" };

    /* ---------------- RemoteViews helpers ---------------- */

    static void tintShape(RemoteViews rv, int imgId, int rgb, int alpha) {
        rv.setInt(imgId, "setColorFilter", rgb | 0xFF000000);
        rv.setInt(imgId, "setImageAlpha", Math.max(0, Math.min(255, alpha)));
    }

    static void tintIcon(RemoteViews rv, int imgId, int color) {
        rv.setInt(imgId, "setColorFilter", color | 0xFF000000);
        rv.setInt(imgId, "setImageAlpha", 255);
    }

    static void applyStrike(RemoteViews rv, int txId, boolean strike) {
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

    /** Mutable template PendingIntent for ListView rows; row fill-in extras override its action/arg. */
    private static PendingIntent templateIntent(Context ctx, Class<?> receiver, int reqCode) {
        Intent i = new Intent(ctx, receiver);
        i.setAction(M2028WidgetBaseProvider.ACTION_WIDGET);
        return PendingIntent.getBroadcast(ctx, reqCode, i, TEMPLATE_FLAGS);
    }

    private static PendingIntent launchIntent(Context ctx, String launchAction, String launchId, int reqCode) {
        Intent i = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (i == null) {
            i = new Intent(ctx, MainActivity.class);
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

    private static void bindList(Context ctx, RemoteViews rv, M2028WidgetArt.Palette p,
                                 Class<?> receiver, int widgetId, String kind) {
        Intent svc = new Intent(ctx, M2028WidgetService.class);
        svc.setData(Uri.parse("m2028://widget/" + widgetId + "/" + kind + "/list"));
        svc.putExtra(M2028WidgetService.EXTRA_WIDGET_ID, widgetId);
        svc.putExtra(M2028WidgetService.EXTRA_KIND, kind);
        rv.setRemoteAdapter(R.id.wg_list, svc);
        rv.setEmptyView(R.id.wg_list, R.id.wg_empty);
        rv.setTextColor(R.id.wg_empty, p.muted);
        rv.setPendingIntentTemplate(R.id.wg_list, templateIntent(ctx, receiver, req(widgetId, 55)));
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
        widthDp = Math.max(56, Math.min(840, widthDp));
        heightDp = Math.max(50, Math.min(760, heightDp));

        rv.setImageViewBitmap(R.id.wg_bg, M2028WidgetArt.renderBackground(kind, p, widthDp, heightDp));

        boolean listWidget = false;
        if (M2028WidgetBaseProvider.KIND_POMODORO.equals(kind)) {
            bindPomodoro(ctx, rv, p, snap, widgetId, widthDp, heightDp);
        } else if (M2028WidgetBaseProvider.KIND_TASKS.equals(kind)) {
            bindTasks(ctx, rv, p, snap, widgetId, widthDp, heightDp);
            listWidget = true;
        } else if (M2028WidgetBaseProvider.KIND_HABITS.equals(kind)) {
            bindHabits(ctx, rv, p, snap, widgetId, widthDp, heightDp);
            listWidget = true;
        } else if (M2028WidgetBaseProvider.KIND_DAILYCHECK.equals(kind)) {
            bindDailyCheck(ctx, rv, p, snap, widgetId, widthDp, heightDp);
        } else {
            bindNotes(ctx, rv, p, snap, widgetId, widthDp, heightDp);
            listWidget = true;
        }
        mgr.updateAppWidget(widgetId, rv);
        if (listWidget) {
            try {
                mgr.notifyAppWidgetViewDataChanged(widgetId, R.id.wg_list);
            } catch (Exception ignored) {}
        }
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
        boolean hasSubject = !subject.isEmpty();
        rv.setTextViewText(R.id.wg_pomo_subj_tx,
                hasSubject ? ("Subject \u00b7 " + subject + " \u2304") : "Pick subject \u2304");
        rv.setTextColor(R.id.wg_pomo_subj_tx, hasSubject ? p.accent : p.muted);
        tintShape(rv, R.id.wg_pomo_subj_bg, hasSubject ? p.accentSoft : p.rowBg, 255);
        Intent picker = new Intent(ctx, M2028SubjectPickerActivity.class);
        picker.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);
        rv.setOnClickPendingIntent(R.id.wg_pomo_subj,
                PendingIntent.getActivity(ctx, req(widgetId, 4), picker, REQ_FLAGS));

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
        rv.setViewVisibility(R.id.wg_pomo_end, heightDp < 115 ? View.GONE : View.VISIBLE);
        rv.setOnClickPendingIntent(R.id.wg_pomo_end,
                actionIntent(ctx, M2028PomodoroWidgetProvider.class, "pomo-end", null, req(widgetId, 3)));

        PendingIntent open = launchIntent(ctx, "open-pomo", null, req(widgetId, 1));
        rv.setOnClickPendingIntent(R.id.wg_clock_wrap, open);
        rv.setOnClickPendingIntent(R.id.wg_pomo_pill, open);
    }

    /** Next Pomodoro subject after the current one (wraps; unknown/none -> first). */
    private static String nextSubject(JSONObject snap, String current) {
        JSONArray arr = snap != null ? snap.optJSONArray("subjects") : null;
        String[] names = new String[arr != null ? arr.length() : 0];
        int n = 0;
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                String s = arr.optString(i, "").trim();
                if (!s.isEmpty()) names[n++] = s;
            }
        }
        if (n == 0) return DEFAULT_SUBJECTS[0];
        int idx = -1;
        for (int i = 0; i < n; i++) {
            if (names[i].equalsIgnoreCase(current)) { idx = i; break; }
        }
        return names[(idx + 1) % n];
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

        bindList(ctx, rv, p, M2028TasksWidgetProvider.class, widgetId, M2028WidgetBaseProvider.KIND_TASKS);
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

        bindList(ctx, rv, p, M2028HabitsWidgetProvider.class, widgetId, M2028WidgetBaseProvider.KIND_HABITS);

        rv.setTextViewText(R.id.wg_habits_more, "Show all \u2304");
        rv.setTextColor(R.id.wg_habits_more, p.accent);
        rv.setViewVisibility(R.id.wg_habits_more, len > 0 ? View.VISIBLE : View.GONE);
        rv.setOnClickPendingIntent(R.id.wg_habits_more,
                launchIntent(ctx, "open-habits", null, req(widgetId, 30)));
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
        if (count <= 0 && items != null && items.length() > 0) count = items.length();
        rv.setTextViewText(R.id.wg_meta, count + (count == 1 ? " note" : " notes"));
        rv.setTextColor(R.id.wg_meta, p.muted);

        tintShape(rv, R.id.wg_note_input_border, p.inputStroke, 255);
        tintShape(rv, R.id.wg_note_input_fill, p.inputBg, 255);
        rv.setTextViewText(R.id.wg_note_input_tx, "Take a note...");
        rv.setTextColor(R.id.wg_note_input_tx, p.muted);
        tintIcon(rv, R.id.wg_note_link_btn, p.muted);
        tintIcon(rv, R.id.wg_note_cam_btn, p.muted);
        tintIcon(rv, R.id.wg_note_mic_btn, p.muted);

        // Quick note / link dialogs open over the home screen WITHOUT launching MainActivity.
        Intent quickNote = new Intent(ctx, M2028QuickNoteActivity.class);
        quickNote.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);
        PendingIntent quickNotePi = PendingIntent.getActivity(ctx, req(widgetId, 50), quickNote, REQ_FLAGS);
        Intent quickLink = new Intent(ctx, M2028QuickNoteActivity.class);
        quickLink.putExtra(M2028QuickNoteActivity.EXTRA_FOCUS_LINK, true);
        quickLink.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);
        PendingIntent quickLinkPi = PendingIntent.getActivity(ctx, req(widgetId, 51), quickLink, REQ_FLAGS);

        rv.setOnClickPendingIntent(R.id.wg_note_input_btn, quickNotePi);
        rv.setOnClickPendingIntent(R.id.wg_note_add, quickNotePi);
        rv.setOnClickPendingIntent(R.id.wg_note_link_btn, quickLinkPi);
        rv.setOnClickPendingIntent(R.id.wg_note_cam_btn, launchIntent(ctx, "note-camera", null, req(widgetId, 52)));
        rv.setOnClickPendingIntent(R.id.wg_note_mic_btn, launchIntent(ctx, "voice-note", null, req(widgetId, 53)));
        rv.setTextViewText(R.id.wg_note_add, "+ Add note or link");
        rv.setTextColor(R.id.wg_note_add, p.accent);

        bindList(ctx, rv, p, M2028NotesWidgetProvider.class, widgetId, M2028WidgetBaseProvider.KIND_NOTES);
    }
}
