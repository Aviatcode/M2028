package com.aviatcode.m2028;

import android.content.Context;
import org.json.JSONObject;

/** M2028 Daily Check home-screen widget (2x2, theme-aware). */
public class M2028DailyCheckWidgetProvider extends M2028WidgetBaseProvider {
    @Override
    protected String widgetKind() { return KIND_DAILYCHECK; }

    @Override
    protected int layoutRes() { return R.layout.m2028_widget_dailycheck; }

    public static void refreshAll(Context ctx, JSONObject snap) {
        refreshAllFor(ctx, snap, KIND_DAILYCHECK, R.layout.m2028_widget_dailycheck, M2028DailyCheckWidgetProvider.class);
    }
}
