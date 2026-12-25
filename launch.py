"""Start a game. One code path per launch kind."""

import os
import subprocess

import winpath

_NO_WINDOW = 0x08000000

_ELEVATION_REQUIRED = 740   # CreateProcess: this program has to run as administrator
_CANCELLED = 1223           # ShellExecute: the user said no to the prompt


class LaunchError(Exception):
    pass


def launch(game):
    """Launch `game`, returning a short human-readable description of what ran."""
    spec = game.get("launch") or {}
    kind, value = spec.get("kind"), spec.get("value")
    if not kind or kind == "none" or not value:
        raise LaunchError(f"{game['name']} has no launch command")

    if kind == "url":
        open_url(value)
        return value

    if kind == "shell":
        _spawn(["explorer.exe", f"shell:AppsFolder\\{value}"], cwd=None)
        return f"shell:AppsFolder\\{value}"

    if kind in ("exe", "exe_args"):
        native = winpath.native(value)
        if not os.path.exists(native):
            raise LaunchError(f"executable not found: {value}")
        # Working directory is mandatory: plenty of games resolve their assets relative
        # to the CWD and fail silently, or crash on startup, when launched from elsewhere.
        _spawn([native] + list(spec.get("args") or []), cwd=os.path.dirname(native))
        return value

    raise LaunchError(f"unknown launch kind: {kind}")


def open_url(url):
    if hasattr(os, "startfile"):
        os.startfile(url)  # Windows
    else:
        # WSL: `start` is a cmd builtin, and the empty "" is the required title arg.
        subprocess.Popen(["cmd.exe", "/c", "start", "", url], cwd="/mnt/c",
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def _spawn(argv, cwd):
    try:
        subprocess.Popen(
            argv,
            cwd=cwd,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=_NO_WINDOW if winpath.ON_WINDOWS else 0,
        )
    except OSError as exc:
        # CreateProcess cannot ask for permission, it can only refuse. The shell can, so
        # a game marked "Run as administrator" goes the way a double-click would and
        # Windows shows its usual prompt. This never elevates anything on its own.
        if getattr(exc, "winerror", None) != _ELEVATION_REQUIRED:
            raise
        code = _shell_execute(argv[0], subprocess.list2cmdline(argv[1:]), cwd)
        if code == _CANCELLED:
            raise LaunchError("needs administrator permission, and the Windows prompt "
                              "was declined")
        if code:
            raise LaunchError(f"Windows could not start it (error {code})")


def _shell_execute(path, params, cwd):
    """Open a program through the Windows shell. Returns 0, or a Windows error code."""
    import ctypes
    from ctypes import wintypes

    shell32 = ctypes.WinDLL("shell32", use_last_error=True)
    shell32.ShellExecuteW.argtypes = [
        wintypes.HWND, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.LPCWSTR,
        wintypes.LPCWSTR, ctypes.c_int]
    shell32.ShellExecuteW.restype = ctypes.c_void_p
    user32 = ctypes.WinDLL("user32")
    user32.GetForegroundWindow.restype = wintypes.HWND

    # The server has no window, and a prompt raised by a background process can open as a
    # flashing taskbar button. Naming the window the click came from asks for it in front.
    result = shell32.ShellExecuteW(user32.GetForegroundWindow(), None, path,
                                   params or None, cwd, 1)
    if (result or 0) > 32:   # documented success test; the value is not a real handle
        return 0
    return ctypes.get_last_error() or result or 1


def run_uninstaller(program, params):
    """Start an uninstaller the way Windows does, which can ask for permission."""
    code = _shell_execute(winpath.native(program), params, os.path.dirname(winpath.native(program)))
    if code == _CANCELLED:
        raise LaunchError("needs permission, and the Windows prompt was declined")
    if code:
        raise LaunchError(f"Windows could not start the uninstaller (error {code})")


def show_folder(game):
    """Open Explorer with the game's whole folder selected."""
    folder = game.get("install_dir")
    if not folder or not winpath.exists(folder):
        raise LaunchError(f"{game['name']} has no folder on disk")
    _spawn(["explorer.exe", f"/select,{winpath.windows(folder)}"], cwd=None)


def reveal(game):
    """Open Explorer at the game's folder, selecting the executable when known."""
    exe = game.get("exe_path")
    if exe and winpath.exists(exe):
        _spawn(["explorer.exe", f"/select,{winpath.windows(exe)}"], cwd=None)
        return
    target = game.get("install_dir")
    if not target or not winpath.exists(target):
        raise LaunchError(f"{game['name']} has no folder on disk")
    _spawn(["explorer.exe", winpath.windows(target)], cwd=None)
