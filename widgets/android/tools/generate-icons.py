#!/usr/bin/env python3
"""Generate the M2028 Android launcher + notification icon resources.

Source artwork: repo-root ``icon-512.png`` (black tile, white "AM" glyph).
Run from anywhere (requires Pillow):

    python widgets/android/tools/generate-icons.py

Why this exists
---------------
The old APK reused the full-bleed icon as the adaptive-icon foreground, so the
launcher's 72dp mask cropped the white "AM" glyph (round launchers cut the M
stem and the A foot). Here the glyph is redrawn on the 108dp adaptive canvas at
0.92x -- the requested size reduction plus enough extra margin that the solid
glyph stays inside even a perfect 72dp circular mask -- and the same artwork
is exported as a notification small icon (white silhouette) and large icon.

Outputs (committed under widgets/android/res/):
  mipmap-anydpi-v26/ic_launcher.xml, ic_launcher_round.xml
  values/ic_launcher_background.xml
  raw/keep.xml                       (protects icon names looked up at runtime)
  mipmap-<dpi>/ic_launcher_foreground.png   (adaptive foreground, white on alpha)
  mipmap-<dpi>/ic_launcher.png              (legacy square, 0.95x = 5% smaller)
  mipmap-<dpi>/ic_launcher_round.png        (legacy round / circular mask)
  drawable-<dpi>/ic_stat_m2028.png          (notification small icon)
  drawable-<dpi>/ic_notification_large.png  (notification large icon)
"""

from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[2]
SRC_ICON = REPO_ROOT / "icon-512.png"
RES_DIR = HERE.parent / "res"

# Densities: Android density bucket -> scale factor relative to mdpi (1dp = 1px).
DENSITIES = [
    ("mdpi", 1.0),
    ("hdpi", 1.5),
    ("xhdpi", 2.0),
    ("xxhdpi", 3.0),
    ("xxxhdpi", 4.0),
]

# Adaptive icon layers are 108dp; launchers show the central 72dp (or less with
# a mask). The old full-bleed placement put the glyph at 1.0x of the 108dp
# layer, clipping 4.1% of it on a 72dp circle. 0.95 still clipped ~0.5%;
# 0.92 leaves the whole glyph inside the circle (max radius 35.98dp < 36dp).
ADAPTIVE_GLYPH_SCALE = 0.92
# Legacy square icons never had the 108dp crop, so apply the literal 5% shrink.
LEGACY_SQUARE_GLYPH_SCALE = 0.95
# Legacy round icons mimic the adaptive result: the 72dp circular viewport is
# the whole PNG canvas, so the 108dp scale is multiplied by 108/72 = 1.5.
# 0.90x leaves a small margin inside the circle edge; the glyph is also clipped
# to the circle so no antialias pixel can spill outside the round icon.
ROUND_VIEWPORT_SCALE = 0.90
ROUND_GLYPH_SCALE = ROUND_VIEWPORT_SCALE * (108.0 / 72.0)

# Notification small icon: 24dp canvas with the glyph inside the standard 20dp
# live area. Android tints it, so it must be a white silhouette on alpha.
SMALL_ICON_DP = 24
SMALL_GLYPH_BOX_DP = 20.0
# Notification large icon: 64dp tile with glyph at 80% of the canvas width.
LARGE_ICON_DP = 64
LARGE_GLYPH_SCALE = 1.24
LARGE_CORNER_RADIUS = 0.22

# Luminance cutoff: the faint rounded-tile outline in icon-512.png peaks at 32,
# so values <= 32 are background and > 32 are the antialiased white glyph.
GLYPH_LUMA_FLOOR = 32
# The glyph lives inside this sub-rectangle of the 512px source (isolates it
# from the tile outline regardless of threshold).
GLYPH_BBOX = (85, 165, 425, 347)
# LANCZOS downscaling leaves tiny 1-7/255 ringing halos around high-contrast
# edges; zero those so the icon has clean transparency (and exact, measurable
# bounds for the circle-fit and notification-padding checks).
LANCZOS_ALPHA_FLOOR = 8


def load_glyph_mask():
    """Return a 512x512 'L' mask of the white AM glyph (alpha 0..255)."""
    src = Image.open(SRC_ICON).convert("RGB")
    if src.size != (512, 512):
        raise SystemExit(f"Unexpected {SRC_ICON} size: {src.size} (expected 512x512)")
    px = src.load()
    mask = Image.new("L", (512, 512), 0)
    mp = mask.load()
    x0, y0, x1, y1 = GLYPH_BBOX
    span = 255 - GLYPH_LUMA_FLOOR
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            luma = max(px[x, y])
            if luma > GLYPH_LUMA_FLOOR:
                mp[x, y] = min(255, round((luma - GLYPH_LUMA_FLOOR) * 255 / span))
    return mask


def glyph_on_canvas(mask, canvas_px, src_ratio):
    """Place the glyph centred on a transparent canvas.

    ``src_ratio`` is the size of the full 512px source canvas relative to the
    target canvas (so 0.92 = source shrunk to 92% of the target canvas).
    """
    side = max(1, int(round(canvas_px * src_ratio)))
    resized = mask.resize((side, side), Image.LANCZOS)
    resized = resized.point(lambda v: 0 if v < LANCZOS_ALPHA_FLOOR else v)
    alpha = Image.new("L", (canvas_px, canvas_px), 0)
    off = (canvas_px - side) // 2
    alpha.paste(resized, (off, off))
    layer = Image.new("RGBA", (canvas_px, canvas_px), (255, 255, 255, 0))
    layer.putalpha(alpha)
    return layer


def make_adaptive_foreground(mask, px):
    # White AM silhouette on transparency; the adaptive background supplies black.
    return glyph_on_canvas(mask, px, ADAPTIVE_GLYPH_SCALE)


def make_legacy_square(mask, px):
    bg = Image.new("RGBA", (px, px), (0, 0, 0, 255))
    return Image.alpha_composite(bg, glyph_on_canvas(mask, px, LEGACY_SQUARE_GLYPH_SCALE))


def antialiased_mask(px, draw_fn, ss=4):
    big = Image.new("L", (px * ss, px * ss), 0)
    draw_fn(ImageDraw.Draw(big), px * ss)
    return big.resize((px, px), Image.LANCZOS)


def make_legacy_round(mask, px):
    circle = antialiased_mask(px, lambda d, n: d.ellipse((0, 0, n - 1, n - 1), fill=255))
    out = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    black = Image.new("RGBA", (px, px), (0, 0, 0, 255))
    out.paste(black, (0, 0), circle)
    out = Image.alpha_composite(out, glyph_on_canvas(mask, px, ROUND_GLYPH_SCALE))
    # Clip the glyph (including its antialiased edges) to the round icon mask.
    r, g, b, a = out.split()
    a = ImageChops.multiply(a, circle)
    return Image.merge("RGBA", (r, g, b, a))


def make_notification_small(mask, px):
    # Glyph width == SMALL_GLYPH_BOX_DP of the 24dp canvas => source scale:
    # glyph occupies 329/512 of the source canvas width.
    return glyph_on_canvas(mask, px, (SMALL_GLYPH_BOX_DP / SMALL_ICON_DP) / (329.0 / 512.0))


def make_notification_large(mask, px):
    radius = LARGE_CORNER_RADIUS * px
    tile = antialiased_mask(
        px,
        lambda d, n: d.rounded_rectangle((0, 0, n - 1, n - 1), radius=radius * (n / px), fill=255),
    )
    out = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    black = Image.new("RGBA", (px, px), (0, 0, 0, 255))
    out.paste(black, (0, 0), tile)
    return Image.alpha_composite(out, glyph_on_canvas(mask, px, LARGE_GLYPH_SCALE))


ADAPTIVE_XML = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
"""

BACKGROUND_XML = """<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#000000</color>
</resources>
"""

# Runtime lookup by name (Capacitor LocalNotifications passes "ic_stat_m2028" /
# "ic_notification_large" to Resources.getIdentifier), so the release resource
# shrinker cannot see these references and would strip them without tools:keep.
KEEP_XML = """<?xml version="1.0" encoding="utf-8"?>
<resources xmlns:tools="http://schemas.android.com/tools"
    tools:keep="@drawable/ic_stat_m2028,@drawable/ic_notification_large" />
"""


def save_png(img, folder, name):
    target = RES_DIR / folder
    target.mkdir(parents=True, exist_ok=True)
    path = target / f"{name}.png"
    img.save(path, "PNG", optimize=True)
    return path


def main():
    mask = load_glyph_mask()
    written = []

    for name, density in DENSITIES:
        folder = f"mipmap-{name}"
        fg_px = int(round(108 * density))
        legacy_px = int(round(48 * density))
        written.append(save_png(make_adaptive_foreground(mask, fg_px), folder, "ic_launcher_foreground"))
        written.append(save_png(make_legacy_square(mask, legacy_px), folder, "ic_launcher"))
        written.append(save_png(make_legacy_round(mask, legacy_px), folder, "ic_launcher_round"))

    for name, density in DENSITIES:
        folder = f"drawable-{name}"
        written.append(save_png(make_notification_small(mask, int(round(SMALL_ICON_DP * density))), folder, "ic_stat_m2028"))
        written.append(save_png(make_notification_large(mask, int(round(LARGE_ICON_DP * density))), folder, "ic_notification_large"))

    texts = {
        RES_DIR / "mipmap-anydpi-v26" / "ic_launcher.xml": ADAPTIVE_XML,
        RES_DIR / "mipmap-anydpi-v26" / "ic_launcher_round.xml": ADAPTIVE_XML,
        RES_DIR / "values" / "ic_launcher_background.xml": BACKGROUND_XML,
        RES_DIR / "raw" / "keep.xml": KEEP_XML,
    }
    for path, content in texts.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
        written.append(path)

    for path in written:
        print("wrote", path.relative_to(REPO_ROOT))


if __name__ == "__main__":
    main()
