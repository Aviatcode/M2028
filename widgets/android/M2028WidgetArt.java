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
 * Pure-Canvas widget artwork for the 4 M2028 themes (White / Girl / Black / Journal)
 * and the 5 home-screen widgets: pomodoro, tasks, habits, dailycheck, notes.
 * Every bitmap is kept small (well under the RemoteViews binder budget).
 */
final class M2028WidgetArt {

    private M2028WidgetArt() {}

    static final class Palette {
        String mode = "dark";
        String label = "Black Mode";
        String glass = "translucent";
        boolean isLight = false;
        int cardAlpha = 242;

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
            p.bg = 0xFFF2FBF8; p.surface = 0xFFFFFFFF; p.rowBg = 0xFFE8F5F0; p.rowDoneBg = 0xFFCFEFE4;
            p.stroke = 0xFFC4E4DA; p.ink = 0xFF122C25; p.muted = 0xFF5B7B72; p.accent = 0xFF0E9C84;
            p.onAccent = 0xFFFFFFFF; p.accentSoft = 0xFFD6F2E8; p.inputBg = 0xFFFFFFFF; p.inputStroke = 0xFFB8DCD1;
            p.previewBg = 0xFFE3F3FF; p.previewInk = 0xFF1D3A52; p.previewStroke = 0xFFB5D8F0;
            p.decor = 0xFF0E9C84; p.decor2 = 0xFF7FD3C1; p.decor3 = 0xFFB8E6DB;
        } else if ("pink".equals(mode)) {
            p.mode = "pink";
            p.label = "Girl Mode";
            p.isLight = true;
            p.bg = 0xFFFFD6E6; p.surface = 0xFFFFEAF2; p.rowBg = 0xFFFFCDE1; p.rowDoneBg = 0xFFFFC0DA;
            p.stroke = 0xFFFF9BC3; p.ink = 0xFF4A1D37; p.muted = 0xFF945274; p.accent = 0xFFE8478F;
            p.onAccent = 0xFFFFFFFF; p.accentSoft = 0xFFFFC4DD; p.inputBg = 0xFFFFF5FA; p.inputStroke = 0xFFFFB0CE;
            p.previewBg = 0xFFFFF2C6; p.previewInk = 0xFF593927; p.previewStroke = 0xFFF0D08A;
            p.decor = 0xFFFFFFFF; p.decor2 = 0xFFFF7FB2; p.decor3 = 0xFFFFE27A;
        } else if ("journal".equals(mode)) {
            p.mode = "journal";
            p.label = "Journal Mode";
            p.isLight = true;
            p.bg = 0xFFF6ECD6; p.surface = 0xFFFCF4E2; p.rowBg = 0xFFEFE1C4; p.rowDoneBg = 0xFFE8D4AD;
            p.stroke = 0xFFC8A56B; p.ink = 0xFF3E2B1C; p.muted = 0xFF896E54; p.accent = 0xFFA45E2E;
            p.onAccent = 0xFFFFF8E9; p.accentSoft = 0xFFEBD6B0; p.inputBg = 0xFFFFF9EC; p.inputStroke = 0xFFC9A97A;
            p.previewBg = 0xFFFBF0CE; p.previewInk = 0xFF4B3724; p.previewStroke = 0xFFD6BA86;
            p.decor = 0xFFB58A55; p.decor2 = 0xFFD7C096; p.decor3 = 0xFFC99A4E;
        } else {
            p.mode = "dark";
            p.label = "Black Mode";
            p.isLight = false;
            p.bg = 0xFF070A0E; p.surface = 0xFF0B1218; p.rowBg = 0xFF0E1A22; p.rowDoneBg = 0xFF0C2930;
            p.stroke = 0xFF1C7E93; p.ink = 0xFFEAF6FA; p.muted = 0xFF7E9DA9; p.accent = 0xFF22D3E6;
            p.onAccent = 0xFF031A1F; p.accentSoft = 0xFF0D3039; p.inputBg = 0xFF091117; p.inputStroke = 0xFF1D5362;
            p.previewBg = 0xFF10212B; p.previewInk = 0xFFD8ECF2; p.previewStroke = 0xFF2B7E94;
            p.decor = 0xFF22D3E6; p.decor2 = 0xFF175968; p.decor3 = 0xFF0E3A45;
        }
    }

    private static void applyClockColors(Palette p) {
        if ("pink".equals(p.mode)) {
            p.clockFace = 0xFFFFF9FC; p.clockFaceEdge = 0xFFFFDCEC;
            p.clockTick = p.accent; p.clockHand = p.accent; p.clockInk = 0xFF4A1D37;
        } else if ("journal".equals(p.mode)) {
            p.clockFace = 0xFFFFFAF0; p.clockFaceEdge = 0xFFF0E0C0;
            p.clockTick = p.accent; p.clockHand = p.accent; p.clockInk = 0xFF3E2B1C;
        } else {
            p.clockFace = 0xFF2A1B10; p.clockFaceEdge = 0xFF090807;
            p.clockTick = 0xFFF2A65A; p.clockHand = 0xFFF2A65A; p.clockInk = 0xFFF8EEE0;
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
        p.cardAlpha = "opaque".equals(p.glass) ? 255 : ("transparent".equals(p.glass) ? 214 : 242);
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
        c.drawLine(cx - size, cy, cx + size, cy, paint);
        c.drawLine(cx, cy - size, cx, cy + size, paint);
        c.drawLine(cx - size * 0.45f, cy - size * 0.45f, cx + size * 0.45f, cy + size * 0.45f, paint);
        c.drawLine(cx - size * 0.45f, cy + size * 0.45f, cx + size * 0.45f, cy - size * 0.45f, paint);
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
        stripe.setColor(withAlpha(0xFFFFFFFF, 34));
        stripe.setStrokeWidth(Math.max(0.7f, h * 0.085f));
        for (float x = r.left + h * 0.3f; x < r.right; x += h * 0.38f) {
            c.drawLine(x, r.top, x - h * 0.35f, r.bottom, stripe);
        }
        Paint edge = new Paint(Paint.ANTI_ALIAS_FLAG);
        edge.setStyle(Paint.Style.STROKE);
        edge.setStrokeWidth(Math.max(0.6f, h * 0.07f));
        edge.setColor(withAlpha(0xFF8A6A42, 55));
        c.drawRect(r, edge);
        c.restore();
    }

    private static Path paperPath(RectF r, float rad, float s, float seed) {
        Path p = new Path();
        float amp = 0.75f * s;
        int n = 8;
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
        float w = Math.max(110f, Math.min(520f, widthDp));
        float h = Math.max(90f, Math.min(420f, heightDp));
        // Cap total pixels so the bitmap stays well under the ~1 MB RemoteViews binder
        // budget even for a tablet-sized, freely resized widget. Very large widgets render
        // slightly below 1x and are upscaled by the ImageView instead of risking a
        // TransactionTooLargeException.
        float scale = (float) Math.sqrt(130000f / (w * h));
        scale = Math.max(0.5f, Math.min(2.4f, scale));
        int bw = Math.max(96, Math.min(520, Math.round(w * scale)));
        int bh = Math.max(78, Math.min(420, Math.round(h * scale)));
        float s = Math.min(bw / w, bh / h);
        Bitmap bmp = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        if ("pink".equals(p.mode)) drawPink(c, p, bw, bh, s);
        else if ("journal".equals(p.mode)) drawJournal(c, p, bw, bh, s, kind);
        else if ("light".equals(p.mode)) drawLight(c, p, bw, bh, s, kind);
        else drawDark(c, p, bw, bh, s);
        return bmp;
    }

    private static void drawLight(Canvas c, Palette p, int bw, int bh, float s, String kind) {
        float inset = 1.2f * s;
        float r = 20f * s;
        RectF card = new RectF(inset, inset, bw - inset, bh - inset);
        Path clip = new Path();
        clip.addRoundRect(card, r, r, Path.Direction.CW);
        int top = blend(p.surface, 0xFFFFFFFF, 0.35f);
        int bot = blend(p.surface, p.rowBg, 0.35f);
        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setShader(new LinearGradient(card.left, card.top, card.right, card.bottom,
                withAlpha(top, p.cardAlpha), withAlpha(bot, p.cardAlpha), Shader.TileMode.CLAMP));
        c.drawRoundRect(card, r, r, fill);
        c.save();
        c.clipPath(clip);
        Paint blob = new Paint(Paint.ANTI_ALIAS_FLAG);
        blob.setColor(withAlpha(p.accent, 20));
        c.drawCircle(card.right - 12f * s, card.top + 6f * s, 42f * s, blob);
        blob.setColor(withAlpha(p.accent, 14));
        c.drawCircle(card.left + 6f * s, card.bottom - 4f * s, 36f * s, blob);
        Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
        dot.setColor(withAlpha(p.accent, 105));
        c.drawCircle(card.right - 12f * s, card.top + 16f * s, 1.5f * s, dot);
        c.drawCircle(card.right - 17f * s, card.top + 12f * s, 1.1f * s, dot);
        c.drawCircle(card.right - 9f * s, card.top + 21f * s, 1.1f * s, dot);
        if ("pomodoro".equals(kind)) {
            float cx = bw * 0.5f, cy = bh * 0.46f, rad = Math.min(bw, bh) * 0.40f;
            Paint glow = new Paint(Paint.ANTI_ALIAS_FLAG);
            glow.setShader(new RadialGradient(cx, cy, rad, new int[]{ withAlpha(p.accent, 24), withAlpha(p.accent, 0) }, null, Shader.TileMode.CLAMP));
            c.drawCircle(cx, cy, rad, glow);
        }
        c.restore();
        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(Math.max(1.1f, 1.2f * s));
        stroke.setColor(p.stroke);
        c.drawRoundRect(card, r, r, stroke);
    }

    private static void drawPinkPattern(Canvas c, Palette p, int bw, int bh, float s, int alpha) {
        Paint d = new Paint(Paint.ANTI_ALIAS_FLAG);
        d.setStyle(Paint.Style.FILL);
        for (int i = 0; i < 20; i++) {
            float fx = frac(i * 0.6180339f + 0.17f);
            float fy = frac(i * 0.3819660f + 0.29f);
            float x = (0.05f + fx * 0.90f) * bw;
            float y = (0.07f + fy * 0.86f) * bh;
            int col = (i % 3 == 0) ? p.decor3 : ((i % 3 == 1) ? 0xFFFFFFFF : p.decor2);
            d.setColor(withAlpha(col, alpha));
            if (i % 4 == 0) drawHeart(c, x, y, (2.8f + (i % 3) * 0.7f) * s, d);
            else if (i % 4 == 1) c.drawCircle(x, y, (1.3f + (i % 2) * 0.6f) * s, d);
            else drawStar(c, x, y, (3.0f + (i % 3) * 0.5f) * s, (1.25f + (i % 2) * 0.3f) * s, 5, d);
        }
    }

    private static void drawPink(Canvas c, Palette p, int bw, int bh, float s) {
        float inset = 1.3f * s;
        float r = 21f * s;
        RectF card = new RectF(inset, inset, bw - inset, bh - inset);
        Path clip = new Path();
        clip.addRoundRect(card, r, r, Path.Direction.CW);
        int top = blend(p.surface, 0xFFFFFFFF, 0.25f);
        int bot = blend(p.surface, p.accent, 0.10f);
        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setShader(new LinearGradient(card.left, card.top, card.right, card.bottom,
                withAlpha(top, p.cardAlpha), withAlpha(bot, p.cardAlpha), Shader.TileMode.CLAMP));
        c.drawRoundRect(card, r, r, fill);

        c.save();
        c.clipPath(clip);
        float cx = bw * 0.5f, cy = bh * 0.45f, gr = Math.max(bw, bh) * 0.6f;
        Paint glow = new Paint(Paint.ANTI_ALIAS_FLAG);
        glow.setShader(new RadialGradient(cx, cy, gr, new int[]{ withAlpha(0xFFFFFFFF, 115), withAlpha(0xFFFFFFFF, 0) }, null, Shader.TileMode.CLAMP));
        c.drawCircle(cx, cy, gr, glow);

        drawPinkPattern(c, p, bw, bh, s, 60);

        Paint heart = new Paint(Paint.ANTI_ALIAS_FLAG);
        heart.setStyle(Paint.Style.FILL);
        heart.setColor(withAlpha(p.decor, 200));
        drawHeart(c, bw - 15f * s, 15f * s, 8.5f * s, heart);
        heart.setColor(withAlpha(p.decor2, 160));
        drawHeart(c, 13f * s, bh - 14f * s, 7.5f * s, heart);
        heart.setColor(withAlpha(p.decor2, 150));
        drawHeart(c, bw - 12f * s, bh - 14f * s, 6.5f * s, heart);
        heart.setColor(withAlpha(0xFFFFFFFF, 195));
        drawHeart(c, bw - 25f * s, 25f * s, 4.0f * s, heart);

        Paint star = new Paint(Paint.ANTI_ALIAS_FLAG);
        star.setStyle(Paint.Style.FILL);
        star.setColor(withAlpha(p.decor3, 225));
        drawStar(c, 16f * s, 15f * s, 6.2f * s, 2.7f * s, 5, star);
        drawStar(c, bw - 21f * s, bh * 0.52f, 4.8f * s, 2.1f * s, 5, star);
        star.setColor(withAlpha(0xFFFFFFFF, 210));
        drawStar(c, bw - 10f * s, bh - 27f * s, 4.2f * s, 1.9f * s, 5, star);

        Paint spark = new Paint(Paint.ANTI_ALIAS_FLAG);
        spark.setColor(withAlpha(p.accent, 160));
        spark.setStrokeWidth(1.2f * s);
        spark.setStrokeCap(Paint.Cap.ROUND);
        drawSparkle(c, bw * 0.5f, 8f * s, 4.2f * s, spark);
        drawSparkle(c, 9f * s, bh * 0.42f, 3.6f * s, spark);

        Paint fl = new Paint(Paint.ANTI_ALIAS_FLAG);
        fl.setStyle(Paint.Style.FILL);
        fl.setColor(withAlpha(p.decor, 215));
        drawFlower(c, 24f * s, bh - 22f * s, 3.2f * s, fl);
        fl.setColor(withAlpha(p.decor3, 235));
        c.drawCircle(24f * s, bh - 22f * s, 1.7f * s, fl);
        c.restore();

        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(Math.max(1.3f, 1.5f * s));
        stroke.setColor(p.stroke);
        c.drawRoundRect(card, r, r, stroke);
        Paint inner = new Paint(Paint.ANTI_ALIAS_FLAG);
        inner.setStyle(Paint.Style.STROKE);
        inner.setStrokeWidth(Math.max(0.8f, 0.9f * s));
        inner.setColor(withAlpha(0xFFFFFFFF, 150));
        float in = 2.2f * s;
        RectF insetRect = new RectF(card.left + in, card.top + in, card.right - in, card.bottom - in);
        float ir = Math.max(0f, r - in);
        c.drawRoundRect(insetRect, ir, ir, inner);
    }

    private static void drawDark(Canvas c, Palette p, int bw, int bh, float s) {
        float inset = 2.2f * s;
        float r = 21f * s;
        RectF card = new RectF(inset, inset, bw - inset, bh - inset);
        Path clip = new Path();
        clip.addRoundRect(card, r, r, Path.Direction.CW);
        int top = blend(p.surface, 0xFF000000, 0.20f);
        int bot = blend(0xFF05090D, p.surface, 0.35f);

        Paint glow = new Paint(Paint.ANTI_ALIAS_FLAG);
        glow.setStyle(Paint.Style.STROKE);
        glow.setColor(withAlpha(p.accent, 36));
        glow.setStrokeWidth(5.0f * s);
        c.drawRoundRect(card, r, r, glow);
        glow.setColor(withAlpha(p.accent, 72));
        glow.setStrokeWidth(2.4f * s);
        c.drawRoundRect(card, r, r, glow);

        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setShader(new LinearGradient(card.left, card.top, card.right, card.bottom,
                withAlpha(top, p.cardAlpha), withAlpha(bot, p.cardAlpha), Shader.TileMode.CLAMP));
        c.drawRoundRect(card, r, r, fill);

        c.save();
        c.clipPath(clip);
        Paint g = new Paint(Paint.ANTI_ALIAS_FLAG);
        float gx = card.right - 10f * s, gy = card.top + 8f * s, gr = Math.max(bw, bh) * 0.55f;
        g.setShader(new RadialGradient(gx, gy, gr, new int[]{ withAlpha(p.accent, 48), withAlpha(p.accent, 0) }, null, Shader.TileMode.CLAMP));
        c.drawCircle(gx, gy, gr, g);
        float gx2 = card.left + 8f * s, gy2 = card.bottom - 6f * s, gr2 = Math.max(bw, bh) * 0.45f;
        g.setShader(new RadialGradient(gx2, gy2, gr2, new int[]{ withAlpha(p.accent, 28), withAlpha(p.accent, 0) }, null, Shader.TileMode.CLAMP));
        c.drawCircle(gx2, gy2, gr2, g);
        Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
        dot.setColor(withAlpha(p.accent, 22));
        float step = 13f * s;
        for (float y = card.top + 8f * s; y < card.bottom; y += step) {
            for (float x = card.left + 8f * s; x < card.right; x += step) {
                c.drawCircle(x, y, 0.8f * s, dot);
            }
        }
        c.restore();

        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(Math.max(1.2f, 1.3f * s));
        stroke.setColor(blend(p.stroke, p.accent, 0.35f));
        c.drawRoundRect(card, r, r, stroke);
    }

    private static void drawJournal(Canvas c, Palette p, int bw, int bh, float s, String kind) {
        float inset = 3.0f * s;
        RectF card = new RectF(inset + 1.2f * s, inset + 1.4f * s, bw - inset - 0.6f * s, bh - inset - 0.8f * s);
        float r = 8f * s;
        RectF shade = new RectF(card.left + 1.8f * s, card.top + 2.0f * s, card.right + 1.8f * s, card.bottom + 2.0f * s);
        Paint sh = new Paint(Paint.ANTI_ALIAS_FLAG);
        sh.setColor(withAlpha(0xFF4A3219, 60));
        c.drawRoundRect(shade, r, r, sh);

        Path paper = paperPath(card, r, s, 1.7f + bw * 0.01f + bh * 0.02f);
        int top = blend(p.surface, 0xFFFFFBF2, 0.45f);
        int bot = blend(p.surface, p.rowBg, 0.40f);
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
        for (int i = 0; i < 70; i++) {
            float x = card.left + rnd.nextFloat() * card.width();
            float y = card.top + rnd.nextFloat() * card.height();
            float len = (2.2f + rnd.nextFloat() * 6.5f) * s;
            fiber.setColor(withAlpha(0xFF8A6A42, 12 + rnd.nextInt(16)));
            c.drawLine(x, y, x + len, y + (rnd.nextFloat() - 0.5f) * 1.6f * s, fiber);
        }
        Paint stain = new Paint(Paint.ANTI_ALIAS_FLAG);
        stain.setColor(withAlpha(p.stroke, 18));
        c.drawCircle(card.left + card.width() * 0.82f, card.top + card.height() * 0.78f, 26f * s, stain);
        c.drawCircle(card.left + card.width() * 0.16f, card.top + card.height() * 0.22f, 18f * s, stain);
        c.restore();

        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(Math.max(1f, 1.05f * s));
        stroke.setColor(withAlpha(p.stroke, 190));
        c.drawPath(paper, stroke);

        Paint doodle = new Paint(Paint.ANTI_ALIAS_FLAG);
        doodle.setStyle(Paint.Style.STROKE);
        doodle.setStrokeWidth(Math.max(0.9f, 1.0f * s));
        doodle.setStrokeJoin(Paint.Join.ROUND);
        doodle.setColor(withAlpha(p.accent, 150));
        drawStarOutline(c, bw - 22f * s, 23f * s, 5.0f * s, 2.2f * s, doodle);
        drawStarOutline(c, 21f * s, bh - 26f * s, 4.4f * s, 1.9f * s, doodle);

        drawTape(c, card.right - 18f * s, card.top + 3.5f * s, 30f * s, 9f * s, 32f, withAlpha(0xFFE9D9AE, 205));
        if ("notes".equals(kind)) {
            drawTape(c, card.right - 19f * s, card.bottom - 4f * s, 26f * s, 9f * s, -22f, withAlpha(0xFFE3D2A4, 195));
        } else {
            drawTape(c, card.left + 19f * s, card.bottom - 4f * s, 25f * s, 9f * s, -26f, withAlpha(0xFFE9D9AE, 185));
            drawTape(c, card.right - 19f * s, card.bottom - 4f * s, 23f * s, 8f * s, 22f, withAlpha(0xFFE3D2A4, 175));
        }
    }

    /* ---------------- clock face ---------------- */

    static Bitmap renderClock(Palette p, int remainingSec, int phaseSec) {
        int size = 156;
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        float s = size / 100f;
        float cx = size / 2f, cy = size / 2f;
        float R = 44f * s;
        boolean darkClock = !("pink".equals(p.mode) || "journal".equals(p.mode));

        if (darkClock) {
            Paint glow = new Paint(Paint.ANTI_ALIAS_FLAG);
            glow.setStyle(Paint.Style.STROKE);
            glow.setColor(withAlpha(p.accent, 40));
            glow.setStrokeWidth(5f * s);
            c.drawCircle(cx, cy, R, glow);
        }
        Paint face = new Paint(Paint.ANTI_ALIAS_FLAG);
        face.setShader(new RadialGradient(cx, cy * 0.94f, R, new int[]{ p.clockFace, p.clockFaceEdge },
                new float[]{ 0.15f, 1f }, Shader.TileMode.CLAMP));
        c.drawCircle(cx, cy, R, face);

        Paint rimm = new Paint(Paint.ANTI_ALIAS_FLAG);
        rimm.setStyle(Paint.Style.STROKE);
        rimm.setStrokeWidth(1.1f * s);
        rimm.setColor(withAlpha(p.clockTick, darkClock ? 100 : 90));
        c.drawCircle(cx, cy, R * 0.86f, rimm);

        Paint ring = new Paint(Paint.ANTI_ALIAS_FLAG);
        ring.setStyle(Paint.Style.STROKE);
        ring.setStrokeWidth(2.6f * s);
        ring.setColor(p.accent);
        c.drawCircle(cx, cy, R - 0.2f * s, ring);

        float frac = phaseSec > 0 ? Math.max(0f, Math.min(1f, remainingSec / (float) phaseSec)) : 1f;
        Paint arc = new Paint(Paint.ANTI_ALIAS_FLAG);
        arc.setStyle(Paint.Style.STROKE);
        arc.setStrokeWidth(3.2f * s);
        arc.setStrokeCap(Paint.Cap.ROUND);
        arc.setColor(darkClock ? blend(p.clockTick, p.accent, 0.35f) : p.accent);
        RectF oval = new RectF(cx - R * 0.93f, cy - R * 0.93f, cx + R * 0.93f, cy + R * 0.93f);
        c.drawArc(oval, -90f, Math.max(3f, 360f * frac), false, arc);

        Paint tick = new Paint(Paint.ANTI_ALIAS_FLAG);
        tick.setStrokeCap(Paint.Cap.ROUND);
        for (int i = 0; i < 60; i++) {
            boolean major = i % 5 == 0;
            double a = Math.toRadians(i * 6.0 - 90.0);
            float r1 = R * (major ? 0.74f : 0.79f);
            float r2 = R * 0.86f;
            float x1 = cx + (float) Math.cos(a) * r1, y1 = cy + (float) Math.sin(a) * r1;
            float x2 = cx + (float) Math.cos(a) * r2, y2 = cy + (float) Math.sin(a) * r2;
            tick.setStrokeWidth((major ? 1.9f : 0.9f) * s);
            tick.setColor(withAlpha(p.clockTick, major ? 235 : 125));
            c.drawLine(x1, y1, x2, y2, tick);
        }

        Paint hand = new Paint(Paint.ANTI_ALIAS_FLAG);
        hand.setStrokeCap(Paint.Cap.ROUND);
        hand.setColor(withAlpha(p.clockHand, darkClock ? 135 : 170));
        float ha = (float) Math.toRadians((10f + 10f / 60f) * 30f - 90f);
        float ma = (float) Math.toRadians(10f * 6f - 90f);
        hand.setStrokeWidth(2.6f * s);
        c.drawLine(cx, cy, cx + (float) Math.cos(ha) * R * 0.34f, cy + (float) Math.sin(ha) * R * 0.34f, hand);
        hand.setStrokeWidth(1.8f * s);
        c.drawLine(cx, cy, cx + (float) Math.cos(ma) * R * 0.52f, cy + (float) Math.sin(ma) * R * 0.52f, hand);
        Paint hub = new Paint(Paint.ANTI_ALIAS_FLAG);
        hub.setColor(withAlpha(p.clockTick, 190));
        c.drawCircle(cx, cy, 1.7f * s, hub);
        return bmp;
    }

    /* ---------------- note paper ---------------- */

    static Bitmap renderNotePaper(Palette p, int widthDp, int heightDp) {
        float w = Math.max(80f, Math.min(460f, widthDp));
        float h = Math.max(26f, Math.min(240f, heightDp));
        // Same binder-budget cap as renderBackground: at most ~45k pixels (~180 KB).
        float scale = (float) Math.sqrt(45000f / (w * h));
        scale = Math.max(0.6f, Math.min(2.2f, scale));
        int bw = Math.max(80, Math.min(460, Math.round(w * scale)));
        int bh = Math.max(26, Math.min(240, Math.round(h * scale)));
        float s = Math.min(bw / w, bh / h);
        Bitmap bmp = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);

        float r = ("journal".equals(p.mode) ? 4f : 9f) * s;
        RectF paper = new RectF(0.8f * s, 0.8f * s, bw - 0.8f * s, bh - 0.8f * s);
        int top = blend(p.previewBg, 0xFFFFFFFF, 0.20f);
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
