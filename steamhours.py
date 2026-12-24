"""The hours Steam has already counted, read from its own files on this PC.

Steam keeps a lifetime total and a last-played time per game for every account that has
signed in here, in userdata/<account>/config/localconfig.vdf. No key and no network. The
files are Steam's: they are only ever opened for reading.
"""

import os
import threading

import vdf
import winpath

_lock = threading.Lock()
_files = {}   # path -> ((mtime, size), {appid: (minutes, last played)})


def read(cfg):
    """{appid: {"seconds", "last_played"}}, with every account on this PC added together."""
    base = winpath.native(winpath.join(cfg["steam_root"], "userdata"))
    try:
        accounts = sorted(os.listdir(base))
    except OSError:
        return {}

    totals = {}
    with _lock:
        for account in accounts:
            path = os.path.join(base, account, "config", "localconfig.vdf")
            for appid, (minutes, last) in _account(path).items():
                entry = totals.setdefault(appid, {"seconds": 0, "last_played": 0})
                entry["seconds"] += minutes * 60
                entry["last_played"] = max(entry["last_played"], last)
    return totals


def _account(path):
    """One account's games, parsed again only when Steam has rewritten the file."""
    try:
        before = _stamp(path)
        known = _files.get(path)
        if known and known[0] == before:
            return known[1]
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            text = fh.read()
        # Steam rewrites this file while it runs. A copy caught halfway would make hours
        # vanish until the next look, so it is dropped and the last good one stands.
        whole = text.rstrip().endswith("\n}") and _stamp(path) == before
    except OSError:
        return {}   # not every folder in userdata is an account that has played something
    if not whole:
        return known[1] if known else {}
    games = _parse(text)
    _files[path] = (before, games)
    return games


def _stamp(path):
    info = os.stat(path)
    return info.st_mtime_ns, info.st_size


def _parse(text):
    node = vdf.loads(text)
    for name in ("UserLocalConfigStore", "Software", "Valve", "Steam", "apps"):
        node = vdf.get(node, name, default={})
    games = {}
    for appid, app in (node.items() if isinstance(node, dict) else ()):
        minutes = _int(vdf.get(app, "Playtime"))
        if appid.isdigit() and minutes > 0:
            games[int(appid)] = (minutes, _int(vdf.get(app, "LastPlayed")))
    return games


def _int(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def combine(steam, own_total, sessions):
    """Seconds played, from Steam's total and the dashboard's own sessions.

    Steam counted the same sessions the dashboard did, so the two cannot simply be added.
    Steam's total is taken to cover everything up to its last-played time, and only what the
    dashboard saw after that is added. It is never less than the dashboard saw by itself.
    """
    if not steam:
        return own_total
    newer = sum(max(0, s["end"] - max(s["start"], steam["last_played"])) for s in sessions)
    return max(steam["seconds"] + newer, own_total)
