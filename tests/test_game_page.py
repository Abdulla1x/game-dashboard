"""The page of one game and starting it, in a real browser. No game is ever started."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import new_page  # noqa: E402
from new_page import COUCH, DESK, PageCase  # noqa: E402


class GamePageTest(PageCase):
    maxDiff = None

    def opens(self, screen):
        self.assertEqual(self.check("gamePage", screen), {
            "opened": "game:game:play", "growsOutOfTheCover": True, "homeStaysBehind": True,
            "thenItIsOff": True, "names": ["Played", "Last played", "Size", "Play status", "Groups"],
            "title": True, "noButtonsOnTheBar": True, "back": True, "halfWay": True,
            "movesAtOnce": True, "nothingLeft": [0, True], "board": True, "search": "search",
            "homeAtOnce": 0, "status": "menu", "gone": ["home", 0, ""], "forgotten": 0,
            "closedAllTheSame": [0, True]})

    def test_opening_a_game_and_going_back_on_the_desk(self):
        self.opens(DESK)

    def test_opening_a_game_and_going_back_on_the_couch(self):
        self.opens(COUCH)

    def test_somebody_who_wants_less_motion(self):
        self.assertEqual(self.check("lessMotion", flags=["--force-prefers-reduced-motion"]),
                         {"asked": True, "moves": 1, "left": 0, "at": "home"})

    def test_favourite_status_and_groups(self):
        self.assertEqual(self.check("choices"), {
            "favourite": ["Favourite", True], "spaceToo": False,
            "statuses": ["No status", "Want to play", "Playing", "Finished", "Dropped"],
            "startsAt": "menu:none", "status": ["game", "Finished", "Marked as finished"],
            "group": ["menu", 1], "newGroup": True, "inTheFacts": True, "nothingRebuilt": True,
            "saved": True, "offered": ["Finished"], "listed": "folder:T--10", "cleared": "None",
            "savedAgain": True})

    def test_starting(self):
        got = self.check("starting")
        name = got["works"][1]
        self.assertTrue(name.startswith("Starting "), name)
        self.assertEqual(got, {
            "twice": ["game", 1],
            "works": [{"name": "start", "state": "started", "line": ""}, name],
            "stays": "start", "closesItself": "game",
            "fails": [{"name": "start", "state": "failed",
                       "line": "Executable not found: T:\\8\\Game.exe."},
                      ["Try again", "Choose the program", "Back"], "start:start:again"],
            "anArrowKeepsIt": "start:start:program", "choosesTheProgram": "Choose the program",
            "triedAgain": "started", "anyKey": "game",
            "waiting": "Windows may be asking for permission. Look for its window.",
            "declined": {"name": "start", "state": "failed", "line":
                         "It needs administrator permission, and the Windows prompt was declined."},
            "backToThePage": "game", "oneAtATime": True, "saidLater": True,
            "pad": "failed", "circle": "game"})
        self.assertEqual(len(new_page.started), 7)

    def test_a_running_game(self):
        self.assertEqual(self.check("running"), {
            "before": False, "strip": "Playing now NAME 1 h 12 min, and 1 more",
            "firstOnHome": "folder:T--100", "selectionStays": True,
            "click": ["game", "folder:T--100"], "hiddenHere": False, "fact": "1 h 12 min",
            "button": ["Playing now", "Sure? Start it again", "game", "Playing now"],
            "startsAgain": "start", "after": [False, 0]})

    def test_everything_under_more(self):
        got = self.check("actions")
        self.assertEqual(got, {
            "menu": ["Launch with", "Choose the program", "Rename", "Cover", "Steam match",
                     "Open folder", "Kind", "Hide from the library", "Uninstall"],
            "notItself": True, "narrower": True, "ticked": [True, 6], "with": "1 app",
            "tickedFirst": True, "most": [8, "At most 8 apps can start with a game."],
            "programs": ["Automatic", "Game.exe", "Other.exe", "Type a path"],
            "program": "Other.exe", "automatic": "Automatic", "asksForTheName": True,
            "renamed": ["Another name", "Another name"], "ownNameAgain": True,
            "onlyDigits": ["keys", "An app ID has only digits."], "steam": 440,
            "pasted": "T:\\Pictures\\no such.png", "refusedStaysOpen": ["keys", ""],
            "folder": "Opened in File Explorer",
            "hide": [-1, True, "Show in the library"], "saved": True, "settings": "1",
            "list": ["hidden", 1], "shownAgain": 0, "savedAgain": True,
            "emptyList": ["hidden", 0], "inAll": True})


if __name__ == "__main__":
    unittest.main()
