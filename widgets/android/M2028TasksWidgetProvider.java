package com.aviatcode.m2028;

import android.content.Context;
import org.json.JSONObject;

/** M2028 Daily Tasks home-screen widget (2x2, theme-aware). */
public class M2028TasksWidgetProvider extends M2028WidgetBaseProvider {
    @Override
    protected String widgetKind() { return KIND_TASKS; }

    @Override
    protected int layoutRes() { return R.layout.m2028_widget_tasks; }

    public static void refreshAll(Context ctx, JSONObject snap) {
        refreshAllFor(ctx, snap, KIND_TASKS, R.layout.m2028_widget_tasks, M2028TasksWidgetProvider.class);
    }
}
