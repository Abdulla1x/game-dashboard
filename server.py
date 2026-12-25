"""Local HTTP server for the dashboard.

Binds 127.0.0.1 only and has no authentication — it can start arbitrary executables,
so it must never be reachable from the network.

Copyright (C) 2026 Mohammad Abdullah

This program is free software: you can redistribute it and/or modify it under the terms
of the GNU General Public License as published by the Free Software Foundation, either
version 3 of the License, or (at your option) any later version. It is distributed
WITHOUT ANY WARRANTY; see the GNU General Public License for more details.
"""

import json
import mimetypes
import os
import posixpath
import re
import shlex
import socket
import threading
import time
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from shutil import disk_usage
from urllib.parse import parse_qs, urlparse

import alone
import art
import config
import covers
import detect
import exefind
import groups
import launch as launcher
import pictures
import playstats
import playtime
import scan
import steamhours
import storeinfo
import uninstall
import view
import winpath
from scanners import shortcuts as shortcut_scanner

# Windows takes these from the registry, where another program may have changed them, and a
# browser refuses to run a worker that arrives as plain text.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("font/woff2", ".woff2")

STATE = {
    "library": {"games": [], "generated": 0},
    "groups": groups.settle(None),   # every group in order, as saved in overrides.json
    "cfg": config.load(),
    "tracker": None,
    "scanning": False,
    "again": False,      # something changed during a scan, so one more follows it
    "sizing": False,
    "leaving": set(),    # ids of games an uninstaller was started for
    # The port actually bound, which --port can move off the configured one. The
    # request guard compares the Host header against it.
    "port": None,
}
_lock = threading.Lock()


# -- library state -------------------------------------------------------


def _claim_scan(rescan):
    """Whether the caller may load the library now. When somebody else is at it already, a
    rescan is remembered: that scan may have read the settings before they changed."""
    with _lock:
        if STATE["scanning"]:
            STATE["again"] = STATE["again"] or rescan
            return False
        STATE["scanning"] = True
        return True


def start_scan():
    """Scan in the background. "scanning" is true from here on, so the page can say so."""
    if _claim_scan(True):
        threading.Thread(target=_load, args=(True,), daemon=True).start()


def load_library(rescan=False):
    return _load(rescan) if _claim_scan(rescan) else STATE["library"]


def _load(rescan):
    """Load or scan until nothing has changed meanwhile. The caller has claimed the scan."""
    try:
        while True:
            payload = _load_once(rescan)
            with _lock:
                if not STATE["again"]:
                    STATE["scanning"] = False
                    return payload
                STATE["again"] = False
            rescan = True
    except BaseException:
        with _lock:
            STATE["scanning"] = STATE["again"] = False
        raise


def _load_once(rescan):
    STATE["cfg"] = config.load()
    remember_names()   # before a scan drops a game that was uninstalled
    if rescan or not os.path.exists(config.LIBRARY_JSON):
        payload = scan.run()
    else:
        payload = config.read_json(config.LIBRARY_JSON, {"games": []})
        if payload.get("schema") != scan.SCHEMA:
            STATE["library"] = payload   # something to look at while the scan runs
            payload = scan.run()
    with config.OVERRIDES_LOCK:
        # From here on a change goes to the new library. One made while the scan ran is
        # in the file already, but the scan may have read it before that.
        STATE["library"] = payload
        place_in_groups(config.read_json(config.OVERRIDES_JSON, {}))
    remember_names()
    return payload


def place_in_groups(overrides):
    """Bring the groups and favourites that are shown in line with what is saved."""
    overrides = overrides if isinstance(overrides, dict) else {}
    STATE["groups"] = groups.settle(overrides.get("groups"))
    # A library from before games carried their moods is about to be scanned again.
    if STATE["library"].get("schema", scan.SCHEMA) == scan.SCHEMA:
        scan.place_in_groups(STATE["library"].get("games", []), overrides)


def find_game(game_id):
    for game in STATE["library"].get("games", []):
        if game["id"] == game_id:
            return game
    return None


def _history(stats, game, steam):
    """(seconds, last played) for a game, including any folders it used to live in."""
    entries = [stats.get(i) or {} for i in [game["id"]] + (game.get("previous_ids") or [])]
    seconds = sum(e.get("total_seconds", 0) for e in entries)
    last = max(e.get("last_played") or 0 for e in entries)

    # Only for Steam's own entries: it never saw a copy that is started without it.
    counted = steam.get(game.get("steam_appid")) if game["source"] == "steam" else None
    if counted:
        sessions = [s for e in entries for s in e.get("sessions", [])]
        seconds = steamhours.combine(counted, seconds, sessions)
        last = max(last, counted["last_played"])
    # playtime_minutes is Steam's figure too, from the Web API, for one account only.
    return (seconds or (game.get("playtime_minutes") or 0) * 60,
            max(last, game.get("last_played") or 0) or None)


def stats_payload():
    """What the sessions add up to. All time has Steam's hours too, for games in the library."""
    tracker = STATE["tracker"]
    stats = tracker.stats() if tracker else {}
    games = STATE["library"].get("games", [])
    steam = steamhours.read(STATE["cfg"])
    all_time = {g["id"]: _history(stats, g, steam)[0] for g in games
                if g.get("type", "game") == "game" and not g.get("hidden")}
    return playstats.summary(stats, games, all_time)


def remember_names():
    if STATE["tracker"]:
        playstats.remember_names(STATE["tracker"].stats(), STATE["library"].get("games", []))


def games_payload():
    # Before the games. The other way round, a scan that ends in between gives the old games as
    # the final answer, and the page does not ask again for half a minute.
    working = {"scanning": STATE["scanning"], "sizing": STATE["sizing"]}
    tracker = STATE["tracker"]
    playing = tracker.playing() if tracker else {}
    stats = tracker.stats() if tracker else {}
    steam = steamhours.read(STATE["cfg"])

    out = []
    for game in STATE["library"].get("games", []):
        played, last_played = _history(stats, game, steam)
        out.append({
            **game,
            "running": game["id"] in playing,
            "playing_since": playing.get(game["id"]),
            "art_version": art.version(game, STATE["cfg"]),
            "pictures": pictures.state(game, STATE["cfg"]),
            "playtime_seconds": played,
            "last_played": last_played,
        })
    return {
        "generated": STATE["library"].get("generated", 0),
        **working,
        "group_details": STATE["groups"],
        "games": out,
    }


# -- folder sizes --------------------------------------------------------


def _dir_size(win_dir):
    total = 0
    root = winpath.native(win_dir)
    for cur, _dirs, files in os.walk(root):
        for fname in files:
            try:
                total += os.path.getsize(os.path.join(cur, fname))
            except OSError:
                pass
    return total


def start_sizes():
    """Measure in the background, unless that is happening already."""
    with _lock:
        if STATE["sizing"]:
            return
        STATE["sizing"] = True
    threading.Thread(target=_compute_sizes, daemon=True).start()


def _compute_sizes():
    """Walk folder games to fill in size on disk. Slow, so it runs in the background."""
    try:
        path = os.path.join(config.DATA_DIR, "sizes.json")
        sizes = config.read_json(path, {})
        targets = [g for g in STATE["library"].get("games", [])
                   if g.get("install_dir") and not g.get("size_bytes")]

        for i, game in enumerate(targets, 1):
            install = game["install_dir"]
            try:
                total = _dir_size(install)
            except OSError:
                continue
            sizes[install] = total
            game["size_bytes"] = total
            if i % 5 == 0 or i == len(targets):
                config.write_json(path, sizes)
                print(f"[sizes] {i}/{len(targets)}")

        config.write_json(path, sizes)
        config.write_json(config.LIBRARY_JSON, STATE["library"])
    finally:
        with _lock:
            STATE["sizing"] = False


# -- free up space ---------------------------------------------------------

_LOOK_AGAIN = 5.0          # seconds between looks whether a game is gone
_LEAVING_FOR = 30 * 60.0   # uninstalling can take a while, or be called off


def _can_uninstall(game):
    """Installed games only: uninstalling a launcher would take its games with it."""
    return (game.get("installed", True) and game.get("type", "game") == "game"
            and bool(game.get("install_dir")) and not game.get("missing"))


def space_payload():
    """Free space on the drives with games, and how each game could be uninstalled.

    The page gets to know the kind only, never the command.
    """
    games = [g for g in STATE["library"].get("games", []) if _can_uninstall(g)]
    entries = uninstall.listed()
    drives = []
    for drive in sorted({winpath.drive_of(g["install_dir"]).upper() for g in games
                         if g.get("install_dir") and winpath.drive_of(g["install_dir"])}):
        try:
            total, _, free = disk_usage(winpath.native(f"{drive}:\\"))
        except OSError:
            continue   # not connected
        drives.append({"name": drive, "free": free, "total": total})
    return {"drives": drives, "ways": {g["id"]: uninstall.way(g, entries)["how"] for g in games}}


def _watch_leaving(game):
    """Scan once when a game that is being uninstalled is gone, so that it leaves the page."""
    try:
        end = time.monotonic() + _LEAVING_FOR
        while time.monotonic() < end:
            time.sleep(_LOOK_AGAIN)
            if uninstall.is_gone(game):
                time.sleep(_LOOK_AGAIN)   # its program goes before the rest of the folder does
                start_scan()
                return
    finally:
        with _lock:
            STATE["leaving"].discard(game["id"])


def watch_leaving(game):
    with _lock:
        if game["id"] in STATE["leaving"]:
            return
        STATE["leaving"].add(game["id"])
    threading.Thread(target=_watch_leaving, args=(dict(game),), daemon=True).start()


# -- request validation --------------------------------------------------

# Cover art may live anywhere on disk — the user picks the file — so the constraint is
# on *what* the file is, not where it sits.
_IMAGE_EXTS = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp")
_IMAGE_MAGIC = (
    b"\xff\xd8\xff",         # jpeg
    b"\x89PNG\r\n\x1a\n",    # png
    b"GIF87a", b"GIF89a",      # gif
    b"BM",                     # bmp
)


def _is_image_file(path):
    """True only if the file really begins with image magic bytes.

    The extension check in _override exists to give a good error message; this is the
    check that matters, because data/overrides.json can also be edited by hand and the
    art endpoint reads whatever it names.
    """
    try:
        with open(path, "rb") as fh:
            head = fh.read(12)
    except OSError:
        return False
    if head.startswith(_IMAGE_MAGIC):
        return True
    return head[:4] == b"RIFF" and head[8:12] == b"WEBP"


def _within(root, target):
    """True if `target` is `root` or sits underneath it. Case-insensitive."""
    try:
        root = os.path.normcase(os.path.realpath(root))
        target = os.path.normcase(os.path.realpath(target))
        return os.path.commonpath([root, target]) == root
    except (ValueError, OSError):
        return False  # different drives, or a path we cannot resolve


def _art_servable(path):
    """Gate on the bytes leaving /api/art.

    Pointing at any image on disk is a real feature (see the art dialog), but without a
    content check that same field turns the endpoint into an arbitrary file read —
    config.json, data/epic_auth.json, an SSH key. The generated .svg cards are ours and
    live under data/art/.
    """
    if path.lower().endswith(".svg"):
        return _within(config.ART_DIR, path)
    return _is_image_file(path)


def _validate_exe(game, raw):
    """(ok, resolved_path_or_error) for an exe arriving over HTTP.

    A hand-edited overrides.json may point anywhere; that is documented and the file is
    already trusted. A value that arrived over HTTP is not: without this, POSTing an
    absolute exe to /api/override and then calling /api/launch runs any binary on the
    machine, and any page open in the browser can make both calls.
    """
    if not isinstance(raw, str) or not raw.strip():
        return False, "exe must be a path"
    if not raw.lower().endswith(".exe"):
        return False, "executable must be a .exe"

    install_dir = game.get("install_dir")
    if not install_dir:
        return False, "this game has no install folder to pick an executable from"

    # Treat anything already absolute as absolute so it faces the containment check
    # below. Only a drive letter counts on Windows, but under WSL (and in the tests)
    # paths are POSIX, and silently joining those to install_dir would be misleading.
    absolute = bool(winpath.drive_of(raw)) or raw.startswith(("\\\\", "/"))
    candidate = raw if absolute else winpath.join(install_dir, raw)
    target = winpath.native(candidate)
    # realpath resolves junctions, symlinks and the drive-relative "D:foo" form that
    # winpath.drive_of does not treat as absolute, so each of those lands outside the
    # install dir and is refused here rather than launched.
    if not _within(winpath.native(install_dir), target):
        return False, "executable must be inside the game folder"
    if not os.path.isfile(target):
        return False, "no such executable"
    return True, candidate


# -- settings ------------------------------------------------------------

# Keys the settings panel may write. Anything else is rejected rather than ignored, so
# a typo in the UI surfaces instead of quietly landing in config.json.
_SECRET_KEYS = ("steam_api_key", "steamgriddb_key")
# Changing these cannot take effect until the process restarts or install.py re-runs.
_RESTART_KEYS = ("port", "playtime_poll_seconds")
_SHORTCUT_KEYS = ("browser", "window_size")


class Invalid(ValueError):
    """A setting the user can fix, phrased for them rather than for a log."""


def _v_path(value, field):
    if not isinstance(value, str):
        raise Invalid(f"{field} must be text")
    value = value.strip().replace("/", "\\")
    if not value:
        raise Invalid(f"{field} must not be empty")
    if "\x00" in value or "\n" in value:
        raise Invalid(f"{field} contains an illegal character")
    if not winpath.drive_of(value) and not value.startswith("\\\\"):
        raise Invalid(f"{value!r} is not a Windows path (try D:\\Games)")
    # Keep a bare drive root as "D:\"; strip the trailing slash from anything else.
    return value if len(value) <= 3 else value.rstrip("\\")


def _v_paths(value, field):
    if not isinstance(value, list):
        raise Invalid(f"{field} must be a list of folders")
    if len(value) > 64:
        raise Invalid(f"{field}: too many folders")
    out, seen = [], set()
    for item in value:
        path = _v_path(item, field)
        if path.lower() not in seen:
            seen.add(path.lower())
            out.append(path)
    return out


def _v_secret(value, field):
    if not isinstance(value, str):
        raise Invalid(f"{field} must be text")
    value = value.strip()
    if value and not re.fullmatch(r"[A-Za-z0-9._-]{1,128}", value):
        raise Invalid(f"{field} does not look like a key")
    return value


def _v_bool(value, field):
    if not isinstance(value, bool):
        raise Invalid(f"{field} must be true or false")
    return value


def _v_port(value, field):
    try:
        port = int(value)
    except (TypeError, ValueError):
        raise Invalid("port must be a number")
    if not 1024 <= port <= 65535:
        raise Invalid("port must be between 1024 and 65535")
    return port


def _v_steam_id(value, field):
    value = str(value).strip()
    if value and not re.fullmatch(r"\d{1,20}", value):
        raise Invalid("steam_id must be digits only")
    return value


def _v_browser(value, field):
    if value not in ("chrome", "edge", "default"):
        raise Invalid("browser must be chrome, edge or default")
    return value


# Protocols a manually added app may point at. The game schemes are the ones the shortcut
# scanner already accepts; http(s) covers web companions like a tracker site.
_APP_URL = re.compile(
    r"^(steam|com\.epicgames\.launcher|uplay|origin|goggalaxy|riotclient|battlenet|"
    r"roblox-player|minecraft|https?)://", re.I)

_TARGET_EXTS = (".exe", ".lnk", ".url")
_CONTROL = re.compile(r"[\x00-\x1f\x7f]")
# Module level so a test can point it somewhere it controls.
_SYSTEM_ROOT = winpath.native(os.environ.get("SystemRoot") or "C:\\Windows")


def _v_target(value, field="target", _depth=0):
    """What a manually added app points at: an executable, a shortcut, or a URL.

    This is the one route by which a request names a program the scanners never found,
    which is the whole point of the feature -- so the target is fenced rather than
    forbidden. That narrows what a bug in the request guard would be worth; it is not
    itself the boundary. `_guard` is.

    Note the ordering: a Windows drive letter is a syntactically valid URL scheme, so
    "C:\\Games\\X.exe" parses as the scheme "c:" and the path branch has to go first.
    """
    if not isinstance(value, str):
        raise Invalid("target must be text")
    value = value.strip()
    if not value:
        raise Invalid("target must not be empty")
    if _CONTROL.search(value) or '"' in value:
        raise Invalid("target contains an illegal character")

    # A leading "/" counts as absolute for the same reason _validate_exe accepts one:
    # under WSL and in the tests paths are POSIX. The checks below -- must exist, must
    # carry a game-shaped extension, must be outside the Windows directory -- are what
    # actually gate this, and they do not care which spelling arrived.
    if winpath.drive_of(value) or value.startswith("\\\\"):
        return _v_target_path(value.replace("/", "\\").rstrip("\\"), "\\", _depth)
    if value.startswith("/"):
        return _v_target_path(value.rstrip("/"), "/", _depth)

    if len(value) > 2048:
        raise Invalid("target is too long")
    if _APP_URL.match(value):
        return "url", value, {}
    raise Invalid("target must be a Windows path, or a steam:// or https:// link")


def _v_target_path(path, sep, _depth):
    if len(path) > 512:
        raise Invalid("target is too long")
    # \\?\ and \\.\ skip path normalisation and reach devices and pipes.
    if path.startswith(("\\\\?\\", "\\\\.\\")):
        raise Invalid("target must be an ordinary file path")
    if any(part in (".", "..") for part in path.split(sep)):
        raise Invalid("target must not contain . or ..")

    low = path.lower()
    if not low.endswith(_TARGET_EXTS):
        raise Invalid("target must be a .exe, or a .lnk / .url shortcut")
    if not os.path.isfile(winpath.native(path)):
        raise Invalid(f"{path} does not exist")
    # One rule instead of a list of names: it rules out cmd.exe, powershell.exe,
    # mshta.exe, rundll32.exe and every other System32 binary worth borrowing. No game
    # has ever lived in the Windows directory.
    if _within(_SYSTEM_ROOT, winpath.native(path)):
        raise Invalid("target must not be inside the Windows directory")

    if low.endswith(".exe"):
        return "exe", path, {}
    # Shortcuts are resolved now rather than launched later: storing the real target is
    # what gives the entry icon art and playtime tracking, and Popen cannot run a .lnk
    # anyway. One hop only -- a shortcut chain is not worth following.
    if _depth:
        raise Invalid("that shortcut points at another shortcut")
    if low.endswith(".lnk"):
        link = shortcut_scanner.resolve_link(path)
        if not link.get("target"):
            raise Invalid("could not read that shortcut's target")
        kind, value, _ = _v_target(link["target"], "target", _depth + 1)
        # A launcher-hosted app is its arguments: the target alone is just the launcher.
        # The icon is a loose .ico for the same reason -- the launcher binary's own icon
        # is the launcher's.
        return kind, value, {"args": link.get("args") or "",
                             "icon": _icon_beside(link.get("icon"), value)}
    found = shortcut_scanner._from_url(winpath.native(path))
    if not (found or {}).get("target"):
        raise Invalid("could not read a link out of that .url file")
    return _v_target(found["target"], "target", _depth + 1)


def _icon_beside(icon, target):
    """A shortcut's own icon file, when we can read it and it is not the target itself.

    IconLocation is "path,index". Only strip a trailing comma group that is actually an
    index -- a directory may legitimately have a comma in its name.
    """
    if not isinstance(icon, str) or not icon.strip():
        return ""
    icon = icon.strip()
    head, sep, tail = icon.rpartition(",")
    if sep and tail.strip().lstrip("-").isdigit():
        icon = head.strip()
    # Same absolute test as _v_target, and for the same reason: production is Windows,
    # but the suite builds real fixtures and runs on Linux too.
    if winpath.drive_of(icon) or icon.startswith("\\\\"):
        icon = icon.replace("/", "\\")
    elif not icon.startswith("/"):
        return ""
    if not icon or icon.lower() == (target or "").lower():
        return ""   # art.py would have found the target's own icon anyway
    if not icon.lower().endswith((".ico", ".exe", ".dll")):
        return ""
    if not os.path.isfile(winpath.native(icon)):
        return ""
    return icon


def _v_args(value, field="args"):
    """Command-line arguments, given as one string, split into an argv list.

    Neither shlex preset works here. posix=True eats the backslashes out of
    "-Dpath=C:\\mc\\lib"; posix=False leaves the quotes attached, and stripping a
    token's outer quotes afterwards mangles '--dir="C:\\Program Files\\X"' into two
    tokens because the quote is in the middle. So configure the lexer instead: posix
    rules for quoting, with backslash disabled as an escape character.
    """
    if value in (None, ""):
        return []
    if isinstance(value, list):
        parts = [str(v) for v in value]
    elif isinstance(value, str):
        if len(value) > 1024:
            raise Invalid("arguments are too long")
        lex = shlex.shlex(value, posix=True)
        lex.whitespace_split = True
        lex.escape = ""        # a Windows path is nothing but backslashes
        lex.commenters = ""    # "#" is a legal character in an argument
        try:
            parts = list(lex)
        except ValueError:
            raise Invalid("arguments have an unclosed quote")
    else:
        raise Invalid("arguments must be text")
    if len(parts) > 32:
        raise Invalid("too many arguments")
    for part in parts:
        if len(part) > 512 or _CONTROL.search(part):
            raise Invalid("arguments contain an illegal value")
    return parts


def _v_app_name(value, field="name"):
    if not isinstance(value, str):
        raise Invalid("name must be text")
    value = " ".join(value.split())
    if not value:
        raise Invalid("name must not be empty")
    if len(value) > 120:
        raise Invalid("name is too long")
    if _CONTROL.search(value):
        raise Invalid("name contains an illegal character")
    return value


def _v_companions(value, game_id, already=()):
    """Ids of other library entries to launch alongside this game.

    An id that is already stored is kept even when it is not in the library right now:
    a folder id is path-derived, so an offline drive makes its game disappear, and
    refusing the save would quietly delete a setup the user still wants.
    """
    if not isinstance(value, list):
        raise Invalid("companions must be a list")
    if len(value) > 8:
        raise Invalid("a game can have at most 8 companion apps")
    out = []
    for item in value:
        if not isinstance(item, str) or not item or len(item) > 200:
            raise Invalid("each companion must be a game id")
        if item == game_id:
            raise Invalid("a game cannot be its own companion")
        if not find_game(item) and item not in already:
            raise Invalid(f"no such app: {item}")
        if item not in out:
            out.append(item)
    return out


def _v_groups(value):
    if not isinstance(value, list) or not all(isinstance(g, str) for g in value):
        raise Invalid("groups must be a list of names")
    picked = list(dict.fromkeys(value))
    known = {g["name"] for g in STATE["groups"]}
    unknown = [g for g in picked if g not in known]
    if unknown:
        raise Invalid(f"no such group: {unknown[0]}")
    return picked


def _rule(overrides, game_id):
    """The game's own rule, made if there is none. groups.tidy() drops it again when empty."""
    if not isinstance(overrides.get(game_id), dict):
        overrides[game_id] = {}
    return overrides[game_id]


@contextmanager
def editing_overrides():
    """What overrides.json holds, for changing. The caller writes it back before leaving.

    A file that cannot be read is a typo in a hand edit. Saving over it would lose everything
    in it, so nothing is saved until it is repaired.
    """
    with config.OVERRIDES_LOCK:
        overrides = config.read_json(config.OVERRIDES_JSON, None)
        if overrides is None and not os.path.exists(config.OVERRIDES_JSON):
            overrides = {}
        if not isinstance(overrides, dict):
            raise Invalid("data/overrides.json has a mistake in it, so nothing was saved. "
                          "Fix it by hand first.")
        yield overrides


_EDITABLE = {
    "scan_roots": _v_paths,
    "extra_game_dirs": _v_paths,
    "steam_api_key": _v_secret,
    "steamgriddb_key": _v_secret,
    "steam_id": _v_steam_id,
    "include_owned": _v_bool,
    "port": _v_port,
    "browser": _v_browser,
    "steam_root": _v_path,
    "epic_manifests": _v_path,
    "xbox_games": _v_path,
    "riot_root": _v_path,
}


def settings_payload():
    """Current settings, with secrets described rather than disclosed.

    A masked value in the same field invites the client to send the mask back and
    overwrite the real key with bullets, so secrets travel as {set, hint} instead and
    "leave blank to keep" is the natural default.
    """
    cfg = config.load()
    values = {k: cfg.get(k) for k in _EDITABLE if k not in _SECRET_KEYS}
    secrets = {}
    for key in _SECRET_KEYS:
        raw = (cfg.get(key) or "").strip()
        secrets[key] = {"set": bool(raw), "hint": raw[-4:] if len(raw) > 4 else ""}
    return {
        "config": values,
        "secrets": secrets,
        "defaults": {k: config.DEFAULTS.get(k) for k in _EDITABLE},
        "config_path": winpath.windows(config.CONFIG_JSON),
    }


_config_lock = threading.Lock()   # from reading config.json until it is written back


def write_settings(payload):
    """Validate and merge into config.json. Returns (response, error)."""
    if not isinstance(payload, dict):
        return None, "expected an object"

    changes = {}
    for key, value in payload.items():
        if key not in _EDITABLE:
            return None, f"unknown setting: {key}"
        # A secret left out, or sent as null, keeps whatever is already stored.
        if key in _SECRET_KEYS and value is None:
            continue
        try:
            changes[key] = _EDITABLE[key](value, key)
        except Invalid as exc:
            return None, str(exc)

    with _config_lock:
        # As with overrides.json: a typo in a hand edit must not cost everything else in it.
        stored = config.read_json(config.CONFIG_JSON, None)
        if stored is None and not os.path.exists(config.CONFIG_JSON):
            stored = {}
        if not isinstance(stored, dict):
            return None, ("config.json has a mistake in it, so nothing was saved. "
                          "Fix it by hand first.")
        before = config.load()
        stored.update(changes)
        config.write_json(config.CONFIG_JSON, stored)

    changed = [k for k, v in changes.items() if before.get(k) != v]
    # Folders that do not exist are allowed -- a drive can be offline -- but say so. A
    # path that exists and is not a directory is a different mistake, and pointing at an
    # executable is common enough to name the fix.
    warnings = []
    for key in ("scan_roots", "extra_game_dirs"):
        for path in changes.get(key, []):
            if winpath.isdir(path):
                continue
            warnings.append(f"{path} is a file, not a folder. Use \u201cAdd a game or app\u201d for it"
                            if winpath.exists(path)
                            else f"{path} does not exist right now")
    if any(k in changed for k in _SECRET_KEYS):
        art.reset_network_state()

    return {
        "ok": True,
        "changed": changed,
        "warnings": warnings,
        "restart_required": [k for k in changed if k in _RESTART_KEYS],
        "reinstall_required": [k for k in changed if k in _SHORTCUT_KEYS],
    }, None


# -- manually added apps -------------------------------------------------

# Entries the user creates live in overrides.json under "extra_games", the same reserved
# list a hand-edited file may use. Only ids under this prefix are reachable over HTTP,
# which is what keeps /api/apps from being a way to write an arbitrary id into a list
# apply_overrides reads as a list.
_MANUAL_PREFIX = "manual:"


def _extra_games(overrides):
    """The extra_games list, as a copy we can mutate.

    A hand-edited file may have it as something other than a list. Overwriting that would
    throw the user's data away, so the caller turns None into a 400 instead.
    """
    raw = overrides.get("extra_games")
    if raw is None:
        return []
    return list(raw) if isinstance(raw, list) else None


def _manual_id(name, taken):
    """manual: plus a slug of the name, in the idiom the shortcut scanner already uses."""
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    if not slug:
        slug = f"app-{int(time.time())}"
    candidate = f"{_MANUAL_PREFIX}{slug}"
    n = 2
    while candidate in taken:
        candidate = f"{_MANUAL_PREFIX}{slug}-{n}"
        n += 1
    return candidate


def _name_conflict(name, own_id):
    """The game already holding this name, normalised the way the scan dedupes.

    extra_games are merged *after* dedupe_by_name, so nothing downstream would collapse a
    collision -- it would just sit there as two identical tiles and fail --selftest.
    """
    key = scan._NAME_KEY.sub("", name.lower())
    if not key:
        return None
    for game in STATE["library"].get("games", []):
        if game["id"] != own_id and scan._NAME_KEY.sub("", game["name"].lower()) == key:
            return game
    return None


def _install_manual_record(entry, overrides):
    """Put a saved entry into the live library without waiting for a rescan.

    The dict already in STATE["library"] is the one find_game hands out, so an edit
    updates it in place rather than replacing it.
    """
    games = STATE["library"].setdefault("games", [])
    fresh = scan._blank_record(entry)
    record = next((g for g in games if g["id"] == fresh["id"]), None)
    if record is None:
        record = fresh
        games.append(record)
    else:
        record.clear()
        record.update(fresh)
    # apply_overrides appends every other extra_games entry to the list it is given, so
    # hand it a throwaway rather than the library.
    scan.apply_overrides([record], overrides)
    scan.enrich([record], overrides)
    games.sort(key=lambda g: g["name"].lower())
    STATE["library"]["count"] = len(games)
    config.write_json(config.LIBRARY_JSON, STATE["library"])
    return record


def launch_companions(game):
    """Start the apps configured to run alongside `game`; returns (started, problems).

    The game itself has already been launched by the time this runs, so a companion that
    fails is reported rather than raised -- a broken helper must never cost you the thing
    you actually clicked. The playtime tracker skips anything used as a companion, because
    a helper left running all day would otherwise log a session against itself.
    """
    also, failed = [], []
    for mate_id in game.get("companions") or []:
        mate = find_game(mate_id)
        if not mate:
            # Folder ids are path-derived, so moving a folder renames its game. Say so
            # rather than quietly dropping it: the drive may simply be offline.
            failed.append(f"{mate_id} is no longer in your library")
            continue
        try:
            # One level only. A companion's own companions are never followed, which is
            # what makes a cycle impossible to build rather than merely unlikely.
            launcher.launch(mate)
        except (launcher.LaunchError, OSError) as exc:
            failed.append(f"{mate['name']}: {exc}")
            continue
        also.append(mate["name"])
        print(f"[launch]   + {mate['name']}")
    return also, failed


def _drop_companion(overrides, game_id):
    """Remove a deleted app from every rule that listed it as a companion."""
    for key, rule in list(overrides.items()):
        if key in ("extra_games", "owned_games") or not isinstance(rule, dict):
            continue
        mates = rule.get("companions")
        if not isinstance(mates, list) or game_id not in mates:
            continue
        kept = [c for c in mates if c != game_id]
        if kept:
            rule["companions"] = kept
        else:
            rule.pop("companions", None)
        if not rule:
            overrides.pop(key, None)


# -- HTTP ----------------------------------------------------------------


class Handler(BaseHTTPRequestHandler):
    server_version = "GameDashboard/1.0"
    # Without this the default is HTTP/1.0, i.e. Connection: close, so every one of the
    # tiles opens its own TCP connection and a full art reload takes about a second.
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        pass  # the default logger writes a line per request; too noisy

    # -- helpers --

    def _send(self, status, body, content_type="application/json", extra=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body).encode("utf-8")
        elif isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        if content_type == "application/json":   # answers are for now, and some are about keys
            self.send_header("Cache-Control", "no-store")
        for key, value in (extra or {}).items():
            self.send_header(key, value)
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _send_file(self, path, cache=False, extra=None):
        try:
            stamp = os.path.getmtime(path)
            with open(path, "rb") as fh:
                body = fh.read()
        except OSError:
            return self._send(404, {"error": "not found"})

        headers = dict(extra or {})
        if cache:
            headers.setdefault("Cache-Control", "public, max-age=86400")
        etag = '"%x-%x"' % (int(stamp), len(body))
        headers["ETag"] = etag

        # A tile that is still showing the right image must not be re-sent; that round
        # trip is what makes the grid blink when it re-renders.
        if self.headers.get("If-None-Match") == etag:
            self.send_response(304)
            for key, value in headers.items():
                self.send_header(key, value)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None

        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        return self._send(200, body, ctype, headers)

    def _refuse(self, status, message):
        """Reject a request without having read its body.

        The body bytes are still sitting in the socket, and this connection is keep-alive
        (HTTP/1.1, which the grid depends on). Leaving them there desynchronises the
        parser, so the *next* request on the connection starts mid-body and comes back
        as a nonsense 501. Closing is simpler and cheaper than draining an arbitrary
        body from a caller we have already decided not to trust.
        """
        self.close_connection = True
        self._send(status, {"error": message}, extra={"Connection": "close"})
        return False

    def _guard(self):
        """Refuse anything a page on another origin could have aimed at us.

        Binding loopback keeps the network out, but it is not a boundary against the
        user's own browser: any site they have open can POST to 127.0.0.1. Requiring a
        JSON content type is what forces a CORS preflight on those requests, and since
        no CORS headers are ever emitted the preflight fails and the request never
        arrives. Without it they are "simple requests" that get sent regardless of
        whether the other origin may read the reply — and override -> launch never
        needed to read one.
        """
        port = STATE.get("port") or STATE["cfg"].get("port")
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}", f"[::1]:{port}"}

        # No Host match -> a DNS-rebinding name is pointing at us.
        if (self.headers.get("Host") or "").strip() not in hosts:
            return self._refuse(403, "bad host")

        origin = (self.headers.get("Origin") or "").strip()
        if origin and origin not in {f"http://{h}" for h in hosts}:
            return self._refuse(403, "cross-origin request refused")

        # Modern browsers state the relationship themselves. Absent on curl and other
        # non-browser clients, so this only ever tightens the browser case.
        site = (self.headers.get("Sec-Fetch-Site") or "").strip().lower()
        if site and site not in ("same-origin", "none"):
            return self._refuse(403, "cross-site request refused")

        if self.command == "POST":
            ctype = (self.headers.get("Content-Type") or "").split(";")[0].strip()
            if ctype.lower() != "application/json":
                return self._refuse(415, "expected Content-Type: application/json")
        return True

    _MAX_BODY = 1 << 20

    def _too_large(self):
        """Refuse an oversized body, which is never read. See _refuse for why that closes."""
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = -1
        if 0 <= length <= self._MAX_BODY:
            return False
        self._refuse(413, "request is too large")
        return True

    def _body_json(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
            payload = json.loads(self.rfile.read(length) or b"{}")
        except (ValueError, OSError):
            return {}
        # Every caller does payload.get(...); a list or string body would raise there.
        return payload if isinstance(payload, dict) else {}

    # -- routes --

    def do_GET(self):
        if not self._guard():
            return None
        parsed = urlparse(self.path)
        route = posixpath.normpath(parsed.path)
        query = parse_qs(parsed.query)

        if route in ("/", "/index.html"):
            return self._send_file(os.path.join(config.WEB_DIR, "index.html"))

        # Where the new page was while it was being built. Not a permanent redirect: a browser
        # would remember that one for good.
        if route == "/new":
            return self._send(302, {"moved": "/"}, extra={"Location": "/"})

        if route == "/api/games":
            return self._send(200, games_payload())

        if route == "/api/art":
            return self._art(query.get("id", [""])[0], query.get("v", ["0-"])[0])

        if route == "/api/picture":
            return self._picture(*(query.get(k, [""])[0] for k in ("id", "kind", "v")))

        if route == "/api/picture/source":
            return self._picture_source(query.get("id", [""])[0], query.get("kind", [""])[0])

        if route == "/api/covers":
            return self._covers(query.get("id", [""])[0], query.get("name", [""])[0])

        if route == "/api/covers/small":
            return self._small_cover(query.get("key", [""])[0])

        if route == "/api/candidates":
            return self._candidates(query.get("id", [""])[0])

        if route == "/api/space":
            return self._send(200, space_payload())

        if route == "/api/stats":
            return self._send(200, stats_payload())

        if route == "/api/settings":
            return self._send(200, settings_payload())

        if route == "/api/view":
            return self._send(200, view.load())

        if route == "/api/detect":
            return self._detect(query.get("refresh", [""])[0] == "1")

        if route.startswith("/api/"):
            return self._send(404, {"error": "unknown endpoint"})

        # Static assets, confined to web/. The containment test is a path comparison,
        # not a string prefix: "web-backup" starts with "web" but is not inside it.
        rel = route.lstrip("/")
        target = os.path.join(config.WEB_DIR, rel)
        if not _within(config.WEB_DIR, target) or not os.path.isfile(target):
            return self._send(404, {"error": "not found"})
        # Kept but always checked: a day-old main.js talking to an updated server breaks in
        # ways that look like bugs, and on loopback the check costs nothing.
        return self._send_file(target, cache=True, extra={"Cache-Control": "no-cache"})

    def do_POST(self):
        if not self._guard() or self._too_large():
            return None
        try:
            return self._post(posixpath.normpath(urlparse(self.path).path), self._body_json())
        except (Invalid, groups.Refused, view.Refused) as exc:
            return self._send(400, {"error": str(exc)})

    def _post(self, route, payload):
        if route == "/api/launch":
            return self._launch(payload.get("id"))
        if route == "/api/reveal":
            return self._reveal(payload.get("id"))
        if route == "/api/uninstall":
            return self._uninstall(payload.get("id"))
        if route == "/api/rescan":
            start_scan()
            return self._send(200, {"ok": True, "scanning": True})
        if route == "/api/sizes":
            start_sizes()
            return self._send(200, {"ok": True, "sizing": True})
        if route == "/api/override":
            return self._override(payload)
        if route == "/api/games":
            return self._change_games(payload)
        if route == "/api/groups":
            return self._change_groups(payload)
        if route == "/api/apps":
            return self._apps(payload)
        if route == "/api/apps/remove":
            return self._apps_remove(payload)
        if route == "/api/settings":
            return self._settings(payload)
        if route == "/api/view":
            return self._send(200, {"ok": True, "view": view.change(payload)})
        if route == "/api/picture":
            return self._keep_picture(payload)
        return self._send(404, {"error": "unknown endpoint"})

    # -- handlers --

    def _launch(self, game_id):
        game = find_game(game_id)
        if not game:
            return self._send(404, {"error": "no such game"})
        try:
            what = launcher.launch(game)
        except launcher.LaunchError as exc:
            return self._send(400, {"error": str(exc)})
        except OSError as exc:
            return self._send(500, {"error": f"launch failed: {exc}"})

        if STATE["tracker"]:
            STATE["tracker"].watch(game)
        print(f"[launch] {game['name']} -> {what}")

        also, failed = launch_companions(game)
        return self._send(200, {"ok": True, "launched": what,
                                "also": also, "failed": failed})

    def _reveal(self, game_id):
        game = find_game(game_id)
        if not game:
            return self._send(404, {"error": "no such game"})
        try:
            launcher.reveal(game)
        except (launcher.LaunchError, OSError) as exc:
            return self._send(400, {"error": str(exc)})
        return self._send(200, {"ok": True})

    def _uninstall(self, game_id):
        """Hand a game over to whatever can uninstall it. Takes an id and nothing else: which
        command that means is worked out here, again, from what Windows has on record now."""
        game = find_game(game_id)
        if not game or not _can_uninstall(game):
            return self._send(404, {"error": "no such installed game"})
        if STATE["tracker"] and game["id"] in STATE["tracker"].playing():
            return self._send(400, {"error": f"{game['name']} is running. Close it first"})
        try:
            how = uninstall.start(game, uninstall.listed())
        except (launcher.LaunchError, OSError) as exc:
            return self._send(400, {"error": str(exc)})
        print(f"[uninstall] {game['name']} -> {how}")
        watch_leaving(game)
        return self._send(200, {"ok": True, "how": how})

    def _art(self, game_id, version):
        game = find_game(game_id)
        if not game:
            return self._send(404, {"error": "no such game"})
        try:
            path, kind = art.resolve(game, STATE["cfg"])
        except Exception as exc:
            print(f"[art] {game['name']}: {exc}")
            path, kind = None, "placeholder"

        if path and not _art_servable(path):
            # An art_override can be hand-written into overrides.json, so the bytes are
            # only served once they are confirmed to be an image.
            print(f"[art] refusing to serve non-image {path}")
            path = None

        if path:
            # Version "0-" means nothing was saved when the page was built, so the same
            # address can later stand for a different picture. Let the browser keep the
            # bytes, but make it ask.
            return self._send_file(path, cache=True, extra=(
                {"Cache-Control": "no-cache"} if version.startswith("0-") else None))
        return self._send(
            200, art.placeholder_svg(game["name"]), "image/svg+xml",
            {"Cache-Control": "no-cache"},
        )

    def _picture(self, game_id, kind, version):
        """A prepared picture, or the wide art, which is shown as it came."""
        path = None
        if find_game(game_id) and kind in pictures.KINDS + ("wide",):
            path, current = pictures.find(game_id, kind)
        if not path:
            return self._send(404, {"error": "no such picture"})
        # The version is a hash of the bytes, so the matching address never changes.
        cache = ("public, max-age=31536000, immutable" if version == current else "no-cache")
        return self._send_file(path, cache=True, extra={
            "Cache-Control": cache, "X-Content-Type-Options": "nosniff"})

    def _picture_source(self, game_id, kind):
        """The original the page prepares a picture from. Empty when there is none."""
        game = find_game(game_id)
        if not game or kind not in pictures.KINDS:
            return self._send(404, {"error": "no such picture"})
        try:
            payload, via, made_from = pictures.source(game, STATE["cfg"], kind)
        except storeinfo.Unreachable as exc:
            print(f"[pictures] {game['name']}: {exc}")
            return self._send(503, {"error": "could not reach the store"})
        headers = {"X-Picture-Via": via, "X-Picture-From": made_from,
                   "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
        if not payload:
            return self._send(200, b"", "text/plain", headers)
        return self._send(200, payload, pictures.sniff(payload)[1], headers)

    def _keep_picture(self, payload):
        """Store a picture the page prepared.

        Like _override, only for a game that exists. Everything else about the request is
        checked in pictures.keep, and nothing in it ever becomes part of a file name.
        """
        game_id = payload.get("id")
        game = find_game(game_id) if isinstance(game_id, str) else None
        if not game:
            return self._send(404, {"error": "no such game"})
        try:
            pictures.keep(game, STATE["cfg"], payload)
        except pictures.Refused as exc:
            return self._send(exc.status, {"error": str(exc)})
        return self._send(200, {"ok": True, "pictures": pictures.state(game, STATE["cfg"])})

    def _covers(self, game_id, name):
        """What the cover picker shows. Only a name goes in, and only keys come out."""
        game = find_game(game_id)
        if not game:
            return self._send(404, {"error": "no such game"})
        try:
            name = _v_app_name(name) if name.strip() else game["name"]
        except Invalid as exc:
            return self._send(400, {"error": str(exc)})
        return self._send(200, dict(covers.look(game, STATE["cfg"], name), name=name))

    def _small_cover(self, key):
        try:
            payload = covers.small(key)
        except storeinfo.Unreachable as exc:
            print(f"[covers] {exc}")
            return self._send(503, {"error": "could not reach the store"})
        if not payload:
            return self._send(404, {"error": "no such picture"})
        return self._send(200, payload, pictures.sniff(payload)[1], {
            "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff"})

    def _candidates(self, game_id):
        game = find_game(game_id)
        if not game or not game.get("install_dir"):
            return self._send(404, {"error": "no folder for this game"})
        found = exefind.candidates(game["install_dir"], game["name"], limit=30)
        return self._send(200, {"candidates": found})

    def _detect(self, refresh):
        """Detection is a few seconds of disk work, so the answer is kept."""
        found = STATE.get("detected")
        if not found or refresh:
            try:
                found = detect.run(STATE["cfg"])
            except Exception as exc:
                print(f"[detect] failed: {exc}")
                found = {"candidates": [], "launchers": {}, "drives": [], "error": str(exc)}
            STATE["detected"] = found
        # Folders can be ticked while this was looking. A folder that is in use but listed as
        # new would come up unticked, and saving that would drop it.
        cfg = config.load()
        used = {p.lower().rstrip("\\/")
                for p in (cfg.get("scan_roots") or []) + (cfg.get("extra_game_dirs") or [])}
        listed = [{**c, "already_configured": c["path"].lower().rstrip("\\/") in used}
                  for c in found["candidates"]]
        return self._send(200, {**found, "candidates": listed})

    def _settings(self, payload):
        result, error = write_settings(payload)
        if error:
            return self._send(400, {"error": error})
        STATE["cfg"] = config.load()
        # Only the port or the browser: nothing a scan would find differently.
        if set(payload) - {"port", "browser"}:
            STATE["detected"] = None
            start_scan()
        result["scanning"] = STATE["scanning"]
        return self._send(200, result)

    def _apps(self, payload):
        """Create or update an entry in overrides.json's extra_games list.

        This cannot ride on /api/override: that route refuses any id not already in the
        library precisely so a request can never write into the reserved list keys. So
        the rule here is the mirror image -- an update may only touch an id that is
        already an entry in extra_games, which keeps owned_games and every scanner-found
        game out of reach, and gives the product rule "you can only remove what you
        added". Everything else is Hide, because a rescan would bring it back anyway.
        """
        game_id = payload.get("id")
        if game_id is not None and not isinstance(game_id, str):
            return self._send(400, {"error": "id must be text"})
        try:
            name = _v_app_name(payload.get("name"))
            kind, target, extra = _v_target(payload.get("target"))
            # A shortcut's own arguments come first: they are what identifies the app,
            # and anything the user typed is additional.
            args = _v_args(extra.get("args")) + _v_args(payload.get("args"))
        except Invalid as exc:
            return self._send(400, {"error": str(exc)})

        with _lock, editing_overrides() as overrides:
            extras = _extra_games(overrides)
            if extras is None:
                return self._send(400, {
                    "error": "data/overrides.json has a malformed extra_games list — "
                             "fix it by hand"})

            if game_id:
                if not game_id.startswith(_MANUAL_PREFIX):
                    return self._send(400, {"error": "only apps you added can be edited"})
                entry = next((e for e in extras
                              if isinstance(e, dict) and e.get("id") == game_id), None)
                if entry is None:
                    return self._send(404, {"error": "no such app"})
            else:
                taken = {e.get("id") for e in extras if isinstance(e, dict)}
                taken |= {g["id"] for g in STATE["library"].get("games", [])}
                taken |= set(overrides)
                entry = {"id": _manual_id(name, taken)}
                extras.append(entry)
                game_id = entry["id"]

            clash = _name_conflict(name, game_id)
            if clash:
                return self._send(400, {
                    "error": f"\u201c{clash['name']}\u201d is already in your library "
                             f"(from {clash['source']}) — pick a different name"})

            was = entry.get("exe") or entry.get("url")
            was_icon = entry.get("icon")
            entry["name"] = name
            for stale in ("exe", "url", "args", "icon"):
                entry.pop(stale, None)
            if kind == "exe":
                entry["exe"] = target
                if args:
                    entry["args"] = args
            else:
                entry["url"] = target
            if extra.get("icon"):
                entry["icon"] = extra["icon"]
            elif was_icon and was == target:
                # Editing the name of an entry added from a shortcut must not cost it the
                # icon it came with -- the Target field shows the resolved exe by then.
                entry["icon"] = was_icon
            overrides["extra_games"] = extras

            rule = overrides.get(game_id)
            rule = dict(rule) if isinstance(rule, dict) else {}
            # A name set here is the entry's own; a leftover Rename rule would be applied
            # on top of it and make editing the name look like it did nothing.
            rule.pop("name", None)
            rule.pop("exe", None)
            if payload.get("visible") is False:
                rule["hidden"] = True
            else:
                rule.pop("hidden", None)
            if rule:
                overrides[game_id] = rule
            else:
                overrides.pop(game_id, None)

            config.write_json(config.OVERRIDES_JSON, overrides)
            if was != target:
                art.forget(game_id)   # or a re-pointed entry keeps the old icon card
            record = _install_manual_record(entry, overrides)

        warnings = ([] if kind == "exe" else
                    [f"{name} has no executable, so it gets no cover art from its icon "
                     f"and no playtime tracking"])
        return self._send(200, {"ok": True, "id": game_id, "warnings": warnings,
                                "game": record})

    def _apps_remove(self, payload):
        game_id = payload.get("id")
        if not isinstance(game_id, str) or not game_id.startswith(_MANUAL_PREFIX):
            return self._send(400, {"error": "only apps you added can be removed"})

        with _lock, editing_overrides() as overrides:
            extras = _extra_games(overrides)
            if extras is None:
                return self._send(400, {
                    "error": "data/overrides.json has a malformed extra_games list — "
                             "fix it by hand"})
            kept = [e for e in extras
                    if not (isinstance(e, dict) and e.get("id") == game_id)]
            if len(kept) == len(extras):
                return self._send(404, {"error": "no such app"})

            overrides["extra_games"] = kept
            overrides.pop(game_id, None)
            _drop_companion(overrides, game_id)
            config.write_json(config.OVERRIDES_JSON, overrides)

            games = [g for g in STATE["library"].get("games", []) if g["id"] != game_id]
            for game in games:
                mates = game.get("companions")
                if mates and game_id in mates:
                    game["companions"] = [c for c in mates if c != game_id]
            STATE["library"]["games"] = games
            STATE["library"]["count"] = len(games)
            config.write_json(config.LIBRARY_JSON, STATE["library"])

        # playtime.json keeps its entry on purpose: the id is a deterministic slug of the
        # name, so re-adding the same app gets its history back.
        art.forget(game_id)
        pictures.forget(game_id)
        return self._send(200, {"ok": True, "removed": game_id})

    def _override(self, payload):
        game_id = payload.get("id")
        if not isinstance(game_id, str) or not game_id:
            return self._send(400, {"error": "id required"})

        # Only ever override a game that exists. That is all the UI does, and it also
        # keeps the reserved keys apply_overrides reads as lists (extra_games,
        # owned_games) out of reach — a dict written to one of those breaks every
        # later scan with an AttributeError until the file is repaired by hand.
        game = find_game(game_id)
        if not game:
            return self._send(404, {"error": "no such game"})

        if payload.get("exe"):
            ok, resolved = _validate_exe(game, payload["exe"])
            if not ok:
                return self._send(400, {"error": resolved})
            payload = dict(payload, exe=resolved)

        if payload.get("steam_appid") is not None:
            try:
                appid = int(payload["steam_appid"])
            except (TypeError, ValueError):
                return self._send(400, {"error": "steam_appid must be a number"})
            if not 1 <= appid <= 20_000_000:
                return self._send(400, {"error": "steam_appid out of range"})
            payload = dict(payload, steam_appid=appid)

        if "companions" in payload:
            stored = config.read_json(config.OVERRIDES_JSON, {})
            saved = stored.get(game_id) if isinstance(stored, dict) else None
            already = (saved or {}).get("companions") or []
            try:
                payload = dict(payload, companions=_v_companions(
                    payload["companions"], game_id, already))
            except Invalid as exc:
                return self._send(400, {"error": str(exc)})

        if payload.get("type") not in (None, "") + scan.TYPES:
            return self._send(400, {"error": "type must be game, launcher or tool"})
        checked = payload.get("checked") or []
        if not isinstance(checked, list) or any(c not in scan.CHECKED for c in checked):
            return self._send(400, {"error": f"checked must be some of: {', '.join(scan.CHECKED)}"})
        if payload.get("groups") is not None:
            return self._send(400, {"error": "groups are chosen through /api/games"})

        if payload.get("art"):
            art_path = payload["art"]
            if not isinstance(art_path, str) or not art_path.lower().endswith(_IMAGE_EXTS):
                return self._send(400, {"error": "cover art must be an image file"})
            if not _is_image_file(winpath.native(art_path)):
                return self._send(400, {"error": "that file is not a readable image"})
        if payload.get("cover"):
            cover = covers.chosen(payload["cover"])
            if not cover:
                return self._send(400, {"error": "that cover is not on offer any more. Look again"})
            payload = dict(payload, cover=cover)

        with editing_overrides() as overrides:
            rule = _rule(overrides, game_id)
            # There is one cover, so choosing one kind takes the other back.
            for one, other in (("cover", "art"), ("art", "cover")):
                if payload.get(one):
                    rule.pop(other, None)
            for field in ("name", "exe", "steam_appid", "art", "cover", "hidden", "companions", "type",
                          "checked"):
                if field in payload:
                    value = payload[field]
                    if value in (None, "", []):   # [] is how the companion picker says "none"
                        rule.pop(field, None)
                    else:
                        rule[field] = value
            if "groups" in payload:
                rule.pop("groups", None)   # back to the automatic moods. Own groups stay
            groups.tidy(overrides, game_id)
            config.write_json(config.OVERRIDES_JSON, overrides)

            # Re-apply in place so the UI updates without a full rescan.
            if {"steam_appid", "art", "cover"} & set(payload):
                art.forget(game_id)
            scan.restore(game)
            scan.enrich(scan.apply_overrides([game], overrides), overrides)
            config.write_json(config.LIBRARY_JSON, STATE["library"])
        return self._send(200, {"ok": True, "override": rule})

    def _change_games(self, payload):
        """Favourites, play status and groups of many games: {ids, favourite, status, add, remove}.

        One write however many games there are. library.json is left alone, because all of these
        are worked out again from the rules whenever it is read. An empty status means none.
        """
        ids = payload.get("ids")
        if not isinstance(ids, list) or not ids or not all(isinstance(i, str) for i in ids):
            raise Invalid("ids must be a list of games")
        favourite = payload.get("favourite")
        if favourite not in (None, True, False):
            raise Invalid("favourite must be true or false")
        status = payload.get("status")
        if status not in (None, "") + scan.STATUSES:
            raise Invalid("status must be one of: " + ", ".join(scan.STATUSES))
        with editing_overrides() as overrides:
            add, remove = (_v_groups(payload.get(k) or []) for k in ("add", "remove"))
            # As in _override: only games that exist, which keeps the reserved lists out of reach.
            games = {g["id"]: g for g in STATE["library"].get("games", [])}
            unknown = [i for i in ids if i not in games]
            if unknown:
                return self._send(404, {"error": f"no such game: {unknown[0]}"})
            for game_id in ids:
                rule = _rule(overrides, game_id)
                groups.change(rule, games[game_id].get("moods") or [], STATE["groups"], add, remove)
                if favourite:
                    rule["favourite"] = True
                elif favourite is False:
                    rule.pop("favourite", None)
                if status:
                    rule["status"] = status
                elif status == "":
                    rule.pop("status", None)
                groups.tidy(overrides, game_id)
            config.write_json(config.OVERRIDES_JSON, overrides)
            place_in_groups(overrides)
        return self._send(200, {"ok": True})

    @staticmethod
    def _known_ids(ids):
        """Only games that exist, which keeps the reserved lists in overrides.json out of reach."""
        if not isinstance(ids, list) or not all(isinstance(i, str) for i in ids):
            raise Invalid("keep must be a list of games")
        known = {g["id"] for g in STATE["library"].get("games", [])}
        unknown = [i for i in ids if i not in known]
        if unknown:
            raise Invalid(f"no such game: {unknown[0]}")
        return ids

    def _change_groups(self, payload):
        """Make, rename, delete, hide or order groups, or say what one fills itself by. Answers with
        the groups as they are now."""
        name, change = payload.get("name"), payload.get("change")
        with editing_overrides() as overrides:
            if change == "make":
                name = groups.make(overrides, name, payload.get("rules"))
            elif change == "rename":
                name = groups.rename(overrides, name, payload.get("to"))
            elif change == "delete":
                groups.delete(overrides, name)
            elif change == "hide":
                groups.hide(overrides, name, payload.get("hidden"))
            elif change == "order":
                groups.order(overrides, payload.get("names"))
            elif change == "rules":
                groups.set_rules(overrides, name, payload.get("rules"))
            elif change == "stop":
                groups.stop(overrides, name, self._known_ids(payload.get("keep")))
            elif change == "forget":
                groups.forget(overrides, name)
            else:
                raise Invalid("change must be make, rename, delete, hide, order, rules, stop or forget")
            config.write_json(config.OVERRIDES_JSON, overrides)
            place_in_groups(overrides)
            listed = STATE["groups"]
        return self._send(200, {"ok": True, "name": name, "group_details": listed})


class Server(ThreadingHTTPServer):
    """Never shares its port. Python asks for that by default, and on Windows it means that a
    second program can take the same port while the first one is still answering on it."""

    allow_reuse_address = os.name != "nt"
    daemon_threads = True
    # Python's 5 is less than the 6 connections Chrome opens at once: the last one waited half a second.
    request_queue_size = 64

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):   # Windows only
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


_PORT_WAIT = 8.0   # seconds. Windows can keep a port for a moment after a restart


def _take_port(port):
    """The server, listening on `port`. Raises OSError when another program keeps it."""
    deadline = time.monotonic() + _PORT_WAIT
    while True:
        try:
            return Server(("127.0.0.1", port), Handler)
        except OSError:
            if time.monotonic() > deadline:
                raise
            time.sleep(0.25)


def serve(port=None, open_browser=False):
    """Run until stopped. Returns False, with nothing touched, when it cannot start."""
    config.safe_console()
    config.ensure_dirs()
    cfg = config.load()
    port = port or cfg["port"]

    # Before the tracker: it writes to data/ from its first look on.
    if not alone.claim():
        print("[server] a dashboard is already running")
        return False
    try:
        httpd = _take_port(port)
    except OSError as exc:
        alone.release()
        print(f"[server] port {port} is in use by another program ({exc})")
        return False
    STATE["port"] = port
    print(f"[server] http://127.0.0.1:{port}")

    STATE["tracker"] = playtime.Tracker(cfg.get("playtime_poll_seconds", 15),
                                        lambda: STATE["library"].get("games", []))
    STATE["tracker"].start()

    # Bind first, scan second. A first run with no data/library.json can spend minutes
    # inside owned_steam's store lookups, and doing that before the socket exists means
    # the window opens on a dead port with no console (pythonw) to explain why. The
    # payload already carries a "scanning" flag, so the page loads and fills in.
    threading.Thread(
        target=load_library,
        args=(not os.path.exists(config.LIBRARY_JSON),),
        daemon=True,
    ).start()

    if open_browser:
        import webbrowser
        threading.Timer(0.5, webbrowser.open,
                        args=(f"http://127.0.0.1:{port}",)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n[server] stopped")
    finally:
        httpd.server_close()
        alone.release()
    return True


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser(description="Run the game dashboard server.")
    ap.add_argument("--port", type=int)
    ap.add_argument("--open", action="store_true", help="open a browser on start")
    args = ap.parse_args()
    raise SystemExit(0 if serve(args.port, args.open) else 1)
