"""Favourites, groups and search on the new page, in a real browser."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from new_page import COUCH, DESK, PageCase  # noqa: E402


class GroupsPageTest(PageCase):
    def test_every_group_opens_a_page_of_its_own(self):
        self.assertEqual(self.check("groupPages"), {
            "tab": "board", "everyGroup": True, "boardOpensHere": "board:group:Survival",
            "sameKeyCloses": "group", "nextGroup": True, "backFromTheBoard": "home",
            "openOnAShelf": True, "backToTheShelf": True, "noFavourites": True,
            "onFromNothing": True})

    def test_favourites_with_a_key_the_mouse_and_a_controller(self):
        self.assertEqual(self.check("favourites"), {
            "key": True, "said": "Added to favourites", "count": "1 game", "nothingRebuilt": True,
            "again": True, "hiddenBefore": "none", "shownToTheMouse": "grid", "mouse": True,
            "pad": True, "neighbour": True, "saved": True})

    def test_a_group_from_its_name_to_its_end(self):
        self.assertEqual(self.check("ownGroup"), {
            "usualWay": "menu:choose", "goesOnToChoosing": True, "fourAdded": 4, "ticked": True, "moodsStay": True,
            "saved": True, "lastShelf": True, "twoUp": True, "takenNameRefused": True,
            "renamed": True, "moodRenamed": True, "hidden": True, "notOnTheBoard": True,
            "savedToo": True, "asks": "Sure? Delete", "takenBack": "Delete", "deleted": True,
            "itsPageIsGone": "board", "savedAtLast": True})

    def test_a_group_that_fills_itself(self):
        self.assertEqual(self.check("fillingByRules"), {
            "third": "menu:rules", "emptyAtFirst": [0, "rule:groups", True], "hours": [True] * 4,
            "anyAgain": ["Any", 0], "saved": True, "from": "Survival, Competitive",
            "together": ["Over 50 GB", True], "covers": True, "anyGroup": True, "notItself": True,
            "savedToo": True, "onHome": True, "itsPage": [True, True], "notForMoods": True})

    def test_the_limits_of_every_rule(self):
        self.assertEqual(self.check("ruleLimits", count=40), {"fits": [
            "", "", "under5", "to50", "over50", "never", "month", "", "long", "month",
            "none", "under2", "under2", "to20", "over20"]})

    def test_what_is_chosen_by_hand_wins(self):
        self.assertEqual(self.check("byHandWins"), {
            "ticksAreRight": True, "chosen": [True, False], "otherRule": [True, False],
            "sameRule": [True, False], "stillOut": False, "saved": True,
            "words": "1 added, 1 taken out", "asks": "Sure? Forget these", "takenBack": "By hand",
            "forgotten": True, "savedToo": True, "stopped": True, "savedAtLast": True})

    def test_combining_with_a_controller(self):
        self.assertEqual(self.check("combining"), {
            "starts": ["menu:Story", "Tick two or more"], "done": "Combine 2 groups",
            "name": "Story + Survival", "both": True, "saved": True, "follows": True,
            "andLeaves": True, "throughTwo": True, "noCircle": True, "scenes": 11,
            "sourceGone": [0, 0], "saysSo": "Deleted, so none fit", "savedToo": True,
            "emptyLeadsToRules": "rules"})

    def test_what_is_shown_is_what_is_saved(self):
        self.assertEqual(self.check("saving"), {
            "oldAnswerIgnored": 40, "inOrder": True,
            "failure": [40, "The dashboard is not answering, so that was not saved."],
            "closed": "home", "choices": "screens,hints,theme,sound,volume,pickFrom"})

    def many_groups(self, screen):
        self.assertEqual(self.check("manyGroups", screen, 80), {
            "board": 27, "staysUnderThePointer": True, "element": True, "problems": []})

    def test_many_groups_with_long_names_on_the_desk(self):
        self.many_groups(DESK)

    def test_many_groups_with_long_names_on_the_couch(self):
        self.many_groups(COUCH)


class TypingTest(PageCase):
    def test_the_order_of_search_results(self):
        self.assertEqual(self.check("searchOrder"), {
            "red": ["Red Dust Riders 2", "The Red Fort", "Shredder"],
            "rdr": ["Red Dust Riders 2"], "gta v": ["Giant Tall Ape V"], "ch2": ["Counter-Hit 2"],
            "007": ["007 Last Dawn"], "POKE CAFE": ["Pok\u00e9 Caf\u00e9"],
            "birds eye": ["Bird's Eye"], "dust r": ["Red Dust Riders 2"], "nothing": [],
            "signs": 0, "empty": 9, "groups": [], "group": ["Souls games"]})

    def test_searching_with_the_keyboard(self):
        self.assertEqual(self.check("searching"), {
            "slash": ["search", ""], "opened": "search", "found": True, "space": "rapid t", "nothing": True,
            "heldBackspace": ["search", ""], "back": True, "group": ["group", "Survival"],
            "backToTheResults": "surv", "escape": True, "fromAllGames": "search",
            "spaceIsAFavourite": True, "all": "all"})

    def test_typing_with_a_controller(self):
        self.assertEqual(self.check("padTyping", COUCH), {
            "triangle": "keys", "typed": "Ra", "results": True, "space": "Ra T", "square": "Ra",
            "up": "key:C", "upAgain": "search", "fullHeight": True, "done": "search",
            "board": "board", "boardAgain": "search", "options": "settings",
            "capitals": "Co Op", "caretInSight": True,
            "named": "add: Co Op", "squareAdds": 1, "filtered": True, "closed": "board"})


if __name__ == "__main__":
    unittest.main()
