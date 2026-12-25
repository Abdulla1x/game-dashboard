"""What the sessions add up to, and what must never be claimed. All games here are made up."""

import json
import os
import shutil
import sys
import tempfile
import time
import unittest
from datetime import datetime
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import config  # noqa: E402
import playstats  # noqa: E402
import playtime  # noqa: E402
import server  # noqa: E402

HOUR = 3600


def at(*when):
    return int(datetime(*when).timestamp())


def entry(*sessions):
    """Sessions given as (start, hours)."""
    listed = [{"start": start, "end": int(start + hours * HOUR)} for start, hours in sessions]
    return {"sessions": listed, "last_played": listed[-1]["end"],
            "total_seconds": sum(s["end"] - s["start"] for s in listed)}


def game(game_id, name="A game", **more):
    return {"id": game_id, "name": name, "type": "game", **more}


class StatsCase(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.folder, True)
        for name, value in (("DATA_DIR", self.folder),
                            ("PLAYTIME_JSON", os.path.join(self.folder, "playtime.json"))):
            patch = mock.patch.object(config, name, value)
            patch.start()
            self.addCleanup(patch.stop)

    def work_out(self, stats, games, now=at(2026, 12, 26, 12), all_time=None):
        return playstats.work_out(stats, games, all_time or {}, now)


class PeriodTest(StatsCase):
    def test_a_session_over_midnight_gives_each_day_its_part(self):
        got = self.work_out({"a": entry((at(2026, 12, 25, 22, 30), 4))}, [game("a")])
        self.assertEqual(got["days"], {"2026-12-25": [("a", 1.5 * HOUR)], "2026-12-26": [("a", 2.5 * HOUR)]})
        week = got["periods"]["7"]
        self.assertEqual((week["seconds"], week["days"], week["sessions"]), (4 * HOUR, 2, 1))
        self.assertEqual([p["seconds"] for p in week["parts"]], [2.5 * HOUR, 0, 0, 0, 0, 0, 0, 1.5 * HOUR])
        self.assertEqual([d["seconds"] for d in week["weekdays"]][4:6], [1.5 * HOUR, 2.5 * HOUR])
        self.assertEqual(week["longest"]["end"] - week["longest"]["start"], 4 * HOUR)
        self.assertEqual(week["busiest"], {"day": "2026-12-26", "seconds": 2.5 * HOUR})

    def test_over_new_year(self):
        got = self.work_out({"a": entry((at(2026, 12, 31, 23), 3))}, [game("a")], at(2027, 1, 2))
        self.assertEqual(got["choices"], ["7", "30", "2027", "2026"])
        self.assertEqual([got["periods"][y]["seconds"] for y in ("2026", "2027")], [HOUR, 2 * HOUR])
        # Whole, and in the year it began. The other year has none to name.
        self.assertEqual(got["periods"]["2026"]["longest"]["end"], at(2027, 1, 1, 2))
        self.assertIsNone(got["periods"]["2027"]["longest"])

    def test_before_the_first_session_nothing_was_counted(self):
        got = self.work_out({"a": entry((at(2026, 10, 5, 12), 1), (at(2026, 12, 25, 12), 2))}, [game("a")])
        year = got["periods"]["2026"]
        self.assertEqual([bar["is"] for bar in year["bars"]], ["before"] * 9 + ["counted"] * 3)
        self.assertNotIn("seconds", year["bars"][0])
        self.assertEqual(year["bars"][10]["seconds"], 0)   # counted, and nothing was played
        self.assertEqual((year["from"], year["to"]), ("2026-10-05", "2026-12-26"))
        self.assertNotIn("2026-11", got["periods"])
        self.assertEqual([bar["is"] for bar in got["periods"]["2026-12"]["bars"]],
                         ["counted"] * 26 + ["after"] * 5)

    def test_what_was_only_partly_counted_is_kept_apart(self):
        got = self.work_out({"a": entry((at(2026, 12, 24, 20), 5))}, [game("a")])
        december = got["periods"]["2026"]["bars"][11]
        self.assertEqual((december["seconds"], december["partly"]), (5 * HOUR, 4 * HOUR))
        year = got["periods"]["2026"]
        self.assertTrue(year["partly"])
        self.assertEqual([d["partly"] for d in year["weekdays"]][3:5], [4 * HOUR, 0])   # Thursday, Friday
        self.assertEqual((year["parts"][0]["partly"], year["parts"][7]["partly"]), (0, 3 * HOUR))
        self.assertEqual(year["games"][0]["partly"], 4 * HOUR)
        later = self.work_out({"a": entry((at(2026, 12, 25), 5))}, [game("a")])
        self.assertFalse(later["periods"]["2026"]["partly"])

    def test_the_last_days_are_whole_days(self):
        stats = {"a": entry((at(2026, 12, 19, 23), 2)), "b": entry((at(2026, 11, 26, 10), 1))}
        got = self.work_out(stats, [game("a"), game("b")])
        self.assertEqual(got["periods"]["7"]["seconds"], HOUR)   # from the 20th
        self.assertEqual(len(got["periods"]["7"]["bars"]), 7)
        self.assertEqual([g["id"] for g in got["periods"]["30"]["games"]], ["a"])

    def test_ranking(self):
        stats = {"a": entry((at(2026, 12, 25, 8), 1), (at(2026, 12, 25, 12), 1)),
                 "b": entry((at(2026, 12, 26, 8), 3))}
        got = self.work_out(stats, [game("a"), game("b")])
        self.assertEqual(got["periods"]["2026"]["games"], [
            {"id": "b", "seconds": 3 * HOUR, "partly": 0, "days": 1, "sessions": 1},
            {"id": "a", "seconds": 2 * HOUR, "partly": 0, "days": 1, "sessions": 2}])

    def test_nothing_counted_yet(self):
        got = self.work_out({}, [game("a")])
        self.assertEqual((got["since"], got["choices"], got["periods"]), (None, [], {}))

    @unittest.skipUnless(hasattr(time, "tzset"), "Windows cannot change it for one program")
    def test_a_day_with_the_clock_put_forward(self):
        before = os.environ.get("TZ")
        self.addCleanup(time.tzset)
        self.addCleanup(lambda: os.environ.pop("TZ") if before is None
                        else os.environ.update(TZ=before))
        os.environ["TZ"] = "Europe/Berlin"
        time.tzset()
        pieces = [*playstats._pieces(at(2027, 3, 28, 1, 30), at(2027, 3, 28, 4))]
        self.assertEqual([(hour, seconds) for _, hour, seconds in pieces], [(1, 1800), (3, 3600)])


class WhoseHoursTest(StatsCase):
    def test_a_game_that_moved(self):
        stats = {"old": entry((at(2026, 12, 25, 8), 1)), "new": entry((at(2026, 12, 26, 8), 2))}
        got = self.work_out(stats, [game("new", previous_ids=["old"])])
        self.assertEqual([(g["id"], g["seconds"]) for g in got["periods"]["2026"]["games"]],
                         [("new", 3 * HOUR)])
        self.assertEqual(got["gone"], {})

    def test_launchers_and_hidden_games_are_left_out(self):
        stats = {i: entry((at(2026, 12, 25, 8), 1)) for i in ("a", "launcher", "secret")}
        games = [game("a"), game("launcher", type="launcher"), game("secret", hidden=True)]
        got = self.work_out(stats, games)
        self.assertEqual([g["id"] for g in got["periods"]["2026"]["games"]], ["a"])
        playstats.remember_names(stats, games)   # still so when they are uninstalled
        got = self.work_out(stats, [game("a")])
        self.assertEqual([g["id"] for g in got["periods"]["2026"]["games"]], ["a"])

    def test_a_removed_game_keeps_its_name(self):
        stats = {i: entry((at(2026, 12, 25, 8), 1)) for i in ("a", "b")}
        playstats.remember_names(stats, [game("a", "Harbour Racer"), game("other")])
        playstats.remember_names(stats, [])
        got = self.work_out(stats, [], all_time={})
        self.assertEqual(got["gone"], {"a": "Harbour Racer", "b": ""})
        self.assertEqual(got["periods"]["all"]["seconds"], 2 * HOUR)

    def test_steams_hours_are_only_in_all_time(self):
        stats = {"steam:1": entry((at(2026, 12, 25, 8), 1))}
        got = self.work_out(stats, [game("steam:1"), game("steam:2")],
                            all_time={"steam:1": 90 * HOUR, "steam:2": 200 * HOUR, "steam:3": 0})
        self.assertEqual(got["periods"]["all"], {"seconds": 290 * HOUR, "games": [
            {"id": "steam:2", "seconds": 200 * HOUR}, {"id": "steam:1", "seconds": 90 * HOUR}]})
        self.assertEqual({p["seconds"] for k, p in got["periods"].items() if k != "all"}, {HOUR})


class RouteTest(StatsCase):
    def test_playtime_is_only_read(self):
        stats = {"old": entry((at(2026, 12, 25, 8), 1)), "a": entry((at(2026, 12, 24, 8), 2))}
        with open(config.PLAYTIME_JSON, "w", encoding="utf-8") as fh:
            json.dump(stats, fh)
        with open(config.PLAYTIME_JSON, "rb") as fh:
            before = fh.read()
        with mock.patch.object(playtime, "PLAYING_JSON", os.path.join(self.folder, "playing.json")):
            tracker = playtime.Tracker()
        games = [game("a", source="folder"), game("b", source="folder")]
        with mock.patch.dict(server.STATE, {"tracker": tracker, "cfg": dict(config.DEFAULTS),
                                            "library": {"games": games}}), \
                mock.patch.object(server.steamhours, "read", lambda cfg: {}):
            server.remember_names()
            got = server.stats_payload()
            self.assertIs(server.stats_payload(), got)   # worked out once
            games.pop()
            self.assertIsNot(server.stats_payload(), got)
        self.assertEqual(got["periods"]["all"]["seconds"], 3 * HOUR)
        with open(config.PLAYTIME_JSON, "rb") as fh:
            self.assertEqual(fh.read(), before)
        with open(os.path.join(self.folder, "played_names.json"), encoding="utf-8") as fh:
            self.assertEqual([*json.load(fh)], ["a"])

    def test_a_year_of_sessions_is_quick(self):
        stats = {str(i): entry(*[(at(2026, 1, 1) + (n * 20 + i) * 9 * HOUR // 2, 2) for n in range(100)])
                 for i in range(20)}
        start = time.perf_counter()
        self.work_out(stats, [game(str(i)) for i in range(20)], at(2027, 1, 5))
        self.assertLess(time.perf_counter() - start, 2)


if __name__ == "__main__":
    unittest.main()
