"""Stats and the yearly summary, in a real browser, with a year of made-up sessions."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from new_page import COUCH, DESK, PageCase  # noqa: E402


class StatsPageTest(PageCase):
    maxDiff = None

    def test_every_number_is_reached_and_fits_on_the_desk(self):
        got = self.check("statsEverySize", DESK, 60, others=True, sessions=True)
        self.assertEqual((got["view"], got["problems"]), ("desk", []))

    def test_every_number_is_reached_and_fits_on_the_couch(self):
        got = self.check("statsEverySize", COUCH, 60, others=True, sessions=True)
        self.assertEqual((got["view"], got["problems"]), ("couch", []))

    def test_the_numbers(self):
        undated = "Steam's total for a game has no dates, so it is only here and there are no charts for it."
        self.assertEqual(self.check("statsNumbers", count=60, others=True, sessions=True), {
            "opens": ["stats", "30", "stats:period"], "choices": ["7", "30", "2027", "2026", "all"],
            "year": ["stats", "Stats11 March to 31 December 2026",
                     "Until 24 December 2026 only games started from the dashboard were counted.",
                     "932.8 hoursin 42 games224 dayswith a game7 hlongest session, Yellow Kingdom"
                     "10 hoursbusiest day, 25 March 2026", "Your 2026"],
            "ranking": [5, "Jolly Drift", "217.9 hours", "102 sessions", "Show all 42"],
            "sameHours": True, "all": [True, "Show fewer"], "launcher": True,
            "gone": ["Removed game", "hidden", "stats", "This game is not in the library any more."],
            "before": ["February 2026: not counted yet", "", "stats", "February 2026: not counted yet."],
            "december": ["December 2026: 101.2 hours", True, False, False, True],
            "forgets": ["Counted since 11 March 2026", True, ""], "share": True,
            "month": ["2026-12", 31, "Stats1 to 31 December 2026", "5.8"],
            "day": ["menu", "Wednesday 30 December", 3, "2 hours"], "back": ["2026", "bar:2026-12"],
            "game": ["game", True, True], "allTime": ["StatsAll time", undated, 0, 0, "stats:period"],
            "week": [7, "Sun 3", 0, None, False],
            "lying": [True, True, True, "all", "Not played for 3 months", True, "stats"]})

    def test_with_a_controller_and_while_it_changes(self):
        self.assertEqual(self.check("statsWithAController", count=60, sessions=True), {
            "opens": "stats", "seen": [True], "kept": [True, True, True], "renamed": "Another name"})

    def test_nothing_counted_yet(self):
        # Hours without dates are still worth something, and with nothing at all it says what counts.
        self.assertEqual(self.check("statsOfNothing", count=60), {
            "title": "StatsAll time", "words": "Steam's total for a game has no dates, s", "bars": 0,
            "choices": ["all"], "first": "stats"})
        self.assertEqual(self.check("statsOfNothing", count=0), {
            "title": "StatsNothing counted yet", "words": "Play a game, however you start it, and i",
            "bars": 0, "choices": []})


if __name__ == "__main__":
    unittest.main()
