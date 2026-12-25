"""The themes: chosen in Settings, there from the first drawing, and every one of them readable."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from new_page import COUCH_4K, DESK, PageCase  # noqa: E402

import view  # noqa: E402

COLOURS = {"midnight": "#ffd400", "forest": "#a8e05f", "ember": "#ff9f45", "ocean": "#4fe0cf",
           "black": "#ffd400"}


class ThemesTest(PageCase):
    def test_left_and_right_in_settings(self):
        got = self.check("choosingATheme", view={"theme": "ocean"})
        self.assertEqual(got["first"], "ocean")   # as saved, before anything was pressed
        self.assertEqual(got["row"], "Ocean")
        order = ["black", "midnight", "forest", "ember", "ocean"]
        self.assertEqual(got["all"], [[name.capitalize(), name, COLOURS[name]] for name in order])
        self.assertEqual([got["back"], got["kept"], got["stays"]], ["ember", "ember", "setting:theme"])

    def readable(self, screen):
        got = self.check("themesCanBeRead", screen, sessions=True)
        self.assertTrue(got["fills"])
        self.assertEqual(tuple(got["themes"]), view.THEMES)   # one list here and one there
        # 4.5 for text and 3 for anything else is what WCAG asks. The darker blue on a row is
        # lower, in the first theme as well: those bars have their number written beside them.
        least = {"quiet": 4.5, "quietOnFills": 4.5, "full": 3, "partly": 3, "fullOnARow": 3,
                 "partlyOnARow": 2.35, "play": 7, "action": 4.5}
        for theme, found in got["themes"].items():
            with self.subTest(theme):
                self.assertEqual({k: v for k, v in found.items() if v < least[k]}, {})
        return got["themes"]

    def test_everything_can_be_read_in_every_theme(self):
        self.readable(DESK)

    def test_everything_can_be_read_on_the_couch(self):
        self.readable(COUCH_4K)


if __name__ == "__main__":
    unittest.main()
