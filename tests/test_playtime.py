"""Which game a running program belongs to, and sessions that survive restarts.

The program lists and the clock are made up, so nothing here depends on what is running.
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
import playtime  # noqa: E402
import processes  # noqa: E402
import winpath  # noqa: E402
from processes import Process  # noqa: E402

T0 = 1_700_000_000


def game(game_id, exe=None, folder=None, **more):
    record = {"id": game_id, "name": more.pop("name", game_id), "source": "folder",
              "type": "game", "installed": True, "exe_path": exe,
              "exe_name": winpath.basename(exe) if exe else None,
              "install_dir": folder}
    record.update(more)
    return record


ALPHA = game("alpha", "T:\\Games\\Alpha\\bin\\Alpha.exe", "T:\\Games\\Alpha")


class OwnerTest(unittest.TestCase):
    """Library.owners, and what the tracker then agrees to count."""

    def counted(self, games, path, name=None):
        library = playtime.Library(games)
        found = library.owners(Process(name or winpath.basename(path), path, T0))
        return [i for i in found if i in library.countable]

    def test_its_own_program_whatever_the_case(self):
        self.assertEqual(self.counted([ALPHA], "t:\\games\\ALPHA\\bin\\alpha.EXE"), ["alpha"])

    def test_the_same_program_name_somewhere_else_is_not_the_game(self):
        self.assertEqual(self.counted([ALPHA], "T:\\Other\\Alpha.exe"), [])

    def test_two_games_sharing_a_program_name_are_told_apart(self):
        beta = game("beta", "T:\\Games\\Beta\\bin\\Alpha.exe", "T:\\Games\\Beta")
        self.assertEqual(self.counted([ALPHA, beta], beta["exe_path"]), ["beta"])

    def test_the_real_program_beside_the_detected_one(self):
        for exe in ("AlphaClient-Win64-Shipping.exe", "data\\sub\\Alpha_b1_GTAProcess.exe"):
            self.assertEqual(self.counted([ALPHA], "T:\\Games\\Alpha\\" + exe), ["alpha"])

    def test_helpers_in_the_game_folder_do_not_count(self):
        for exe in ("Alpha_Launcher.exe", "AlphaBootstrapper.exe", "UnityCrashHandler64.exe",
                    "CrashReportClient.exe", "start_protected_game.exe", "unins000.exe",
                    "PySide6\\QtWebEngineProcess.exe", "_Redist\\thing.exe"):
            self.assertEqual(self.counted([ALPHA], "T:\\Games\\Alpha\\" + exe), [], exe)

    def test_a_launcher_picked_as_the_game_does_not_count_but_the_game_does(self):
        rivals = game("r", "T:\\R\\R_Launcher.exe", "T:\\R")
        self.assertEqual(self.counted([rivals], "T:\\R\\R_Launcher.exe"), [])
        self.assertEqual(self.counted([rivals], "T:\\R\\Game\\R-Win64-Shipping.exe"), ["r"])

    def test_a_client_shared_by_several_games_is_not_a_game(self):
        riot = game("v", folder="T:\\Riot\\V", exe_name="V-Shipping.exe",
                    exe_path="T:\\Riot\\Client\\Services.exe")
        self.assertEqual(self.counted([riot], "T:\\Riot\\Client\\Services.exe"), [])
        self.assertEqual(self.counted([riot], "T:\\Riot\\V\\live\\V-Shipping.exe"), ["v"])

    def test_the_deepest_folder_wins(self):
        inner = game("inner", "T:\\Games\\Alpha\\Mod\\Inner.exe", "T:\\Games\\Alpha\\Mod")
        self.assertEqual(self.counted([ALPHA, inner], "T:\\Games\\Alpha\\Mod\\x.exe"), ["inner"])

    def test_launchers_tools_companions_and_missing_entries_are_skipped(self):
        path = ALPHA["exe_path"]
        for more in ({"type": "launcher"}, {"type": "tool"}, {"missing": True},
                     {"installed": False}):
            self.assertEqual(self.counted([dict(ALPHA, **more)], path), [], more)
        beta = game("beta", "T:\\B\\B.exe", "T:\\B", companions=["alpha"])
        self.assertEqual(self.counted([ALPHA, beta], path), [])

    def test_a_tool_inside_a_game_folder_does_not_count_for_the_game(self):
        tool = game("tool", "T:\\Games\\Alpha\\Tool\\T.exe", "T:\\Games\\Alpha\\Tool",
                    type="tool")
        self.assertEqual(self.counted([ALPHA, tool], "T:\\Games\\Alpha\\Tool\\T.exe"), [])

    def test_a_hand_added_entry_claims_only_its_own_program(self):
        mine = game("m", "T:\\Stuff\\Mine.exe", "T:\\Stuff", user_added=True)
        self.assertEqual(self.counted([mine], "T:\\Stuff\\Mine.exe"), ["m"])
        self.assertEqual(self.counted([mine], "T:\\Stuff\\Unrelated.exe"), [])

    def test_without_a_path_only_an_unmistakable_name_counts(self):
        def by_name(games, name):
            return self.counted(games, None, name)
        self.assertEqual(by_name([ALPHA], "alpha.exe"), ["alpha"])
        twin = game("twin", "T:\\Twin\\Alpha.exe", "T:\\Twin")
        self.assertEqual(by_name([ALPHA, twin], "Alpha.exe"), [])
        self.assertEqual(by_name([ALPHA, dict(twin, type="tool")], "Alpha.exe"), [])
        generic = game("g", "T:\\G\\game.exe", "T:\\G")
        self.assertEqual(by_name([generic], "game.exe"), [])

    def test_a_game_that_updated_into_a_new_folder(self):
        old = game("rb", "T:\\Versions\\v1\\Player.exe", "T:\\Versions\\v1")
        new = "T:\\Versions\\v2\\Player.exe"
        with mock.patch.object(winpath, "exists", return_value=False):
            self.assertEqual(self.counted([old], new), ["rb"])
        with mock.patch.object(winpath, "exists", return_value=True):
            self.assertEqual(self.counted([old], new), [])

    def test_minecraft_counts_through_its_launchers_java(self):
        mc = game("mc", folder="T:\\XboxGames\\Minecraft Launcher", name="Minecraft Launcher")
        roaming = "C:\\Users\\someone\\AppData\\Roaming\\"
        for java in (
                "C:\\Users\\someone\\AppData\\Local\\Packages\\Microsoft.4297127D64EC6_x"
                "\\LocalCache\\Local\\runtime\\java-runtime\\bin\\javaw.exe",
                roaming + ".minecraft\\runtime\\java-runtime\\bin\\javaw.exe",
                roaming + "ModrinthApp\\meta\\java_versions\\zulu\\bin\\javaw.exe",
                "C:\\Users\\someone\\curseforge\\minecraft\\Install\\runtime\\j\\bin\\java.exe"):
            self.assertEqual(self.counted([mc], java), ["mc"], java)
        self.assertEqual(self.counted([mc], "C:\\Program Files\\Java\\bin\\javaw.exe"), [])
        self.assertEqual(
            self.counted([mc], "T:\\XboxGames\\Minecraft Launcher\\Content\\Minecraft.exe"), [])
        self.assertEqual(
            self.counted([ALPHA], roaming + ".minecraft\\runtime\\j\\bin\\javaw.exe"), [])


class SessionTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.now = T0
        self.live = []
        self.library = [ALPHA]
        self.patch(config, "PLAYTIME_JSON", os.path.join(self.tmp, "playtime.json"))
        self.patch(playtime, "PLAYING_JSON", os.path.join(self.tmp, "playing.json"))
        self.patch(playtime.time, "time", lambda: self.now)
        self.patch(processes, "running", lambda: self.live)
        quiet = contextlib.redirect_stdout(io.StringIO())
        quiet.__enter__()
        self.addCleanup(quiet.__exit__, None, None, None)
        self.tracker = self.restart()

    def patch(self, target, name, value):
        patcher = mock.patch.object(target, name, value)
        patcher.start()
        self.addCleanup(patcher.stop)

    def restart(self):
        self.tracker = playtime.Tracker(15, lambda: self.library)
        return self.tracker

    IDLE = Process("explorer.exe", "C:\\Windows\\explorer.exe", T0 - 9999)

    def run_for(self, seconds, *live):
        """Poll every 15 s with these programs running."""
        self.live = [self.IDLE, *live]
        for _ in range(seconds // 15):
            self.now += 15
            self.tracker._tick()

    def alpha(self, started):
        return Process("Alpha.exe", ALPHA["exe_path"], started)

    def sessions(self, game_id="alpha"):
        saved = config.read_json(config.PLAYTIME_JSON, {}).get(game_id, {})
        return [(s["start"] - T0, s["end"] - T0) for s in saved.get("sessions", [])]

    def test_a_game_started_elsewhere_is_counted_from_its_real_start(self):
        self.run_for(300, self.alpha(T0 + 4))
        self.assertEqual(self.tracker.active_ids(), {"alpha"})
        self.run_for(30)
        self.assertEqual(self.tracker.active_ids(), set())
        self.assertEqual(self.sessions(), [(4, 300)])
        self.assertEqual(self.tracker.stats()["alpha"]["total_seconds"], 296)

    def test_old_sessions_are_never_dropped(self):
        for i in range(250):
            self.tracker._record([("alpha", T0 + i * 100, T0 + i * 100 + 60)])
        self.assertEqual(len(self.sessions()), 250)
        self.assertEqual(self.sessions()[0], (0, 60))

    def test_already_running_when_the_dashboard_starts(self):
        self.run_for(30, self.alpha(T0 - 3600))
        self.run_for(15)
        self.assertEqual(self.sessions(), [(-3600, 30)])

    def test_a_restart_during_a_game_is_still_one_session(self):
        self.run_for(300, self.alpha(T0))
        self.now += 600
        self.restart()
        self.assertEqual(self.tracker.active_ids(), set(), "not confirmed yet")
        self.assertEqual(self.tracker.playing(), {}, "nor does it have a start")
        self.run_for(300, self.alpha(T0))
        self.run_for(15)
        self.assertEqual(self.sessions(), [(0, 1200)])

    def test_a_game_that_ended_while_the_dashboard_was_off(self):
        self.run_for(300, self.alpha(T0))
        self.now += 5000
        self.restart()
        self.run_for(30)
        [(start, end)] = self.sessions()
        self.assertEqual(start, 0)
        self.assertTrue(240 <= end <= 300, end)   # saved once a minute

    def test_a_new_run_after_a_restart_is_a_second_session(self):
        self.run_for(300, self.alpha(T0))
        self.now += 5000
        self.restart()
        again = self.now - 1000
        self.run_for(60, self.alpha(again))
        self.run_for(15)
        self.assertEqual(len(self.sessions()), 2)
        self.assertEqual(self.sessions()[1], (again - T0, self.now - 15 - T0))

    def test_a_crash_between_the_two_saves_does_not_count_twice(self):
        self.run_for(300, self.alpha(T0))
        with open(playtime.PLAYING_JSON, encoding="utf-8") as fh:
            stale = fh.read()
        self.run_for(15)
        with open(playtime.PLAYING_JSON, "w", encoding="utf-8") as fh:
            fh.write(stale)
        self.restart()
        self.run_for(30)
        self.assertEqual(self.sessions(), [(0, 300)])
        self.assertEqual(self.tracker.stats()["alpha"]["total_seconds"], 300)

    def test_sleep_is_not_playtime(self):
        self.run_for(300, self.alpha(T0))
        self.now += 8 * 3600
        self.run_for(300, self.alpha(T0))
        self.run_for(15)
        total = self.tracker.stats()["alpha"]["total_seconds"]
        self.assertEqual(total, 300 + 285)
        self.assertEqual(len(self.sessions()), 2)

    def test_a_failed_look_does_not_end_a_session(self):
        self.run_for(300, self.alpha(T0))
        self.live = None
        self.now += 15
        self.tracker._tick()
        self.assertEqual(self.tracker.active_ids(), {"alpha"})
        self.run_for(30, self.alpha(T0))
        self.run_for(15)
        self.assertEqual(self.sessions(), [(0, 345)])

    def test_nothing_is_decided_before_the_library_has_loaded(self):
        self.run_for(300, self.alpha(T0))
        self.library = []
        self.restart()
        self.run_for(15, self.alpha(T0))
        self.library = [ALPHA]
        self.run_for(30, self.alpha(T0))
        self.run_for(15)
        self.assertEqual(self.sessions(), [(0, 345)])

    def test_several_programs_of_one_game_are_one_session(self):
        client = Process("AlphaClient.exe", "T:\\Games\\Alpha\\AlphaClient.exe", T0 + 20)
        self.run_for(60, self.alpha(T0))
        self.run_for(60, self.alpha(T0), client)
        self.run_for(60, client)
        self.run_for(15)
        self.assertEqual(self.sessions(), [(0, 180)])

    def test_an_instant_quit_is_ignored(self):
        self.run_for(15, self.alpha(T0))
        self.run_for(15)
        self.assertEqual(self.sessions(), [])
        self.assertEqual(self.tracker.active_ids(), set())

    def test_one_program_two_entries_needs_a_launch_from_here(self):
        twin = dict(ALPHA, id="twin")
        self.library = [ALPHA, twin]
        self.run_for(60, self.alpha(T0))
        self.assertEqual(self.tracker.active_ids(), set())
        self.tracker.watch(twin)
        self.run_for(600, self.alpha(T0))   # longer than the hint itself lasts
        self.run_for(15)
        self.assertEqual(self.sessions("alpha"), [])
        self.assertEqual(self.sessions("twin"), [(60, 660)])

    def test_without_a_start_time_the_first_sighting_counts(self):
        self.run_for(60, Process("Alpha.exe", None, None))
        self.run_for(15)
        self.assertEqual(self.sessions(), [(15, 60)])


@unittest.skipUnless(winpath.ON_WINDOWS, "asks Windows itself")
class RealProcessesTest(unittest.TestCase):
    def test_this_very_process_is_listed(self):
        import time
        mine = [p for p in processes.running()
                if p.path and os.path.normcase(p.path) in
                {os.path.normcase(sys.executable),
                 os.path.normcase(getattr(sys, "_base_executable", sys.executable))}]
        self.assertTrue(mine)
        self.assertTrue(any(0 <= time.time() - p.started < 3600 for p in mine))


if __name__ == "__main__":
    unittest.main()
