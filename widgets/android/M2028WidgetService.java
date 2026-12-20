package com.aviatcode.m2028;

import android.content.Intent;
import android.widget.RemoteViewsService;

/**
 * RemoteViewsService backing the scrollable lists inside the M2028 Notes, Tasks
 * and Habits home-screen widgets. The widget renderer passes the widget kind via
 * the service Intent (extra + data URI) and binds row clicks through a template.
 */
public class M2028WidgetService extends RemoteViewsService {

    static final String EXTRA_KIND = "m2028_widget_kind";
    static final String EXTRA_WIDGET_ID = "m2028_widget_id";

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new M2028WidgetFactory(getApplicationContext(), intent);
    }
}
