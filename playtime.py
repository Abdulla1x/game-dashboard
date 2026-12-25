"""Playtime for every game, however it was started.

Launched processes are not our children (Steam, Epic and Riot all re-parent them), and most
games are not started from here at all. So the tracker looks at what is running every few
seconds and works out which game each program belongs to, by its full path wherever Windows
gives one. When that is not clear, nothing is counted.

A session starts when Windows says the program started, not when it was noticed, and open
sessions are kept on disk. A game that was already running, or a dashboard that restarts in
the middle of one, therefore loses nothing.
"""

import os
import re
import threading
import time

import config
import exefind
import processes
import titles
import winpath

PLAYING_JSON = os.path.join(config.DATA_DIR, "playing.json")

# How long a launch from the dashboard can settle which of two entries sharing one program
# was meant.
_HINT_SECONDS = 180
# How often an unchanged open session is saved, so a power cut costs a minute at most.
_SAVE_SECONDS = 60
# A gap this much longer than the polling interval means the PC was asleep.
_SLEEP_SLACK = 90
_MIN_SESSION = 30   # ignore crashes and instant quits

# Programs that start a game rather than being one. Never counted, even when the scan
# picked one as the game's own program: the real game runs beside it.
_STARTER = re.compile(r"launcher|bootstrapper", re.I)
# Programs that sit in a game's folder and can run without it.
_HELPER = re.compile(r"launcher|bootstrapper|updater|patcher|crash|protected_?game|"
                     r"webengine|webview|upload|capture|diagnos", re.I)

# Minecraft is a Java program that lives in none of the library's folders. Each of its
# launchers keeps a private copy of Java that runs nothing else.
_MINECRAFT_JAVA = re.compile(
    r"\\(microsoft\.4297127d64ec6_[^\\]+\\.*\\runtime|\.minecraft\\runtime|"
    r"modrinthapp\\meta\\java_versions|curseforge\\minecraft\\install\\runtime)\\"
    r".*\\javaw?\.exe$")
_MINECRAFT_NAMES = {titles.key(n) for n in ("Minecraft", "Minecraft Launcher",
                                            "Minecraft: Java Edition")}


def _stem(name):
    return name[:-4] if name.lower().endswith(".exe") else name


def _is_helper(name):
    return bool(_HELPER.search(_stem(name))) or exefind.is_rejected(_stem(name))


class Library:
    """Looks up which game a running program belongs to."""

    def __init__(self, games):
        here = [g for g in games if g.get("installed", True) and not g.get("missing")]
        helpers = {c for g in games for c in g.get("companions") or []}
        # Everything else stays in the lookups below, so that a tool or launcher claims its
        # own programs instead of leaving them to a game.
        self.countable = {g["id"] for g in here
                          if g.get("type", "game") == "game" and g["id"] not in helpers}
        self.by_path, self.by_folder, self.by_name, self.moved = {}, {}, {}, {}
        for g in here:
            name = (g.get("exe_name") or "").lower()
            path = (g.get("exe_path") or "").lower()
            if name:
                self.by_name.setdefault(name, []).append(g["id"])
            # Riot's exe_path is the shared client, not the game named by exe_name.
            if name and winpath.basename(path) == name:
                self.by_path.setdefault(path, []).append(g["id"])
                key = (winpath.dirname(winpath.dirname(path)), name)
                self.moved.setdefault(key, []).append((g["id"], g["exe_path"]))
            folder = (g.get("install_dir") or "").lower().rstrip("\\")
            # A hand-added entry's folder is only wherever its program happens to sit, and
            # "Minecraft Launcher" is a launcher that stands for a game.
            if "\\" in folder and not g.get("user_added") and not _STARTER.search(g["name"]):
                self.by_folder.setdefault(folder, []).append(g["id"])
        self.minecraft = [g["id"] for g in here if g["id"] in self.countable
                          and titles.key(g["name"]) in _MINECRAFT_NAMES]

    def owners(self, process):
        """Ids of the entries a program could belong to. More than one means unclear."""
        if not process.path:
            return self._by_name(process.name.lower())
        path = process.path.lower()
        name = winpath.basename(path)
        if path in self.by_path and not _STARTER.search(_stem(name)):
            return self.by_path[path]
        if _MINECRAFT_JAVA.search(path):
            return self.minecraft
        if _is_helper(name):
            return []
        return self._by_folder(path) or self._moved(path, name)

    def _by_name(self, name):
        found = self.by_name.get(name, [])
        if len(found) != 1 or _stem(name) in exefind.GENERIC_NAMES or _STARTER.search(name):
            return []
        return found

    def _by_folder(self, path):
        """The deepest library folder holding this program."""
        folder, below = winpath.dirname(path), []
        while "\\" in folder:
            if folder in self.by_folder:
                return [] if exefind.in_skipped_dir(below) else self.by_folder[folder]
            below.append(winpath.basename(folder))
            folder = winpath.dirname(folder)
        return []

    def _moved(self, path, name):
        """Some games update into a new folder beside the old one, which then disappears."""
        key = (winpath.dirname(winpath.dirname(path)), name)
        return [i for i, old in self.moved.get(key, []) if not winpath.exists(old)]


class Tracker:
    """Polls for running games and records sessions to playtime.json."""

    def __init__(self, poll_seconds=15, games=list):
        self.poll_seconds = max(5, int(poll_seconds))
        self._games = games       # returns the current library
        self._lock = threading.Lock()
        self._data = config.read_json(config.PLAYTIME_JSON, {})
        self._open = {}           # game id -> {"start", "seen"}
        self._recovered = set()   # open sessions read back from disk, not yet confirmed
        self._hints = {}          # game id -> when it was launched from here
        self._last_tick = None
        self._last_save = 0
        self._thread = None
        saved = config.read_json(PLAYING_JSON, {})
        for game_id, s in (saved.items() if isinstance(saved, dict) else ()):
            if isinstance(s, dict) and all(isinstance(s.get(k), (int, float))
                                           for k in ("start", "seen")):
                self._open[game_id] = {"start": s["start"], "seen": s["seen"]}
                self._recovered.add(game_id)

    # -- public API ------------------------------------------------------

    def start(self):
        if self._thread is None:
            self._thread = threading.Thread(target=self._loop, daemon=True)
            self._thread.start()

    def watch(self, game):
        """Remember a launch from here. It only matters when two entries share a program."""
        with self._lock:
            self._hints[game["id"]] = time.time()

    def stats(self):
        with self._lock:
            return dict(self._data)

    def playing(self):
        """{game id: when its session started} for everything that is running."""
        with self._lock:
            return {game_id: int(session["start"]) for game_id, session in self._open.items()
                    if game_id not in self._recovered}

    def active_ids(self):
        return set(self.playing())

    # -- internals -------------------------------------------------------

    def _loop(self):
        while True:
            try:
                self._tick()
            except Exception as exc:
                print(f"[playtime] {exc}")
            time.sleep(self.poll_seconds)

    def _tick(self):
        games = self._games()
        found = processes.running() if games else None
        if not found:
            return   # no library yet, or no answer from Windows: neither ends a session
        now = time.time()
        library = Library(games)

        with self._lock:
            slept = (self._last_tick is not None
                     and now - self._last_tick > self.poll_seconds + _SLEEP_SLACK)
            self._last_tick = now
            alive = self._alive(library, found, now)

            ended = []
            for game_id, session in list(self._open.items()):
                same_run = game_id in alive and not slept
                if same_run and game_id in self._recovered:
                    # Running now and running then is only one session if it never stopped.
                    born = alive[game_id]
                    same_run = born is not None and born <= session["seen"]
                self._recovered.discard(game_id)
                if same_run:
                    session["seen"] = now
                else:
                    ended.append((game_id, session["start"], session["seen"]))
                    del self._open[game_id]

            opened = [i for i in alive if i not in self._open]
            # Recorded before playing.json forgets them. If the PC dies in between, the
            # session comes back on the next start and _begin finds nothing left to add.
            self._record(ended)
            for game_id in opened:
                born = None if slept else alive[game_id]
                self._open[game_id] = {"start": self._begin(game_id, born, now), "seen": now}
                print(f"[playtime] {game_id} started")

            if ended or opened or (self._open and now - self._last_save >= _SAVE_SECONDS):
                config.write_json(PLAYING_JSON, self._open)
                self._last_save = now

    def _alive(self, library, found, now):
        """{game id: when its earliest running program started, or None if unknown}"""
        alive = {}
        for process in found:
            owners, born = library.owners(process), process.started
            if len(owners) > 1:
                game_id, since = self._settle(owners, now)
                if since and born:
                    born = max(born, since)
            else:
                game_id = owners[0] if owners else None
            if game_id not in library.countable:
                continue
            if game_id not in alive:
                alive[game_id] = born
            elif born is not None:
                known = alive[game_id]
                alive[game_id] = born if known is None else min(known, born)
        return alive

    def _settle(self, owners, now):
        """(id, launch time) when several entries share one program, or (None, None).

        Only a launch from the dashboard says which was meant, and then it holds for as
        long as that session lasts.
        """
        for game_id in owners:
            if game_id in self._open:
                return game_id, None
        launched = [(self._hints[i], i) for i in owners
                    if now - self._hints.get(i, 0) <= _HINT_SECONDS]
        if not launched:
            return None, None
        when, game_id = max(launched)
        return game_id, when

    def _begin(self, game_id, born, now):
        """When a session starts: never before the last one recorded for the same game."""
        sessions = (self._data.get(game_id) or {}).get("sessions") or []
        last_end = sessions[-1]["end"] if sessions else 0
        return min(max(now if born is None else born, last_end), now)

    def _record(self, ended):
        changed = False
        for game_id, started, seen in ended:
            started = self._begin(game_id, started, seen)
            duration = int(seen - started)
            if duration < _MIN_SESSION:
                continue
            entry = self._data.setdefault(game_id, {"total_seconds": 0, "sessions": []})
            entry["total_seconds"] += duration
            entry["last_played"] = int(seen)
            entry["sessions"].append({"start": int(started), "end": int(seen)})
            changed = True
            print(f"[playtime] {game_id} +{duration // 60}m")
        if changed:
            config.write_json(config.PLAYTIME_JSON, self._data)
