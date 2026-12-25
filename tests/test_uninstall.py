"""Which uninstaller belongs to a game, and what a request can start.

Starting the wrong one would remove some other game, so nearly every test is about a case where
nothing may be started. Nothing here is ever uninstalled: starting is a stand-in that writes
down what it was given.
"""

import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import launch  # noqa: E402
import server  # noqa: E402
import uninstall  # noqa: E402
import winpath  # noqa: E402
from test_groups import ServerCase  # noqa: E402
from test_library import DriveCase  # noqa: E402


def entry(folder, command, name="Alpha"):
    return {"name": name, "folder": folder, "command": command}


def game(folder="T:\\Games\\Alpha", **more):
    return {"id": f"folder:{folder}", "name": "Alpha", "source": "folder", "install_dir": folder,
            "exe_path": folder + "\\Alpha.exe", **more}


class WayTest(DriveCase):
    def setUp(self):
        super().setUp()
        self.unins = self.touch("T:\\Games\\Alpha\\unins000.exe")

    def how(self, *entries, **more):
        return uninstall.way(game(**more), list(entries))

    def test_the_same_folder_in_any_spelling(self):
        for folder in ("T:\\Games\\Alpha", "t:/games/alpha/", '"T:\\Games\\Alpha\\"', "T:\\Games\\Alpha\\live"):
            self.assertEqual(self.how(entry(folder, f'"{self.unins}" /x "a b"')),
                             {"how": "windows", "run": (self.unins, '/x "a b"')}, folder)

    def test_an_entry_without_a_folder_counts_when_its_program_is_inside(self):
        self.assertEqual(self.how(entry("", self.unins))["how"], "windows")

    def test_a_game_that_was_moved_does_not_start_the_uninstaller_of_the_old_place(self):
        """The most likely mistake: the same name, but the entry is about another folder."""
        old = self.touch("T:\\Old\\Alpha\\unins000.exe")
        self.assertEqual(self.how(entry("T:\\Old\\Alpha", old)), {"how": "folder"})
        self.assertEqual(self.how(entry("T:\\Games\\Alpha 2", old)), {"how": "folder"})

    def test_an_entry_about_a_folder_above_is_not_about_this_game(self):
        above = self.touch("T:\\Games\\uninstall-everything.exe")
        self.assertEqual(self.how(entry("T:\\Games", above)), {"how": "folder"})
        self.assertEqual(self.how(entry("T:\\", above)), {"how": "folder"})

    def test_a_whole_drive_or_no_folder_matches_nothing(self):
        for folder in ("T:\\", "T:", "", None):
            self.assertEqual(uninstall._matching(folder, [entry("T:\\", self.unins), entry("", "")]), [])

    def test_unclear_ones_are_left_to_windows(self):
        other = self.touch("T:\\Games\\Alpha\\other.exe")
        apps = {"how": "apps", "url": uninstall.APPS}
        self.assertEqual(self.how(entry("T:\\Games\\Alpha", self.unins),
                                  entry("T:\\Games\\Alpha", other)), apps)
        for command in ("T:\\Games\\Alpha\\gone.exe", "MsiExec.exe /X{0-1}", "cmd.exe /c del x",
                        "T:\\Games\\Alpha\\unins.bat", "unins000.exe", "\\\\server\\x\\unins.exe"):
            self.assertEqual(self.how(entry("T:\\Games\\Alpha", command)), apps, command)

    def test_the_same_entry_twice_is_one(self):
        self.assertEqual(self.how(entry("T:\\Games\\Alpha", self.unins.upper()),
                                  entry("T:\\Games\\Alpha", self.unins))["how"], "windows")

    def test_the_exact_folder_wins_over_something_inside(self):
        extra = self.touch("T:\\Games\\Alpha\\redist\\unins001.exe")
        self.assertEqual(self.how(entry("T:\\Games\\Alpha\\redist", extra),
                                  entry("T:\\Games\\Alpha", self.unins))["run"][0], self.unins)

    def test_a_path_with_spaces_and_no_quotes(self):
        path = self.touch("T:\\Some Games\\A.exe thing\\un install.exe")
        self.assertEqual(uninstall.split(path + " -a -b"), (path, "-a -b"))
        self.assertEqual(uninstall.split(path), (path, ""))

    def test_the_stores(self):
        def way(game_id, source):
            return self.how(id=game_id, source=source, steam_appid=999)
        self.assertEqual(way("steam:7", "steam"), {"how": "steam", "url": "steam://uninstall/7"})
        self.assertEqual(way("epic:Abc", "epic"), {"how": "epic", "url": uninstall.EPIC_LIBRARY})
        self.assertEqual(way("xbox:Maker.Game_8wekyb3d8bbwe!App", "xbox")["url"],
                         "ms-settings:appsfeatures-app?Maker.Game_8wekyb3d8bbwe")
        self.assertEqual(way("xbox:strange&thing!App", "xbox")["url"], uninstall.APPS)
        # A match with Steam is for the cover and says nothing about where a game came from.
        self.assertEqual(way("folder:x", "folder"), {"how": "folder"})
        self.assertEqual(way("steam:7&run", "steam"), {"how": "folder"})

    def test_the_launcher_that_leaves_the_folder_out(self):
        bay = self.touch("T:\\Bay\\Launcher.exe")
        link = "loadingbay://uninstall/?gameId=31"
        mine = entry("", f'"{bay}" "{link}"', "Alpha       leftover")
        self.assertEqual(self.how(mine), {"how": "loadingbay", "run": (bay, link)})
        self.assertEqual(self.how(mine, name="Alpha 2"), {"how": "folder"})
        self.assertEqual(self.how(mine, name="Renamed", found_name="Alpha")["how"], "loadingbay")
        self.assertEqual(self.how(mine, entry("", f'"{bay}" "{link}2"')), {"how": "folder"})
        self.assertEqual(self.how(entry("", '"T:\\gone.exe" ' + link)), {"how": "folder"})


class GoneTest(DriveCase):
    def test_gone_means_its_program_is_gone(self):
        there = game()
        exe = self.touch(there["exe_path"])
        self.assertFalse(uninstall.is_gone(there))
        os.remove(winpath.native(exe))
        self.assertTrue(uninstall.is_gone(there))   # what is left are saves

    def test_a_steam_game_is_gone_with_its_manifest(self):
        folder = "T:\\Steam\\steamapps\\common\\Alpha"
        mine = game(folder, id="steam:7", source="steam", exe_path=None)
        manifest = self.touch("T:\\Steam\\steamapps\\appmanifest_7.acf")
        self.touch(folder + "\\settings.ini")
        self.assertFalse(uninstall.is_gone(mine))
        os.remove(winpath.native(manifest))
        self.assertTrue(uninstall.is_gone(mine))

    def test_not_sure_is_not_gone(self):
        self.touch("T:\\Games\\Alpha\\a.txt")
        self.assertFalse(uninstall.is_gone(game(exe_path=None)))
        self.assertFalse(uninstall.is_gone(game(exe_path="T:\\Client\\Client.exe")))
        self.assertFalse(uninstall.is_gone(game(install_dir=None)))


class RequestTest(ServerCase):
    def setUp(self):
        super().setUp()
        self.given = []
        for name in ("open_url", "run_uninstaller", "show_folder"):
            self.patch(launch, name, lambda *what, name=name: self.given.append((name, *what)))
        self.patch(server, "_LOOK_AGAIN", 0.02)
        self.unins = self.touch("T:\\Games\\Alpha\\unins000.exe")
        self.entries = [entry("T:\\Games\\Alpha", f'"{self.unins}" /ask')]
        self.patch(uninstall, "listed", lambda: self.entries)
        leaving = mock.patch.dict(server.STATE, {"leaving": set()})
        leaving.start()
        self.addCleanup(leaving.stop)
        self.watched = []
        self.patch(server, "watch_leaving", self.watched.append)

    def post(self, body):
        return self.ask("/api/uninstall", body)

    def test_only_the_id_counts(self):
        status, said = self.post({"id": self.id("Alpha"), "command": "T:\\evil.exe", "how": "steam",
                                  "run": ["T:\\evil.exe", ""], "url": "steam://run/1"})
        self.assertEqual((status, said), (200, {"ok": True, "how": "windows"}))
        self.assertEqual(self.given, [("run_uninstaller", self.unins, "/ask")])
        self.assertEqual([g["name"] for g in self.watched], ["Alpha"])

    def test_the_folder_when_there_is_no_uninstaller(self):
        self.assertEqual(self.post({"id": self.id("Beta")})[1]["how"], "folder")
        self.assertEqual([what[0] for what in self.given], ["show_folder"])

    def test_what_is_refused(self):
        games = server.STATE["library"]["games"]
        alpha, beta, gamma = (next(g for g in games if g["name"] == n) for n in ("Alpha", "Beta", "Gamma"))
        beta["type"], gamma["installed"] = "launcher", False
        for bad in (beta["id"], gamma["id"], "nope", "", None, 7, [alpha["id"]], {"a": 1}):
            self.assertEqual(self.post({"id": bad})[0], 404, bad)
        alpha["missing"] = True
        self.assertEqual(self.post({"id": alpha["id"]})[0], 404)
        self.assertEqual((self.given, self.watched), ([], []))

    def test_a_running_game_stays(self):
        tracker = mock.Mock()
        tracker.playing.return_value = {self.id("Alpha"): 1}
        with mock.patch.dict(server.STATE, {"tracker": tracker}):
            status, said = self.post({"id": self.id("Alpha")})
        self.assertEqual((status, said["error"]), (400, "Alpha is running. Close it first"))
        self.assertEqual((self.given, self.watched), ([], []))

    def test_a_declined_prompt_is_said_and_not_watched(self):
        def declined(*_):
            raise launch.LaunchError("needs permission, and the Windows prompt was declined")
        self.patch(launch, "run_uninstaller", declined)
        self.assertEqual(self.post({"id": self.id("Alpha")}),
                         (400, {"error": "needs permission, and the Windows prompt was declined"}))
        self.assertEqual(self.watched, [])

    def test_the_list_says_how_but_never_the_command(self):
        self.patch(server, "disk_usage", lambda path: (100, 60, 40))
        next(g for g in server.STATE["library"]["games"] if g["name"] == "Gamma")["type"] = "tool"
        status, said = self.ask("/api/space")
        self.assertEqual((status, said), (200, {
            "drives": [{"name": "T", "free": 40, "total": 100}],
            "ways": {self.id("Alpha"): "windows", self.id("Beta"): "folder"}}))

    def test_a_drive_that_is_not_there_is_left_out(self):
        self.patch(server, "disk_usage", mock.Mock(side_effect=OSError))
        self.assertEqual(self.ask("/api/space")[1]["drives"], [])


class WatchTest(DriveCase):
    def test_one_scan_once_it_is_gone_and_none_when_it_stays(self):
        scans, looks = [], iter([False, False, True])
        self.patch(server, "_LOOK_AGAIN", 0.01)
        self.patch(server, "start_scan", lambda: scans.append(1))
        self.patch(uninstall, "is_gone", lambda game: next(looks))
        server._watch_leaving(game())
        self.assertEqual(scans, [1])
        self.patch(uninstall, "is_gone", lambda game: False)
        self.patch(server, "_LEAVING_FOR", 0.05)
        server._watch_leaving(game())
        self.assertEqual(scans, [1])

    def test_a_game_is_watched_once(self):
        self.patch(server, "_LOOK_AGAIN", 30)
        with mock.patch.dict(server.STATE, {"leaving": set()}), \
                mock.patch.object(server.threading, "Thread") as thread:
            server.watch_leaving(game())
            server.watch_leaving(game())
        self.assertEqual(thread.call_count, 1)


@unittest.skipUnless(winpath.ON_WINDOWS, "needs Windows' own list")
class RealListTest(unittest.TestCase):
    def test_reading_it(self):
        found = uninstall.listed()
        self.assertGreater(len(found), 3)
        self.assertTrue(all(e["command"] and "\0" not in e["name"] for e in found))


if __name__ == "__main__":
    unittest.main()
