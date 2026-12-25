"""The speed goals of the new page, with 300 games. DESIGN.md says why they matter.

Nothing may move after a direction is let go, anywhere. The times are only a rule on a PC of
one's own: GitHub's machines vary too much, so there they are printed and not judged.
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from new_page import COUCH_4K, DESK, PageCase  # noqa: E402

# Milliseconds, for the slowest 5% of presses.
LIMITS = {"move": 8, "move in All games": 8, "next group": 16, "open All games": 16,
          "back": 16, "open a group": 16, "next group's page": 16, "open the board": 16,
          "type a letter": 16, "heart": 16, "tick a game": 16, "open a game": 16,
          "back from a game": 16, "start Pick for me": 16, "skip Pick for me": 16,
          "open the covers": 16, "move in the covers": 8,
          "open Free up space": 16, "move in Free up space": 8, "open Home": 16, "open Stats": 16,
          "change the period": 16, "move in Stats": 8, "show all": 16, "open the year": 16, "turn a page": 16,
          "open the rules": 16, "change a rule": 16, "move in the rules": 8, "change the theme": 16}


class SpeedTest(PageCase):
    def measure(self, screen, view, tiles="normal", text="normal", check="speed"):
        chosen = {"screens": {str(screen[0] * screen[2]): {"tiles": tiles, "text": text}}}
        got = self.check(check, screen, view=chosen, sessions=check == "statsSpeed")
        self.assertEqual(got["sizes"], f"{view} {tiles} {text}")
        print(f"\n{got['sizes']}, slowest 5% in ms: {got['ms']}")
        self.assertEqual(got["view"], view)
        if check == "speed":
            self.assertEqual(got["held"], {"updates": 10, "missed": 0, "steps": True, "stayed": True})
        else:
            self.assertTrue(got["stayed"])
        self.judge(got["ms"])

    def judge(self, times):
        if not os.environ.get("CI"):
            self.assertEqual({name: ms for name, ms in times.items() if ms > LIMITS[name]}, {})

    def in_every_theme(self, screen, view):
        """A page for each theme, because all of them in one take GitHub's machines too long."""
        for theme in ("midnight", "forest", "ember", "ocean", "black"):
            with self.subTest(theme):
                got = self.check("themeSpeed", screen, view={"theme": theme}, sessions=True)
                self.assertEqual((got["view"], got["theme"]), (view, theme))
                print(f"\n{got['sizes']}, {theme}, slowest 5% in ms: {got['ms']}")
                self.judge(got["ms"])
            self.doCleanups()   # closes this browser, so that the next one has the PC to itself

    def test_the_desk(self):
        self.measure(DESK, "desk")

    def test_the_couch_on_a_4k_screen(self):
        self.measure(COUCH_4K, "couch")

    def test_the_desk_with_small_tiles(self):
        self.measure(DESK, "desk", "small")

    def test_the_couch_with_small_tiles(self):
        self.measure(COUCH_4K, "couch", "small")

    def test_the_desk_with_large_tiles_and_text(self):
        self.measure(DESK, "desk", "large", "large")

    def test_the_couch_with_large_tiles_and_text(self):
        self.measure(COUCH_4K, "couch", "large", "large")

    def test_every_theme_on_the_desk(self):
        self.in_every_theme(DESK, "desk")

    def test_every_theme_on_the_couch_on_a_4k_screen(self):
        self.in_every_theme(COUCH_4K, "couch")

    def test_stats_on_the_desk(self):
        self.measure(DESK, "desk", check="statsSpeed")

    def test_stats_on_the_couch_with_large_tiles_and_text(self):
        self.measure(COUCH_4K, "couch", "large", "large", check="statsSpeed")


if __name__ == "__main__":
    unittest.main()
