"""Free up space, in a real browser. Nothing is ever uninstalled or opened: see new_page.py."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import new_page  # noqa: E402
from new_page import PageCase  # noqa: E402


class SpacePageTest(PageCase):
    maxDiff = None

    def test_uninstalling(self):
        store = "It leaves the library once it is gone."
        got = self.check("freeUpSpace", count=60, others=True)
        self.assertEqual(got, {
            "atOnce": 121, "largestFirst": 60, "onlyGames": True, "drives": "T: 120 GB free of 2.0 TB",
            "startsAt": "size:folder:T--59", "unreachable": [],
            "lines": ["13.0 GB, played 12 Sep", "13.7 GB, not played", "Not measured, not played"],
            "forgotten": ["Open folder", "size:folder:T--14"], "theNameOpensThePage": "game",
            "steam": ["Sure? Open Steam", "Steam takes over, and asks first.", store],
            "epic": ["Sure? Open Epic", "Epic opens its library. Choose Uninstall there.",
                     "In Epic's library, open the three dots beside the game and choose Uninstall."],
            "xbox": ["Sure? Open Windows", "Windows shows its page. Choose Uninstall there.",
                     "Choose Uninstall on the page Windows opened."],
            "folder": ["Sure? Open it", "No uninstaller. Its saves may be in the folder too.",
                       "Copy saves you want to keep before you delete the folder."],
            "apps": ["Sure? Open Windows", "Windows opens its list of apps. Look for it there.",
                     "Look for the game in the list Windows opened."],
            "loadingbay": ["Sure? Open it", "Its launcher takes over, and asks first.", store],
            "declined": ["Sure? Start it", "Its own uninstaller starts.",
                         "It needs permission, and the Windows prompt was declined."],
            "gone": [False, True], "underMore": "Sure? Start it", "missing": False})
        self.assertEqual(new_page.handed, [
            "steam://uninstall/1", "epic", "ms-settings:x", "folder:T--24", "ms-settings:y",
            "T:\\bay.exe", "folder:T--23", "folder:T--23", "folder:T--13"])

    def test_measuring(self):
        self.assertEqual(self.check("measuring", count=40), {
            "before": ["Measure sizes", "40 to do", "Not measured, played 19 Sep"],
            "said": "Measuring folders. This can take a few minutes.",
            "after": [False, "3 MB, played 19 Sep", "3 MB"]})


if __name__ == "__main__":
    unittest.main()
