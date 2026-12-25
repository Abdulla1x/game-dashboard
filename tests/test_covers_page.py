"""The cover picker, in a real browser. Its covers are made up and nothing goes online."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import new_page  # noqa: E402
from new_page import COUCH, PageCase  # noqa: E402


class CoversPageTest(PageCase):
    maxDiff = None

    def test_choosing_a_cover(self):
        got = self.check("picker", count=40)
        name = got["chosen"][0][0][:-2]
        self.assertEqual(got, {
            "row": "Automatic", "looking": ["covers", "Looking"],
            "found": ["40 covers", "way:automatic", "Automatic"],
            "line": "The Microsoft Store did not answer. SteamGridDB has many more. Its key is free: "
                    "Settings, Accounts.",
            "unreachable": [],
            "chosen": [[f"{name} 3"], "Saved. The new cover is on its way.", True, "Automatic"],
            "nothingRebuilt": True, "again": [f"{name} 3"],
            "saved": f"{new_page.server.storeinfo.ASSETS}{name}-3.jpg",
            "space": [[f"{name} 4"], False], "backTo": ["menu", "Chosen"],
            "stillTicked": [f"{name} 4"], "automatic": [[], "Automatic"], "asks": True,
            "needsAName": ["keys", "Type a name first."],
            "none": ["None found. Search for another name.", "none", "way:name"], "other": 40,
            "broken": ["39 covers", False]})

    def test_small_pictures_only_near_the_screen(self):
        got = self.check("nearTheScreen", COUCH, count=40)
        self.assertEqual(got, {"few": True, "all": 40})

    def test_with_a_key(self):
        self.assertEqual(self.check("withAKey", count=40),
                         ["41 covers", "The Microsoft Store did not answer."])


if __name__ == "__main__":
    unittest.main()
