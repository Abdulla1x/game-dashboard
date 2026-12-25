"""Favourites and groups: what is saved, what a scan keeps, and what a request may change.

These are choices somebody made by hand, so nearly every test is about not losing one.
"""

import contextlib
import http.client
import io
import json
import os
import sys
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import config  # noqa: E402
import groups  # noqa: E402
import pictures  # noqa: E402
import scan  # noqa: E402
import server  # noqa: E402
from scanners import folders  # noqa: E402
from test_library import DriveCase  # noqa: E402


def names(saved):
    return [g["name"] for g in groups.settle(saved)]


class SettleTest(unittest.TestCase):
    """The saved list may be missing, incomplete, or edited by hand."""

    def test_nothing_saved_is_the_nine_moods(self):
        self.assertEqual(names(None), groups.NAMES)
        self.assertEqual({g["hidden"] for g in groups.settle(None)}, {False})

    def test_a_missing_mood_joins_at_the_end(self):
        self.assertEqual(names([{"name": "Survival"}, {"name": "Mine", "colour": 0}])[:3],
                         ["Survival", "Mine", "Story"])

    def test_nonsense_is_skipped(self):
        for bad in ("Story", {"a": 1}, [None, 4, {}, {"name": 5}, {"name": " "}]):
            self.assertEqual(names(bad), groups.NAMES)

    def test_the_same_name_or_mood_twice_counts_once(self):
        got = names([{"name": "Party", "mood": "Story"}, {"name": "party", "colour": 1},
                     {"name": "Other", "mood": "Story"}])
        self.assertEqual(got, ["Party"] + [n for n in groups.NAMES if n != "Story"])

    def test_a_renamed_mood_leaves_its_old_name_free(self):
        listed = groups.settle([{"name": "Story", "colour": 0}, {"name": "Tales", "mood": "Story"}])
        self.assertEqual([(g["name"], g["mood"]) for g in listed[:2]],
                         [("Story", None), ("Tales", "Story")])

    def test_a_hand_written_group_gets_a_free_colour(self):
        listed = groups.settle([{"name": "A", "colour": 0}, {"name": "B"}, {"name": "C", "colour": 1}])
        self.assertEqual([g["colour"] for g in listed[:3]], [0, 2, 1])


class SavedCase(unittest.TestCase):
    def setUp(self):
        self.saved = {}

    def names(self):
        return names(self.saved.get("groups"))

    def refused(self, action, *args):
        before = json.dumps(self.saved)
        with self.assertRaises(groups.Refused, msg=repr(args)):
            action(self.saved, *args)
        self.assertEqual(json.dumps(self.saved), before)


class ChangeTest(SavedCase):
    def of(self, game_id, moods):
        return groups.resolve(self.saved.get(game_id) or {}, moods,
                              groups.settle(self.saved.get("groups")))

    def test_names_that_cannot_be_used(self):
        groups.make(self.saved, "Caf\u00e9 nights")
        for name in ("", "  ", None, 5, "x" * 41, "a\nb\0", "Story", "sto ry!", "CAFE NIGHTS",
                     "All games", "favourites", "Pick for me"):
            if name == "a\nb\0":
                self.refused(groups.make, "a\0b")
            else:
                self.refused(groups.make, name)
        self.refused(groups.rename, "Story", "Survival")
        self.refused(groups.rename, "Nope", "Fine")
        self.assertEqual(groups.make(self.saved, "  x   y "), "x y")
        groups.make(self.saved, "\u2605")
        groups.make(self.saved, "\u2606")   # two names of symbols only are still two names

    def test_a_name_may_change_its_own_capitals(self):
        self.assertEqual(groups.rename(self.saved, "Story", "STORY"), "STORY")
        self.assertEqual(self.of("a", ["Story"]), ["STORY"])

    def test_a_renamed_mood_keeps_its_automatic_and_its_chosen_games(self):
        self.saved["chosen"] = {"groups": ["Story", "Survival"]}
        groups.rename(self.saved, "Story", "Tales")
        self.assertEqual(self.of("automatic", ["Story"]), ["Tales"])
        self.assertEqual(self.of("chosen", []), ["Tales", "Survival"])
        groups.rename(self.saved, "Tales", "Story")
        self.assertEqual(self.of("automatic", ["Story"]), ["Story"])
        self.assertEqual(self.names(), groups.NAMES)

    def test_the_first_name_of_a_mood_still_works_in_a_hand_written_rule(self):
        groups.rename(self.saved, "Story", "Tales")
        self.saved["a"] = {"groups": ["Story"]}
        self.assertEqual(self.of("a", []), ["Tales"])

    def test_deleting_takes_the_name_out_of_every_rule(self):
        groups.make(self.saved, "Mine")
        self.saved.update({"a": {"own_groups": ["Mine"]}, "b": {"own_groups": ["Mine"], "name": "B"},
                           "extra_games": [{"id": "x", "groups": ["Mine"]}]})
        groups.delete(self.saved, "Mine")
        self.assertNotIn("a", self.saved)
        self.assertEqual(self.saved["b"], {"name": "B"})
        self.assertEqual(self.names(), groups.NAMES)
        self.refused(groups.delete, "Mine")

    def test_a_mood_is_hidden_and_never_deleted(self):
        self.refused(groups.delete, "Story")
        groups.hide(self.saved, "Story", True)
        self.assertTrue(groups.settle(self.saved["groups"])[0]["hidden"])
        groups.hide(self.saved, "Story", False)
        self.assertFalse(groups.settle(self.saved["groups"])[0]["hidden"])

    def test_the_order_and_a_group_it_does_not_mention(self):
        groups.make(self.saved, "Mine")
        groups.order(self.saved, ["Mine", "Survival", "Nope"])
        self.assertEqual(self.names()[:3], ["Mine", "Survival", "Story"])
        self.assertEqual(len(self.names()), 10)
        self.refused(groups.order, "Mine")

    def test_a_colour_belongs_to_its_group(self):
        for name in ("A", "B", "C"):
            groups.make(self.saved, name)
        groups.delete(self.saved, "A")
        groups.order(self.saved, ["C", "B"])
        groups.rename(self.saved, "B", "Bee")
        groups.make(self.saved, "D")
        colours = {g["name"]: g["colour"] for g in groups.settle(self.saved["groups"]) if not g["mood"]}
        self.assertEqual(colours, {"C": 2, "Bee": 1, "D": 0})

    def test_an_own_group_leaves_the_moods_automatic(self):
        groups.make(self.saved, "Mine")
        listed = groups.settle(self.saved["groups"])
        rule = {}
        groups.change(rule, ["Story"], listed, add=["Mine"])
        self.assertEqual(rule, {"own_groups": ["Mine"]})
        self.assertEqual(groups.resolve(rule, ["Survival"], listed), ["Survival", "Mine"])

    def test_ticking_a_mood_twice_is_no_choice(self):
        listed = groups.settle(None)
        rule = {}
        groups.change(rule, ["Story"], listed, add=["Survival"])
        self.assertEqual(rule["groups"], ["Story", "Survival"])
        groups.change(rule, ["Story"], listed, remove=["Survival"])
        self.assertNotIn("groups", rule)


class FillingTest(SavedCase):
    """Groups that fill themselves: the rules, and what was added or taken out by hand."""

    def rules(self, name):
        return next(g["rules"] for g in groups.settle(self.saved.get("groups")) if g["name"] == name)

    def test_rules_are_kept_in_one_order(self):
        groups.make(self.saved, "Quick", {"size": "under5", "hours": "under2",
                                          "groups": ["Survival", "Story", "Survival"]})
        self.assertEqual(json.dumps(self.rules("Quick")), json.dumps(
            {"groups": ["Survival", "Story"], "hours": "under2", "size": "under5"}))
        groups.set_rules(self.saved, "Quick", {})
        self.assertEqual(self.rules("Quick"), {})   # still a group that fills itself
        self.assertIsNone(self.rules("Story"))

    def test_rules_that_do_not_exist(self):
        groups.make(self.saved, "Quick", {"hours": "none"})
        for bad in (None, [], "x", {"hours": "bored"}, {"hours": ["none"]}, {"hours": None},
                    {"store": "steam"}, {"groups": "Story"}, {"groups": ["Nope"]}, {"groups": [1]},
                    {"groups": ["Quick"]}):
            self.refused(groups.set_rules, "Quick", bad)
        self.refused(groups.set_rules, "Story", {"hours": "none"})
        self.refused(groups.set_rules, "Nope", {})
        self.refused(groups.make, "Other", {"hours": "bored"})

    def test_a_group_never_depends_on_itself(self):
        groups.make(self.saved, "A")
        groups.make(self.saved, "B", {"groups": ["A"]})
        groups.make(self.saved, "C", {"groups": ["B", "Story"]})
        self.refused(groups.set_rules, "A", {"groups": ["C"]})
        self.refused(groups.set_rules, "A", {"groups": ["Story", "B"]})
        groups.set_rules(self.saved, "A", {"groups": ["Story"]})

    def test_a_circle_made_by_hand_is_opened(self):
        listed = groups.settle([{"name": "A", "colour": 0, "rules": {"groups": ["B"]}},
                                {"name": "B", "colour": 1, "rules": {"groups": ["C", "Story"]}},
                                {"name": "C", "colour": 2, "rules": {"groups": ["A", "C"]}}])
        by_name = {g["name"]: g for g in listed}
        for name in "ABC":
            for source in by_name[name]["rules"]["groups"]:
                self.assertFalse(groups._leads_to(by_name, source, name), (name, source))
        self.assertIn("Story", by_name["B"]["rules"]["groups"])

    def test_mistakes_by_hand_never_make_a_group_take_more(self):
        for bad in ("Story", None, 5, ["Nope"], ["Story", 3]):
            listed = groups.settle([{"name": "A", "colour": 0,
                                     "rules": {"groups": bad, "size": "over50", "x": 1}}])
            self.assertEqual(listed[0]["rules"], {"groups": [], "size": "over50"}, bad)
        self.assertEqual(groups.settle([{"name": "Story", "rules": {"size": "over50"}}])[0]["rules"], None)
        self.assertEqual(groups.settle([{"name": "A", "rules": "x"}])[0]["rules"], None)

    def test_renaming_and_deleting_a_source(self):
        groups.make(self.saved, "Mine")
        groups.make(self.saved, "Both", {"groups": ["Mine", "Story"], "size": "over50"})
        groups.rename(self.saved, "Story", "Tales")
        groups.rename(self.saved, "Mine", "Ours")
        self.assertEqual(self.rules("Both")["groups"], ["Ours", "Tales"])
        groups.set_rules(self.saved, "Both", {"groups": ["Ours"], "size": "over50"})
        groups.delete(self.saved, "Ours")
        self.assertEqual(self.rules("Both"), {"groups": [], "size": "over50"})   # and not every large game
        groups.make(self.saved, "Ours")   # another group that happens to have the name
        self.assertEqual(self.rules("Both")["groups"], [])

    def change(self, game_id, **how):
        rule = self.saved.setdefault(game_id, {})
        groups.change(rule, ["Story"], groups.settle(self.saved.get("groups")), **how)
        groups.tidy(self.saved, game_id)

    def test_by_hand_is_remembered_both_ways(self):
        groups.make(self.saved, "Quick", {"hours": "none"})
        self.change("a", add=["Quick"])
        self.assertEqual(self.saved["a"], {"own_groups": ["Quick"]})
        self.change("a", remove=["Quick"])
        self.assertEqual(self.saved["a"], {"left_out": ["Quick"]})
        self.change("b", remove=["Quick"])   # it fits, so it was never added
        self.assertEqual(self.saved["b"], {"left_out": ["Quick"]})
        groups.rename(self.saved, "Quick", "Fast")
        self.assertEqual(self.saved["b"], {"left_out": ["Fast"]})
        self.change("b", add=["Fast"])
        self.assertEqual(self.saved["b"], {"own_groups": ["Fast"]})
        groups.forget(self.saved, "Fast")
        self.assertEqual(set(self.saved), {"groups"})
        self.change("a", remove=["Fast"])
        groups.delete(self.saved, "Fast")
        self.assertEqual(set(self.saved), {"groups"})

    def test_nothing_is_left_out_of_an_ordinary_group(self):
        groups.make(self.saved, "Mine")
        self.change("a", remove=["Mine", "Story"])
        self.assertEqual(self.saved["a"], {"groups": []})
        self.refused(groups.forget, "Mine")   # it would lose all its games
        self.refused(groups.stop, "Mine", ["a"])
        self.refused(groups.forget, "Story")

    def test_stopping_keeps_what_is_in_it(self):
        groups.make(self.saved, "Quick", {"hours": "none"})
        self.change("a", add=["Quick"])
        self.change("b", remove=["Quick"])
        groups.stop(self.saved, "Quick", ["a", "c"])
        self.assertIsNone(self.rules("Quick"))
        self.assertEqual({k: v for k, v in self.saved.items() if k != "groups"},
                         {"a": {"own_groups": ["Quick"]}, "c": {"own_groups": ["Quick"]}})


class ServerCase(DriveCase):
    """The real routes, on a data folder of its own."""

    def setUp(self):
        super().setUp()
        for name in ("OVERRIDES_JSON", "LIBRARY_JSON", "PLAYTIME_JSON"):
            self.patch(config, name, os.path.join(self.tmp, name.lower()))
        self.patch(config, "load", lambda: {})
        self.patch(pictures, "state", lambda game, cfg: None)
        self.patch(scan, "collect", lambda cfg, v: folders.scan({"scan_roots": ["T:\\Games"]}))
        self.patch(server.steamhours, "read", lambda cfg: {})
        self.patch(server.art, "version", lambda game, cfg: "0-")
        self.patch(groups, "for_tags", lambda tags: ["Story"])
        for name in ("Alpha", "Beta", "Gamma"):
            self.touch(f"T:\\Games\\{name}\\{name}.exe")
        state = mock.patch.dict(server.STATE, {"tracker": None, "scanning": False})
        state.start()
        self.addCleanup(state.stop)
        server.load_library(True)

        httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.port = server.STATE["port"] = httpd.server_address[1]
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)

    def ask(self, route, body=None):
        link = http.client.HTTPConnection("127.0.0.1", self.port, timeout=20)
        try:
            if body is None:
                link.request("GET", route)
            else:
                link.request("POST", route, json.dumps(body), {"Content-Type": "application/json"})
            answer = link.getresponse()
            return answer.status, json.loads(answer.read())
        finally:
            link.close()

    def ok(self, route, body):
        status, answer = self.ask(route, body)
        self.assertEqual(status, 200, answer)
        return answer

    def id(self, name):
        return next(g["id"] for g in server.STATE["library"]["games"] if g["name"] == name)

    def shown(self):
        """{name: (groups, favourite)} and the names of the groups, as a page would see them."""
        _, answer = self.ask("/api/games")
        return ({g["name"]: (g["groups"], g["favourite"]) for g in answer["games"]},
                [g["name"] for g in answer["group_details"] if not g["hidden"]])

    def saved(self):
        return config.read_json(config.OVERRIDES_JSON, {})


class RoutesTest(ServerCase):
    def test_without_choices_the_answer_is_what_it_always_was(self):
        games, listed = self.shown()
        self.assertEqual(listed, groups.NAMES)
        self.assertEqual(set(map(str, games.values())), {"(['Story'], False)"})
        self.assertFalse(os.path.exists(config.OVERRIDES_JSON))

    def test_many_games_in_one_call_and_everything_survives_a_scan_and_a_restart(self):
        self.ok("/api/groups", {"change": "make", "name": "Mine"})
        ids = [self.id("Alpha"), self.id("Beta")]
        self.ok("/api/games", {"ids": ids, "favourite": True, "add": ["Mine", "Survival"]})
        self.ok("/api/groups", {"change": "rename", "name": "Story", "to": "Tales"})
        self.ok("/api/groups", {"change": "rename", "name": "Mine", "to": "Ours"})
        self.ok("/api/groups", {"change": "hide", "name": "Multiplayer", "hidden": True})
        self.ok("/api/groups", {"change": "order", "names": ["Ours", "Survival", "Tales"]})
        chosen = (["Tales", "Survival", "Ours"], True)
        want = ({"Alpha": chosen, "Beta": chosen, "Gamma": (["Tales"], False)},
                ["Ours", "Survival", "Tales"] + [n for n in groups.NAMES if n not in (
                    "Story", "Survival", "Multiplayer")])
        self.assertEqual(self.shown(), want)
        server.load_library(True)
        self.assertEqual(self.shown(), want)
        server.STATE.update(library={"games": []}, groups=[])
        server.load_library()   # from the saved library, as after a restart
        self.assertEqual(self.shown(), want)

        self.ok("/api/games", {"ids": ids, "favourite": False, "remove": ["Ours", "Survival"]})
        self.ok("/api/groups", {"change": "delete", "name": "Ours"})
        self.assertEqual(list(self.saved()), ["groups"])   # no empty rules are left behind

    def statuses(self):
        _, answer = self.ask("/api/games")
        return {g["name"]: g["status"] for g in answer["games"]}

    def test_a_play_status_is_kept_until_it_is_cleared(self):
        alpha, beta = self.id("Alpha"), self.id("Beta")
        self.ok("/api/games", {"ids": [alpha], "status": "finished"})
        self.ok("/api/games", {"ids": [alpha, beta], "status": "playing"})
        self.ok("/api/games", {"ids": [alpha], "favourite": True})   # says nothing of the status
        want = {"Alpha": "playing", "Beta": "playing", "Gamma": None}
        self.assertEqual(self.statuses(), want)
        self.ok("/api/override", {"id": alpha, "hidden": True})
        self.ok("/api/override", {"id": alpha, "hidden": None})
        self.assertEqual(self.statuses(), want)
        server.load_library(True)
        self.assertEqual(self.statuses(), want)
        server.STATE.update(library={"games": []}, groups=[])
        server.load_library()   # from the saved library, as after a restart
        self.assertEqual(self.statuses(), want)

        self.ok("/api/games", {"ids": [alpha, beta], "status": "", "favourite": False})
        self.assertEqual(set(self.statuses().values()), {None})
        self.assertEqual(self.saved(), {})

    def test_a_hand_written_status_that_does_not_exist_is_no_status(self):
        config.write_json(config.OVERRIDES_JSON, {self.id("Alpha"): {"status": "bored"},
                                                  self.id("Beta"): {"status": ["playing"]}})
        server.load_library(True)
        self.assertEqual(set(self.statuses().values()), {None})

    def test_the_automatic_program_comes_back_without_a_scan(self):
        self.touch("T:\\Games\\Alpha\\Other.exe")
        alpha = self.id("Alpha")
        program = ("launch", "exe_path", "exe_name")
        before = {k: server.find_game(alpha)[k] for k in program}
        for exe in ("Other.exe", "T:\\Games\\Alpha\\Alpha.exe", "Other.exe"):
            self.ok("/api/override", {"id": alpha, "exe": exe})
        self.assertEqual(server.find_game(alpha)["launch"]["value"], "T:\\Games\\Alpha\\Other.exe")
        server.load_library(True)
        self.ok("/api/override", {"id": alpha, "exe": None})
        self.assertEqual({k: server.find_game(alpha)[k] for k in program}, before)
        self.assertNotIn("found_program", server.find_game(alpha))

    def test_what_a_request_may_not_change(self):
        self.ok("/api/games", {"ids": [self.id("Alpha")], "favourite": True})
        before = self.saved()
        good = [self.id("Beta")]
        for route, body in [
            ("/api/games", {"ids": good + ["extra_games"], "favourite": True}),
            ("/api/games", {"ids": ["groups"], "favourite": True}),
            ("/api/games", {"ids": []}), ("/api/games", {"ids": "x"}), ("/api/games", {}),
            ("/api/games", {"ids": good, "favourite": "yes"}),
            ("/api/games", {"ids": good, "status": "bored"}),
            ("/api/games", {"ids": good, "status": ["want"]}),
            ("/api/games", {"ids": good, "status": False}),
            ("/api/games", {"ids": good, "add": ["Nope"]}),
            ("/api/games", {"ids": good, "add": "Story"}),
            ("/api/groups", {}), ("/api/groups", {"change": "make"}),
            ("/api/groups", {"change": "make", "name": "Story"}),
            ("/api/groups", {"change": "delete", "name": "Story"}),
            ("/api/groups", {"change": "order", "names": [1]}),
            ("/api/override", {"id": "groups", "name": "x"}),
            ("/api/override", {"id": good[0], "groups": ["Survival"]}),
        ]:
            status, answer = self.ask(route, body)
            self.assertIn(status, (400, 404), body)
            self.assertTrue(answer["error"])
        self.assertEqual(self.saved(), before)

    def test_going_back_to_the_automatic_groups_keeps_own_ones(self):
        self.ok("/api/groups", {"change": "make", "name": "Mine"})
        alpha = self.id("Alpha")
        self.ok("/api/games", {"ids": [alpha], "add": ["Mine", "Survival"], "favourite": True})
        self.assertEqual(self.shown()[0]["Alpha"], (["Story", "Survival", "Mine"], True))
        self.ok("/api/override", {"id": alpha, "groups": None})
        self.assertEqual(self.shown()[0]["Alpha"], (["Story", "Mine"], True))
        self.assertEqual(self.saved()[alpha], {"own_groups": ["Mine"], "favourite": True})

    def test_changes_at_the_same_moment_are_all_kept(self):
        ids = [self.id(n) for n in ("Alpha", "Beta", "Gamma")]
        jobs = [("/api/games", {"ids": [i], "favourite": True}) for i in ids]
        jobs += [("/api/groups", {"change": "make", "name": f"Group {n}"}) for n in range(8)]
        jobs += [("/api/games", {"ids": [i], "add": ["Survival"], "remove": ["Story"]}) for i in ids]
        threads = [threading.Thread(target=self.ask, args=job) for job in jobs]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        games, listed = self.shown()
        self.assertEqual(games, {n: (["Survival"], True) for n in ("Alpha", "Beta", "Gamma")})
        self.assertEqual(sorted(listed[9:]), [f"Group {n}" for n in range(8)])

    def test_a_change_while_a_scan_runs_is_kept(self):
        real = scan.enrich
        alpha = self.id("Alpha")

        def slow(games, overrides):   # the scan has read the rules by now
            with contextlib.redirect_stdout(io.StringIO()):
                self.ok("/api/games", {"ids": [alpha], "favourite": True, "add": ["Survival"]})
            return real(games, overrides)
        self.patch(scan, "enrich", slow)
        server.load_library(True)
        self.assertEqual(self.shown()[0]["Alpha"], (["Story", "Survival"], True))

    def test_a_moved_game_takes_its_choices_along(self):
        self.ok("/api/groups", {"change": "make", "name": "Mine"})
        self.ok("/api/games", {"ids": [self.id("Alpha")], "favourite": True,
                               "status": "dropped", "add": ["Mine", "Survival"]})
        old = os.path.join(self.tmp, "Games", "Alpha")
        os.makedirs(os.path.join(self.tmp, "Elsewhere"))
        os.rename(old, os.path.join(self.tmp, "Elsewhere", "Alpha"))
        self.patch(scan, "collect", lambda cfg, v: folders.scan(
            {"scan_roots": ["T:\\Games", "T:\\Elsewhere"]}))
        before = self.id("Alpha")
        server.load_library(True)
        self.assertNotEqual(self.id("Alpha"), before)
        self.assertEqual(self.shown()[0]["Alpha"], (["Story", "Survival", "Mine"], True))
        self.assertEqual(self.statuses()["Alpha"], "dropped")

    def test_a_group_that_fills_itself_survives_a_scan_and_a_move(self):
        rules = {"groups": ["Story"], "hours": "none"}
        self.ok("/api/groups", {"change": "make", "name": "Quick", "rules": rules})
        self.ok("/api/games", {"ids": [self.id("Alpha")], "remove": ["Quick"]})
        self.ok("/api/games", {"ids": [self.id("Beta")], "add": ["Quick"]})

        def shown():
            _, answer = self.ask("/api/games")
            details = next(g for g in answer["group_details"] if g["name"] == "Quick")
            return details["rules"], {g["name"]: (g["groups"], g["left_out"]) for g in answer["games"]}
        want = (rules, {"Alpha": (["Story"], ["Quick"]), "Beta": (["Story", "Quick"], []),
                        "Gamma": (["Story"], [])})
        self.assertEqual(shown(), want)
        self.ok("/api/override", {"id": self.id("Alpha"), "hidden": True})
        self.ok("/api/override", {"id": self.id("Alpha"), "hidden": None})
        self.assertEqual(shown(), want)
        os.makedirs(os.path.join(self.tmp, "Elsewhere"))
        os.rename(os.path.join(self.tmp, "Games", "Alpha"), os.path.join(self.tmp, "Elsewhere", "Alpha"))
        self.patch(scan, "collect", lambda cfg, v: folders.scan(
            {"scan_roots": ["T:\\Games", "T:\\Elsewhere"]}))
        server.load_library(True)
        self.assertEqual(shown(), want)

        self.ok("/api/groups", {"change": "forget", "name": "Quick"})
        self.assertEqual({out for _, (_, left) in shown()[1].items() for out in left}, set())
        self.ok("/api/groups", {"change": "stop", "name": "Quick", "keep": [self.id("Gamma")]})
        self.assertEqual(shown(), (None, {"Alpha": (["Story"], []), "Beta": (["Story"], []),
                                          "Gamma": (["Story", "Quick"], [])}))

    def test_rules_a_request_may_not_set(self):
        self.ok("/api/groups", {"change": "make", "name": "Quick", "rules": {}})
        before = self.saved()
        for more in ({"change": "rules"}, {"change": "rules", "rules": {"hours": "bored"}},
                     {"change": "rules", "rules": {"groups": ["Quick"]}}, {"change": "stop"},
                     {"change": "stop", "keep": ["extra_games"]}, {"change": "stop", "keep": ["groups"]},
                     {"change": "stop", "keep": "x"}, {"change": "stop", "keep": [1]},
                     {"change": "make", "rules": {}}, {"change": "forget", "name": "Story"}):
            status, answer = self.ask("/api/groups", {"name": "Quick", **more})
            self.assertEqual(status, 400, more)
            self.assertTrue(answer["error"])
        self.assertEqual(self.saved(), before)

    def test_nothing_is_saved_over_a_file_with_a_mistake_in_it(self):
        alpha = self.id("Alpha")
        for broken in ('{"half": ', "[1]"):
            with open(config.OVERRIDES_JSON, "w", encoding="utf-8") as fh:
                fh.write(broken)
            for route, body in [("/api/games", {"ids": [alpha], "favourite": True}),
                                ("/api/groups", {"change": "make", "name": "Mine"}),
                                ("/api/override", {"id": alpha, "hidden": True})]:
                status, answer = self.ask(route, body)
                self.assertEqual(status, 400)
                self.assertIn("by hand", answer["error"])
            with open(config.OVERRIDES_JSON, encoding="utf-8") as fh:
                self.assertEqual(fh.read(), broken)


class CheckedTest(ServerCase):
    """"Leave it" in Check the library."""

    ID = "folder:T--Games--Alpha"

    def test_it_survives_a_scan_and_can_be_taken_back(self):
        status, _ = self.ask("/api/override", {"id": self.ID, "checked": ["cover", "group"]})
        self.assertEqual((status, server.find_game(self.ID)["checked"]), (200, ["cover", "group"]))
        server.load_library(True)
        self.assertEqual(server.find_game(self.ID)["checked"], ["cover", "group"])
        self.ask("/api/override", {"id": self.ID, "checked": []})
        self.assertNotIn("checked", server.find_game(self.ID))
        self.assertNotIn(self.ID, config.read_json(config.OVERRIDES_JSON, {}))

    def test_anything_else_is_refused(self):
        for bad in ("cover", ["match"], [1], [["cover"]], {"cover": True}):
            status, _ = self.ask("/api/override", {"id": self.ID, "checked": bad})
            self.assertEqual(status, 400, bad)

    def test_a_moved_folder_takes_it_along(self):
        old = "folder:Q--Games--Alpha"
        rules = {old: {"checked": ["group"]}}
        games = folders.scan({"scan_roots": ["T:\\Games"]})
        scan.carry_moved(games, rules, {})
        self.assertEqual(rules[self.ID]["checked"], ["group"])

    def test_a_mistake_by_hand_does_no_harm(self):
        for by_hand in ("cover", ["cover", 5, None]):
            rules = {self.ID: {"checked": by_hand}}
            game = next(g for g in scan.apply_overrides(folders.scan({"scan_roots": ["T:\\Games"]}), rules)
                        if g["id"] == self.ID)
            self.assertIn(game.get("checked"), (None, ["cover"]))



if __name__ == "__main__":
    unittest.main()
