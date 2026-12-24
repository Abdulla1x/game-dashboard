"""Standalone / repack game folders — the messiest and largest source.

A directory becomes a game only if `exefind` finds a plausible executable in it. That
gate is load-bearing rather than a nicety: clip recorders (Medal, ReLive, ShadowPlay)
create a folder named after every game you play, sitting right beside real installs and
containing nothing but video. Drop the gate and each one becomes a phantom game that
cannot be launched.
"""

import difflib
import os
import re

import config
import exefind
import winpath
from scanners import shortcuts

SOURCE = "folder"


def folder_id(dir_win):
    return "folder:" + dir_win.replace(":", "").replace("/", "\\").strip("\\").replace("\\", "--")


# An executable that starts the game and then exits or hands over.
_STARTER = re.compile(r"launch|loader|^start|^play$", re.I)
_NAME_KEY = re.compile(r"[^a-z0-9]+")


def _holds_a_root(dir_win, roots):
    """True when dir_win is, or contains, a folder that is scanned in its own right.

    A folder of several games usually sits inside another scan root. Left in, it is
    walked as if it were one game, claims everything below it, and the real games vanish.
    """
    here = dir_win.lower().rstrip("\\")
    return any(root == here or root.startswith(here + "\\") for root in roots)


def _named_alike(a, b):
    a, b = _NAME_KEY.sub("", a.lower()), _NAME_KEY.sub("", b.lower())
    if not a or not b:
        return False
    return a in b or b in a or difflib.SequenceMatcher(None, a, b).ratio() >= 0.6


def shortcut_target(dir_win, links):
    """The executable an existing shortcut starts this game with, or None.

    Matches a target inside the folder, or -- for a game moved since it was installed --
    a dead target whose path below the game's own folder name still exists here.
    """
    prefix = dir_win.rstrip("\\") + "\\"
    base = winpath.basename(dir_win).lower()
    moved = None
    for name, target in links:
        if exefind.is_rejected(winpath.basename(target)[:-4]) or not _named_alike(name, base):
            continue
        if target.lower().startswith(prefix.lower()):
            if winpath.exists(target):
                return target
            continue
        parts = target.split("\\")
        lowered = [p.lower() for p in parts[:-1]]
        if moved or base not in lowered or winpath.exists(target):
            continue
        after = len(lowered) - lowered[::-1].index(base)
        here = winpath.join(dir_win, *parts[after:])
        if winpath.exists(here):
            moved = here
    return moved


def _launch_links(cfg):
    try:
        return shortcuts.launch_links(cfg)
    except Exception as exc:  # only a hint; the executable heuristic still works
        print(f"[folders] could not read shortcuts: {exc}")
        return []


def scan(cfg):
    ignore = {name.lower() for name in cfg.get("ignore_dirs", [])}
    sizes = config.read_json(os.path.join(config.DATA_DIR, "sizes.json"), {})

    candidates = []
    for root in cfg.get("scan_roots", []):
        for entry in winpath.listdir(root):
            if entry.lower() in ignore or entry.startswith("$"):
                continue
            full = winpath.join(root, entry)
            if winpath.isdir(full):
                candidates.append(full)

    for extra in cfg.get("extra_game_dirs", []):
        if winpath.isdir(extra):
            candidates.append(extra)

    roots = [r.lower().rstrip("\\") for r in cfg.get("scan_roots", [])]
    candidates = [c for c in candidates if not _holds_a_root(c, roots)]
    links = _launch_links(cfg) if candidates else []

    games = []
    seen = set()
    for dir_win in candidates:
        key = dir_win.lower()
        if key in seen:
            continue
        seen.add(key)

        name = winpath.basename(dir_win)
        exe = exefind.pick(dir_win, name)
        if not exe:
            continue  # the gate

        # What starts the game and what is running while you play can differ. Playtime
        # follows exe_name, so a launcher must not take it over from the game's binary.
        start = shortcut_target(dir_win, links) or exe["path"]
        if not _STARTER.search(winpath.basename(start)[:-4]):
            exe = {"path": start, "name": winpath.basename(start)}

        games.append({
            "id": folder_id(dir_win),
            "name": name,
            "source": SOURCE,
            "install_dir": dir_win,
            "launch": {"kind": "exe", "value": start},
            "exe_name": exe["name"],
            "exe_path": exe["path"],
            "size_bytes": sizes.get(dir_win, 0),
            "last_played": None,
            "steam_appid": None,
        })
    return games
