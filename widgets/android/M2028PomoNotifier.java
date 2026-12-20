package com.aviatcode.m2028;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import org.json.JSONObject;
import java.util.Locale;

/**
 * Native live Pomodoro countdown notification (chronometer in status bar & shade)
 * plus completion alarm/alert when the timer expires — works even if the timer
 * was started from the home-screen widget while the main app was closed.
 */
final class M2028PomoNotifier {

    private M2028PomoNotifier() {}

    static final String ACTION_POMO_DONE = "com.aviatcode.m2028.POMO_DONE";

    private static final String CH_LIVE = "m2028_pomo_live";
    private static final String CH_DONE = "m2028_pomo_done";
    private static final int ID_LIVE = 202801;
    private static final int ID_DONE = 202802;
    private static final int REQ_OPEN = 9001;
    private static final int REQ_TOGGLE = 9002;
    private static final int REQ_SUBJECT = 9003;
    private static final int REQ_END = 9004;
    private static final int REQ_ALARM = 9005;
    private static final int PI_FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    private static void ensureChannels(Context ctx, NotificationManager nm) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || nm == null) return;
        try {
            NotificationChannel live = new NotificationChannel(
                    CH_LIVE, "Pomodoro live timer", NotificationManager.IMPORTANCE_LOW);
            live.setDescription("Live countdown and controls while a focus session runs.");
            live.setShowBadge(false);
            live.enableVibration(false);
            live.setSound(null, null);
            nm.createNotificationChannel(live);

            NotificationChannel done = new NotificationChannel(
                    CH_DONE, "Pomodoro alerts", NotificationManager.IMPORTANCE_HIGH);
            done.setDescription("Alerts when a focus session or break completes.");
            done.enableVibration(true);
            done.enableLights(true);
            nm.createNotificationChannel(done);
        } catch (Throwable ignored) {}
    }

    private static PendingIntent openPomoIntent(Context ctx, int reqCode) {
        Intent i = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (i == null) {
            i = new Intent(Intent.ACTION_MAIN);
            i.addCategory(Intent.CATEGORY_LAUNCHER);
            i.setPackage(ctx.getPackageName());
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        i.putExtra(M2028WidgetProvider.EXTRA_LAUNCH_ACTION, "open-pomo");
        return PendingIntent.getActivity(ctx, reqCode, i, PI_FLAGS);
    }

    private static PendingIntent actionBroadcast(Context ctx, String action, int reqCode) {
        Intent i = new Intent(ctx, M2028PomodoroWidgetProvider.class);
        i.setAction(M2028WidgetBaseProvider.ACTION_WIDGET);
        i.putExtra(M2028WidgetBaseProvider.EXTRA_WIDGET_ACTION, action);
        return PendingIntent.getBroadcast(ctx, reqCode, i, PI_FLAGS);
    }

    private static PendingIntent subjectPickerIntent(Context ctx) {
        Intent i = new Intent(ctx, M2028SubjectPickerActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);
        return PendingIntent.getActivity(ctx, REQ_SUBJECT, i, PI_FLAGS);
    }

    private static PendingIntent alarmIntent(Context ctx) {
        Intent i = new Intent(ctx, M2028PomodoroWidgetProvider.class);
        i.setAction(ACTION_POMO_DONE);
        return PendingIntent.getBroadcast(ctx, REQ_ALARM, i, PI_FLAGS);
    }

    private static void scheduleDoneAlarm(Context ctx, long endTs) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            PendingIntent pi = alarmIntent(ctx);
            boolean canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
            if (canExact) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endTs, pi);
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endTs, pi);
            }
        } catch (Throwable ignored) {}
    }

    private static void cancelDoneAlarm(Context ctx) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am != null) am.cancel(alarmIntent(ctx));
        } catch (Throwable ignored) {}
    }

    private static Notification.Builder builder(Context ctx, String channelId) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return new Notification.Builder(ctx, channelId);
        }
        return new Notification.Builder(ctx);
    }

    private static Bitmap largeIcon(Context ctx) {
        try {
            return BitmapFactory.decodeResource(ctx.getResources(), R.drawable.ic_notification_large);
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static String fmtSec(int sec) {
        int s = Math.max(0, sec);
        return String.format(Locale.US, "%02d:%02d", s / 60, s % 60);
    }

    /** Keep the live countdown notification and completion alarm synced with the Pomodoro snapshot. */
    static void sync(Context ctx, JSONObject snap) {
        if (ctx == null) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        ensureChannels(ctx, nm);

        JSONObject pomo = snap != null ? snap.optJSONObject("pomo") : null;
        if (pomo == null) {
            cancelDoneAlarm(ctx);
            try { nm.cancel(ID_LIVE); } catch (Throwable ignored) {}
            return;
        }

        boolean run = pomo.optBoolean("run", false);
        long endTs = pomo.optLong("endTs", 0L);
        long now = System.currentTimeMillis();
        boolean active = run && endTs > now + 500L;

        int phase = pomo.optInt("phaseLengthSec", 1500);
        if (phase <= 0) phase = 1500;
        int rem = pomo.optInt("remainingSec", phase);
        if (active) rem = (int) Math.max(1L, Math.round((endTs - now) / 1000.0));
        rem = Math.max(0, Math.min(phase, rem));

        String mode = pomo.optString("mode", "focus");
        String subject = pomo.optString("subject", "").trim();
        if ("null".equals(subject)) subject = "";
        int cur = Math.max(0, pomo.optInt("cur", 0));
        int total = Math.max(1, pomo.optInt("total", 4));

        String phaseLabel;
        if (mode.startsWith("long")) phaseLabel = "Long break";
        else if (mode.startsWith("break") || mode.startsWith("short")) phaseLabel = "Short break";
        else phaseLabel = "Focus";

        String title = !subject.isEmpty() ? (phaseLabel + " \u00b7 " + subject) : (phaseLabel + " session");
        boolean paused = !active && rem > 0 && rem < phase;

        if (!active && !paused) {
            cancelDoneAlarm(ctx);
            try { nm.cancel(ID_LIVE); } catch (Throwable ignored) {}
            return;
        }

        if (active) {
            scheduleDoneAlarm(ctx, endTs);
            try { nm.cancel(ID_DONE); } catch (Throwable ignored) {}
        } else {
            cancelDoneAlarm(ctx);
        }

        String text = active
                ? ("Session " + Math.min(total, cur + (mode.startsWith("focus") ? 1 : 0)) + "/" + total + " \u00b7 Running")
                : ("Paused \u00b7 " + fmtSec(rem) + " left");

        try {
            Notification.Builder b = builder(ctx, CH_LIVE)
                    .setSmallIcon(R.drawable.ic_stat_m2028)
                    .setContentTitle(title)
                    .setContentText(text)
                    .setContentIntent(openPomoIntent(ctx, REQ_OPEN))
                    .setOnlyAlertOnce(true)
                    .setOngoing(active)
                    .setAutoCancel(false)
                    .setVisibility(Notification.VISIBILITY_PUBLIC)
                    .setCategory(Notification.CATEGORY_ALARM);

            Bitmap large = largeIcon(ctx);
            if (large != null) b.setLargeIcon(large);

            if (active) {
                b.setWhen(endTs);
                b.setShowWhen(true);
                b.setUsesChronometer(true);
                b.setChronometerCountDown(true);
            } else {
                b.setShowWhen(false);
                b.setUsesChronometer(false);
            }

            b.addAction(new Notification.Action.Builder(
                    active ? R.drawable.m2028_ic_pause : R.drawable.m2028_ic_play,
                    active ? "Pause" : "Resume",
                    actionBroadcast(ctx, "pomo-toggle", REQ_TOGGLE)).build());
            b.addAction(new Notification.Action.Builder(
                    R.drawable.m2028_ic_habits,
                    "Subject",
                    subjectPickerIntent(ctx)).build());
            b.addAction(new Notification.Action.Builder(
                    R.drawable.m2028_ic_refresh,
                    "End",
                    actionBroadcast(ctx, "pomo-end", REQ_END)).build());

            nm.notify(ID_LIVE, b.build());
        } catch (SecurityException ignored) {
        } catch (Throwable ignored) {}
    }

    /** Fired by AlarmManager when the current Pomodoro phase finishes. */
    static void onPhaseDone(Context ctx) {
        if (ctx == null) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) ensureChannels(ctx, nm);

        JSONObject snap = M2028WidgetStore.getSnapshot(ctx);
        JSONObject pomo = snap != null ? snap.optJSONObject("pomo") : null;
        if (pomo == null || !pomo.optBoolean("run", false)) return;
        long endTs = pomo.optLong("endTs", 0L);
        if (endTs > System.currentTimeMillis() + 5000L) {
            scheduleDoneAlarm(ctx, endTs);
            return;
        }

        String mode = pomo.optString("mode", "focus");
        int cur = Math.max(0, pomo.optInt("cur", 0));
        int total = Math.max(1, pomo.optInt("total", 4));
        String title;
        String body;
        String nextMode;
        int nextPhase;

        if (mode.startsWith("focus")) {
            cur = cur + 1;
            boolean isLong = cur % total == 0;
            nextMode = isLong ? "long" : "break";
            nextPhase = isLong ? 900 : 300;
            if (isLong) {
                title = "All " + total + " Sessions Complete!";
                body = "Great work — take a 15-min long break.";
            } else {
                title = "Break time";
                body = "Focus session done — take a 5-min break.";
            }
        } else {
            nextMode = "focus";
            nextPhase = 1500;
            if (cur >= total) cur = 0;
            title = "Break over";
            body = "Ready for your next focus session.";
        }

        try {
            pomo.put("run", false);
            pomo.put("mode", nextMode);
            pomo.put("cur", cur);
            pomo.put("phaseLengthSec", nextPhase);
            pomo.put("remainingSec", nextPhase);
            pomo.put("endTs", JSONObject.NULL);
            snap.put("pomo", pomo);
            M2028WidgetStore.saveSnapshot(ctx, snap);
            M2028WidgetProvider.refreshAll(ctx, snap);
        } catch (Throwable ignored) {}

        if (nm == null) return;
        try { nm.cancel(ID_LIVE); } catch (Throwable ignored) {}
        try {
            Notification.Builder b = builder(ctx, CH_DONE)
                    .setSmallIcon(R.drawable.ic_stat_m2028)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setContentIntent(openPomoIntent(ctx, REQ_OPEN + 10))
                    .setAutoCancel(true)
                    .setDefaults(Notification.DEFAULT_ALL)
                    .setVisibility(Notification.VISIBILITY_PUBLIC)
                    .setCategory(Notification.CATEGORY_ALARM);
            Bitmap large = largeIcon(ctx);
            if (large != null) b.setLargeIcon(large);
            nm.notify(ID_DONE, b.build());
        } catch (SecurityException ignored) {
        } catch (Throwable ignored) {}
    }
}
