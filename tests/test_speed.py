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
          "open Free up space": 16, "move in Free up space": 8}


class SpeedTest(PageCase):
    def measure(self, screen, view, tiles="normal", text="normal"):
        chosen = {"screens": {str(screen[0] * screen[2]): {"tiles": tiles, "text": text}}}
        got = self.check("speed", screen, view=chosen)
        self.assertEqual(got["sizes"], f"{view} {tiles} {text}")
        print(f"\n{got['sizes']}, slowest 5% in ms: {got['ms']}")
        self.assertEqual(got["view"], view)
        self.assertEqual(got["held"], {"updates": 10, "missed": 0, "steps": True, "stayed": True})
        if not os.environ.get("CI"):
            slow = {name: ms for name, ms in got["ms"].items() if ms > LIMITS[name]}
            self.assertEqual(slow, {})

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


if __name__ == "__main__":
    unittest.main()
