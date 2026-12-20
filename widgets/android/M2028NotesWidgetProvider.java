package com.aviatcode.m2028;

import android.content.Context;
import org.json.JSONObject;

/** M2028 Notes home-screen widget (4x2 default, resizable to 2x2, theme-aware). */
public class M2028NotesWidgetProvider extends M2028WidgetBaseProvider {
    @Override
    protected String widgetKind() { return KIND_NOTES; }

    @Override
    protected int layoutRes() { return R.layout.m2028_widget_notes; }

    public static void refreshAll(Context ctx, JSONObject snap) {
        refreshAllFor(ctx, snap, KIND_NOTES, R.layout.m2028_widget_notes, M2028NotesWidgetProvider.class);
    }
}
