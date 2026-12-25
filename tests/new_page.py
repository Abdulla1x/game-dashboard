"""Runs checks inside the new page, in a real browser, on the real server code.

The library is made up, and so are its pictures. A check is a function in tests/checks/: it
runs in the page, uses the page's own modules, and sends back what it found. Time is real
here, because these checks measure it.

    py tests/new_page.py          serves 300 made-up games on port 8799, to look at by hand
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock
from urllib.parse import parse_qs, urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)

import groups  # noqa: E402
import peicon  # noqa: E402
import server  # noqa: E402


def find_browser():
    for name in ("google-chrome", "chromium", "chromium-browser", "chrome", "msedge"):
        if shutil.which(name):
            return shutil.which(name)
    for base in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"):
        for rest in (("Google", "Chrome", "Application", "chrome.exe"),
                     ("Microsoft", "Edge", "Application", "msedge.exe")):
            path = os.path.join(os.environ.get(base, ""), *rest)
            if os.environ.get(base) and os.path.isfile(path):
                return path
    return None


BROWSER = find_browser()
CHECKS = os.path.join(HERE, "checks")
NOON = 1_790_000_000
WORDS = ("Amber Binary Copper Distant Eleven Frozen Golden Hidden Iron Jolly Kind Lunar Marble "
         "Northern Ocean Paper Quiet Rapid Silver Turbo Umbra Velvet Winter Yellow Zero 7th").split()
THINGS = "Harbour Racer Kingdom Drift Garden Signal Tower Arena Valley Protocol Shift".split()

# desk, couch on a 1080p TV, couch on a 4K TV: width, height, real pixels per page pixel
DESK, COUCH, COUCH_4K = (2560, 1440, 1), (1920, 1080, 1), (1920, 1080, 2)


def library(count):
    """Made-up games. A few have no logo, no wide art, or were never played."""
    games = []
    for i in range(count):
        name = f"{WORDS[i * 7 % len(WORDS)]} {THINGS[i * 5 % len(THINGS)]}"
        name += f" {i // 26 + 1}" if i >= 26 else ""
        moods = [groups.NAMES[i % 9]] + ([groups.NAMES[i * 2 % 9]] if i % 4 == 1 else [])
        games.append({
            "id": f"folder:T--{i}", "name": name, "source": "folder", "type": "game",
            "installed": True, "install_dir": f"T:\\{i}", "launch": {"kind": "exe", "value": "x"},
            "moods": moods, "groups": list(dict.fromkeys(moods)), "favourite": False,
            "playtime_minutes": i * 37 % 4000 if i % 3 else 0,
            "last_played": NOON - i * 40_000 if i % 3 else None,
            "found_name": name, "found_appid": None, "size_bytes": i * 700_000_000,
        })
    return games


def with_others(games):
    """The same library, with what is not an installed game, and with things to look at."""
    absent = [{
        "id": f"owned:S--{500 + i}", "name": name, "source": "steam", "type": "game",
        "installed": False, "install_dir": None, "launch": {"kind": "url", "value": f"{link}{i}"},
        "moods": [], "groups": [], "favourite": False, "size_bytes": 0, "steam_appid": 900 + i,
        "found_name": name, "found_appid": 900 + i, "playtime_minutes": 90 if i == 1 else 0,
    } for i, (name, link) in enumerate((
        ("Absent Harbour", "steam://install/"), ("Raven Absent", "steam://install/"),
        ("Zero Absent", "com.epicgames.launcher://apps/"),
        ("The Long Absent Chronicle: Definitive Edition", "steam://install/")))]
    tools = [{
        "id": f"folder:A--{600 + i}", "name": name, "source": "folder", "type": kind,
        "installed": here, "install_dir": f"A:\\{i}" if here else None, "moods": [], "groups": [],
        "launch": {"kind": "exe", "value": f"A:\\{i}\\App.exe"} if here
        else {"kind": "url", "value": "steam://install/77"},
        "favourite": False, "size_bytes": 0, "found_name": name, "found_appid": None,
    } for i, (name, kind, here) in enumerate((
        ("Steam", "launcher", True), ("Absent Benchmark Tool", "tool", False),
        ("Resource Archiver", "tool", True)))]
    games[4].update(match="likely", steam_appid=12345, store_title="Another Arena")
    games[10]["via"] = "icon"
    games[12].update(moods=[], groups=[])
    return games + absent + tools


TODAY = (2027, 1, 5)       # for the stats, whatever the day is
HOUR = 3600


def noon(*day):
    return int(time.mktime((*day, 12, 0, 0, 0, 0, -1)))


class Clock:
    """The time module as playstats.py sees it."""
    localtime = staticmethod(time.localtime)

    @staticmethod
    def time():
        return noon(*TODAY)


class Sessions:
    """Instead of the tracker: a year of made-up sessions, most of them of a few games. They begin
    on 10 March 2026. One is of a game that is gone, one of a launcher."""

    def __init__(self):
        self.recorded = {}
        first, last = noon(2026, 3, 10), noon(*TODAY) - 20 * HOUR
        day = 0
        while first + day * 24 * HOUR < last:
            for n in range(day % 4):   # nothing on every fourth day
                i = (day * 7 + n * 3) % (6 if day % 3 else 41)
                start = first + day * 24 * HOUR + (n * 4 - 3 + day % 5) * HOUR
                self.add(f"folder:T--{i}", start, start + (1 + (day * 13 + n) % 9) * 1500)
            day += 1
        self.add("folder:T--7", noon(2026, 8, 14) + 9 * HOUR, noon(2026, 8, 14) + 16 * HOUR)
        self.add("folder:T--gone", noon(2026, 12, 30), noon(2026, 12, 30) + 2 * HOUR)
        self.add("folder:A--600", noon(2026, 12, 30), noon(2026, 12, 30) + 90 * HOUR)

    def add(self, game_id, start, end):
        entry = self.recorded.setdefault(game_id, {"total_seconds": 0, "sessions": []})
        entry["sessions"].append({"start": start, "end": end})
        entry["total_seconds"] += end - start
        entry["last_played"] = end

    def stats(self):
        return dict(self.recorded)

    def playing(self):
        return {}

    def watch(self, game):
        pass


def number(game_id):
    """Made-up games have a number at the end. One that a check adds counts as number 3."""
    end = game_id.rsplit("-", 1)[-1]
    return int(end) if end.isdigit() else 3


def start(game):
    """Instead of starting anything: what happens depends on the last digit of the id."""
    started.append(game["name"])
    kind = number(game["id"]) % 10
    if kind == 7:
        time.sleep(1.8)
        raise server.launcher.LaunchError("needs administrator permission, and the Windows prompt "
                                          "was declined")
    if kind == 8 and started.count(game["name"]) == 1:
        raise server.launcher.LaunchError("executable not found: T:\\8\\Game.exe")
    return "started"


started = []
visited = []      # every address that was asked for
PROGRAMS = [{"path": f"T:\\{folder}{name}", "name": name, "depth": 0, "size": 90_000_000, "score": 1}
            for folder, name in (("8\\", "Game.exe"), ("8\\bin\\x64\\", "Other.exe"))]


def covers_for(name):
    """Forty covers on Steam, enough to need scrolling. A name with "none" in it has nothing."""
    if "none" in name.lower():
        return []
    return [(n, {"title": f"{name} {n}", "game": True,
                 "covers": [f"{server.storeinfo.ASSETS}{name}-{n}.jpg"]}) for n in range(1, 41)]


def grid_offers(name, appid, cfg):
    if not server.art._sgdb_key(cfg):
        raise server.art.KeyRefused("no key")
    return [(name, "Ann", f"https://cdn2.steamgriddb.com/{name}.png", "https://cdn2.steamgriddb.com/s.png")]


def shop_offers(name):
    raise server.storeinfo.Unreachable("the made-up Microsoft Store never answers")


def fetched(url, timeout=25, least=0):
    small_covers.append(url)
    if "Broken-2.jpg" in url:
        return None
    return made_up_picture("cover", len(small_covers))


small_covers = []   # the small pictures the cover picker asked for


GB = 2 ** 30
WAYS = [{"how": "steam", "url": "steam://uninstall/1"}, {"how": "epic", "url": "epic"},
        {"how": "xbox", "url": "ms-settings:x"}, {"how": "windows"},
        {"how": "folder"}, {"how": "apps", "url": "ms-settings:y"},
        {"how": "loadingbay", "run": ("T:\\bay.exe", "loadingbay://uninstall/?gameId=1")}]


def way_of(game, entries):
    """How a made-up game is uninstalled: the last digit decides."""
    way = WAYS[number(game["id"]) % 10 % len(WAYS)]
    return dict(way, run=(game["id"], "")) if way["how"] == "windows" else way


def handed_over(*what):
    """Instead of opening a store, an uninstaller or a folder."""
    handed.append(what[0]["id"] if isinstance(what[0], dict) else what[0])


def refused_once(program, params):
    """An uninstaller that gets its permission the second time. Then its game is gone."""
    handed_over(program)
    if params:   # another launcher takes over
        return
    if handed.count(program) == 1:
        raise server.launcher.LaunchError("needs permission, and the Windows prompt was declined")
    gone.add(program)


handed = []   # what would have been opened to uninstall something
gone = set()  # ids of games that "were uninstalled" since


def picture_state(game, cfg):
    i = number(game["id"])
    state = {
        "todo": [],
        "cover": {"v": f"c{i}", "via": game.get("via", "steam"), "red": 40 + i % 90, "green": 60, "blue": 90,
                  "hue": i * 31 % 360, "strength": 0.05},
        "scene": {"v": f"s{i}", "via": "steam", "focus": 60, "tile": i % 5 != 0, "dull": False},
    }
    if game["type"] != "game" or not game["installed"]:
        return {"todo": [], "cover": state["cover"]}
    if i % 6:
        state["wide"] = {"v": f"w{i}", "via": "steam"}
    if i % 4:
        state["logo"] = {"v": f"l{i}", "via": "steam", "spread": 1, "light": 12, "size": [900, 300]}
    return state


FOUND = [   # what looking for folders finds
    {"path": path, "source": source, "game_count": n, "sampled": False, "already_configured": False}
    for path, source, n in (("T:\\Games", "probe", 12), ("T:\\", "drive-root", 5),
                            ("S:\\SteamLibrary\\steamapps\\common", "steam", 1))]
scans = []        # the folders each scan was asked to look in


def fake_scan(count, others):
    """A scan that takes a moment. A folder that ends in "New" holds one more game."""
    def run():
        folders = server.config.load()["scan_roots"]
        scans.append(folders)
        time.sleep(0.5)
        games = [game for game in library(count) if game["id"] not in gone]
        if any(folder.endswith("New") for folder in folders):
            games.append({**library(1)[0], "id": "folder:T--9000", "name": "Found by scanning"})
        if others:
            games = [g for g in with_others(games)
                     if g["installed"] or server.config.load()["include_owned"]]
        overrides = server.config.read_json(server.config.OVERRIDES_JSON, {})
        return {"schema": server.scan.SCHEMA, "generated": int(time.time() + Handler.clock),
                "games": server.scan.apply_overrides(games, overrides)}
    return run


_pictures = {}


def made_up_picture(kind, i):
    """One of eight pictures per kind, as large as the real ones."""
    width, height = {"cover": (480, 720), "scene": (1152, 648), "wide": (1920, 620),
                     "logo": (900, 300)}[kind]
    key = (kind, i % 8)
    if key not in _pictures:
        rows = []
        for y in range(height):
            red, green, blue = 60 + key[1] * 24, 40 + y * 160 // height, 200 - key[1] * 20
            stripe = bytes((red, green, blue, 255)) * 24 + bytes((green, blue, red, 255)) * 24
            rows.append((stripe * (width // 48 + 1))[:width * 4])
        _pictures[key] = peicon._png(width, height, rows)
    return _pictures[key]


class Handler(server.Handler):
    done = result = None
    file = ""   # for a check that adds a program
    screen_width = 0
    clock = 0   # seconds the clock of the page is put forward

    def do_GET(self):
        parsed = urlparse(self.path)
        visited.append(parsed.path)
        if parsed.path == "/" and parsed.query:   # with a check to run
            with open(os.path.join(server.config.WEB_DIR, "index.html"), encoding="utf-8") as fh:
                html = fh.read()
            # Headless browsers report a screen of their own invention.
            html = html.replace("<head>", f"""<head><script>
                Object.defineProperty(screen, "width",
                  {{ configurable: true, get: () => {self.screen_width} }});
                {{
                  const Real = Date;
                  const now = () => Real.now() + {self.clock * 1000:.0f};
                  window.Date = class extends Real {{
                    constructor(...given) {{ super(...(given.length ? given : [now()])); }}
                    static now() {{ return now(); }}
                  }};
                }}</script>""")
            html = html.replace("<html", f'<html data-file="{self.file}"', 1)
            html = html.replace("</body>",
                                '<script type="module" src="/checks/run.js"></script></body>')
            return self._send(200, html, "text/html; charset=utf-8")
        if parsed.path.startswith("/checks/"):
            return self._send_file(os.path.join(CHECKS, os.path.basename(parsed.path)))
        return super().do_GET()

    def do_POST(self):
        if self.path != "/result":
            return super().do_POST()
        length = int(self.headers["Content-Length"])
        type(self).result = json.loads(self.rfile.read(length))
        self._send(200, {"ok": True})
        self.done.set()

    def _picture(self, game_id, kind, version):
        picture = made_up_picture(kind, number(game_id))
        return self._send(200, picture, "image/png", {"Cache-Control": "max-age=3600"})


def serve(count, port=0, view=None, others=False, sessions=False):
    """(server, undo) with a made-up library. Nothing on this PC is read or changed: everything
    that is saved goes to a temporary folder. `view` is what was chosen in Settings before.
    `others` adds games that are not installed, launchers and tools. `sessions` adds a year of
    playing, and then it is TODAY for the stats."""
    folder = tempfile.mkdtemp()
    if view:
        server.config.write_json(os.path.join(folder, "view.json"), view)
    games = with_others(library(count)) if others else library(count)
    httpd = server.Server(("127.0.0.1", port), Handler)
    httpd.handle_error = lambda *_: None   # the browser closing is not worth a page of errors
    patches = [
        mock.patch.dict(server.STATE, {
            "library": {"games": games, "generated": 1}, "port": httpd.server_address[1],
            "cfg": dict(server.config.DEFAULTS), "tracker": Sessions() if sessions else None, "groups": groups.settle(None),
            "scanning": False, "sizing": False, "detected": None}),
        mock.patch.object(server.config, "DATA_DIR", folder),
        mock.patch.object(server.config, "CONFIG_JSON", os.path.join(folder, "config.json")),
        mock.patch.object(server.view, "VIEW_JSON", os.path.join(folder, "view.json")),
        mock.patch.object(server.scan, "run", fake_scan(count, others)),
        mock.patch.object(server.detect, "run", lambda cfg: {"candidates": FOUND}),
        mock.patch.object(server, "_dir_size", lambda path: 5 * 2 ** 30),
        mock.patch.object(server.art, "forget", lambda game_id: None),
        mock.patch.object(server.pictures, "forget", lambda game_id: None),
        mock.patch.object(server.config, "OVERRIDES_JSON", os.path.join(folder, "overrides.json")),
        mock.patch.object(server.config, "LIBRARY_JSON", os.path.join(folder, "library.json")),
        mock.patch.object(server.steamhours, "read", lambda cfg: {}),
        mock.patch.object(server.playstats, "time", Clock),
        # Nothing on this PC is ever started or opened by a check.
        mock.patch.object(server.launcher, "launch", start),
        mock.patch.object(server.launcher, "reveal", lambda game: None),
        mock.patch.object(server.launcher, "open_url", handed_over),
        mock.patch.object(server.launcher, "run_uninstaller", refused_once),
        mock.patch.object(server.launcher, "show_folder", handed_over),
        mock.patch.object(server.uninstall, "listed", lambda: []),
        mock.patch.object(server.uninstall, "way", way_of),
        mock.patch.object(server.uninstall, "is_gone", lambda game: game["id"] in gone),
        mock.patch.object(server, "_LOOK_AGAIN", 0.1),
        mock.patch.object(server, "disk_usage", lambda path: (2000 * GB, 1880 * GB, 120 * GB)),
        mock.patch.object(server.exefind, "candidates", lambda *args, **more: PROGRAMS),
        mock.patch.object(server, "_validate_exe", lambda game, path: (True, path)),
        mock.patch.object(server.storeinfo, "match", lambda asked: {}),
        mock.patch.object(server.storeinfo, "games_named", covers_for),
        mock.patch.object(server.storeinfo, "download", fetched),
        mock.patch.object(server.covers.msstore, "covers_named", shop_offers),
        mock.patch.object(server.art, "steamgriddb_offers", grid_offers),
        mock.patch.object(server.storeinfo, "items", lambda appids: {}),
        mock.patch.object(groups, "for_tags", lambda tags: ["Story"]),
        mock.patch.object(server.pictures, "state", picture_state),
        mock.patch.object(server.art, "version", lambda game, cfg: "1-a"),
    ]
    for patch in patches:
        patch.start()
    started.clear()
    visited.clear()
    scans.clear()
    small_covers.clear()
    handed.clear()
    gone.clear()

    def undo():
        httpd.shutdown()
        httpd.server_close()
        for patch in patches:
            patch.stop()
        shutil.rmtree(folder, True)
    return httpd, undo


@unittest.skipUnless(BROWSER, "no Chrome or Edge here")
class PageCase(unittest.TestCase):
    def check(self, name, screen=DESK, count=300, timeout=90, flags=(), view=None,
              others=False, sessions=False):
        """Run one check in the page and return what it sent back."""
        for made in (("cover", "scene", "wide", "logo") if not _pictures else ()):
            for i in range(8):
                made_up_picture(made, i)
        httpd, undo = serve(count, view=view, others=others, sessions=sessions)
        self.addCleanup(undo)
        Handler.done, Handler.result = threading.Event(), None
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        profile = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, profile, True)

        width, height, scale = screen
        Handler.screen_width = width
        # The page writes the year of a date when it is another one, so the year has to stay.
        Handler.clock = noon(*(TODAY if sessions else (2026, 12, 20))) - time.time()
        width, height = width + 16, height + 147   # Chrome's own frame, also when headless
        argv = [BROWSER, "--headless=new", "--disable-gpu", "--no-first-run",
                "--remote-debugging-port=0",   # or headless Chrome closes after one look
                # Nothing is heard. A press made by a check does not count as one for Chrome.
                "--mute-audio", "--autoplay-policy=no-user-gesture-required",
                # A new profile sets up extensions and Google's services in its first seconds, and Chrome
                # then drops a request of the page now and then.
                "--disable-extensions", "--disable-component-extensions-with-background-pages",
                "--disable-background-networking", "--disable-component-update", "--disable-sync",
                "--disable-default-apps",
                f"--window-size={width},{height}", f"--force-device-scale-factor={scale}",
                f"--user-data-dir={profile}", *(flags or ["--force-prefers-no-reduced-motion"]),
                f"http://127.0.0.1:{httpd.server_address[1]}/?{name}"]
        if sys.platform.startswith("linux"):
            argv.insert(1, "--no-sandbox")
        page = subprocess.Popen(argv, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        def close():
            page.terminate()
            page.wait(20)
        self.addCleanup(close)
        self.assertTrue(Handler.done.wait(timeout), f"{name} did not finish")
        self.assertNotIn("error", Handler.result)
        return Handler.result


if __name__ == "__main__":
    httpd, _ = serve(300, 8799, others=True, sessions=True)
    print("http://127.0.0.1:8799/")
    httpd.serve_forever()
