package com.aviatcode.m2028;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;

/**
 * Builds the scrollable rows for the M2028 Notes, Tasks and Habits widgets.
 * Rows are lightweight RemoteViews bound to the active theme palette and use
 * fill-in Intents (combined with the widget's mutable template PendingIntent)
 * so checkboxes, rows and delete buttons stay interactive inside the ListView.
 */
final class M2028WidgetFactory implements RemoteViewsService.RemoteViewsFactory {

    private static final int MAX_NOTES = 60;
    private static final int MAX_TASKS = 50;
    private static final int MAX_HABITS = 40;

    private static final String ACTION_TOGGLE_TASK = "toggle-task";
    private static final String ACTION_DELETE_TASK = "delete-task";
    private static final String ACTION_OPEN_TASKS = "open-tasks";
    private static final String ACTION_TOGGLE_HABIT = "toggle-habit";
    private static final String ACTION_OPEN_NOTE = "open-note";
    private static final String ACTION_NEW_NOTE = "new-note";

    private static final class Row {
        String id = "";
        String title = "";
        String body = "";
        String date = "";
        String label = "";
        boolean done;
        boolean pinned;
        int streak;
    }

    private final Context ctx;
    private final String kind;
    private final List<Row> rows = new ArrayList<>();
    private M2028WidgetArt.Palette palette = M2028WidgetArt.palette(null);
    private int rowLayout = R.layout.m2028_widget_task_row;

    M2028WidgetFactory(Context ctx, Intent intent) {
        this.ctx = ctx.getApplicationContext();
        this.kind = resolveKind(intent);
        if (M2028WidgetBaseProvider.KIND_HABITS.equals(kind)) {
            rowLayout = R.layout.m2028_widget_habit_row;
        } else if (M2028WidgetBaseProvider.KIND_NOTES.equals(kind)) {
            rowLayout = R.layout.m2028_widget_note_row;
        }
    }

    private static String resolveKind(Intent intent) {
        if (intent == null) return "";
        String k = intent.getStringExtra(M2028WidgetService.EXTRA_KIND);
        if (k == null || k.isEmpty()) {
            Uri data = intent.getData();
            if (data != null) {
                List<String> seg = data.getPathSegments();
                if (seg != null && seg.size() >= 2) k = seg.get(1);
            }
        }
        if (M2028WidgetBaseProvider.KIND_TASKS.equals(k)
                || M2028WidgetBaseProvider.KIND_HABITS.equals(k)
                || M2028WidgetBaseProvider.KIND_NOTES.equals(k)) return k;
        return "";
    }

    @Override
    public void onCreate() {
        // No one-time setup required.
    }

    @Override
    public void onDataSetChanged() {
        List<Row> fresh = new ArrayList<>();
        M2028WidgetArt.Palette p = M2028WidgetArt.palette(null);
        try {
            JSONObject snap = M2028WidgetStore.getSnapshot(ctx);
            if (snap != null) {
                p = M2028WidgetArt.palette(snap);
                if (M2028WidgetBaseProvider.KIND_TASKS.equals(kind)) collectTasks(snap, fresh);
                else if (M2028WidgetBaseProvider.KIND_HABITS.equals(kind)) collectHabits(snap, fresh);
                else if (M2028WidgetBaseProvider.KIND_NOTES.equals(kind)) collectNotes(snap, fresh);
            }
        } catch (Throwable ignored) {
            fresh.clear();
        }
        synchronized (this) {
            rows.clear();
            rows.addAll(fresh);
            palette = p;
        }
    }

    @Override
    public void onDestroy() {
        synchronized (this) {
            rows.clear();
        }
    }

    @Override
    public int getCount() {
        synchronized (this) {
            return rows.size();
        }
    }

    @Override
    public RemoteViews getViewAt(int position) {
        Row r;
        M2028WidgetArt.Palette p;
        synchronized (this) {
            if (position < 0 || position >= rows.size()) return null;
            r = rows.get(position);
            p = palette;
        }
        if (r == null || p == null) return null;
        try {
            String pkg = ctx.getPackageName();
            if (M2028WidgetBaseProvider.KIND_NOTES.equals(kind)) return noteView(pkg, r, p);
            if (M2028WidgetBaseProvider.KIND_TASKS.equals(kind)) return taskView(pkg, r, p);
            if (M2028WidgetBaseProvider.KIND_HABITS.equals(kind)) return habitView(pkg, r, p);
        } catch (Throwable ignored) {
        }
        return null;
    }

    @Override
    public RemoteViews getLoadingView() {
        return null;
    }

    @Override
    public int getViewTypeCount() {
        return 1;
    }

    @Override
    public long getItemId(int position) {
        return position;
    }

    @Override
    public boolean hasStableIds() {
        return true;
    }

    /* ---------------- Row collection ---------------- */

    private static String clean(String s) {
        if (s == null) return "";
        return s.replaceAll("\\s+", " ").trim();
    }

    private static void collectNotes(JSONObject snap, List<Row> out) {
        JSONObject notes = snap != null ? snap.optJSONObject("notes") : null;
        JSONArray items = notes != null ? notes.optJSONArray("items") : null;
        if (items == null) return;
        for (int i = 0; i < items.length() && out.size() < MAX_NOTES; i++) {
            JSONObject n = items.optJSONObject(i);
            if (n == null) continue;
            String title = clean(n.optString("title", ""));
            String body = clean(n.optString("body", ""));
            String preview = clean(n.optString("preview", ""));
            if (title.isEmpty() && body.isEmpty()) {
                int sep = preview.indexOf(" — ");
                if (sep > 0) {
                    title = clean(preview.substring(0, sep));
                    body = clean(preview.substring(sep + 3));
                } else {
                    body = preview;
                }
            } else if (body.isEmpty() && !preview.isEmpty()) {
                body = preview;
            }
            if (title.isEmpty() && body.isEmpty()) continue;
            Row r = new Row();
            r.id = n.optString("id", "");
            r.title = title;
            r.body = body;
            r.pinned = n.optBoolean("pinned", false);
            out.add(r);
        }
    }

    private static void collectTasks(JSONObject snap, List<Row> out) {
        JSONArray tasks = snap != null ? snap.optJSONArray("tasks") : null;
        if (tasks == null) return;
        for (int i = 0; i < tasks.length() && out.size() < MAX_TASKS; i++) {
            JSONObject t = tasks.optJSONObject(i);
            if (t == null) continue;
            String text = clean(t.optString("text", ""));
            if (text.isEmpty()) continue;
            Row r = new Row();
            r.id = t.optString("id", "");
            r.title = text;
            r.date = clean(t.optString("date", ""));
            r.done = t.optBoolean("done", false);
            out.add(r);
        }
    }

    private static void collectHabits(JSONObject snap, List<Row> out) {
        JSONArray habits = snap != null ? snap.optJSONArray("habits") : null;
        if (habits == null) return;
        for (int i = 0; i < habits.length() && out.size() < MAX_HABITS; i++) {
            JSONObject h = habits.optJSONObject(i);
            if (h == null) continue;
            Row r = new Row();
            r.id = h.optString("id", "");
            String label = clean(h.optString("label", ""));
            r.label = label.isEmpty() ? "Habit" : label;
            r.done = h.optBoolean("done", false);
            r.streak = Math.max(0, h.optInt("streak", 0));
            out.add(r);
        }
    }

    /* ---------------- Row binding ---------------- */

    private static Intent fillIn(String action, String arg) {
        Intent i = new Intent();
        i.putExtra(M2028WidgetBaseProvider.EXTRA_WIDGET_ACTION, action);
        if (arg != null && !arg.isEmpty()) i.putExtra(M2028WidgetBaseProvider.EXTRA_WIDGET_ARG, arg);
        return i;
    }

    private RemoteViews noteView(String pkg, Row r, M2028WidgetArt.Palette p) {
        RemoteViews rv = new RemoteViews(pkg, rowLayout);
        M2028WidgetRenderer.tintShape(rv, R.id.wg_row_border, p.previewStroke, 255);
        M2028WidgetRenderer.tintShape(rv, R.id.wg_row_bg, p.previewBg, 255);

        boolean hasTitle = r.title != null && !r.title.isEmpty();
        rv.setViewVisibility(R.id.wg_row_title, hasTitle ? View.VISIBLE : View.GONE);
        if (hasTitle) {
            rv.setTextViewText(R.id.wg_row_title, r.title);
            rv.setTextColor(R.id.wg_row_title, p.previewInk);
        }
        String body = r.body != null ? r.body : "";
        rv.setTextViewText(R.id.wg_row_body, body);
        rv.setTextColor(R.id.wg_row_body, p.previewInk);
        rv.setViewVisibility(R.id.wg_row_body, body.isEmpty() ? View.GONE : View.VISIBLE);
        rv.setViewVisibility(R.id.wg_row_pin, r.pinned ? View.VISIBLE : View.GONE);
        if (r.pinned) M2028WidgetRenderer.tintIcon(rv, R.id.wg_row_pin, p.accent);

        String action = (r.id != null && !r.id.isEmpty()) ? ACTION_OPEN_NOTE : ACTION_NEW_NOTE;
        rv.setOnClickFillInIntent(R.id.wg_row_root, fillIn(action, action.equals(ACTION_OPEN_NOTE) ? r.id : null));
        return rv;
    }

    private RemoteViews taskView(String pkg, Row r, M2028WidgetArt.Palette p) {
        RemoteViews rv = new RemoteViews(pkg, rowLayout);
        M2028WidgetRenderer.tintShape(rv, R.id.wg_row_bg, r.done ? p.rowDoneBg : p.rowBg, 255);
        if (r.done) {
            rv.setViewVisibility(R.id.wg_task_dot, View.VISIBLE);
            M2028WidgetRenderer.tintShape(rv, R.id.wg_task_dot, p.accent, 255);
            rv.setImageViewResource(R.id.wg_task_ck, R.drawable.m2028_ic_check);
            M2028WidgetRenderer.tintIcon(rv, R.id.wg_task_ck, p.onAccent);
        } else {
            rv.setViewVisibility(R.id.wg_task_dot, View.GONE);
            rv.setImageViewResource(R.id.wg_task_ck, R.drawable.m2028_ic_square);
            M2028WidgetRenderer.tintIcon(rv, R.id.wg_task_ck, p.muted);
        }
        rv.setTextViewText(R.id.wg_task_text, r.title);
        rv.setTextColor(R.id.wg_task_text, r.done ? p.muted : p.ink);
        M2028WidgetRenderer.applyStrike(rv, R.id.wg_task_text, r.done);

        M2028WidgetRenderer.tintShape(rv, R.id.wg_task_date_bg, p.accentSoft, 255);
        String due = r.date == null ? "" : r.date.trim();
        if (due.isEmpty()) due = "+ Add date";
        else if (due.length() >= 10) due = "Due " + due.substring(5);
        else due = "Due " + due;
        rv.setTextViewText(R.id.wg_task_date_tx, due);
        rv.setTextColor(R.id.wg_task_date_tx, p.accent);
        rv.setTextColor(R.id.wg_task_del, p.muted);

        rv.setOnClickFillInIntent(R.id.wg_row_root, fillIn(ACTION_TOGGLE_TASK, r.id));
        rv.setOnClickFillInIntent(R.id.wg_task_check, fillIn(ACTION_TOGGLE_TASK, r.id));
        rv.setOnClickFillInIntent(R.id.wg_task_body, fillIn(ACTION_TOGGLE_TASK, r.id));
        rv.setOnClickFillInIntent(R.id.wg_task_date_btn, fillIn(ACTION_OPEN_TASKS, null));
        rv.setOnClickFillInIntent(R.id.wg_task_del, fillIn(ACTION_DELETE_TASK, r.id));
        return rv;
    }

    private RemoteViews habitView(String pkg, Row r, M2028WidgetArt.Palette p) {
        RemoteViews rv = new RemoteViews(pkg, rowLayout);
        M2028WidgetRenderer.tintShape(rv, R.id.wg_row_bg, r.done ? p.rowDoneBg : p.rowBg, 255);
        if (r.done) {
            rv.setViewVisibility(R.id.wg_row_dot, View.VISIBLE);
            M2028WidgetRenderer.tintShape(rv, R.id.wg_row_dot, p.accent, 255);
            rv.setImageViewResource(R.id.wg_row_ck, R.drawable.m2028_ic_check);
            M2028WidgetRenderer.tintIcon(rv, R.id.wg_row_ck, p.onAccent);
        } else {
            rv.setViewVisibility(R.id.wg_row_dot, View.GONE);
            rv.setImageViewResource(R.id.wg_row_ck, R.drawable.m2028_ic_square);
            M2028WidgetRenderer.tintIcon(rv, R.id.wg_row_ck, p.muted);
        }
        rv.setTextViewText(R.id.wg_row_label, r.label);
        rv.setTextColor(R.id.wg_row_label, r.done ? p.muted : p.ink);
        M2028WidgetRenderer.applyStrike(rv, R.id.wg_row_label, r.done);
        rv.setTextViewText(R.id.wg_row_streak, "[" + r.streak + "]");
        rv.setTextColor(R.id.wg_row_streak, r.streak > 0 ? p.accent : p.muted);
        rv.setOnClickFillInIntent(R.id.wg_row_root, fillIn(ACTION_TOGGLE_HABIT, r.id));
        return rv;
    }
}
