package com.aviatcode.m2028;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;

/**
 * Compact native dialog Activity opened when tapping the Pomodoro widget's
 * subject pill (or the "Subject" button in the live Pomodoro notification).
 * Lets the user pick any subject directly over the home screen without opening
 * the WebView app, then refreshes the widget and live countdown notification.
 */
public class M2028SubjectPickerActivity extends Activity {

    private static final String[] FALLBACK = {
            "AI/Python", "Polity", "History", "Economics", "Geography", "Other"
    };

    private int dp(float v) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private GradientDrawable roundBg(int fill, int stroke, float radiusDp) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(fill);
        d.setCornerRadius(dp(radiusDp));
        if (stroke != 0) d.setStroke(dp(1.2f), stroke);
        return d;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        Window w = getWindow();
        if (w != null) w.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));

        JSONObject snap = M2028WidgetStore.getSnapshot(this);
        M2028WidgetArt.Palette p = M2028WidgetArt.palette(snap);
        JSONObject pomo = snap != null ? snap.optJSONObject("pomo") : null;
        String current = pomo != null ? pomo.optString("subject", "").trim() : "";
        if ("null".equals(current)) current = "";

        List<String> subjects = new ArrayList<>();
        JSONArray arr = snap != null ? snap.optJSONArray("subjects") : null;
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                String s = arr.optString(i, "").trim();
                if (!s.isEmpty() && !subjects.contains(s)) subjects.add(s);
            }
        }
        if (subjects.isEmpty()) {
            for (String s : FALLBACK) subjects.add(s);
        }

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(16), dp(14), dp(16), dp(14));
        card.setBackground(roundBg(p.surface | 0xFF000000, p.stroke | 0xFF000000, 18));
        card.setMinimumWidth(dp(260));

        // Header row
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = new TextView(this);
        title.setText("Focus subject");
        title.setTextColor(p.ink | 0xFF000000);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        title.setTypeface(null, Typeface.BOLD);
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        header.addView(title, tlp);

        TextView close = new TextView(this);
        close.setText("\u00d7");
        close.setTextColor(p.muted | 0xFF000000);
        close.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        close.setPadding(dp(10), dp(0), dp(4), dp(0));
        close.setOnClickListener(v -> finish());
        header.addView(close);
        card.addView(header);

        TextView sub = new TextView(this);
        sub.setText("Tap to switch subject right away");
        sub.setTextColor(p.muted | 0xFF000000);
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        sub.setPadding(0, dp(2), 0, dp(10));
        card.addView(sub);

        ScrollView scroll = new ScrollView(this);
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        for (String name : subjects) {
            list.addView(makeRow(name, name, name.equalsIgnoreCase(current), p));
        }
        list.addView(makeRow("General (none)", "", current.isEmpty(), p));
        scroll.addView(list);

        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        card.addView(scroll, slp);
        setContentView(card);
    }

    private View makeRow(String label, String value, boolean selected, M2028WidgetArt.Palette p) {
        TextView row = new TextView(this);
        row.setText(selected ? (label + "   \u2713") : label);
        row.setTextColor((selected ? p.onAccent : p.ink) | 0xFF000000);
        row.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        row.setTypeface(null, selected ? Typeface.BOLD : Typeface.NORMAL);
        row.setPadding(dp(14), dp(11), dp(14), dp(11));
        row.setBackground(roundBg(
                (selected ? p.accent : p.rowBg) | 0xFF000000,
                selected ? 0 : (p.stroke | 0xFF000000),
                12));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.bottomMargin = dp(7);
        row.setLayoutParams(lp);
        row.setOnClickListener(v -> {
            JSONObject updated = M2028WidgetStore.setPomoSubject(this, value);
            M2028WidgetProvider.refreshAll(this, updated);
            M2028PomoNotifier.sync(this, updated);
            Toast.makeText(this, value.isEmpty() ? "Subject cleared" : ("Subject \u00b7 " + value), Toast.LENGTH_SHORT).show();
            finish();
        });
        return row;
    }
}
