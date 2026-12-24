"""Finding every game: nested folders, dead shortcuts, placeholder names and moves.

The scanners speak Windows paths, so the fixtures live on a pretend T: drive mapped onto
a temp directory. That keeps drive letters and backslashes real on Linux too.
"""

import contextlib
import io
import os
import shutil
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import config  # noqa: E402
import detect  # noqa: E402
import scan  # noqa: E402
import server  # noqa: E402
import storeinfo  # noqa: E402
import winpath  # noqa: E402
from scanners import folders, owned_steam, shortcuts, steam  # noqa: E402

BIG = 5_000_000


class DriveCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        real_native, real_windows = winpath.native, winpath.windows

        def native(path):
            if path and path[:2].upper() == "T:":
                return os.path.join(self.tmp, *[p for p in path[2:].split("\\") if p])
            return real_native(path)

        def windows(path):
            if path and path.startswith(self.tmp):
                return "T:" + path[len(self.tmp):].replace("/", "\\")
            return real_windows(path)

        self.patch(winpath, "native", native)
        self.patch(winpath, "windows", windows)
        # No test may reach Steam, or leave its made-up names in the real caches.
        self.patch(storeinfo, "fetch_json", lambda url, timeout=0: None)
        self.patch(storeinfo, "MATCHES_JSON", os.path.join(self.tmp, "matches.json"))
        self.patch(storeinfo, "ITEMS_JSON", os.path.join(self.tmp, "items.json"))
        self.links = []
        self.patch(shortcuts, "launch_links", lambda cfg: self.links)
        quiet = contextlib.redirect_stdout(io.StringIO())
        quiet.__enter__()
        self.addCleanup(quiet.__exit__, None, None, None)

    def patch(self, target, name, value):
        patcher = mock.patch.object(target, name, value)
        patcher.start()
        self.addCleanup(patcher.stop)

    def touch(self, path, size=BIG):
        full = winpath.native(path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "wb") as fh:
            fh.truncate(size)
        return path

    def scan(self, *roots):
        return {g["name"]: g for g in folders.scan({"scan_roots": list(roots)})}


class CollectionTest(DriveCase):
    def setUp(self):
        super().setUp()
        self.touch("T:\\Collection\\Alpha\\Alpha.exe")
        self.touch("T:\\Collection\\Beta\\bin\\x64\\Beta.exe")

    def test_a_nested_root_yields_its_games_and_not_itself(self):
        self.assertEqual(set(self.scan("T:\\", "T:\\Collection")), {"Alpha", "Beta"})

    def test_a_folder_above_a_root_is_not_a_game_either(self):
        self.touch("T:\\Stuff\\Games\\Gamma\\Gamma.exe")
        self.assertEqual(set(self.scan("T:\\", "T:\\Collection", "T:\\Stuff\\Games")),
                         {"Alpha", "Beta", "Gamma"})

    def test_a_root_with_a_similar_name_is_unaffected(self):
        self.touch("T:\\Coll\\Coll.exe")
        self.assertIn("Coll", self.scan("T:\\", "T:\\Collection"))

    def test_detection_offers_a_collection(self):
        found = detect._collections(["T:\\"], set(), set(), set(), float("inf"))
        self.assertEqual([(c["path"], c["game_count"]) for c in found],
                         [("T:\\Collection", 2)])

    def test_detection_does_not_offer_a_game_or_a_clip_folder(self):
        shutil.rmtree(winpath.native("T:\\Collection"))
        self.touch("T:\\Game\\Game.exe")
        self.touch("T:\\Game\\tools\\a.exe")
        self.touch("T:\\Game\\extra\\b.exe")
        self.touch("T:\\Clips\\One\\clip.mp4")
        self.touch("T:\\Clips\\Two\\clip.mp4")
        self.assertEqual(detect._collections(["T:\\"], set(), set(), set(), float("inf")), [])


class ShortcutTargetTest(DriveCase):
    def setUp(self):
        super().setUp()
        self.touch("T:\\Games\\Big Game 2\\Launcher.exe", 600_000)
        self.touch("T:\\Games\\Big Game 2\\BigGame2.exe")

    def game(self):
        return self.scan("T:\\Games")["Big Game 2"]

    def test_without_a_shortcut_the_heuristic_decides(self):
        self.assertEqual(self.game()["launch"]["value"], "T:\\Games\\Big Game 2\\BigGame2.exe")

    def test_a_launcher_starts_the_game_but_playtime_follows_the_binary(self):
        self.links = [("big game 2", "T:\\Games\\Big Game 2\\Launcher.exe")]
        game = self.game()
        self.assertEqual(game["launch"]["value"], "T:\\Games\\Big Game 2\\Launcher.exe")
        self.assertEqual(game["exe_name"], "BigGame2.exe")

    def test_a_dead_shortcut_still_counts_after_a_move(self):
        self.links = [("big game 2", "Q:\\Old\\Big Game 2\\Launcher.exe")]
        self.assertEqual(self.game()["launch"]["value"], "T:\\Games\\Big Game 2\\Launcher.exe")

    def test_a_shortcut_to_another_working_copy_is_ignored(self):
        self.touch("T:\\Other\\Big Game 2\\Launcher.exe")
        self.links = [("big game 2", "T:\\Other\\Big Game 2\\Launcher.exe")]
        self.assertEqual(self.game()["launch"]["value"], "T:\\Games\\Big Game 2\\BigGame2.exe")

    def test_an_uninstaller_or_an_unrelated_tool_is_ignored(self):
        self.touch("T:\\Games\\Big Game 2\\unins000.exe")
        self.touch("T:\\Games\\Big Game 2\\modkit.exe")
        self.links = [("big game 2", "T:\\Games\\Big Game 2\\unins000.exe"),
                      ("texture wizard", "T:\\Games\\Big Game 2\\modkit.exe")]
        self.assertEqual(self.game()["launch"]["value"], "T:\\Games\\Big Game 2\\BigGame2.exe")

    def test_a_clip_folder_stays_out_even_with_a_shortcut(self):
        self.touch("T:\\Games\\Clips\\one.mp4")
        self.links = [("clips", "Q:\\Games\\Clips\\Clips.exe")]
        self.assertNotIn("Clips", self.scan("T:\\Games"))


class StartMenuTest(DriveCase):
    def rec(self, target):
        return {"kind": "lnk", "name": "Some Game", "target": target}

    def test_a_dead_shortcut_is_not_a_game(self):
        self.assertIsNone(shortcuts._to_game(self.rec("T:\\Games\\old\\Some.exe"), set(), set()))

    def test_a_live_one_is(self):
        exe = self.touch("T:\\Games\\new\\Some.exe")
        self.assertEqual(shortcuts._to_game(self.rec(exe), set(), set())["exe_name"], "Some.exe")

    def test_batches_stay_under_the_command_line_limit_and_lose_nothing(self):
        paths = ["C:\\" + "x" * 200 + str(i) for i in range(500)]
        batches = list(shortcuts._batches(paths))
        self.assertEqual([p for b in batches for p in b], paths)
        self.assertTrue(all(sum(map(len, b)) < 25000 for b in batches))


class PlaceholderNameTest(DriveCase):
    def read(self, name, store):
        os.makedirs(winpath.native("T:\\steamapps\\common\\Some Folder"))
        manifest = os.path.join(self.tmp, "a.acf")
        with open(manifest, "w", encoding="utf-8") as fh:
            fh.write('"AppState"\n{\n"appid" "42"\n"name" "%s"\n'
                     '"installdir" "Some Folder"\n}\n' % name)
        self.patch(owned_steam, "store_name", store)
        return steam._read_manifest(manifest, "T:\\steamapps")["name"]

    def test_the_store_title_replaces_a_placeholder(self):
        self.assertEqual(self.read("appid_42", lambda a: "Real Title"), "Real Title")

    def test_the_folder_name_is_the_fallback(self):
        self.assertEqual(self.read("appid_42", lambda a: None), "Some Folder")

    def test_a_real_name_is_never_looked_up(self):
        self.assertEqual(self.read("Kept", lambda a: self.fail("looked up")), "Kept")


class MovedGameTest(DriveCase):
    OLD = "folder:Q--Games--Alpha"
    NEW = "folder:T--Games--Alpha"

    def setUp(self):
        super().setUp()
        self.touch("T:\\Games\\Alpha\\bin\\Alpha.exe")

    def games(self):
        return list(self.scan("T:\\Games").values())

    def test_settings_playtime_and_companions_follow(self):
        rules = {self.OLD: {"name": "Alpha!", "steam_appid": 7},
                 "riot:x": {"companions": [self.OLD]}}
        self.assertEqual(scan.carry_moved(self.games(), rules, {}), {self.OLD: self.NEW})
        self.assertEqual(rules[self.NEW], {"name": "Alpha!", "steam_appid": 7,
                                           "previous_ids": [self.OLD]})
        self.assertEqual(rules["riot:x"]["companions"], [self.NEW])
        self.assertIn(self.OLD, rules)

    def test_playtime_alone_is_enough_and_is_added_up(self):
        rules, games = {}, self.games()
        scan.carry_moved(games, rules, {self.OLD: {}})
        game = scan.apply_overrides(games, rules)[0]
        stats = {self.OLD: {"total_seconds": 100, "last_played": 5},
                 self.NEW: {"total_seconds": 20, "last_played": 9}}
        self.assertEqual(server._history(stats, game, {}), (120, 9))
        self.assertEqual(server._history({}, game, {}), (0, None))

    def test_it_happens_once(self):
        rules, games = {}, self.games()
        scan.carry_moved(games, rules, {self.OLD: {}})
        self.assertEqual(scan.carry_moved(games, rules, {self.OLD: {}}), {})

    def test_a_setting_made_since_the_move_wins(self):
        rules = {self.OLD: {"name": "Old"}, self.NEW: {"name": "New"}}
        scan.carry_moved(self.games(), rules, {})
        self.assertEqual(rules[self.NEW]["name"], "New")

    def test_an_exe_choice_is_kept_only_if_the_file_is_there(self):
        for exe, kept in (("bin\\Alpha.exe", "bin\\Alpha.exe"),
                          ("Q:\\Games\\Alpha\\bin\\Alpha.exe", "bin\\Alpha.exe"),
                          ("Alpha\\Gone.exe", None)):
            rules = {self.OLD: {"exe": exe}}
            scan.carry_moved(self.games(), rules, {})
            self.assertEqual(rules[self.NEW].get("exe"), kept, exe)

    def test_a_copy_that_is_still_there_has_not_moved(self):
        self.touch("T:\\Backup\\Alpha\\readme.txt")
        self.assertEqual(scan.carry_moved(self.games(), {}, {"folder:T--Backup--Alpha": {}}), {})

    def test_two_possible_homes_is_not_a_guess_worth_making(self):
        self.touch("T:\\More\\Alpha\\Alpha.exe")
        games = folders.scan({"scan_roots": ["T:\\Games", "T:\\More"]})
        self.assertEqual(scan.carry_moved(games, {}, {self.OLD: {}}), {})


class MissingManualTest(DriveCase):
    def run_with(self, exe):
        self.touch("T:\\Games\\Farm Sim\\FarmSim2025.exe")
        games = list(self.scan("T:\\Games").values())
        for g in games:
            g["installed"] = True
        rules = {"extra_games": [{"id": "manual:f", "name": "Farm Simulator", "exe": exe}]}
        games = scan.apply_overrides(games, rules)
        scan.hide_replaced(games)
        return next(g for g in games if g["id"] == "manual:f")

    def test_hidden_when_the_same_game_is_installed(self):
        self.assertTrue(self.run_with("Q:\\Gone\\FarmSim2025.exe").get("hidden"))

    def test_visible_and_marked_when_nothing_replaces_it(self):
        entry = self.run_with("Q:\\Gone\\Other.exe")
        self.assertTrue(entry["missing"])
        self.assertFalse(entry.get("hidden"))

    def test_an_entry_that_works_is_left_alone(self):
        entry = self.run_with(self.touch("T:\\Elsewhere\\FarmSim2025.exe"))
        self.assertFalse(entry["missing"] or entry.get("hidden"))


class BrokenOverridesTest(DriveCase):
    def test_a_scan_never_writes_over_a_file_it_could_not_read(self):
        path = os.path.join(self.tmp, "overrides.json")
        with open(path, "w", encoding="utf-8") as fh:
            fh.write('{"half": ')
        played = os.path.join(self.tmp, "playtime.json")
        config.write_json(played, {MovedGameTest.OLD: {}})
        self.touch("T:\\Games\\Alpha\\Alpha.exe")
        self.patch(config, "OVERRIDES_JSON", path)
        self.patch(config, "PLAYTIME_JSON", played)
        self.patch(config, "LIBRARY_JSON", os.path.join(self.tmp, "library.json"))
        self.patch(config, "load", lambda: {})
        self.patch(scan, "collect", lambda cfg, v: folders.scan({"scan_roots": ["T:\\Games"]}))
        scan.run()
        with open(path, encoding="utf-8") as fh:
            self.assertEqual(fh.read(), '{"half": ')


if __name__ == "__main__":
    unittest.main()
