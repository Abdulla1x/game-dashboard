"""Moving around the new page: reach, holding, controllers, mouse, updates, screen choice."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from new_page import COUCH, COUCH_4K, DESK, PageCase  # noqa: E402


class MovingTest(PageCase):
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

    def test_desk_or_couch_is_remembered_for_each_screen_size(self):
        self.assertEqual(self.check("choosingTheView", count=40), {
            "automatic": "desk", "screen": 2560, "chosen": "couch",
            "saved": {"2560": "couch"}, "remembered": {"2560": "couch"},
            "onAnotherScreen": "desk"})


if __name__ == "__main__":
    unittest.main()
