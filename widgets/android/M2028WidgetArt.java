package com.aviatcode.m2028;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import org.json.JSONObject;
import java.util.Random;

/**
 * Rich Canvas artwork for the 4 M2028 themes (White / Girl / Black / Journal)
 * and the 5 home-screen widgets: pomodoro, tasks, habits, dailycheck, notes.
 * Every bitmap stays bounded well below the RemoteViews binder budget even
 * when freely resized across tablet screens.
 */
final class M2028WidgetArt {

    private M2028WidgetArt() {}

    static final class Palette {
        String mode = "dark";
        String label = "Black Mode";
        String glass = "translucent";
        boolean isLight = false;
        int cardAlpha = 246;

        int bg, surface, rowBg, rowDoneBg, stroke, ink, muted, accent, onAccent, accentSoft;
        int inputBg, inputStroke, previewBg, previewInk, previewStroke, decor, decor2, decor3;

        int clockFace, clockFaceEdge, clockTick, clockHand, clockInk;
    }

    private static int parseColorSafe(String hex, int fallback) {
        try {
            if (hex != null && !hex.isEmpty()) return Color.parseColor(hex.trim()) | 0xFF000000;
        } catch (Exception ignored) {}
        return fallback;
    }

    private static String optStr(JSONObject o, String key, String fallback) {
        if (o == null) return fallback;
        String v = o.optString(key, "");
        return v.isEmpty() ? fallback : v;
    }

    private static int optColor(JSONObject o, String key, int fallback) {
        if (o == null) return fallback;
        String v = o.optString(key, "");
        if (v.isEmpty()) return fallback;
        return parseColorSafe(v, fallback);
    }

    static int withAlpha(int color, int alpha) {
        int a = Math.max(0, Math.min(255, alpha));
        return (color & 0x00FFFFFF) | (a << 24);
    }

    static int blend(int c1, int c2, float t) {
        float u = Math.max(0f, Math.min(1f, t));
        int a = Math.round(Color.alpha(c1) + (Color.alpha(c2) - Color.alpha(c1)) * u);
        int r = Math.round(Color.red(c1) + (Color.red(c2) - Color.red(c1)) * u);
        int g = Math.round(Color.green(c1) + (Color.green(c2) - Color.green(c1)) * u);
        int b = Math.round(Color.blue(c1) + (Color.blue(c2) - Color.blue(c1)) * u);
        return Color.argb(a, r, g, b);
    }

    private static void applyTheme(Palette p, String mode) {
        if ("light".equals(mode)) {
            p.mode = "light";
            p.label = "White Mode";
            p.isLight = true;
            p.bg = 0xFFF2FBF8; p.surface = 0xFFFFFFFF; p.rowBg = 0xFFE6F5F0; p.rowDoneBg = 0xFFCBEFE2;
            p.stroke = 0xFFB8E2D6; p.ink = 0xFF102A23; p.muted = 0xFF53756B; p.accent = 0xFF0E9C84;
            p.onAccent = 0xFFFFFFFF; p.accentSoft = 0xFFD4F3E8; p.inputBg = 0xFFFFFFFF; p.inputStroke = 0xFFB3DACF;
            p.previewBg = 0xFFE3F3FF; p.previewInk = 0xFF1B3A54; p.previewStroke = 0xFFAAD2EE;
            p.decor = 0xFF0E9C84; p.decor2 = 0xFF71D3BF; p.decor3 = 0xFFB7EAD9;
        } else if ("pink".equals(mode)) {
            p.mode = "pink";
            p.label = "Girl Mode";
            p.isLight = true;
            p.bg = 0xFFFFD6E6; p.surface = 0xFFFFEAF2; p.rowBg = 0xFFFFCCE0; p.rowDoneBg = 0xFFFFBDD7;
            p.stroke = 0xFFFF8FBA; p.ink = 0xFF4A1D37; p.muted = 0xFF8E4D6E; p.accent = 0xFFE8478F;
            p.onAccent = 0xFFFFFFFF; p.accentSoft = 0xFFFFC1DC; p.inputBg = 0xFFFFF6FA; p.inputStroke = 0xFFFFA8CA;
            p.previewBg = 0xFFFFF2C4; p.previewInk = 0xFF593824; p.previewStroke = 0xFFEFCA7B;
            p.decor = 0xFFFFFFFF; p.decor2 = 0xFFFF79AF; p.decor3 = 0xFFFFDF73;
        } else if ("journal".equals(mode)) {
            p.mode = "journal";
            p.label = "Journal Mode";
            p.isLight = true;
            p.bg = 0xFF6B5640; p.surface = 0xFFFCF4E2; p.rowBg = 0xFFEFE1C3; p.rowDoneBg = 0xFFE6D0A7;
            p.stroke = 0xFFC59F62; p.ink = 0xFF3A2718; p.muted = 0xFF80654A; p.accent = 0xFFA45A28;
            p.onAccent = 0xFFFFF8EA; p.accentSoft = 0xFFEBD4AB; p.inputBg = 0xFFFFFAF0; p.inputStroke = 0xFFC9A672;
            p.previewBg = 0xFFFBF0CC; p.previewInk = 0xFF483320; p.previewStroke = 0xFFD4B57E;
            p.decor = 0xFFB0824B; p.decor2 = 0xFFD7BE90; p.decor3 = 0xFFC89646;
        } else {
            p.mode = "dark";
            p.label = "Black Mode";
            p.isLight = false;
            p.bg = 0xFF060A0F; p.surface = 0xFF0A131A; p.rowBg = 0xFF0E1D27; p.rowDoneBg = 0xFF0B2C35;
            p.stroke = 0xFF1D88A0; p.ink = 0xFFEDF9FC; p.muted = 0xFF7FA3B0; p.accent = 0xFF22D3E6;
            p.onAccent = 0xFF031A1F; p.accentSoft = 0xFF0D333E; p.inputBg = 0xFF081118; p.inputStroke = 0xFF1F5D6E;
            p.previewBg = 0xFF102430; p.previewInk = 0xFFDAF0F6; p.previewStroke = 0xFF2D88A0;
            p.decor = 0xFF22D3E6; p.decor2 = 0xFF145E70; p.decor3 = 0xFF0D3E4A;
        }
    }

    private static void applyClockColors(Palette p) {
        if ("pink".equals(p.mode)) {
            p.clockFace = 0xFFFFFAFD; p.clockFaceEdge = 0xFFFFD8E9;
            p.clockTick = p.accent; p.clockHand = p.accent; p.clockInk = 0xFF4A1D37;
        } else if ("journal".equals(p.mode)) {
            p.clockFace = 0xFFFFFBF1; p.clockFaceEdge = 0xFFEEDBB8;
            p.clockTick = p.accent; p.clockHand = 0xFF6B4226; p.clockInk = 0xFF3A2718;
        } else {
            p.clockFace = 0xFF2A1C12; p.clockFaceEdge = 0xFF070708;
            p.clockTick = 0xFFF2A65A; p.clockHand = 0xFFF2A65A; p.clockInk = 0xFFF9EFE2;
        }
    }

    static Palette palette(JSONObject snap) {
        Palette p = new Palette();
        JSONObject th = snap != null ? snap.optJSONObject("theme") : null;
        String mode = th != null ? th.optString("mode", "") : "";
        boolean known = "light".equals(mode) || "pink".equals(mode) || "dark".equals(mode) || "journal".equals(mode);
        if (!known) {
            mode = (th != null && th.optBoolean("isLight", false)) ? "light" : "dark";
        }
        applyTheme(p, mode);
        if (th != null) {
            p.label = optStr(th, "label", p.label);
            p.glass = optStr(th, "glass", p.glass);
            p.surface = optColor(th, "surface", p.surface);
            p.rowBg = optColor(th, "rowBg", p.rowBg);
            p.rowDoneBg = optColor(th, "rowDoneBg", p.rowDoneBg);
            p.stroke = optColor(th, "stroke", p.stroke);
            p.ink = optColor(th, "ink", p.ink);
            p.muted = optColor(th, "muted", p.muted);
            p.accent = optColor(th, "accent", p.accent);
            p.onAccent = optColor(th, "onAccent", p.onAccent);
            p.accentSoft = optColor(th, "accentSoft", p.accentSoft);
            p.inputBg = optColor(th, "inputBg", p.inputBg);
            p.inputStroke = optColor(th, "inputStroke", p.inputStroke);
            p.previewBg = optColor(th, "previewBg", p.previewBg);
            p.previewInk = optColor(th, "previewInk", p.previewInk);
            p.previewStroke = optColor(th, "previewStroke", p.previewStroke);
            p.decor = optColor(th, "decor", p.decor);
            p.decor2 = optColor(th, "decor2", p.decor2);
            p.decor3 = optColor(th, "decor3", p.decor3);
            if (th.has("isLight")) p.isLight = th.optBoolean("isLight", p.isLight);
        }
        p.cardAlpha = "opaque".equals(p.glass) ? 255 : ("transparent".equals(p.glass) ? 222 : 246);
        applyClockColors(p);
        return p;
    }

    /* ---------------- shape / decor helpers ---------------- */

    private static float frac(float v) {
        return v - (float) Math.floor(v);
    }

    private static float jit(float seed, float v, float amp) {
        return (float) Math.sin(seed * 3.1f + v * 0.09f) * amp;
    }

    private static void drawHeart(Canvas c, float cx, float cy, float size, Paint paint) {
        Path p = new Path();
        p.moveTo(cx, cy + size * 0.42f);
        p.cubicTo(cx - size * 1.05f, cy - size * 0.22f, cx - size * 0.52f, cy - size * 0.92f, cx, cy - size * 0.34f);
        p.cubicTo(cx + size * 0.52f, cy - size * 0.92f, cx + size * 1.05f, cy - size * 0.22f, cx, cy + size * 0.42f);
        p.close();
        c.drawPath(p, paint);
    }

    private static void buildStar(Path p, float cx, float cy, float outer, float inner, int points) {
        for (int i = 0; i < points * 2; i++) {
            double a = -Math.PI / 2.0 + Math.PI * i / points;
            float r = (i % 2 == 0) ? outer : inner;
            float x = cx + (float) Math.cos(a) * r;
            float y = cy + (float) Math.sin(a) * r;
            if (i == 0) p.moveTo(x, y); else p.lineTo(x, y);
        }
        p.close();
    }

    private static void drawStar(Canvas c, float cx, float cy, float outer, float inner, int points, Paint paint) {
        Path p = new Path();
        buildStar(p, cx, cy, outer, inner, points);
        c.drawPath(p, paint);
    }

    private static void drawStarOutline(Canvas c, float cx, float cy, float outer, float inner, Paint stroke) {
        Path p = new Path();
        buildStar(p, cx, cy, outer, inner, 5);
        c.drawPath(p, stroke);
    }

    private static void drawSparkle(Canvas c, float cx, float cy, float size, Paint paint) {
        Path p = new Path();
        float q = size * 0.22f;
        p.moveTo(cx, cy - size);
        p.quadTo(cx + q, cy - q, cx + size, cy);
        p.quadTo(cx + q, cy + q, cx, cy + size);
        p.quadTo(cx - q, cy + q, cx - size, cy);
        p.quadTo(cx - q, cy - q, cx, cy - size);
        p.close();
        c.drawPath(p, paint);
    }

    private static void drawFlower(Canvas c, float cx, float cy, float petal, Paint paint) {
        for (int i = 0; i < 5; i++) {
            double a = Math.PI * 2.0 * i / 5.0 - Math.PI / 2.0;
            c.drawCircle(cx + (float) Math.cos(a) * petal, cy + (float) Math.sin(a) * petal, petal * 0.85f, paint);
        }
    }

    private static void drawTape(Canvas c, float cx, float cy, float w, float h, float deg, int color) {
        c.save();
        c.rotate(deg, cx, cy);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(color);
        RectF r = new RectF(cx - w / 2f, cy - h / 2f, cx + w / 2f, cy + h / 2f);
        c.drawRect(r, p);
        Paint stripe = new Paint(Paint.ANTI_ALIAS_FLAG);
        stripe.setColor(withAlpha(0xFFFFFFFF, 44));
        stripe.setStrokeWidth(Math.max(0.7f, h * 0.095f));
        for (float x = r.left + h * 0.3f; x < r.right; x += h * 0.36f) {
            c.drawLine(x, r.top, x - h * 0.35f, r.bottom, stripe);
        }
        Paint edge = new Paint(Paint.ANTI_ALIAS_FLAG);
        edge.setStyle(Paint.Style.STROKE);
        edge.setStrokeWidth(Math.max(0.6f, h * 0.07f));
        edge.setColor(withAlpha(0xFF7B5A32, 70));
        c.drawRect(r, edge);
        c.restore();
    }

    private static void drawPaperclip(Canvas c, float x, float y, float s) {
        Paint sh = new Paint(Paint.ANTI_ALIAS_FLAG);
        sh.setStyle(Paint.Style.STROKE);
        sh.setStrokeCap(Paint.Cap.ROUND);
        sh.setStrokeWidth(1.8f * s);
        sh.setColor(withAlpha(0xFF3E2B1C, 55));

        Paint metal = new Paint(Paint.ANTI_ALIAS_FLAG);
        metal.setStyle(Paint.Style.STROKE);
        metal.setStrokeCap(Paint.Cap.ROUND);
        metal.setStrokeWidth(1.4f * s);
        metal.setColor(0xFF9EA4AB);

        c.save();
        c.rotate(18f, x, y);
        Path p = new Path();
        p.moveTo(x - 3f * s, y - 5f * s);
        p.lineTo(x - 3f * s, y + 7f * s);
        p.addArc(new RectF(x - 3f * s, y + 4f * s, x + 3f * s, y + 10f * s), 180, -180);
        p.lineTo(x + 3f * s, y - 6f * s);
        p.addArc(new RectF(x - 2f * s, y - 10f * s, x + 3f * s, y - 3f * s), 0, -180);
        p.lineTo(x - 2f * s, y + 5f * s);
        c.save();
        c.translate(0.7f * s, 0.9f * s);
        c.drawPath(p, sh);
        c.restore();
        c.drawPath(p, metal);
        c.restore();
    }

    private static Path paperPath(RectF r, float rad, float s, float seed) {
        Path p = new Path();
        float amp = 0.85f * s;
        int n = 10;
        p.moveTo(r.left + rad, r.top + jit(seed, 0, amp));
        for (int i = 1; i <= n; i++) {
            float x = r.left + rad + (r.width() - 2f * rad) * i / n;
            p.lineTo(x, r.top + jit(seed, i * 10f, amp));
        }
        p.quadTo(r.right, r.top, r.right + jit(seed, r.top, amp), r.top + rad);
        for (int i = 1; i <= n; i++) {
            float y = r.top + rad + (r.height() - 2f * rad) * i / n;
            p.lineTo(r.right + jit(seed, y, amp), y);
        }
        p.quadTo(r.right, r.bottom, r.right - rad, r.bottom + jit(seed, r.bottom, amp));
        for (int i = 1; i <= n; i++) {
            float x = r.right - rad - (r.width() - 2f * rad) * i / n;
            p.lineTo(x, r.bottom + jit(seed, x, amp));
        }
        p.quadTo(r.left, r.bottom, r.left + jit(seed, r.bottom + 5f, amp), r.bottom - rad);
        for (int i = 1; i <= n; i++) {
            float y = r.bottom - rad - (r.height() - 2f * rad) * i / n;
            p.lineTo(r.left + jit(seed, y, amp), y);
        }
        p.quadTo(r.left, r.top, r.left + rad, r.top + jit(seed, 0, amp));
        p.close();
        return p;
    }

    /* ---------------- backgrounds ---------------- */

    static Bitmap renderBackground(String kind, Palette p, int widthDp, int heightDp) {
        float w = Math.max(56f, Math.min(840f, widthDp));
        float h = Math.max(50f, Math.min(760f, heightDp));
        // Keep bitmap strictly under the RemoteViews binder budget even on giant tablet layouts.
        float scale = (float) Math.sqrt(135000f / (w * h));
        scale = Math.max(0.42f, Math.min(2.4f, scale));
        int bw = Math.max(88, Math.min(540, Math.round(w * scale)));
        int bh = Math.max(72, Math.min(440, Math.round(h * scale)));
        float s = Math.min(bw / w, bh / h);
        Bitmap bmp = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        if ("pink".equals(p.mode)) drawPink(c, p, bw, bh, s, kind);
        else if ("journal".equals(p.mode)) drawJournal(c, p, bw, bh, s, kind);
        else if ("light".equals(p.mode)) drawLight(c, p, bw, bh, s, kind);
        else drawDark(c, p, bw, bh, s, kind);
        return bmp;
    }

    private static void drawLight(Canvas c, Palette p, int bw, int bh, float s, String kind) {
        float inset = 1.4f * s;
        float r = 20f * s;
        RectF card = new RectF(inset, inset, bw - inset, bh - inset);
        Path clip = new Path();
        clip.addRoundRect(card, r, r, Path.Direction.CW);

        int top = blend(p.surface, 0xFFFFFFFF, 0.55f);
        int mid = blend(p.surface, p.bg, 0.45f);
        int bot = blend(p.rowBg, p.accentSoft, 0.40f);
        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setShader(new LinearGradient(card.left, card.top, card.right, card.bottom,
                new int[]{ withAlpha(top, p.cardAlpha), withAlpha(mid, p.cardAlpha), withAlpha(bot, p.cardAlpha) },
                new float[]{ 0f, 0.58f, 1f }, Shader.TileMode.CLAMP));
        c.drawRoundRect(card, r, r, fill);

        c.save();
        c.clipPath(clip);

        // Soft layered organic mint blobs
        Paint blob = new Paint(Paint.ANTI_ALIAS_FLAG);
        blob.setShader(new RadialGradient(card.right - 14f * s, card.top + 8f * s, 58f * s,
                new int[]{ withAlpha(p.accent, 42), withAlpha(p.decor2, 18), withAlpha(p.accent, 0) },
                new float[]{ 0f, 0.5f, 1f }, Shader.TileMode.CLAMP));
        c.drawCircle(card.right - 14f * s, card.top + 8f * s, 58f * s, blob);

        blob.setShader(new RadialGradient(card.left + 8f * s, card.bottom - 4f * s, 52f * s,
                new int[]{ withAlpha(p.decor2, 46), withAlpha(p.accent, 0) },
                null, Shader.TileMode.CLAMP));
        c.drawCircle(card.left + 8f * s, card.bottom - 4f * s, 52f * s, blob);

        // Subtle sweeping corner ribbon rings
        Paint arc = new Paint(Paint.ANTI_ALIAS_FLAG);
        arc.setStyle(Paint.Style.STROKE);
        arc.setStrokeWidth(1.0f * s);
        arc.setColor(withAlpha(p.accent, 32));
        c.drawCircle(card.right + 14f * s, card.top - 10f * s, 46f * s, arc);
        c.drawCircle(card.right + 14f * s, card.top - 10f * s, 58f * s, arc);
        c.drawCircle(card.left - 18f * s, card.bottom + 14f * s, 42f * s, arc);

        // Subtle geometric dot accent cluster in top-right corner
        Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
        dot.setColor(withAlpha(p.accent, 65));
        for (int row = 0; row < 3; row++) {
            for (int col = 0; col < 3; col++) {
                if (row + col > 3) continue;
                c.drawCircle(card.right - (12f + col * 6.5f) * s, card.top + (10f + row * 6.5f) * s, 1.1f * s, dot);
            }
        }

        // Top accent header shimmer bar
        Paint bar = new Paint(Paint.ANTI_ALIAS_FLAG);
        bar.setShader(new LinearGradient(card.left, card.top, card.right, card.top,
                new int[]{ withAlpha(p.accent, 0), withAlpha(p.accent, 110), withAlpha(p.decor2, 0) },
                new float[]{ 0.08f, 0.5f, 0.92f }, Shader.TileMode.CLAMP));
        c.drawRect(card.left, card.top, card.right, card.top + 2.2f * s, bar);

        // Top-left diagonal glass sheen
        Paint sheen = new Paint(Paint.ANTI_ALIAS_FLAG);
        sheen.setShader(new LinearGradient(card.left, card.top, card.left + bw * 0.45f, card.top + bh * 0.45f,
                withAlpha(0xFFFFFFFF, 95), withAlpha(0xFFFFFFFF, 0), Shader.TileMode.CLAMP));
        c.drawRect(card.left, card.top, card.right, card.top + bh * 0.45f, sheen);

        if ("pomodoro".equals(kind)) {
            float cx = bw * 0.5f, cy = bh * 0.45f, rad = Math.min(bw, bh) * 0.42f;
            Paint glow = new Paint(Paint.ANTI_ALIAS_FLAG);
            glow.setShader(new RadialGradient(cx, cy, rad,
                    new int[]{ withAlpha(p.accent, 34), withAlpha(p.accent, 0) }, null, Shader.TileMode.CLAMP));
            c.drawCircle(cx, cy, rad, glow);
        } else if ("notes".equals(kind)) {
            Paint ruled = new Paint(Paint.ANTI_ALIAS_FLAG);
            ruled.setColor(withAlpha(p.previewStroke, 38));
            ruled.setStrokeWidth(0.75f * s);
            for (float y = bh * 0.25f; y < bh - 8f * s; y += 16f * s) {
                c.drawLine(card.left + 8f * s, y, card.right - 8f * s, y, ruled);
            }
        }
        c.restore();

        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(Math.max(1.1f, 1.3f * s));
        stroke.setColor(p.stroke);
        c.drawRoundRect(card, r, r, stroke);

        Paint inner = new Paint(Paint.ANTI_ALIAS_FLAG);
        inner.setStyle(Paint.Style.STROKE);
        inner.setStrokeWidth(Math.max(0.7f, 0.8f * s));
        inner.setColor(withAlpha(0xFFFFFFFF, 145));
        float in = 2.4f * s;
        c.drawRoundRect(new RectF(card.left + in, card.top + in, card.right - in, card.bottom - in),
                Math.max(0f, r - in), Math.max(0f, r - in), inner);
    }

    private static void drawPinkPattern(Canvas c, Palette p, int bw, int bh, float s) {
        // Subtle soft diagonal pastel stripes
        Paint stripe = new Paint(Paint.ANTI_ALIAS_FLAG);
        stripe.setColor(withAlpha(0xFFFFFFFF, 28));
        stripe.setStrokeWidth(6f * s);
        for (float x = -bh; x < bw + bh; x += 22f * s) {
            c.drawLine(x, 0, x + bh * 0.7f, bh, stripe);
        }
        Paint d = new Paint(Paint.ANTI_ALIAS_FLAG);
        d.setStyle(Paint.Style.FILL);
        for (int i = 0; i < 24; i++) {
            float fx = frac(i * 0.6180339f + 0.13f);
            float fy = frac(i * 0.3819660f + 0.23f);
            float x = (0.04f + fx * 0.92f) * bw;
            float y = (0.06f + fy * 0.88f) * bh;
            int col = (i % 3 == 0) ? p.decor3 : ((i % 3 == 1) ? 0xFFFFFFFF : p.decor2);
            d.setColor(withAlpha(col, i % 2 == 0 ? 75 : 55));
            if (i % 4 == 0) drawHeart(c, x, y, (3.1f + (i % 3) * 0.8f) * s, d);
            else if (i % 4 == 1) c.drawCircle(x, y, (1.4f + (i % 2) * 0.7f) * s, d);
            else if (i % 4 == 2) drawSparkle(c, x, y, (3.4f + (i % 2) * 0.9f) * s, d);
            else drawStar(c, x, y, (3.2f + (i % 3) * 0.6f) * s, (1.35f + (i % 2) * 0.3f) * s, 5, d);
        }
    }

    private static void drawPink(Canvas c, Palette p, int bw, int bh, float s, String kind) {
        float inset = 1.4f * s;
        float r = 22f * s;
        RectF card = new RectF(inset, inset, bw - inset, bh - inset);
        Path clip = new Path();
        clip.addRoundRect(card, r, r, Path.Direction.CW);

        int top = blend(p.surface, 0xFFFFFFFF, 0.28f);
        int bot = blend(p.bg, p.accent, 0.12f);
        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setShader(new LinearGradient(card.left, card.top, card.right, card.bottom,
                withAlpha(top, p.cardAlpha), withAlpha(bot, p.cardAlpha), Shader.TileMode.CLAMP));
        c.drawRoundRect(card, r, r, fill);

        c.save();
        c.clipPath(clip);
        Paint glow = new Paint(Paint.ANTI_ALIAS_FLAG);
        glow.setShader(new RadialGradient(bw * 0.5f, bh * 0.42f, Math.max(bw, bh) * 0.62f,
                new int[]{ withAlpha(0xFFFFFFFF, 128), withAlpha(0xFFFFFFFF, 0) }, null, Shader.TileMode.CLAMP));
        c.drawCircle(bw * 0.5f, bh * 0.42f, Math.max(bw, bh) * 0.62f, glow);

        drawPinkPattern(c, p, bw, bh, s);

        // Mini polaroid / sticker tab peek at bottom-left or top-right for scrapbook collage feel
        c.save();
        c.rotate(-12f, 18f * s, bh - 12f * s);
        Paint stickerBg = new Paint(Paint.ANTI_ALIAS_FLAG);
        stickerBg.setColor(withAlpha(0xFFFFFFFF, 170));
        c.drawRoundRect(new RectF(4f * s, bh - 26f * s, 29f * s, bh + 4f * s), 4f * s, 4f * s, stickerBg);
        stickerBg.setColor(withAlpha(p.decor2, 90));
        c.drawRoundRect(new RectF(7f * s, bh - 23f * s, 26f * s, bh - 6f * s), 2f * s, 2f * s, stickerBg);
        c.restore();

        // Corner hearts, stars & blossoms
        Paint heart = new Paint(Paint.ANTI_ALIAS_FLAG);
        heart.setStyle(Paint.Style.FILL);
        heart.setColor(withAlpha(0xFFFFFFFF, 220));
        drawHeart(c, bw - 16f * s, 16f * s, 9.5f * s, heart);
        heart.setColor(withAlpha(p.decor2, 185));
        drawHeart(c, bw - 16f * s, 16f * s, 6.2f * s, heart);
        heart.setColor(withAlpha(p.accent, 130));
        drawHeart(c, 15f * s, bh - 15f * s, 7.2f * s, heart);
        heart.setColor(withAlpha(p.decor2, 165));
        drawHeart(c, bw - 13f * s, bh - 14f * s, 6.8f * s, heart);

        Paint star = new Paint(Paint.ANTI_ALIAS_FLAG);
        star.setStyle(Paint.Style.FILL);
        star.setColor(withAlpha(p.decor3, 240));
        drawStar(c, 17f * s, 15f * s, 6.8f * s, 3.0f * s, 5, star);
        drawStar(c, bw - 22f * s, bh * 0.50f, 5.2f * s, 2.3f * s, 5, star);
        star.setColor(withAlpha(0xFFFFFFFF, 230));
        drawSparkle(c, bw - 30f * s, 22f * s, 5.2f * s, star);
        drawSparkle(c, 11f * s, bh * 0.45f, 4.4f * s, star);
        drawSparkle(c, bw * 0.52f, 9f * s, 4.2f * s, star);

        Paint fl = new Paint(Paint.ANTI_ALIAS_FLAG);
        fl.setStyle(Paint.Style.FILL);
        fl.setColor(withAlpha(0xFFFFFFFF, 225));
        drawFlower(c, 28f * s, bh - 22f * s, 3.6f * s, fl);
        fl.setColor(withAlpha(p.decor3, 240));
        c.drawCircle(28f * s, bh - 22f * s, 1.9f * s, fl);

        // Top washi ribbon strip in Notes / Pomodoro
        if ("notes".equals(kind)) {
            drawTape(c, bw - 24f * s, 6f * s, 30f * s, 8.5f * s, 20f, withAlpha(p.decor3, 185));
        } else if ("pomodoro".equals(kind)) {
            float cx = bw * 0.5f, cy = bh * 0.45f, rad = Math.min(bw, bh) * 0.44f;
            Paint halo = new Paint(Paint.ANTI_ALIAS_FLAG);
            halo.setStyle(Paint.Style.STROKE);
            halo.setStrokeWidth(1.3f * s);
            halo.setColor(withAlpha(0xFFFFFFFF, 145));
            c.drawCircle(cx, cy, rad, halo);
        }
        c.restore();

        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(Math.max(1.4f, 1.7f * s));
        stroke.setColor(p.stroke);
        c.drawRoundRect(card, r, r, stroke);
        Paint inner = new Paint(Paint.ANTI_ALIAS_FLAG);
        inner.setStyle(Paint.Style.STROKE);
        inner.setStrokeWidth(Math.max(0.9f, 1.0f * s));
        inner.setColor(withAlpha(0xFFFFFFFF, 185));
        float in = 2.6f * s;
        RectF insetRect = new RectF(card.left + in, card.top + in, card.right - in, card.bottom - in);
        c.drawRoundRect(insetRect, Math.max(0f, r - in), Math.max(0f, r - in), inner);
    }

    private static void drawDark(Canvas c, Palette p, int bw, int bh, float s, String kind) {
        float inset = 2.4f * s;
        float r = 21f * s;
        RectF card = new RectF(inset, inset, bw - inset, bh - inset);
        Path clip = new Path();
        clip.addRoundRect(card, r, r, Path.Direction.CW);
        int top = blend(p.surface, 0xFF000000, 0.25f);
        int bot = blend(0xFF03060A, p.surface, 0.32f);

        // Multi-layer AMOLED neon outer rim glow
        Paint glow = new Paint(Paint.ANTI_ALIAS_FLAG);
        glow.setStyle(Paint.Style.STROKE);
        glow.setColor(withAlpha(p.accent, 28));
        glow.setStrokeWidth(6.2f * s);
        c.drawRoundRect(card, r, r, glow);
        glow.setColor(withAlpha(p.accent, 62));
        glow.setStrokeWidth(3.0f * s);
        c.drawRoundRect(card, r, r, glow);

        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setShader(new LinearGradient(card.left, card.top, card.right, card.bottom,
                withAlpha(top, p.cardAlpha), withAlpha(bot, p.cardAlpha), Shader.TileMode.CLAMP));
        c.drawRoundRect(card, r, r, fill);

        c.save();
        c.clipPath(clip);
        // Dual radial cyan bloom
        Paint g = new Paint(Paint.ANTI_ALIAS_FLAG);
        float gx = card.right - 8f * s, gy = card.top + 8f * s, gr = Math.max(bw, bh) * 0.60f;
        g.setShader(new RadialGradient(gx, gy, gr, new int[]{ withAlpha(p.accent, 62), withAlpha(p.accent, 0) }, null, Shader.TileMode.CLAMP));
        c.drawCircle(gx, gy, gr, g);
        float gx2 = card.left + 8f * s, gy2 = card.bottom - 6f * s, gr2 = Math.max(bw, bh) * 0.50f;
        g.setShader(new RadialGradient(gx2, gy2, gr2, new int[]{ withAlpha(p.accent, 38), withAlpha(p.accent, 0) }, null, Shader.TileMode.CLAMP));
        c.drawCircle(gx2, gy2, gr2, g);

        // Fine dot matrix
        Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
        dot.setColor(withAlpha(p.accent, 28));
        float step = 13f * s;
        for (float y = card.top + 8f * s; y < card.bottom; y += step) {
            for (float x = card.left + 8f * s; x < card.right; x += step) {
                c.drawCircle(x, y, 0.85f * s, dot);
            }
        }

        // Top luminous accent line & subtle diagonal sheen
        Paint topLine = new Paint(Paint.ANTI_ALIAS_FLAG);
        topLine.setShader(new LinearGradient(card.left, card.top, card.right, card.top,
                new int[]{ withAlpha(p.accent, 0), withAlpha(p.accent, 210), withAlpha(p.accent, 0) },
                new float[]{ 0.10f, 0.50f, 0.90f }, Shader.TileMode.CLAMP));
        c.drawRect(card.left, card.top, card.right, card.top + 1.8f * s, topLine);

        Paint sheen = new Paint(Paint.ANTI_ALIAS_FLAG);
        sheen.setShader(new LinearGradient(card.left, card.top, card.left + bw * 0.55f, card.top + bh * 0.35f,
                withAlpha(0xFFFFFFFF, 16), withAlpha(0xFFFFFFFF, 0), Shader.TileMode.CLAMP));
        c.drawRect(card.left, card.top, card.right, card.top + bh * 0.35f, sheen);

        // Subtle futuristic corner bracket ticks
        Paint tick = new Paint(Paint.ANTI_ALIAS_FLAG);
        tick.setColor(withAlpha(p.accent, 115));
        tick.setStrokeWidth(1.2f * s);
        tick.setStrokeCap(Paint.Cap.ROUND);
        float len = 10f * s, m = 9f * s;
        c.drawLine(card.right - m - len, card.top + m, card.right - m, card.top + m, tick);
        c.drawLine(card.right - m, card.top + m, card.right - m, card.top + m + len, tick);
        c.drawLine(card.left + m, card.bottom - m - len, card.left + m, card.bottom - m, tick);
        c.drawLine(card.left + m, card.bottom - m, card.left + m + len, card.bottom - m, tick);

        if ("pomodoro".equals(kind)) {
            float cx = bw * 0.5f, cy = bh * 0.45f;
            Paint radar = new Paint(Paint.ANTI_ALIAS_FLAG);
            radar.setStyle(Paint.Style.STROKE);
            radar.setStrokeWidth(0.9f * s);
            radar.setColor(withAlpha(p.accent, 36));
            c.drawCircle(cx, cy, Math.min(bw, bh) * 0.44f, radar);
            c.drawCircle(cx, cy, Math.min(bw, bh) * 0.52f, radar);
        }
        c.restore();

        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(Math.max(1.3f, 1.45f * s));
        stroke.setColor(blend(p.stroke, p.accent, 0.48f));
        c.drawRoundRect(card, r, r, stroke);
    }

    private static void drawJournal(Canvas c, Palette p, int bw, int bh, float s, String kind) {
        // Warm vintage desk / kraft leather frame behind torn paper
        RectF desk = new RectF(0.8f * s, 0.8f * s, bw - 0.8f * s, bh - 0.8f * s);
        Paint deskP = new Paint(Paint.ANTI_ALIAS_FLAG);
        deskP.setShader(new LinearGradient(desk.left, desk.top, desk.right, desk.bottom,
                0xFF7B6349, 0xFF53402D, Shader.TileMode.CLAMP));
        c.drawRoundRect(desk, 16f * s, 16f * s, deskP);

        float inset = 5.0f * s;
        RectF card = new RectF(inset, inset, bw - inset, bh - inset);
        float r = 7f * s;

        // Back offset page peeking underneath for scrapbook stack depth
        c.save();
        c.rotate(-1.8f, bw / 2f, bh / 2f);
        Paint backPage = new Paint(Paint.ANTI_ALIAS_FLAG);
        backPage.setColor(0xFFEBDAB6);
        c.drawRoundRect(new RectF(card.left - 1.5f * s, card.top + 1f * s, card.right + 1.2f * s, card.bottom + 1.5f * s), r, r, backPage);
        c.restore();

        RectF shade = new RectF(card.left + 1.8f * s, card.top + 2.2f * s, card.right + 1.8f * s, card.bottom + 2.2f * s);
        Paint sh = new Paint(Paint.ANTI_ALIAS_FLAG);
        sh.setColor(withAlpha(0xFF2B1C0E, 85));
        c.drawRoundRect(shade, r, r, sh);

        Path paper = paperPath(card, r, s, 1.7f + bw * 0.01f + bh * 0.02f);
        int top = blend(p.surface, 0xFFFFFCF3, 0.45f);
        int bot = blend(p.surface, p.rowBg, 0.45f);
        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setShader(new LinearGradient(card.left, card.top, card.right, card.bottom,
                withAlpha(top, p.cardAlpha), withAlpha(bot, p.cardAlpha), Shader.TileMode.CLAMP));
        c.drawPath(paper, fill);

        c.save();
        c.clipPath(paper);
        Random rnd = new Random(2028L + bw * 7L + bh);
        Paint fiber = new Paint(Paint.ANTI_ALIAS_FLAG);
        fiber.setStrokeWidth(0.7f * s);
        fiber.setStrokeCap(Paint.Cap.ROUND);
        for (int i = 0; i < 85; i++) {
            float x = card.left + rnd.nextFloat() * card.width();
            float y = card.top + rnd.nextFloat() * card.height();
            float len = (2.4f + rnd.nextFloat() * 7.0f) * s;
            fiber.setColor(withAlpha(0xFF8A6A42, 12 + rnd.nextInt(18)));
            c.drawLine(x, y, x + len, y + (rnd.nextFloat() - 0.5f) * 1.6f * s, fiber);
        }
        Paint stain = new Paint(Paint.ANTI_ALIAS_FLAG);
        stain.setColor(withAlpha(p.stroke, 22));
        c.drawCircle(card.left + card.width() * 0.84f, card.top + card.height() * 0.78f, 28f * s, stain);
        c.drawCircle(card.left + card.width() * 0.14f, card.top + card.height() * 0.22f, 20f * s, stain);

        // Notebook ruled lines for list & notes cards
        if (!"pomodoro".equals(kind)) {
            Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
            line.setStrokeWidth(0.7f * s);
            line.setColor(withAlpha(0xFFB39464, 65));
            for (float y = card.top + 22f * s; y < card.bottom - 5f * s; y += 13f * s) {
                c.drawLine(card.left + 4f * s, y, card.right - 4f * s, y, line);
            }
            if ("notes".equals(kind)) {
                Paint margin = new Paint(Paint.ANTI_ALIAS_FLAG);
                margin.setStrokeWidth(0.9f * s);
                margin.setColor(withAlpha(0xFFC25E48, 85));
                c.drawLine(card.left + 15f * s, card.top, card.left + 15f * s, card.bottom, margin);
            }
        }
        c.restore();

        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(Math.max(1.0f, 1.1f * s));
        stroke.setColor(withAlpha(p.stroke, 210));
        c.drawPath(paper, stroke);

        // Spiral binder rings for Daily Check (matches spec sheet)
        if ("dailycheck".equals(kind)) {
            Paint hole = new Paint(Paint.ANTI_ALIAS_FLAG);
            Paint ring = new Paint(Paint.ANTI_ALIAS_FLAG);
            ring.setStyle(Paint.Style.STROKE);
            ring.setStrokeWidth(1.5f * s);
            ring.setColor(0xFF4A3B2B);
            for (float y = card.top + 13f * s; y < card.bottom - 8f * s; y += 14f * s) {
                hole.setColor(0xFF5A4531);
                c.drawCircle(card.left + 5.5f * s, y, 2.2f * s, hole);
                c.drawArc(new RectF(card.left - 4.5f * s, y - 2.6f * s, card.left + 6.5f * s, y + 2.6f * s),
                        90, 210, false, ring);
            }
        }

        // Hand-drawn sepia stars / doodles
        Paint doodle = new Paint(Paint.ANTI_ALIAS_FLAG);
        doodle.setStyle(Paint.Style.STROKE);
        doodle.setStrokeWidth(Math.max(0.9f, 1.0f * s));
        doodle.setStrokeJoin(Paint.Join.ROUND);
        doodle.setColor(withAlpha(p.accent, 175));
        drawStarOutline(c, bw - 22f * s, 21f * s, 5.2f * s, 2.3f * s, doodle);
        drawStarOutline(c, 22f * s, bh - 23f * s, 4.6f * s, 2.0f * s, doodle);

        // Realistic striped washi tape strips on corners
        drawTape(c, card.right - 18f * s, card.top + 3.5f * s, 30f * s, 9f * s, 32f, withAlpha(0xFFE9D8AC, 215));
        if ("notes".equals(kind)) {
            drawTape(c, card.left + 18f * s, card.bottom - 3.5f * s, 28f * s, 9f * s, -24f, withAlpha(0xFFE3D0A0, 205));
            drawPaperclip(c, card.right - 22f * s, card.top + 13f * s, s * 1.05f);
        } else {
            drawTape(c, card.left + 19f * s, card.bottom - 3.5f * s, 26f * s, 9f * s, -26f, withAlpha(0xFFE9D8AC, 198));
            drawTape(c, card.right - 19f * s, card.bottom - 3.5f * s, 24f * s, 8.5f * s, 22f, withAlpha(0xFFE2CFA2, 190));
        }
    }

    /* ---------------- clock face ---------------- */

    static Bitmap renderClock(Palette p, int remainingSec, int phaseSec) {
        int size = 180;
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        float s = size / 100f;
        float cx = size / 2f, cy = size / 2f;
        float R = 43f * s;
        boolean darkClock = !("pink".equals(p.mode) || "journal".equals(p.mode));

        if (darkClock) {
            Paint glow = new Paint(Paint.ANTI_ALIAS_FLAG);
            glow.setStyle(Paint.Style.STROKE);
            glow.setColor(withAlpha(p.accent, 34));
            glow.setStrokeWidth(7f * s);
            c.drawCircle(cx, cy, R, glow);
            glow.setColor(withAlpha(p.accent, 68));
            glow.setStrokeWidth(3.6f * s);
            c.drawCircle(cx, cy, R, glow);
        } else {
            Paint sh = new Paint(Paint.ANTI_ALIAS_FLAG);
            sh.setColor(withAlpha(p.accent, 34));
            c.drawCircle(cx, cy + 1.5f * s, R + 2f * s, sh);
        }

        // Dial background
        Paint face = new Paint(Paint.ANTI_ALIAS_FLAG);
        face.setShader(new RadialGradient(cx, cy * 0.88f, R,
                new int[]{ blend(p.clockFace, 0xFFFFFFFF, darkClock ? 0.08f : 0.35f), p.clockFace, p.clockFaceEdge },
                new float[]{ 0f, 0.45f, 1f }, Shader.TileMode.CLAMP));
        c.drawCircle(cx, cy, R, face);

        // Subtle inner dial ring
        Paint rimm = new Paint(Paint.ANTI_ALIAS_FLAG);
        rimm.setStyle(Paint.Style.STROKE);
        rimm.setStrokeWidth(1.1f * s);
        rimm.setColor(withAlpha(p.clockTick, darkClock ? 95 : 85));
        c.drawCircle(cx, cy, R * 0.86f, rimm);

        Paint innerRing = new Paint(Paint.ANTI_ALIAS_FLAG);
        innerRing.setStyle(Paint.Style.STROKE);
        innerRing.setStrokeWidth(0.75f * s);
        innerRing.setColor(withAlpha(p.clockTick, darkClock ? 42 : 45));
        c.drawCircle(cx, cy, R * 0.68f, innerRing);

        // Outer track bezel
        Paint ring = new Paint(Paint.ANTI_ALIAS_FLAG);
        ring.setStyle(Paint.Style.STROKE);
        ring.setStrokeWidth(2.8f * s);
        ring.setColor(darkClock ? withAlpha(p.accent, 110) : withAlpha(p.stroke, 220));
        c.drawCircle(cx, cy, R - 0.2f * s, ring);

        // Remaining-time progress sweep + luminous head dot
        float frac = phaseSec > 0 ? Math.max(0f, Math.min(1f, remainingSec / (float) phaseSec)) : 1f;
        float sweep = Math.max(3f, 360f * frac);
        Paint arc = new Paint(Paint.ANTI_ALIAS_FLAG);
        arc.setStyle(Paint.Style.STROKE);
        arc.setStrokeWidth(3.4f * s);
        arc.setStrokeCap(Paint.Cap.ROUND);
        arc.setColor(darkClock ? blend(p.clockTick, p.accent, 0.25f) : p.accent);
        RectF oval = new RectF(cx - R * 0.94f, cy - R * 0.94f, cx + R * 0.94f, cy + R * 0.94f);
        c.drawArc(oval, -90f, sweep, false, arc);
        double tipAng = Math.toRadians(-90.0 + sweep);
        float tx = cx + (float) Math.cos(tipAng) * R * 0.94f;
        float ty = cy + (float) Math.sin(tipAng) * R * 0.94f;
        Paint tipGlow = new Paint(Paint.ANTI_ALIAS_FLAG);
        tipGlow.setColor(withAlpha(darkClock ? p.clockTick : p.accent, 120));
        c.drawCircle(tx, ty, 3.8f * s, tipGlow);
        tipGlow.setColor(0xFFFFFFFF);
        c.drawCircle(tx, ty, 1.7f * s, tipGlow);

        // 60 dial ticks
        Paint tick = new Paint(Paint.ANTI_ALIAS_FLAG);
        tick.setStrokeCap(Paint.Cap.ROUND);
        for (int i = 0; i < 60; i++) {
            boolean quarter = i % 15 == 0;
            boolean major = i % 5 == 0;
            double a = Math.toRadians(i * 6.0 - 90.0);
            float r1 = R * (quarter ? 0.70f : (major ? 0.74f : 0.79f));
            float r2 = R * 0.86f;
            float x1 = cx + (float) Math.cos(a) * r1, y1 = cy + (float) Math.sin(a) * r1;
            float x2 = cx + (float) Math.cos(a) * r2, y2 = cy + (float) Math.sin(a) * r2;
            tick.setStrokeWidth((quarter ? 2.4f : (major ? 1.8f : 0.9f)) * s);
            tick.setColor(withAlpha(p.clockTick, quarter ? 255 : (major ? 225 : 115)));
            c.drawLine(x1, y1, x2, y2, tick);
        }

        // Subtle decorative hands behind countdown numeral
        Paint hand = new Paint(Paint.ANTI_ALIAS_FLAG);
        hand.setStrokeCap(Paint.Cap.ROUND);
        hand.setColor(withAlpha(p.clockHand, darkClock ? 110 : 120));
        float ha = (float) Math.toRadians((10f + 10f / 60f) * 30f - 90f);
        float ma = (float) Math.toRadians(10f * 6f - 90f);
        hand.setStrokeWidth(2.4f * s);
        c.drawLine(cx, cy, cx + (float) Math.cos(ha) * R * 0.34f, cy + (float) Math.sin(ha) * R * 0.34f, hand);
        hand.setStrokeWidth(1.6f * s);
        c.drawLine(cx, cy, cx + (float) Math.cos(ma) * R * 0.50f, cy + (float) Math.sin(ma) * R * 0.50f, hand);
        Paint hub = new Paint(Paint.ANTI_ALIAS_FLAG);
        hub.setColor(withAlpha(p.clockTick, 180));
        c.drawCircle(cx, cy, 1.9f * s, hub);
        return bmp;
    }

    /* ---------------- note paper ---------------- */

    static Bitmap renderNotePaper(Palette p, int widthDp, int heightDp) {
        float w = Math.max(80f, Math.min(460f, widthDp));
        float h = Math.max(26f, Math.min(240f, heightDp));
        float scale = (float) Math.sqrt(45000f / (w * h));
        scale = Math.max(0.6f, Math.min(2.2f, scale));
        int bw = Math.max(80, Math.min(460, Math.round(w * scale)));
        int bh = Math.max(26, Math.min(240, Math.round(h * scale)));
        float s = Math.min(bw / w, bh / h);
        Bitmap bmp = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);

        float r = ("journal".equals(p.mode) ? 4f : 9f) * s;
        RectF paper = new RectF(0.8f * s, 0.8f * s, bw - 0.8f * s, bh - 0.8f * s);
        int top = blend(p.previewBg, 0xFFFFFFFF, 0.22f);
        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setShader(new LinearGradient(paper.left, paper.top, paper.right, paper.bottom, top, p.previewBg, Shader.TileMode.CLAMP));
        c.drawRoundRect(paper, r, r, fill);

        Path clip = new Path();
        clip.addRoundRect(paper, r, r, Path.Direction.CW);
        c.save();
        c.clipPath(clip);
        float lineGap = 11f * s;
        Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
        line.setStyle(Paint.Style.STROKE);
        line.setStrokeWidth(Math.max(0.7f, 0.8f * s));
        line.setColor(withAlpha(p.previewStroke, "journal".equals(p.mode) ? 150 : 115));
        for (float y = 17f * s; y < bh - 2f * s; y += lineGap) {
            c.drawLine(paper.left, y, paper.right, y, line);
        }
        if ("journal".equals(p.mode)) {
            Paint margin = new Paint(Paint.ANTI_ALIAS_FLAG);
            margin.setStyle(Paint.Style.STROKE);
            margin.setStrokeWidth(Math.max(0.8f, 0.9f * s));
            margin.setColor(withAlpha(p.accent, 120));
            c.drawLine(14f * s, paper.top, 14f * s, paper.bottom, margin);
        } else if ("pink".equals(p.mode)) {
            Paint d = new Paint(Paint.ANTI_ALIAS_FLAG);
            d.setColor(withAlpha(p.accent, 95));
            drawHeart(c, bw - 12f * s, 12f * s, 4.5f * s, d);
        } else if ("dark".equals(p.mode)) {
            Paint glow = new Paint(Paint.ANTI_ALIAS_FLAG);
            glow.setStyle(Paint.Style.STROKE);
            glow.setStrokeWidth(2.6f * s);
            glow.setColor(withAlpha(p.accent, 45));
            c.drawRoundRect(paper, r, r, glow);
        }
        c.restore();

        Paint border = new Paint(Paint.ANTI_ALIAS_FLAG);
        border.setStyle(Paint.Style.STROKE);
        border.setStrokeWidth(Math.max(0.9f, 1.0f * s));
        border.setColor(p.previewStroke);
        c.drawRoundRect(paper, r, r, border);

        float dog = Math.min(11f * s, Math.min(bw, bh) * 0.22f);
        Path ear = new Path();
        ear.moveTo(bw - 0.8f * s - dog, bh - 0.8f * s);
        ear.lineTo(bw - 0.8f * s, bh - 0.8f * s - dog);
        ear.lineTo(bw - 0.8f * s, bh - 0.8f * s);
        ear.close();
        Paint earP = new Paint(Paint.ANTI_ALIAS_FLAG);
        earP.setColor(blend(p.previewBg, p.previewStroke, 0.35f));
        c.drawPath(ear, earP);
        return bmp;
    }

    static Bitmap renderProgress(int pct, int trackArgb, int fillArgb) {
        int bw = 240, bh = 12;
        float r = bh / 2f;
        Bitmap bmp = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(trackArgb);
        c.drawRoundRect(new RectF(0, 0, bw, bh), r, r, p);
        int v = Math.max(0, Math.min(100, pct));
        if (v > 0) {
            float fw = Math.min(bw, Math.max(bh, bw * (v / 100f)));
            p.setColor(fillArgb);
            c.drawRoundRect(new RectF(0, 0, fw, bh), r, r, p);
        }
        return bmp;
    }
}
