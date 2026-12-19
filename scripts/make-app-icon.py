#!/usr/bin/env python3
"""从 public/logo.png 生成 PJPC App 图标（Android mipmap 全套 + 预览图）。

背景用 logo 自带的白底（#FFFFFF），自适应图标背景色也写 #FFFFFF；
换 logo 之后重跑一次这个脚本即可（图标只有这一个来源，别在别处另画）。

用法：python3 scripts/make-app-icon.py
"""
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
LOGO = ROOT / "public/logo.png"
RES = ROOT / "mobile/android/app/src/main/res"
PREVIEW = ROOT / "mobile/icon-preview.png"

LEGACY = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
ADAPTIVE = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}

# 启动画面（2026-12-19：之前还是 Capacitor 默认的蓝色图标，一并换成 logo）
SPLASH = {
    "drawable": (480, 320),
    "drawable-land-mdpi": (480, 320),
    "drawable-land-hdpi": (800, 480),
    "drawable-land-xhdpi": (1280, 720),
    "drawable-land-xxhdpi": (1600, 960),
    "drawable-land-xxxhdpi": (1920, 1280),
    "drawable-port-mdpi": (320, 480),
    "drawable-port-hdpi": (480, 800),
    "drawable-port-xhdpi": (720, 1280),
    "drawable-port-xxhdpi": (960, 1600),
    "drawable-port-xxxhdpi": (1280, 1920),
}
SPLASH_FRAC = 0.34

# 比例照 12-02 已发布的图标逐像素反推（向下取整，普通/前景 跟线上图标逐像素一致）
LEGACY_FRAC = 0.84
ROUND_FRAC = 0.79
FOREGROUND_FRAC = 0.60


def load_logo() -> Image.Image:
    """logo 压到白底上，保证不透明（logo 本身就是白底）。"""
    im = Image.open(LOGO).convert("RGBA")
    flat = Image.new("RGBA", im.size, (255, 255, 255, 255))
    flat.alpha_composite(im)
    return flat


def _paste_logo(canvas: Image.Image, logo: Image.Image, size: int, frac: float) -> None:
    s = max(1, int(size * frac))
    canvas.alpha_composite(logo.resize((s, s), Image.LANCZOS), ((size - s) // 2, (size - s) // 2))


def square_icon(logo: Image.Image, size: int) -> Image.Image:
    """普通图标：白底方块（Android 自己切圆角）。"""
    base = Image.new("RGBA", (size, size), (255, 255, 255, 255))
    _paste_logo(base, logo, size, LEGACY_FRAC)
    return base


def round_icon(logo: Image.Image, size: int) -> Image.Image:
    """圆形图标：白圆 + logo，圆外透明。"""
    base = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(base).ellipse((0, 0, size - 1, size - 1), fill=(255, 255, 255, 255))
    _paste_logo(base, logo, size, ROUND_FRAC)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    base.putalpha(ImageChops.multiply(base.getchannel("A"), mask))
    return base


def foreground_icon(logo: Image.Image, size: int) -> Image.Image:
    """自适应图标前景：透明底 + 居中 logo（背景色由 ic_launcher_background 提供）。"""
    base = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    _paste_logo(base, logo, size, FOREGROUND_FRAC)
    return base


def splash_image(logo: Image.Image, w: int, h: int) -> Image.Image:
    """启动画面：白底 + 居中 logo（取短边 34%）。"""
    base = Image.new("RGB", (w, h), (255, 255, 255))
    s = max(1, int(min(w, h) * SPLASH_FRAC))
    base.paste(logo.resize((s, s), Image.LANCZOS), ((w - s) // 2, (h - s) // 2), logo.resize((s, s), Image.LANCZOS))
    return base


def main() -> None:
    logo = load_logo()
    for density, px in LEGACY.items():
        out = RES / f"mipmap-{density}"
        out.mkdir(parents=True, exist_ok=True)
        square_icon(logo, px).save(out / "ic_launcher.png")
        round_icon(logo, px).save(out / "ic_launcher_round.png")
        foreground_icon(logo, ADAPTIVE[density]).save(out / "ic_launcher_foreground.png")
        print(f"{density}: legacy {px}px · adaptive {ADAPTIVE[density]}px")

    (RES / "values/ic_launcher_background.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
        '    <!-- 白底：和新 logo 自带的白背景一致，避免自适应图标外圈出现深色方框 -->\n'
        '    <color name="ic_launcher_background">#FFFFFF</color>\n</resources>\n',
        encoding="utf-8",
    )
    print("背景色 → #FFFFFF")

    for folder, (w, h) in SPLASH.items():
        out = RES / folder
        out.mkdir(parents=True, exist_ok=True)
        splash_image(logo, w, h).save(out / "splash.png")
    print(f"启动画面: {len(SPLASH)} 张")

    square_icon(logo, 512).save(PREVIEW)
    print("预览:", PREVIEW)


if __name__ == "__main__":
    main()
