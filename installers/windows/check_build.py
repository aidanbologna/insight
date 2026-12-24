"""Tries the finished downloads the way a person would, on a Windows nobody has used before.

    python installers/windows/check_build.py [--release FOLDER] [--pictures FOLDER] [--screen 1680x1050]

It installs release/InsightByMilton-Setup.exe silently, opens the app on each of its seven pages and
photographs them, closes it, and uninstalls it again. With --screen it first looks at four pages on the
screen as it is (GitHub's is only 1024 wide, like a small laptop) and then makes the screen that size.
GitHub runs this after every build (.github/workflows/windows-app.yml), so a broken download is caught
before anyone gets it.

Nothing real is touched: the install, the shortcuts, the Apps entry and the app's settings all go to a
scratch folder and a test registry key.
"""

import argparse
import ctypes
import json
import os
import subprocess
import sys
import tempfile
import time
from ctypes import wintypes

from PIL import ImageGrab

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, ROOT)
sys.path.insert(0, HERE)
PAGES = ("Home", "Markets", "News", "Watchlist", "Portfolio", "Calendar", "Bond Market")
SMALL_SCREEN_PAGES = ("Home", "Markets", "News", "Portfolio")
HOLDINGS = [{"symbol": "AAPL", "name": "Apple Inc.", "shares": 10, "cost": 210},
            {"symbol": "KO", "name": "The Coca-Cola Company", "shares": 25, "cost": 62}]
user32 = ctypes.windll.user32


def say(text):
    print(text, flush=True)


def check(fine, what):
    say(f"  {'ok ' if fine else 'NOT OK'}  {what}")
    if not fine:
        raise SystemExit(f"Failed: {what}")


def windows_of(process):
    """The visible windows a program has open: [(handle, title)]."""
    found = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def look(handle, _):
        owner = wintypes.DWORD()
        user32.GetWindowThreadProcessId(handle, ctypes.byref(owner))
        if owner.value == process.pid and user32.IsWindowVisible(handle):
            title = ctypes.create_unicode_buffer(300)
            user32.GetWindowTextW(handle, title, 300)
            if title.value:
                found.append((handle, title.value))
        return True

    user32.EnumWindows(look, 0)
    return found


class ScreenMode(ctypes.Structure):
    """Windows calls it DEVMODEW."""
    _fields_ = [("dmDeviceName", wintypes.WCHAR * 32), ("dmSpecVersion", wintypes.WORD),
                ("dmDriverVersion", wintypes.WORD), ("dmSize", wintypes.WORD), ("dmDriverExtra", wintypes.WORD),
                ("dmFields", wintypes.DWORD), ("dmPosition", wintypes.LONG * 2), ("dmOrientation", wintypes.DWORD * 2),
                ("dmPrinter", wintypes.SHORT * 5), ("dmFormName", wintypes.WCHAR * 32), ("dmLogPixels", wintypes.WORD),
                ("dmBitsPerPel", wintypes.DWORD), ("dmPelsWidth", wintypes.DWORD), ("dmPelsHeight", wintypes.DWORD),
                ("dmRest", wintypes.DWORD * 10)]


def resize_screen(width, height):
    """Give the screen the size on offer that is nearest to the one asked for. Returns the size it has now."""
    modes, mode = {}, ScreenMode()
    mode.dmSize = ctypes.sizeof(ScreenMode)
    number = 0
    while user32.EnumDisplaySettingsW(None, number, ctypes.byref(mode)):
        modes[(mode.dmPelsWidth, mode.dmPelsHeight)] = number
        number += 1
    say(f"  sizes on offer: {', '.join(f'{w}x{h}' for w, h in sorted(modes))}")
    if modes:
        best = min(modes, key=lambda size: abs(size[0] - width) + abs(size[1] - height))
        user32.EnumDisplaySettingsW(None, modes[best], ctypes.byref(mode))
        answer = user32.ChangeDisplaySettingsW(ctypes.byref(mode), 0)
        say(f"  asked for {best[0]}x{best[1]}: {'done' if answer == 0 else f'refused ({answer})'}")
        time.sleep(3)
    return user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)


def photograph(handle, path):
    user32.ShowWindow(handle, 9)
    user32.SetForegroundWindow(handle)
    time.sleep(0.6)
    box = wintypes.RECT()       # the frame as it is seen, without the invisible edge Windows adds for resizing
    if ctypes.windll.dwmapi.DwmGetWindowAttribute(wintypes.HWND(handle), 9, ctypes.byref(box), ctypes.sizeof(box)):
        user32.GetWindowRect(handle, ctypes.byref(box))
    ImageGrab.grab(bbox=(max(box.left, 0), max(box.top, 0), box.right, box.bottom)).save(path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--release", default=os.path.join(ROOT, "release"))
    parser.add_argument("--pictures", default=os.path.join(ROOT, "release", "pictures"))
    parser.add_argument("--screen", metavar="WIDTHxHEIGHT")
    options = parser.parse_args()
    from build_installer import app_version
    version = app_version()
    setup = os.path.join(options.release, "InsightByMilton-Setup.exe")
    scratch = tempfile.mkdtemp(prefix="insight-check-")
    folder, shell, data = (os.path.join(scratch, name) for name in ("app", "shell", "data"))
    os.makedirs(os.path.join(data, "InsightByMilton"))
    os.makedirs(options.pictures, exist_ok=True)
    env = dict(os.environ, INSIGHT_SETUP_TEST_ROOT=shell, APPDATA=data)

    say("Prices, straight from the code (the change should be the one Yahoo's own pages show):")
    import insight_core as core
    try:
        for symbol, q in core.fetch_quotes(["^GSPC", "^DJI", "^IXIC", "AAPL", "KO", "BTC-USD"]).items():
            say(f"  {symbol:8} {q['last']:>12,.2f}  {q['change']:+10,.2f}  {q['pct']:+.2f}%   {q.get('name', '(from yfinance)')}")
    except Exception as exc:                            # Yahoo may be busy: worth knowing, not a broken build
        say(f"  no prices: {type(exc).__name__}: {exc}")

    say("\nInstalling")
    started = time.time()
    done = subprocess.run([setup, "--silent", "--dir", folder], env=env, timeout=300)
    check(done.returncode == 0, f"setup finished in {time.time() - started:.0f} s with exit code {done.returncode}")
    exe = os.path.join(folder, "insightByMilton.exe")
    check(os.path.isfile(exe), "the program is there")
    with open(os.path.join(folder, "install.json"), encoding="utf-8") as f:
        check(json.load(f)["version"] == version, f"it is version {version}")
    for place in ("Desktop", "Start Menu"):
        check(os.path.isfile(os.path.join(shell, place, "Insight by Milton.lnk")), f"shortcut on the {place}")

    with open(os.path.join(data, "InsightByMilton", "portfolio.json"), "w", encoding="utf-8") as f:
        json.dump(HOLDINGS, f)

    def look_at(page, picture, theme="light"):
        with open(os.path.join(data, "InsightByMilton", "settings.json"), "w", encoding="utf-8") as f:
            json.dump({"welcomed": version, "page": page, "theme": theme, "check_updates": False}, f)
        started = time.time()
        app = subprocess.Popen([exe], env=env, cwd=folder)
        opened = []
        while not opened and time.time() - started < 90 and app.poll() is None:
            time.sleep(0.5)
            opened = [w for w in windows_of(app) if w[1].startswith("Insight by Milton")]
        check(bool(opened), f"{page}: window after {time.time() - started:.0f} s")
        time.sleep(22)                                  # time for the numbers to arrive
        opened = [w for w in windows_of(app) if w[1].startswith("Insight by Milton")]
        check(bool(opened) and page in opened[0][1], f"{page}: titled “{opened[0][1] if opened else ''}”")
        photograph(opened[0][0], os.path.join(options.pictures, picture + ".png"))
        user32.PostMessageW(opened[0][0], 0x0010, 0, 0)                 # WM_CLOSE, like pressing the X
        try:
            app.wait(40)
        except subprocess.TimeoutExpired:
            app.kill()
            check(False, f"{page}: closes by itself")
        check(app.returncode == 0, f"{page}: closed cleanly")

    if options.screen:
        say(f"\nOn a screen of {user32.GetSystemMetrics(0)}x{user32.GetSystemMetrics(1)}")
        for page in SMALL_SCREEN_PAGES:
            look_at(page, "small-" + page.lower())
        say("\nMaking the screen bigger")
        say("  now it is {}x{}".format(*resize_screen(*map(int, options.screen.split("x")))))
    say("\nOpening every page")
    for number, page in enumerate(PAGES, start=1):
        look_at(page, f"{number}-{page.lower().replace(' ', '-')}")
    look_at("Markets", "2-markets-dark", "dark")

    say("\nRemoving it")
    subprocess.run([exe, "--uninstall", "--quiet"], env=env, timeout=120)
    for _ in range(60):
        if not os.path.exists(folder):
            break
        time.sleep(1)
    check(not os.path.exists(folder), "the program folder is gone")
    check(not os.path.exists(os.path.join(shell, "Desktop", "Insight by Milton.lnk")), "the shortcuts are gone")
    check(os.path.isfile(os.path.join(data, "InsightByMilton", "portfolio.json")), "the portfolio was kept")
    say(f"\nEverything works. Pictures: {options.pictures}")


if __name__ == "__main__":
    main()
