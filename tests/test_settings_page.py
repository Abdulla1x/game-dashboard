"""Folders, keys, scanning and the first start on the new page. Everything goes to a temporary
folder, and the scan, the search for folders and the measuring are fakes."""

import contextlib
import io
import os
import sys
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import new_page  # noqa: E402
from new_page import PageCase  # noqa: E402


class SettingsPageTest(PageCase):
    maxDiff = None

    def test_choosing_game_folders(self):
        games, drive, steam = "T:\\Games", "T:\\", "S:\\SteamLibrary\\steamapps\\common"
        self.assertEqual(self.check("gameFolders"), {
            "none": "0 folders", "found": ["Add a folder", "Add one game", "12 games", "5 games",
                                           "Steam finds these itself"],
            "ticks": {games: False, drive: False, steam: False},
            "atOnce": {games: True, drive: True, steam: False}, "saved": [games, drive],
            "known": ["keys", "That folder is in the list already."], "refused": "keys",
            "added": True, "itsGame": 301, "staysInTheList": False, "oneGame": ["T:\\Alone"],
            "fits": [], "sameScreen": True, "count": "3 folders"})
        # The second folder came around the first scan, and must not be left out. Which scan has
        # it depends on the machine: SavingTest covers the order.
        self.assertIn([games, drive], new_page.scans)

    def test_a_key_is_never_shown_sent_back_or_logged(self):
        log = io.StringIO()
        with contextlib.redirect_stdout(log), contextlib.redirect_stderr(log):
            got = self.check("keys")
        self.assertNotIn("xyzzy", log.getvalue())
        self.assertEqual(got, {
            "before": "Not set", "empty": ["keys", "Paste the key first, or go back."],
            "refused": ["keys", "The SteamGridDB key does not look like a key."], "dots": "•" * 15, "hidden": True,
            "saved": ["settings", "Saved", "SteamGridDB key saved. Looking for games again."],
            "neverSentBack": True, "startsEmpty": "", "asksOnce": ["menu", "Sure? Remove it"],
            "removed": ["Not set", {"set": False, "hint": ""}], "id": "76561190000000000"})

    def test_scanning_measuring_and_the_rest(self):
        self.assertEqual(self.check("scanning"), {
            "owned": ["Left out", False, "Left out"], "last": True, "now": "Looking now",
            "after": True, "selected": "setting:rescan", "sizes": ["1 to do", "All measured"],
            "browser": ["Edge", "edge"], "badPort": "keys", "port": ["8778", False]})

    def test_the_old_page_can_be_reached(self):
        """The window has no address bar."""
        self.assertEqual(self.check("toTheOldPage", count=40), ["Old page", "Open"])
        end = time.time() + 10
        while "/app.js" not in new_page.visited and time.time() < end:
            time.sleep(0.05)
        self.assertIn("/old", new_page.visited)
        self.assertIn("/app.js", new_page.visited)

    def test_the_first_start(self):
        self.assertEqual(self.check("firstStart", count=0), {
            "start": ["No games yet", "Steam, Epic, Xbox an", "Choose game folders"], "fits": [],
            "looking": ["Looking for games", 0], "stillNone": ["No games yet", 3],
            "opens": "folders", "arrived": "Found by scanning"})


if __name__ == "__main__":
    unittest.main()
