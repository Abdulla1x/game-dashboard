"""Moving around the new page: reach, holding, controllers, mouse, updates, screen choice."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from new_page import COUCH, COUCH_4K, DESK, PageCase  # noqa: E402


class MovingTest(PageCase):
    maxDiff = None

    def screens(self, screen, count, view):
        got = self.check("screens", screen, count)
        self.assertEqual((got["view"], got["problems"]), (view, []))
        self.assertEqual(got["tiles"]["all"], count + 2)
        self.assertGreater(got["tiles"]["home"], count // 2)

    def test_every_tile_is_reached_and_every_text_fits_on_the_desk(self):
        self.screens(DESK, 300, "desk")

    def test_the_same_on_the_couch(self):
        self.screens(COUCH, 300, "couch")

    def test_the_same_with_a_small_library(self):
        self.screens(COUCH_4K, 40, "couch")

    def while_playing(self, screen, view):
        got = self.check("screensWhilePlaying", screen, 40)
        self.assertEqual((got["view"], got["problems"]), (view, []))

    def test_the_same_while_games_are_running_on_the_desk(self):
        self.while_playing(DESK, "desk")

    def test_the_same_while_games_are_running_on_the_couch(self):
        self.while_playing(COUCH, "couch")

    def every_size(self, screen, view, per_row, check="everySize"):
        got = self.check(check, screen, 40, others=True)
        self.assertEqual(got, {"view": view, "problems": [], "perRow": per_row})

    def test_every_tile_and_text_size_on_the_desk(self):
        self.every_size(DESK, "desk", {"small": 11, "normal": 9, "large": 7})

    def test_every_tile_and_text_size_on_the_couch(self):
        self.every_size(COUCH, "couch", {"small": 9, "normal": 7, "large": 6})

    def test_every_size_while_games_are_running_on_the_desk(self):
        self.every_size(DESK, "desk", {"small": 11, "normal": 9, "large": 7}, "everySizeWhilePlaying")

    def test_every_size_while_games_are_running_on_the_couch(self):
        self.every_size(COUCH, "couch", {"small": 9, "normal": 7, "large": 6}, "everySizeWhilePlaying")

    def test_the_orders_of_all_games(self):
        self.assertEqual(self.check("sorting"), {
            "hours": ["Most played", True, "66 hours", 0], "staysOnTheButton": "filter:sort",
            "size": ["Largest", True, "194.9 GB"], "noLettersToJump": True, "fits": [],
            "again": ["A to Z", 0, "", True]})

    def test_going_somewhere_and_back(self):
        self.assertEqual(self.check("goingBack", count=63), {
            "allOpened": "all", "sameTileAndPlace": True, "shiftTab": "all",
            "settings": "settings", "settingsAgain": "home", "onlyThatGroup": True,
            "menu": "menu", "allAgain": True, "recentFirst": True, "enterOnAGame": True})

    def test_nothing_moves_after_a_key_is_let_go(self):
        fine = {"moved": True, "stayed": True}
        self.assertEqual(self.check("holding"), {
            "right": fine, "down": fine, "downInAll": fine,
            "pictureWorkerTold": "true,false,true,false,true,false",
            "stopsWithTheWindow": True, "worksAgain": True})

    def test_controllers(self):
        got = self.check("controllers", count=63)
        hints = {"Xbox by cable": "A", "Xbox by Bluetooth": "A", "DualSense": 1,
                 "DualShock 4": 1, "unknown": 4}
        self.assertEqual(got, {name: {"moves": 4, "all": "all", "back": "home", "hint": hint}
                               for name, hint in hints.items()})

    def test_a_copied_an_unplugged_and_a_drifting_controller(self):
        fine = {"moved": True, "stayed": True}
        self.assertEqual(self.check("controllerTrouble"), {
            "copyMoves": 1, "unplugged": fine, "drift": 0, "stick": fine})

    def test_the_mouse(self):
        self.assertEqual(self.check("mouse"), {
            "pointingSelects": True, "wheelScrolls": True, "keyStartsFromWhatIsSeen": True,
            "shelfArrow": True, "clickOpensAll": "all", "letter": "S", "markedLetter": "S",
            "menu": "menu", "clickBesideCloses": "all", "sideButton": "home"})

    def test_a_changed_library_keeps_every_tile_that_did_not_change(self):
        self.assertEqual(self.check("updates"), {
            "sameAnswerChanges": 0,
            "hours": {"kept": True, "pictures": 0, "sameTile": True, "changes": True, "said": True},
            "arrival": {"kept": True, "samePlace": True, "sameTile": True, "shown": True},
            "shelfGone": {"samePlace": True, "sameTile": True, "gone": True},
            "selectedGone": True, "newCover": True, "empty": True, "fullAgain": True})

    def test_what_the_browser_kept_is_taken_over_once(self):
        self.assertEqual(self.check("takingOver", count=40), {
            "nothingYet": False, "taken": [{"3840": {"view": "desk"}}, "xbox", False, 30, "Survival"],
            "server": {"hints": "xbox", "sound": False, "volume": 30, "pickFrom": "Survival",
                       "screens": {"3840": {"view": "desk"}}},
            "browser": None, "serverCounts": 30, "without": [{"2560": {"view": "couch"}}, 70, 30]})

    def test_desk_or_couch_is_remembered_for_each_screen_size(self):
        self.assertEqual(self.check("choosingTheView", count=40), {
            "automatic": "desk", "screen": 2560, "chosen": "couch",
            "saved": {"2560": {"view": "couch"}}, "remembered": {"2560": {"view": "couch"}},
            "onAnotherScreen": "desk", "cleared": {},
            "both": {"2560": {"view": "couch"}, "2000": {"tiles": "large"}}})


if __name__ == "__main__":
    unittest.main()
