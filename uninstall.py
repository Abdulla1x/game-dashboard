"""How each installed game can be uninstalled, and handing it over.

The dashboard never deletes anything. A game goes to the store it came from, or to the
uninstaller Windows has on record for it. Where there is neither, its folder is shown and the
rest is up to the person looking at it.

Which uninstaller belongs to a game is decided by the folder, never by the name. Windows keeps
the entry of a game that was moved or copied, still pointing at the old place, and starting that
one would remove some other copy or nothing at all.
"""

import os
import re

import launch
import titles
import winpath

_KEY = r"Software\Microsoft\Windows\CurrentVersion\Uninstall"

_STEAM = re.compile(r"steam:(\d+)")
_PACKAGE = re.compile(r"xbox:([A-Za-z0-9.\-]+_[a-z0-9]{13})!")
# This launcher leaves the folder out of its entries and hands over by a link with its own number.
_LOADING_BAY = re.compile(r"loadingbay://uninstall/\?gameId=\d+")

EPIC_LIBRARY = "com.epicgames.launcher://store/library"   # there is no link to uninstall one game
APPS = "ms-settings:appsfeatures"
APP_PAGE = "ms-settings:appsfeatures-app?"


def listed():
    """[{"name", "folder", "command"}] of everything Windows can uninstall. Only reads."""
    try:
        import winreg
    except ImportError:   # not on Windows
        return []

    def text(key, name):
        try:
            value, _ = winreg.QueryValueEx(key, name)
        except OSError:
            return ""
        # Some launchers write more than they mean to, and what follows is leftover memory.
        return os.path.expandvars(value.split("\0")[0]).strip() if isinstance(value, str) else ""

    out = []
    for root, view in ((winreg.HKEY_LOCAL_MACHINE, winreg.KEY_WOW64_64KEY),
                       (winreg.HKEY_LOCAL_MACHINE, winreg.KEY_WOW64_32KEY),
                       (winreg.HKEY_CURRENT_USER, 0)):
        try:
            parent = winreg.OpenKey(root, _KEY, 0, winreg.KEY_READ | view)
        except OSError:
            continue
        with parent:
            for i in range(winreg.QueryInfoKey(parent)[0]):
                try:
                    with winreg.OpenKey(parent, winreg.EnumKey(parent, i)) as key:
                        entry = {"name": text(key, "DisplayName"), "folder": text(key, "InstallLocation"),
                                 "command": text(key, "UninstallString")}
                except OSError:
                    continue
                if entry["command"]:
                    out.append(entry)
    return out


def _plain(path):
    """A folder in one spelling, for comparing."""
    return (path or "").strip().strip('"').replace("/", "\\").rstrip("\\").lower()


def split(command):
    """(program, the rest) of an uninstall command, or (None, "") when the program is not there.

    An unquoted path can have spaces, so the first part that is a program on the disk counts.
    """
    command = command.strip()
    if command.startswith('"'):
        program, _, rest = command[1:].partition('"')
        found = [(program, rest)]
    else:
        found = [(command[:m.end()], command[m.end():])
                 for m in re.finditer(r"\.exe(?=\s|$)", command, re.I)]
    for program, rest in found:
        if (winpath.drive_of(program) and program.lower().endswith(".exe")
                and os.path.isfile(winpath.native(program))):
            return program, rest.strip()
    return None, ""


def _matching(folder, entries):
    """The entries about exactly this folder, or else about something inside it."""
    folder = _plain(folder)
    if folder.count("\\") < 1:   # the whole drive, or no folder at all
        return []
    exact = [e for e in entries if _plain(e["folder"]) == folder]
    if exact:
        return exact
    inside = folder + "\\"

    def program(entry):
        return _plain(split(entry["command"])[0])
    return [e for e in entries if _plain(e["folder"]).startswith(inside) or program(e).startswith(inside)]


def _loading_bay(game, entries):
    names = {titles.key(game["name"]), titles.key(game.get("found_name") or game["name"])} - {""}
    found = {}
    for entry in entries:
        link = _LOADING_BAY.search(entry["command"])
        name = re.split(r"\s{2,}|[^\x20-\uffef]", entry["name"])[0]
        if link and titles.key(name) in names:
            found[link.group()] = split(entry["command"])[0]
    [(link, program)] = found.items() if len(found) == 1 else [(None, None)]
    return (program, link) if program else None


def way(game, entries):
    """How this game can be uninstalled: {"how": ...} with what `start` needs.

    steam, epic, xbox    the store takes over
    loadingbay           the same, through that launcher's own link
    windows              the uninstaller Windows has on record for this folder
    apps                 Windows knows it, but not clearly enough to start something
    folder               nothing can uninstall it
    """
    source, game_id = game.get("source"), game["id"]
    # By the id and not steam_appid: that one can be corrected by hand, for the cover.
    steam, package = _STEAM.fullmatch(game_id), _PACKAGE.match(game_id)
    if source == "steam" and steam:
        return {"how": "steam", "url": f"steam://uninstall/{steam.group(1)}"}
    if source == "epic":
        return {"how": "epic", "url": EPIC_LIBRARY}
    if source == "xbox":
        return {"how": "xbox", "url": APP_PAGE + package.group(1) if package else APPS}

    known = _matching(game.get("install_dir"), entries)
    commands = {e["command"].lower(): split(e["command"]) for e in known}
    if len(commands) == 1:
        [(program, params)] = commands.values()
        if program:
            return {"how": "windows", "run": (program, params)}
    if commands:
        return {"how": "apps", "url": APPS}
    link = _loading_bay(game, entries)
    if link:
        return {"how": "loadingbay", "run": link}
    return {"how": "folder"}


def start(game, entries):
    """Hand the game over and return how. Raises launch.LaunchError when that did not work."""
    chosen = way(game, entries)
    if "url" in chosen:
        launch.open_url(chosen["url"])
    elif "run" in chosen:
        launch.run_uninstaller(*chosen["run"])
    else:
        launch.show_folder(game)
    return chosen["how"]


def is_gone(game):
    """Whether what was uninstalled is no longer there."""
    folder, exe = game.get("install_dir"), game.get("exe_path")
    if not folder:
        return False
    if not winpath.exists(folder):
        return True
    if exe and _plain(exe).startswith(_plain(folder) + "\\"):
        return not winpath.exists(exe)
    steam = _STEAM.fullmatch(game["id"])
    if steam and game.get("source") == "steam":   # ...\steamapps\common\<folder>
        apps = folder.rstrip("\\").rsplit("\\", 2)[0]
        return winpath.exists(apps) and not winpath.exists(
            winpath.join(apps, f"appmanifest_{steam.group(1)}.acf"))
    return False
