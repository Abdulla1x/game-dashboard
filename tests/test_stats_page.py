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

    def test_every_page_of_the_year_fits_on_the_desk(self):
        got = self.check("yearEverySize", DESK, 60, others=True, sessions=True)
        self.assertEqual((got["view"], got["problems"]), ("desk", []))

    def test_every_page_of_the_year_fits_on_the_couch(self):
        got = self.check("yearEverySize", COUCH, 60, others=True, sessions=True)
        self.assertEqual((got["view"], got["problems"]), ("couch", []))

    def test_through_the_year(self):
        self.assertEqual(self.check("yearPages", count=60, others=True, sessions=True), {
            "order": ["start", "most", "top", "months", "longest", "when", "counted"],
            "pages": {
                "start": [True, "Your 2026 11 March to 31 December 2026 932.8 hours in 42 games, on 224 days", "Next", 0],
                "most": [True, "Most played 217.9 hours in 102 sessions, on 79 days", "Open its page", 1],
                "top": [True, "Your top five Jolly Drift 217.9 hours Hidden Signal 212.1 hours Copper Protocol 119.2 "
                        "hours Ocean Shift 108.3 hours Yellow Kingdom 14.5 hours", "Open in Stats", 0],
                "months": [True, "Month by month Every game Only started from the dashboard Jan Feb 62.9 Mar 99.6 Apr "
                           "91.3 May 96.3 Jun 100 Jul 98.3 Aug 96.3 Sep 98.8 Oct 88.3 Nov 101 ", "Open in Stats", 0],
                "longest": [True, "Longest session 7 h Friday 14 August, from 21:00 to 04:00 the next day",
                            "Open its page", 1],
                "when": [True, "Your busiest weekday and time of day Every game Only started from the dashboard "
                         "Wednesdays 141.2 hours, 15% of your hours 129 Mon 136 Tue 141 Wed 128 ", "Open in Stats", 0],
                "counted": [True, "What is counted Nothing was counted before 11 March 2026. Until 24 December 2026 "
                            "only games started from the dashboard were counted. Steam's own total", "Done", 0]},
            "end": "counted", "held": "top", "jump": "months", "sameTile": "year:button",
            "mouse": ["top", "counted", True, "start"], "game": ["game", True, "most"],
            "stats": ["stats", "2026", "year", "months"], "done": "stats"})

    def test_the_year_with_a_controller_and_while_it_changes(self):
        self.assertEqual(self.check("yearWithAController", count=60, sessions=True), {
            "seen": ["start", "most", "top", "months", "top", "most"], "motion": [200, "translateX(40px)"],
            "one": 1, "update": [True, "most", True], "back": "home"})

    def test_less_motion(self):
        self.assertEqual(self.check("yearLessMotion", count=60, sessions=True,
                                    flags=["--force-prefers-reduced-motion"]),
                         {"asked": True, "moves": ["none", "none"], "fades": ["0", "1"]})

    def test_a_year_with_little_in_it(self):
        self.assertEqual(self.check("yearWithLittle", count=60, sessions=True), {
            "pages": ["start", "most", "longest", "counted"],
            "start": "Your 2026 11 March to 31 December 2026 2 hours in 1 game, on 1 day",
            "gone": ["Most played Removed game 2 hours in 1 session, on 1 day", "Next", 0], "then": "longest",
            "nothing": ["Nothing is counted in this year any more", "Done"], "closed": "home",
            "refused": ["home", "Nothing was counted in 2026."], "offered": "Your 2027"})


if __name__ == "__main__":
    unittest.main()
