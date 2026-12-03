"""Desktop launcher for GongKao Master (公考基本功刷题助手)."""

from __future__ import annotations

import argparse
import json
import logging
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

from werkzeug.serving import make_server

from backend import APP_NAME, APP_TITLE, get_db_path
from backend.server import create_app


def _ensure_std_streams() -> None:
    """Prevent crashes in PyInstaller --windowed mode where sys.stdout/stderr may be None."""
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")


def _find_free_port(preferred: int = 0) -> int:
    if preferred and preferred > 0:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", preferred))
                return preferred
            except OSError:
                pass
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _wait_for_server(url: str, timeout: float = 10.0) -> bool:
    deadline = time.time() + timeout
    health_url = f"{url}/api/health"
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(health_url, timeout=1.5) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.08)
    return False


def _find_chromium_app_browser() -> str | None:
    """Locate Microsoft Edge or Google Chrome on Windows for standalone --app mode."""
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        os.path.expandvars(r"%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"),
        os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe"),
    ]
    for path in candidates:
        if path and Path(path).is_file():
            return path
    for cmd in ("msedge", "chrome"):
        found = shutil.which(cmd)
        if found:
            return found
    return None


def _run_smoke_test(url: str) -> int:
    """Verify embedded Flask server & bundled resources respond cleanly."""
    checks = [
        ("/", "html"),
        ("/api/health", "json"),
        ("/api/overview", "json"),
        ("/api/modules", "json"),
        ("/api/methodology", "json"),
        ("/api/shenlun/essays", "json"),
        ("/api/drills/generate?type=fraction&count=4", "json"),
    ]
    results: dict[str, object] = {"url": url, "ok": True, "checks": {}}
    for path, kind in checks:
        try:
            with urllib.request.urlopen(f"{url}{path}", timeout=5.0) as resp:
                body = resp.read().decode("utf-8", errors="replace")
                ok = resp.status == 200
                extra: dict[str, object] = {"status": resp.status, "bytes": len(body)}
                if kind == "json":
                    parsed = json.loads(body)
                    if path == "/api/health":
                        extra["health"] = parsed
                    elif path == "/api/modules":
                        extra["module_count"] = len(parsed.get("modules", []))
                    elif path == "/api/shenlun/essays":
                        extra["essay_count"] = len(parsed.get("essays", []))
                else:
                    extra["has_html"] = "<html" in body.lower() or "<!doctype" in body.lower()
                results["checks"][path] = extra  # type: ignore[index]
                if not ok:
                    results["ok"] = False
        except Exception as exc:
            results["ok"] = False
            results["checks"][path] = {"error": str(exc)}  # type: ignore[index]

    try:
        print(json.dumps(results, ensure_ascii=False, indent=2))
    except Exception:
        print(json.dumps(results, ensure_ascii=True, indent=2))
    return 0 if results["ok"] else 1


def _launch_pywebview(url: str) -> bool:
    """Try launching a native desktop window via pywebview. Returns True if it ran."""
    try:
        import webview  # type: ignore
    except Exception:
        return False

    try:
        webview.create_window(
            APP_TITLE,
            url,
            width=1340,
            height=860,
            min_size=(1024, 680),
            text_select=True,
        )
        webview.start(debug=False)
        return True
    except Exception:
        return False


def _launch_browser_app(url: str) -> None:
    """Fallback to Edge/Chrome --app standalone window, or default system browser."""
    browser = _find_chromium_app_browser()
    if browser:
        profile_dir = get_db_path().parent / "browser_profile"
        profile_dir.mkdir(parents=True, exist_ok=True)
        cmd = [
            browser,
            f"--app={url}",
            f"--user-data-dir={profile_dir}",
            "--window-size=1340,860",
            "--disable-features=TranslateUI",
            "--no-first-run",
            "--no-default-browser-check",
        ]
        try:
            proc = subprocess.Popen(cmd)
            proc.wait()
            return
        except Exception:
            pass

    # Ultimate fallback: open in default browser and keep server alive
    webbrowser.open(url)
    try:
        while True:
            time.sleep(1.0)
    except KeyboardInterrupt:
        pass


def main(argv: list[str] | None = None) -> int:
    _ensure_std_streams()
    parser = argparse.ArgumentParser(description=APP_TITLE)
    parser.add_argument("--port", type=int, default=0, help="Local port to bind (default: auto free port)")
    parser.add_argument("--no-browser", action="store_true", help="Run HTTP server only without opening a GUI window")
    parser.add_argument("--browser", action="store_true", help="Prefer Edge/Chrome --app mode over pywebview")
    parser.add_argument("--smoke-test", action="store_true", help="Start server, verify key endpoints, and exit")
    args = parser.parse_args(argv)

    if not args.no_browser:
        logging.getLogger("werkzeug").setLevel(logging.WARNING)

    port = _find_free_port(args.port)
    url = f"http://127.0.0.1:{port}"

    flask_app = create_app()
    server = make_server("127.0.0.1", port, flask_app, threaded=True)
    server_thread = threading.Thread(target=server.serve_forever, daemon=True)
    server_thread.start()

    if not _wait_for_server(url, timeout=10.0):
        server.shutdown()
        return 1

    try:
        if args.smoke_test:
            return _run_smoke_test(url)

        if args.no_browser:
            print(f"{APP_NAME} running at {url}")
            try:
                while True:
                    time.sleep(1.0)
            except KeyboardInterrupt:
                return 0

        if not args.browser:
            if _launch_pywebview(url):
                return 0

        _launch_browser_app(url)
        return 0
    finally:
        server.shutdown()


if __name__ == "__main__":
    sys.exit(main())
