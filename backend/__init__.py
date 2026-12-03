"""GongKao Master (公考基本功刷题助手) backend package & path helpers."""

from __future__ import annotations

import os
import sys
from pathlib import Path

APP_NAME = "GongKaoMaster"
APP_TITLE = "公考基本功刷题助手 · 行测与申论"


def get_base_dir() -> Path:
    """Return resource root directory (handles both dev mode and PyInstaller _MEIPASS)."""
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS)
    return Path(__file__).resolve().parent.parent


def get_data_dir() -> Path:
    """Return bundled/local data directory containing JSON banks."""
    return get_base_dir() / "data"


def get_frontend_dir() -> Path:
    """Return bundled/local frontend directory containing HTML/CSS/JS assets."""
    return get_base_dir() / "frontend"


def get_db_path() -> Path:
    """Return writable SQLite DB path in %APPDATA%\\GongKaoMaster\\study.db (with fallback)."""
    override = os.environ.get("GONGKAO_DB_PATH")
    if override:
        p = Path(override)
        p.parent.mkdir(parents=True, exist_ok=True)
        return p

    appdata = os.environ.get("APPDATA")
    candidates = []
    if appdata:
        candidates.append(Path(appdata) / APP_NAME / "study.db")
    candidates.append(Path.home() / f".{APP_NAME.lower()}" / "study.db")
    candidates.append(Path.cwd() / "study.db")

    for candidate in candidates:
        try:
            candidate.parent.mkdir(parents=True, exist_ok=True)
            # Quick writability check on directory
            probe = candidate.parent / ".write_probe"
            probe.touch(exist_ok=True)
            probe.unlink(missing_ok=True)
            return candidate
        except OSError:
            continue

    return Path.cwd() / "study.db"
