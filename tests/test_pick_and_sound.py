"""Pick for me and the menu sounds on the new page, in a real browser. No game is ever started."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from new_page import COUCH, DESK, PageCase  # noqa: E402


class PickTest(PageCase):
    maxDiff = None

    def picks(self, screen):
        choice = "Choose,Back,Pick again,Favourite,Groups"
        self.assertEqual(self.check("picking", screen), {
            "runs": ["pick:", 9, True, "Stop"], "moving": "running",
            "anyKey": ["pick:pick:play", False, choice], "oneLeft": 1, "inTheMiddle": True,
            "named": True, "back": "home", "after": 800, "nextPressCounts": "pick:pick:again",
            "again": [True, True], "staysOnAgain": "pick:pick:again",
            "escapeStops": "pick:pick:again", "onlyOne": 1, "page": ["game:game:play", True],
            "backHere": "pick:pick:page", "favourite": True, "home": "home", "goesOn": "home",
            "click": True, "clickStops": ["pick", False], "create": ["pick", True],
            "circleStops": ["pick", False], "circleGoesBack": "home",
            "settingsOnTop": ["settings:setting:screen", "settings"], "under": ["pick", False],
            "nothingLeft": 0})

    def test_picking_on_the_desk(self):
        self.picks(DESK)

    def test_picking_on_the_couch(self):
        self.picks(COUCH)

    def test_play_starts_the_choice(self):
        self.assertEqual(self.check("pickStarts"), {
            "only": [False, "folder:T--12", "Only one game to pick from: Want to play"],
            "starts": "start", "backOnTheChoice": "pick:pick:play", "sent": ["folder:T--12"],
            "asks": ["pick", "Sure? Start it again"], "takenBack": "Playing now", "gone": "home"})

    def test_what_may_come_up(self):
        got = self.check("pickingFrom")
        self.assertEqual(got, {
            "noRepeat": [120, False], "count": 294, "matches": [], "sources": 14, "finished": True,
            "unplayed": True, "surprise": "Surprise me", "menu": ["menu:menu:all", "294 games"],
            "sameAgain": "pick:pick:from", "picksAtOnce": ["pick", True, True],
            "startsOnPlay": "pick:pick:play", "tile": "From Survival", "remembered": "Survival"})

    def test_a_group_of_ones_own(self):
        self.assertEqual(self.check("pickingFromOwnGroup"), {
            "two": 2, "renamed": ["Ours", "Ours", True], "deleted": "all", "stillPicks": 8,
            "tile": "Surprise me", "allFinished": True,
            "empty": ["home", "There are no games to pick from yet."]})

    def test_somebody_who_wants_less_motion(self):
        self.assertEqual(self.check("pickLessMotion", flags=["--force-prefers-reduced-motion"]), {
            "at": "pick:pick:play", "running": False, "covers": 1, "moves": None,
            "back": "pick:pick:play", "games": 300})


class SoundTest(PageCase):
    maxDiff = None

    def test_what_is_heard_and_when(self):
        self.assertEqual(self.check("sounds"), {
            "atFirst": 0, "beforeAnyPress": [1, "suspended", 0], "firstPress": [1, "open"], "running": "running", "moving": "",
            "favourite": "add", "notAnyMore": "remove", "board": "open", "closesTheBoard": "back",
            "letter": "open", "game": "open", "fromTheGame": "back", "settings": "open",
            "nothingToGoBackTo": "", "start": "start", "closesItself": "",
            "pick": ",".join(["passing"] * 6 + ["chosen"]), "skipped": [True, 1],
            "harmless": [1, "pick"], "left": 0, "off": "", "onAgain": "open", "louder": "open",
            "volume": [60, "60%", 60], "softest": 10, "atRest": "suspended", "tooLate": "",
            "worksAgain": "open", "audioMade": 1})

    def test_a_press_right_after_the_start(self):
        self.assertEqual(self.check("soundAtOnce"), {
            "first": [0, 1, "running"], "later": [1, "running", "open,back"]})

    def test_every_sound_is_short_and_quiet(self):
        got = self.check("loudness")
        self.assertEqual(sorted(got), ["add", "back", "chosen", "open", "passing", "remove", "start"])
        for name, (loudest, lasts) in got.items():
            print(f"{name}: {loudest:.3f} of 1, {lasts} ms")
            self.assertTrue(0.004 < loudest < 0.4, (name, loudest))
            self.assertLess(lasts, 1200, name)


if __name__ == "__main__":
    unittest.main()
