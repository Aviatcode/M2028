package com.aviatcode.m2028;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.Window;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONObject;
import java.util.UUID;

/**
 * Compact native dialog Activity opened from the M2028 Notes home-screen widget.
 * Lets the user add any note or link directly on the home screen WITHOUT opening
 * the WebView app. Saves immediately to the local widget snapshot (so the Notes
 * widget updates right away), queues a create-note action for IndexedDB sync on
 * next open, and upserts to Supabase in the background when signed in.
 */
public class M2028QuickNoteActivity extends Activity {

    public static final String EXTRA_FOCUS_LINK = "focus_link";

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

    private EditText makeInput(String hint, M2028WidgetArt.Palette p, boolean multiline, boolean url) {
        EditText et = new EditText(this);
        et.setHint(hint);
        et.setHintTextColor(p.muted | 0xFF000000);
        et.setTextColor(p.ink | 0xFF000000);
        et.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f);
        et.setPadding(dp(12), dp(9), dp(12), dp(9));
        et.setBackground(roundBg(p.inputBg | 0xFF000000, p.inputStroke | 0xFF000000, 10));
        if (multiline) {
            et.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
            et.setMinLines(3);
            et.setMaxLines(6);
            et.setGravity(Gravity.TOP | Gravity.START);
        } else if (url) {
            et.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
            et.setSingleLine(true);
        } else {
            et.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
            et.setSingleLine(true);
        }
        return et;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        Window w = getWindow();
        if (w != null) {
            w.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            w.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
                    | WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE);
        }

        boolean focusLink = getIntent() != null && getIntent().getBooleanExtra(EXTRA_FOCUS_LINK, false);
        JSONObject snap = M2028WidgetStore.getSnapshot(this);
        M2028WidgetArt.Palette p = M2028WidgetArt.palette(snap);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(16), dp(14), dp(16), dp(14));
        card.setBackground(roundBg(p.surface | 0xFF000000, p.stroke | 0xFF000000, 18));
        card.setMinimumWidth(dp(290));

        // Header
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        TextView titleTv = new TextView(this);
        titleTv.setText(focusLink ? "Save link to Notes" : "Quick note");
        titleTv.setTextColor(p.ink | 0xFF000000);
        titleTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        titleTv.setTypeface(null, Typeface.BOLD);
        header.addView(titleTv, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        TextView close = new TextView(this);
        close.setText("\u00d7");
        close.setTextColor(p.muted | 0xFF000000);
        close.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        close.setPadding(dp(10), 0, dp(4), 0);
        close.setOnClickListener(v -> finish());
        header.addView(close);
        card.addView(header);

        TextView sub = new TextView(this);
        sub.setText("Saves straight to Notes without opening the app");
        sub.setTextColor(p.muted | 0xFF000000);
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        sub.setPadding(0, dp(2), 0, dp(10));
        card.addView(sub);

        EditText titleIn = makeInput("Title (optional)", p, false, false);
        LinearLayout.LayoutParams lpTitle = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lpTitle.bottomMargin = dp(8);
        card.addView(titleIn, lpTitle);

        EditText bodyIn = makeInput("Write a note...", p, true, false);
        LinearLayout.LayoutParams lpBody = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lpBody.bottomMargin = dp(8);
        card.addView(bodyIn, lpBody);

        // Link row with Paste button
        LinearLayout linkRow = new LinearLayout(this);
        linkRow.setOrientation(LinearLayout.HORIZONTAL);
        linkRow.setGravity(Gravity.CENTER_VERTICAL);
        EditText linkIn = makeInput("Link https://... (optional)", p, false, true);
        LinearLayout.LayoutParams lpLink = new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        lpLink.rightMargin = dp(6);
        linkRow.addView(linkIn, lpLink);

        TextView pasteBtn = new TextView(this);
        pasteBtn.setText("Paste");
        pasteBtn.setTextColor(p.ink | 0xFF000000);
        pasteBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        pasteBtn.setTypeface(null, Typeface.BOLD);
        pasteBtn.setPadding(dp(11), dp(9), dp(11), dp(9));
        pasteBtn.setBackground(roundBg(p.rowBg | 0xFF000000, p.stroke | 0xFF000000, 10));
        pasteBtn.setOnClickListener(v -> {
            try {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null && cm.hasPrimaryClip()) {
                    ClipData cd = cm.getPrimaryClip();
                    if (cd != null && cd.getItemCount() > 0) {
                        CharSequence cs = cd.getItemAt(0).coerceToText(this);
                        String txt = cs != null ? cs.toString().trim() : "";
                        if (txt.startsWith("http://") || txt.startsWith("https://")) {
                            linkIn.setText(txt);
                            linkIn.setSelection(txt.length());
                        } else if (!txt.isEmpty()) {
                            String cur = bodyIn.getText().toString();
                            bodyIn.setText(cur.isEmpty() ? txt : (cur + "\n" + txt));
                        }
                    }
                }
            } catch (Exception ignored) {}
        });
        linkRow.addView(pasteBtn);
        LinearLayout.LayoutParams lpLinkRow = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lpLinkRow.bottomMargin = dp(12);
        card.addView(linkRow, lpLinkRow);

        // Quick action chips (optional jump to camera / voice note) + Save button
        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.CENTER_VERTICAL);

        TextView voiceChip = makeChip("Voice", p, () -> launchAppAction("voice-note"));
        LinearLayout.LayoutParams lpVoice = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lpVoice.rightMargin = dp(6);
        actions.addView(voiceChip, lpVoice);

        TextView camChip = makeChip("Photo", p, () -> launchAppAction("note-camera"));
        LinearLayout.LayoutParams lpCam = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lpCam.rightMargin = dp(8);
        actions.addView(camChip, lpCam);

        android.view.View spacer = new android.view.View(this);
        actions.addView(spacer, new LinearLayout.LayoutParams(0, 1, 1f));

        TextView saveBtn = new TextView(this);
        saveBtn.setText("Save");
        saveBtn.setTextColor(p.onAccent | 0xFF000000);
        saveBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f);
        saveBtn.setTypeface(null, Typeface.BOLD);
        saveBtn.setPadding(dp(18), dp(9), dp(18), dp(9));
        saveBtn.setBackground(roundBg(p.accent | 0xFF000000, 0, 12));
        saveBtn.setOnClickListener(v -> {
            String title = titleIn.getText().toString().trim();
            String body = bodyIn.getText().toString().trim();
            String url = linkIn.getText().toString().trim();
            if (url.isEmpty() && body.matches("^https?://\\S+$")) {
                url = body;
                body = "";
            }
            if (title.isEmpty() && body.isEmpty() && url.isEmpty()) {
                Toast.makeText(this, "Type a note or paste a link first", Toast.LENGTH_SHORT).show();
                return;
            }
            String id = "qn_" + System.currentTimeMillis() + "_" + UUID.randomUUID().toString().substring(0, 6);
            JSONObject updated = M2028WidgetStore.addQuickNote(this, id, title, body, url, true);
            M2028WidgetProvider.refreshAll(this, updated);
            M2028WidgetStore.syncNewNoteToSupabaseAsync(this, id, title, body, url);
            Toast.makeText(this, "Saved to Notes", Toast.LENGTH_SHORT).show();
            finish();
        });
        actions.addView(saveBtn);
        card.addView(actions);

        setContentView(card);
        if (focusLink) linkIn.requestFocus();
        else bodyIn.requestFocus();
    }

    private TextView makeChip(String label, M2028WidgetArt.Palette p, Runnable onClick) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextColor(p.accent | 0xFF000000);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        tv.setTypeface(null, Typeface.BOLD);
        tv.setPadding(dp(10), dp(7), dp(10), dp(7));
        tv.setBackground(roundBg(p.accentSoft | 0xFF000000, 0, 10));
        tv.setOnClickListener(v -> onClick.run());
        return tv;
    }

    private void launchAppAction(String act) {
        try {
            Intent i = getPackageManager().getLaunchIntentForPackage(getPackageName());
            if (i == null) i = new Intent(this, MainActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            i.putExtra(M2028WidgetProvider.EXTRA_LAUNCH_ACTION, act);
            startActivity(i);
        } catch (Exception ignored) {}
        finish();
    }
}
