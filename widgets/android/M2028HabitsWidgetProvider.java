package com.aviatcode.m2028;

import android.content.Context;
import org.json.JSONObject;

/** M2028 Daily Habits home-screen widget (2x2, theme-aware). */
public class M2028HabitsWidgetProvider extends M2028WidgetBaseProvider {
    @Override
    protected String widgetKind() { return KIND_HABITS; }

    @Override
    protected int layoutRes() { return R.layout.m2028_widget_habits; }

    public static void refreshAll(Context ctx, JSONObject snap) {
        refreshAllFor(ctx, snap, KIND_HABITS, R.layout.m2028_widget_habits, M2028HabitsWidgetProvider.class);
    }
}
