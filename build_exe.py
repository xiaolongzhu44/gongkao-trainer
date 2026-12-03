"""Build standalone Windows single-file .exe for GongKao Master (公考基本功刷题助手)."""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT_DIR = Path(__file__).resolve().parent
BUILD_DIR = ROOT_DIR / "build"
DIST_DIR = ROOT_DIR / "dist"
EXE_NAME = "公考基本功刷题助手"
ICON_PATH = BUILD_DIR / "app_icon.ico"


def generate_icon(icon_path: Path) -> Path:
    """Generate a refined scholar-indigo & warm-gold stamp icon (.ico) via Pillow."""
    icon_path.parent.mkdir(parents=True, exist_ok=True)
    size = 256
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Outer scholar-indigo rounded square
    indigo = (35, 71, 133, 255)      # #234785
    indigo_dark = (23, 49, 96, 255)  # #173160
    gold = (212, 163, 72, 255)       # #d4a348
    ivory = (247, 246, 242, 255)     # #f7f6f2
    cinnabar = (200, 62, 55, 255)    # #c83e37

    draw.rounded_rectangle([12, 12, 244, 244], radius=44, fill=indigo)
    # Subtle inner border in warm gold
    draw.rounded_rectangle([24, 24, 232, 232], radius=34, outline=gold, width=6)
    draw.rounded_rectangle([36, 36, 220, 220], radius=24, fill=indigo_dark)

    # Try Windows Chinese font for crisp "公" stamp glyph, fallback to geometric scholar crest
    font = None
    for font_candidate in (
        r"C:\Windows\Fonts\msyhbd.ttc",
        r"C:\Windows\Fonts\simhei.ttf",
        r"C:\Windows\Fonts\simsun.ttc",
    ):
        if Path(font_candidate).is_file():
            try:
                font = ImageFont.truetype(font_candidate, 128)
                break
            except Exception:
                continue

    if font is not None:
        text = "公"
        bbox = draw.textbbox((0, 0), text, font=font)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        tx = (size - tw) / 2 - bbox[0]
        ty = (size - th) / 2 - bbox[1] - 4
        draw.text((tx, ty), text, fill=ivory, font=font)
    else:
        # Geometric open-book & seal fallback
        draw.polygon([(64, 175), (128, 72), (192, 175)], outline=ivory, width=10)
        draw.line([(86, 145), (170, 145)], fill=gold, width=10)

    # Small cinnabar scholar seal dot at bottom-right corner
    draw.rounded_rectangle([176, 176, 214, 214], radius=8, fill=cinnabar, outline=gold, width=3)
    draw.ellipse([190, 190, 200, 200], fill=ivory)

    sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)]
    img.save(icon_path, format="ICO", sizes=sizes)
    return icon_path


def _has_pywebview() -> bool:
    try:
        import webview  # noqa: F401
        return True
    except Exception:
        return False


def build_exe(include_pywebview: bool = True) -> Path:
    data_dir = ROOT_DIR / "data"
    frontend_dir = ROOT_DIR / "frontend"
    if not data_dir.is_dir():
        raise FileNotFoundError(f"Missing data directory: {data_dir}")
    if not frontend_dir.is_dir():
        raise FileNotFoundError(f"Missing frontend directory: {frontend_dir}")

    icon_file = generate_icon(ICON_PATH)
    sep = ";" if os.name == "nt" else ":"

    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--onefile",
        "--windowed",
        "--clean",
        "--noconfirm",
        f"--name={EXE_NAME}",
        f"--icon={icon_file}",
        f"--add-data={data_dir}{sep}data",
        f"--add-data={frontend_dir}{sep}frontend",
        "--hidden-import=flask",
        "--hidden-import=werkzeug",
        "--hidden-import=werkzeug.serving",
        "--hidden-import=jinja2",
        "--hidden-import=sqlite3",
        "--hidden-import=backend",
        "--hidden-import=backend.db",
        "--hidden-import=backend.question_engine",
        "--hidden-import=backend.server",
    ]

    if include_pywebview and _has_pywebview():
        cmd.extend(
            [
                "--hidden-import=webview",
                "--collect-all=webview",
            ]
        )
    else:
        cmd.extend(["--exclude-module=webview"])

    cmd.append(str(ROOT_DIR / "app.py"))

    print("Running PyInstaller:")
    print(" ", " ".join(cmd))
    subprocess.run(cmd, cwd=str(ROOT_DIR), check=True)

    exe_path = DIST_DIR / f"{EXE_NAME}.exe"
    if not exe_path.is_file():
        raise FileNotFoundError(f"Expected output exe not found: {exe_path}")
    size_mb = exe_path.stat().st_size / (1024 * 1024)
    print(f"Build succeeded: {exe_path} ({size_mb:.2f} MB)")
    return exe_path


def main() -> int:
    parser = argparse.ArgumentParser(description="Build standalone Windows .exe")
    parser.add_argument(
        "--no-pywebview",
        action="store_true",
        help="Exclude pywebview from bundle (uses Edge/Chrome --app desktop window)",
    )
    args = parser.parse_args()
    build_exe(include_pywebview=not args.no_pywebview)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
