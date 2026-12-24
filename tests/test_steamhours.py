"""Steam's own hours: reading them, and never counting the same time twice."""

import os
import shutil
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import art  # noqa: E402
import server  # noqa: E402
import steamhours  # noqa: E402

LAST = 1_700_000_000


def localconfig(apps):
    rows = "".join(
        '\t\t\t\t\t"%s"\n\t\t\t\t\t{\n%s\t\t\t\t\t}\n' % (
            appid, "".join('\t\t\t\t\t\t"%s"\t\t"%s"\n' % kv for kv in fields.items()))
        for appid, fields in apps.items())
    return ('"UserLocalConfigStore"\n{\n\t"Software"\n\t{\n\t\t"Valve"\n\t\t{\n'
            '\t\t\t"Steam"\n\t\t\t{\n\t\t\t\t"apps"\n\t\t\t\t{\n' + rows +
            "\t\t\t\t}\n\t\t\t}\n\t\t}\n\t}\n}\n")


class SteamHoursCase(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.root, True)
        self.cfg = {"steam_root": self.root}
        steamhours._files.clear()
        # winpath.join speaks backslashes, which a Linux temp folder does not.
        patcher = mock.patch.object(steamhours.winpath, "native",
                                    lambda p: p.replace("\\", os.sep))
        patcher.start()
        self.addCleanup(patcher.stop)

    def path(self, account):
        return os.path.join(self.root, "userdata", account, "config", "localconfig.vdf")

    def write(self, account, text):
        os.makedirs(os.path.dirname(self.path(account)), exist_ok=True)
        with open(self.path(account), "w", encoding="utf-8", newline="") as fh:
            fh.write(text)

    def snapshot(self, account):
        with open(self.path(account), "rb") as fh:
            return os.stat(self.path(account)).st_mtime_ns, fh.read()

    def app(self, minutes, last=LAST):
        return {"LastPlayed": last, "Playtime": minutes}


class ReadTest(SteamHoursCase):
    def test_accounts_are_added_together(self):
        self.write("1", localconfig({"10": self.app(100, LAST), "20": self.app(5)}))
        self.write("2", localconfig({"10": self.app(20, LAST + 50)}))
        got = steamhours.read(self.cfg)
        self.assertEqual(got[10], {"seconds": 120 * 60, "last_played": LAST + 50})
        self.assertEqual(got[20]["seconds"], 300)

    def test_a_missing_folder_or_file_is_no_hours(self):
        self.assertEqual(steamhours.read(self.cfg), {})
        os.makedirs(os.path.join(self.root, "userdata", "0"))
        self.assertEqual(steamhours.read(self.cfg), {})

    def test_apps_without_playtime_or_with_odd_values_are_left_out(self):
        self.write("1", localconfig({"10": {"LastPlayed": LAST}, "20": self.app("x"),
                                     "name": self.app(5), "30": {"Playtime": 7}}))
        self.assertEqual(steamhours.read(self.cfg), {30: {"seconds": 420, "last_played": 0}})

    def test_a_half_written_file_keeps_the_last_good_hours(self):
        whole = localconfig({"10": self.app(100), "20": self.app(200)})
        self.write("1", whole)
        good = steamhours.read(self.cfg)
        self.write("1", whole[:len(whole) // 2])
        self.assertEqual(steamhours.read(self.cfg), good)
        self.write("1", "")
        self.assertEqual(steamhours.read(self.cfg), good)

    def test_a_rewritten_file_is_noticed(self):
        self.write("1", localconfig({"10": self.app(100)}))
        steamhours.read(self.cfg)
        self.write("1", localconfig({"10": self.app(1000)}))
        self.assertEqual(steamhours.read(self.cfg)[10]["seconds"], 60_000)

    def test_steams_file_is_only_read(self):
        self.write("1", localconfig({"10": self.app(100)}))
        before = self.snapshot("1")
        os.chmod(self.path("1"), 0o444)
        self.addCleanup(os.chmod, self.path("1"), 0o644)
        self.assertTrue(steamhours.read(self.cfg))
        self.assertEqual(self.snapshot("1"), before)
        self.assertEqual(os.listdir(os.path.dirname(self.path("1"))), ["localconfig.vdf"])


class CombineTest(unittest.TestCase):
    STEAM = {"seconds": 36_000, "last_played": LAST}

    def combine(self, *sessions, steam=STEAM):
        own = [{"start": LAST + a, "end": LAST + b} for a, b in sessions]
        return steamhours.combine(steam, sum(b - a for a, b in sessions), own)

    def test_sessions_steam_already_counted_add_nothing(self):
        self.assertEqual(self.combine((-9000, -5000), (-600, 0)), 36_000)

    def test_a_session_steam_has_not_saved_yet_is_added(self):
        self.assertEqual(self.combine((-9000, -5000), (100, 700)), 36_600)

    def test_only_the_new_part_of_a_session_is_added(self):
        self.assertEqual(self.combine((-600, 60)), 36_060)

    def test_never_less_than_the_dashboard_saw_itself(self):
        small = {"seconds": 60, "last_played": LAST}
        self.assertEqual(self.combine((-9000, -5000), steam=small), 4000)

    def test_without_steam_hours_the_dashboards_own_total_stands(self):
        self.assertEqual(self.combine((0, 500), steam=None), 500)


class PayloadTest(SteamHoursCase):
    """What /api/games says for one game."""

    def shown(self, game, stats=None):
        record = {"id": "x", "name": "X", "source": "steam", "steam_appid": 10, **game}
        tracker = mock.Mock()
        tracker.stats.return_value = {"x": stats} if stats else {}
        tracker.active_ids.return_value = set()
        with mock.patch.dict(server.STATE, {"library": {"games": [record]}, "cfg": self.cfg,
                                            "tracker": tracker}), \
                mock.patch.object(art, "cache_state", return_value=("card", "1")):
            [got] = server.games_payload()["games"]
        return got["playtime_seconds"], got["last_played"]

    def setUp(self):
        super().setUp()
        self.write("1", localconfig({"10": self.app(100)}))

    def test_a_steam_game_the_dashboard_never_saw(self):
        self.assertEqual(self.shown({}), (6000, LAST))
        self.assertEqual(self.shown({"installed": False}), (6000, LAST))

    def test_steam_and_the_dashboard_together(self):
        stats = {"total_seconds": 600, "last_played": LAST + 400, "sessions": [
            {"start": LAST - 300, "end": LAST}, {"start": LAST + 100, "end": LAST + 400}]}
        self.assertEqual(self.shown({}, stats), (6300, LAST + 400))

    def test_a_copy_that_does_not_run_through_steam_gets_no_steam_hours(self):
        self.assertEqual(self.shown({"source": "folder"}), (0, None))

    def test_the_web_api_figure_is_not_added_on_top(self):
        self.assertEqual(self.shown({"playtime_minutes": 90}), (6000, LAST))
        self.assertEqual(self.shown({"playtime_minutes": 90, "steam_appid": 11}),
                         (5400, None))


if __name__ == "__main__":
    unittest.main()
