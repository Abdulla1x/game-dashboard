"""What the new page shows besides installed games, adding and removing entries, and the list of
what may be wrong. Starting and installing only reach a fake."""

import os
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import new_page  # noqa: E402
import winpath  # noqa: E402
from new_page import PageCase  # noqa: E402


class LibraryPageTest(PageCase):
    maxDiff = None

    def test_games_that_are_not_installed_and_launchers(self):
        self.assertEqual(self.check("theOthers", count=40, others=True), {
            "games": [40, 40], "notToPickFrom": 0,
            "absent": ["All games4 games", 4, "Show", "Not installed"],
            "note": ["Not installed", "Not installed"], "noFavourites": True,
            "tools": ["All games3 apps", ["Resource Archiver", "Steam", "Absent Benchmark Tool"]],
            "search": ["Absent Harbour", "Raven Absent",
                       "The Long Absent Chronicle: Definitive Edition", "Zero Absent", "Absent Benchmark Tool"],
            "installedFirst": True, "page": ["Install", "More"],
            "heart": "Install it first. Favourites are for games you have here.",
            "asks": ["game", "Sure? Open Steam"], "takenBack": "Install",
            "installs": ["Opening Steam", "Install Absent Harbour there."], "backTo": "game",
            "launcher": ["Open", "More"], "more": ["with", "program", "rename", "cover", "steam", "folder", "kind", "hide"],
            "moreOfAbsent": ["rename", "cover", "steam", "kind", "hide"],
            "launcherHas": ["1 app", "12345"],
            "nowAGame": [True, "menu", "Now one of your games"], "pageGrew": True, "saved": True})
        self.assertEqual(new_page.started, ["Absent Harbour"])

    def test_adding_editing_and_removing(self):
        folder = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, folder, True)
        program = os.path.join(folder, "My Own Game.exe")
        with open(program, "wb") as fh:
            fh.write(b"MZ")
        new_page.Handler.file = winpath.windows(program)
        self.assertEqual(self.check("adding", count=40), {
            "nothingYet": "Choose the path or link first.",
            "suggested": ["My Own Game.exe", "My Own Game", "menu:save"], "fits": [],
            "added": ["My Own Game is in All games", ["-dir", "C:\\Some Folder"], True],
            "link": ["steam://rungameid/42", "Choose"], "refused": ["menu", "My Own Game"],
            "edit": ["My Own Game.exe", "My Own Game", '-dir "C:\\Some Folder"'],
            "edited": ["menu", "Another Name", 2], "asks": ["Sure? Remove it", True],
            "removed": ["home", "Another Name removed from the library. Its files are still there.", True],
            "saved": True})
        self.assertTrue(os.path.exists(program))

    def test_checking_the_library(self):
        got = self.check("checkingTheLibrary", count=40, others=True)
        name = {i: g["name"] for i, g in enumerate(new_page.library(40))}
        self.assertEqual(sorted(got.pop("list")), sorted([
            'Is it "Another Arena"?', "That's right", "No real cover", "Leave it",
            "In no group", "Leave it"]), name)
        self.assertEqual(got, {
            "row": "3 games", "selected": got["selected"], "done": ["Check the libraryAll fine. Nothing needs a look.", 0],
            "kept": [["cover"], ["group"], 12345], "afterAScan": [["cover"], 0]})

    def test_the_automatic_groups_again(self):
        self.assertEqual(self.check("automaticAgain", count=40),
                         {"notChosen": False, "back": [True, False]})


if __name__ == "__main__":
    unittest.main()
