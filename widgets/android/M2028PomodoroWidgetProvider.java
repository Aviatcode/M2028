package com.aviatcode.m2028;

import android.content.Context;
import org.json.JSONObject;

/** M2028 Pomodoro Clock home-screen widget (2x2, theme-aware). */
public class M2028PomodoroWidgetProvider extends M2028WidgetBaseProvider {
    @Override
    protected String widgetKind() { return KIND_POMODORO; }

    @Override
    protected int layoutRes() { return R.layout.m2028_widget_pomodoro; }

    public static void refreshAll(Context ctx, JSONObject snap) {
        refreshAllFor(ctx, snap, KIND_POMODORO, R.layout.m2028_widget_pomodoro, M2028PomodoroWidgetProvider.class);
    }
}
