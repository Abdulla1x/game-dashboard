"""Names, covers, types and groups: everything the scan adds to a game it has found.

Steam is replaced by a small fake that answers the same requests from a table, so the
matching runs for real without a network.
"""

import contextlib
import io
import json
import os
import shutil
import sys
import tempfile
import unittest
import urllib.parse
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import art  # noqa: E402
import config  # noqa: E402
import groups  # noqa: E402
import scan  # noqa: E402
import server  # noqa: E402
import storeinfo  # noqa: E402
import titles  # noqa: E402
from scanners import epic, owned_epic  # noqa: E402

TAGS = ["Story Rich", "Survival", "Competitive", "Co-op", "Open World", "Souls-like",
        "Building", "Horror"]


class FakeSteam:
    """{appid: (title, type, tag names)}, searched by shared words like the real one."""

    def __init__(self, apps):
        self.apps = apps
        self.down = False
        self.calls = []

    def __call__(self, url, timeout=0):
        self.calls.append(url)
        if self.down:
            return None
        if "GetTagList" in url:
            return {"response": {"tags": [{"tagid": i, "name": t}
                                          for i, t in enumerate(TAGS, 1)]}}
        if "GetItems" in url:
            query = json.loads(urllib.parse.unquote(url.split("input_json=")[1]))
            return {"response": {"store_items": [
                self.item(i["appid"]) for i in query["ids"] if i["appid"] in self.apps]}}
        if "storesearch" in url:
            return {"items": []}
        words = urllib.parse.unquote(url.rsplit("/", 1)[1]).lower().split()
        return [{"appid": str(a), "name": app[0]} for a, app in self.apps.items()
                if all(w in app[0].lower() for w in words)]

    def item(self, appid):
        title, kind, tags = self.apps[appid]
        return {"appid": appid, "name": title, "type": kind,
                "tagids": [TAGS.index(t) + 1 for t in tags],
                "assets": {"asset_url_format": f"steam/apps/{appid}/${{FILENAME}}?t=1",
                           "library_capsule": "abc/library_capsule.jpg",
                           "library_capsule_2x": "abc/library_capsule_2x.jpg",
                           "library_hero": "abc/library_hero.jpg",
                           "library_hero_2x": "abc/library_hero_2x.jpg"}}


class DetailsCase(unittest.TestCase):
    APPS = {
        10: ("Deep Sea 2", 0, ["Survival"]),
        11: ("Deep Sea", 0, ["Survival", "Horror", "Story Rich"]),
        12: ("Deep Sea: Colder", 0, []),
        20: ("Tumble Folk", 0, ["Co-op", "Competitive"]),
        30: ("The Hunter 3: Long Night\u2122", 0, ["Story Rich"]),
        31: ("The Hunter 3 - Hat Pack", 4, []),
        40: ("ASH RING", 0, ["Souls-like", "Open World", "Story Rich"]),
    }

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.steam = FakeSteam(dict(self.APPS))
        self.patch(storeinfo, "fetch_json", self.steam)
        self.patch(storeinfo, "_tag_names", {})
        self.patch(storeinfo, "MATCHES_JSON", self.path("matches.json"))
        self.patch(storeinfo, "ITEMS_JSON", self.path("items.json"))
        quiet = contextlib.redirect_stdout(io.StringIO())
        quiet.__enter__()
        self.addCleanup(quiet.__exit__, None, None, None)

    def patch(self, target, name, value):
        patcher = mock.patch.object(target, name, value)
        patcher.start()
        self.addCleanup(patcher.stop)

    def path(self, name):
        return os.path.join(self.tmp, name)

    def game(self, name, source="folder", **more):
        return dict({"id": f"{source}:{name}", "name": name, "source": source,
                     "installed": True, "steam_appid": None, "exe_name": None,
                     "launch": {"kind": "none", "value": None}}, **more)

    def enrich(self, *games, **overrides):
        rules = overrides.get("rules") or {}
        return scan.enrich(scan.apply_overrides(list(games), rules), rules)


class TitleTest(unittest.TestCase):
    def check(self, expected, pairs):
        for ours, theirs in pairs:
            with self.subTest(ours=ours, theirs=theirs):
                self.assertEqual(titles.compare(ours, theirs), expected)

    def test_a_different_game_is_refused_however_similar_the_name(self):
        self.check(None, [
            ("Subnautica", "Subnautica 2"),
            ("Subnautica", "Subnautica: Below Zero"),
            ("OSU", "McOsu"),
            ("Need for Speed SHIFT", "Need for Speed\u2122"),
            ("God of War", "God of War Ragnar\u00f6k"),
            ("Portal 2", "Portal"),
            ("FarmingSim2022", "Farming Simulator 2019"),
            ("GTA The Trilogy Definitive Edition",
             "Grand Theft Auto III \u2013 The Definitive Edition"),
        ])

    def test_spelling_short_forms_and_editions_do_not_matter(self):
        self.check(titles.EXACT, [
            ("FallGuys", "Fall Guys"),
            ("FarmingSim2022", "Farming Simulator 2022"),
            ("Need for Speed SHIFT", "Need for Speed: Shift"),
            ("Ghost of Tsushima DC", "Ghost of Tsushima DIRECTOR'S CUT"),
            ("Sekiro Shadows Die Twice", "Sekiro\u2122: Shadows Die Twice - GOTY Edition"),
            ("Spider-man Remastered", "Marvel\u2019s Spider-Man Remastered"),
            ("GTA IV", "Grand Theft Auto 4: The Complete Edition"),
        ])

    def test_a_typo_or_a_dropped_subtitle_is_only_likely(self):
        self.check(titles.LIKELY, [
            ("Slime Ranchr", "Slime Rancher"),
            ("The Witcher 3 - Remastered", "The Witcher 3: Wild Hunt \u2014 Remastered"),
        ])

    def test_an_edition_word_can_be_the_whole_name(self):
        self.assertEqual(titles.compare("Legacy", "Legacy"), titles.EXACT)
        self.assertIsNone(titles.compare("Legacy", "Anniversary"))

    def test_a_name_with_no_letters_we_know_matches_nothing(self):
        self.assertIsNone(titles.compare("", "Portal"))
        self.assertIsNone(titles.compare("!!!", "???"))

    def test_the_executable_names_a_folder_with_junk_on_the_end(self):
        self.assertEqual(titles.from_exe("StarMinersx9Kq", "StarMiners 0.1.7-Win64-dev.exe"),
                         "StarMiners")
        self.assertIsNone(titles.from_exe("Deep Sea Colder", "DeepSea.exe"))
        self.assertIsNone(titles.from_exe("Oddity", "Launcher.exe"))


class GroupTest(unittest.TestCase):
    def test_strongest_tags_first_and_two_at_most(self):
        self.assertEqual(groups.for_tags(["Souls-like", "Competitive", "Story Rich"]),
                         ["Souls games", "Competitive"])

    def test_a_weak_tag_says_nothing(self):
        self.assertEqual(groups.for_tags(["x"] * 8 + ["Co-op"]), [])

    def test_an_open_world_nothing_else_claims_is_a_story_game(self):
        self.assertEqual(groups.for_tags(["Open World", "Action"]), ["Story"])
        self.assertEqual(groups.for_tags(["Open World", "Survival"]), ["Survival"])

    def test_multiplayer_is_only_for_what_fits_nowhere_else(self):
        self.assertEqual(groups.for_tags(["Shooter", "Multiplayer"]), ["Multiplayer"])
        self.assertEqual(groups.for_tags(["Multiplayer", "Party Game"]), ["Friendslop"])
        self.assertIn("Multiplayer", groups.NAMES)


class EnrichTest(DetailsCase):
    def test_the_sequel_is_not_the_game(self):
        game, = self.enrich(self.game("Deep Sea"))
        self.assertEqual((game["steam_appid"], game["match"]), (11, "exact"))
        self.assertEqual(game["groups"], ["Survival", "Story"])

    def test_a_folder_name_becomes_the_real_title(self):
        game, = self.enrich(self.game("TumbleFolk"))
        self.assertEqual((game["name"], game["found_name"]), ("Tumble Folk", "TumbleFolk"))

    def test_a_likely_match_gives_a_cover_but_keeps_the_name(self):
        game, = self.enrich(self.game("The Hunter 3"))
        self.assertEqual((game["name"], game["steam_appid"], game["match"]),
                         ("The Hunter 3", 30, "likely"))
        self.assertTrue(game["covers"][0].endswith("30/abc/library_capsule_2x.jpg?t=1"))

    def test_an_add_on_is_never_the_match(self):
        del self.steam.apps[30]
        game, = self.enrich(self.game("The Hunter 3"))
        self.assertEqual((game["steam_appid"], game["match"]), (None, "none"))

    def test_a_title_in_capitals_is_not_an_improvement(self):
        self.assertEqual(self.enrich(self.game("Ash Ring"))[0]["name"], "Ash Ring")

    def test_only_folders_are_renamed_but_every_name_loses_its_trademark_sign(self):
        steam, epic_game = self.enrich(
            self.game("Deep Sea\u00ae", "steam", steam_appid=10),
            self.game("TumbleFolk", "epic"))
        self.assertEqual((steam["name"], epic_game["name"]), ("Deep Sea", "TumbleFolk"))

    def test_a_name_another_installed_game_holds_is_not_taken(self):
        folder, _ = self.enrich(self.game("Tumble Folk Edition"),
                                self.game("Tumble Folk", "steam", steam_appid=20))
        self.assertEqual(folder["name"], "Tumble Folk Edition")

    def test_a_missing_entry_does_not_hold_a_name(self):
        folder, _ = self.enrich(self.game("Tumble Folk Edition"),
                                self.game("Tumble Folk", "manual", missing=True))
        self.assertEqual(folder["name"], "Tumble Folk")

    def test_choices_made_by_hand_win(self):
        rules = {"folder:TumbleFolk": {"name": "Mine", "steam_appid": 11, "type": "game",
                                       "groups": ["Souls games"]}}
        game, = self.enrich(self.game("TumbleFolk"), rules=rules)
        self.assertEqual((game["name"], game["steam_appid"], game["match"], game["groups"]),
                         ("Mine", 11, "pinned", ["Souls games"]))

    def test_launchers_and_tools_are_kept_apart_and_never_looked_up(self):
        found = self.enrich(self.game("Battle.net", "shortcut"),
                            self.game("Content Manager"), self.game("Minecraft Launcher", "xbox"))
        self.assertEqual([g["type"] for g in found], ["launcher", "tool", "game"])
        self.assertFalse([u for u in self.steam.calls if "Battle" in u or "Content" in u])

    def test_restore_undoes_everything(self):
        before = self.game("TumbleFolk")
        game, = self.enrich(dict(before), rules={before["id"]: {"hidden": True, "art": "x"}})
        scan.restore(game)
        self.assertEqual({k: v for k, v in game.items() if not k.startswith("found_")}, before)

    def test_an_owned_copy_goes_once_the_installed_one_is_recognised(self):
        kept = scan.drop_owned_copies(self.enrich(
            self.game("TumbleFolk"),
            self.game("Tumble Folk", "epic", installed=False),
            self.game("Deep Sea 2", "steam", installed=False, steam_appid=10)))
        self.assertEqual([g["id"] for g in kept], ["folder:TumbleFolk", "steam:Deep Sea 2"])


class CacheTest(DetailsCase):
    def test_answers_are_kept(self):
        self.enrich(self.game("Deep Sea"), self.game("Nothing Like It"))
        self.steam.calls.clear()
        self.enrich(self.game("Deep Sea"), self.game("Nothing Like It"))
        self.assertEqual(self.steam.calls, [])

    def test_a_failure_is_not_mistaken_for_no_such_game(self):
        self.steam.down = True
        game, = self.enrich(self.game("Deep Sea"))
        self.assertNotIn("match", game)
        self.steam.down = False
        self.assertEqual(self.enrich(self.game("Deep Sea"))[0]["steam_appid"], 11)

    def test_an_answer_from_before_wide_art_was_kept_is_asked_for_again(self):
        storeinfo.items([11])
        old = config.read_json(storeinfo.ITEMS_JSON, {})
        del old["11"]["heroes"]
        config.write_json(storeinfo.ITEMS_JSON, old)
        heroes = storeinfo.items([11])[11]["heroes"]
        self.assertEqual([h.split("/")[-1] for h in heroes],
                         ["library_hero_2x.jpg?t=1", "library_hero.jpg?t=1"])

    def test_a_failed_refresh_keeps_what_was_known(self):
        storeinfo.items([11])
        old = config.read_json(storeinfo.ITEMS_JSON, {})
        old["11"]["t"] = 1
        config.write_json(storeinfo.ITEMS_JSON, old)
        self.steam.down = True
        self.assertEqual(storeinfo.items([11])[11]["title"], "Deep Sea")


class ArtTest(DetailsCase):
    def setUp(self):
        super().setUp()
        self.patch(config, "ART_DIR", self.path("art"))
        self.patch(config, "DATA_DIR", self.tmp)
        self.patch(config, "APPLIST_JSON", self.path("applist.json"))
        self.patch(art, "_SOURCES_JSON", self.path("sources.json"))
        self.patch(art, "_sources_cache", None)
        self.patch(art, "_local_steam_cover", lambda cfg, appid: None)
        self.patch(art, "_local_steam_wide", lambda cfg, appid: None)
        self.served = {}
        self.asked = []
        self.patch(art, "_download", self.download)
        os.makedirs(config.ART_DIR)
        self.cfg = {"steam_root": self.tmp}

    def download(self, url, dest):
        self.asked.append(url)
        if url not in self.served:
            return False
        with open(dest, "w", encoding="utf-8") as fh:
            fh.write(self.served[url])
        return True

    def save(self, game, ext, text="old"):
        path = os.path.join(config.ART_DIR, game["id"].replace(":", "_") + ext)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)
        return path

    def test_a_cover_from_the_wrong_game_is_replaced(self):
        config.write_json(config.APPLIST_JSON, {"deepsea": 10})
        game = self.game("deepsea", steam_appid=11, match="exact", covers=["new"])
        path = self.save(game, ".jpg")
        self.served["new"] = "right"
        self.assertEqual(art.resolve(game, self.cfg), (path, "cover"))
        with open(path, encoding="utf-8") as fh:
            self.assertEqual(fh.read(), "right")

    def test_a_cover_whose_match_was_withdrawn_is_dropped(self):
        config.write_json(config.APPLIST_JSON, {"osu": 607260})
        game = self.game("osu", match="none")
        self.save(game, ".jpg")
        self.assertEqual(art.resolve(game, self.cfg)[1], "placeholder")

    def test_a_cover_is_kept_when_the_match_agrees_or_steam_was_unreachable(self):
        config.write_json(config.APPLIST_JSON, {"deepsea": 11})
        for more in ({"steam_appid": 11, "match": "exact"}, {}):
            game = self.game("deepsea", **more)
            path = self.save(game, ".jpg")
            self.assertEqual(art.resolve(game, self.cfg), (path, "cover"))
        self.assertEqual(self.asked, [])

    def test_a_card_gives_way_once_there_is_something_new_to_try(self):
        game = self.game("deepsea")
        card = self.save(game, ".card.svg")
        self.assertEqual(art.resolve(game, self.cfg), (card, "card"))
        game["art_url"] = self.served["shop"] = "shop"
        self.assertEqual(art.resolve(game, self.cfg)[1], "cover")

    def test_saving_a_key_retries_a_card_and_asks_the_host_that_exists(self):
        game = self.game("Deep Sea")
        self.save(game, ".card.svg")
        art.resolve(game, self.cfg)
        urls = []

        def answer(url, key):
            urls.append(url)
            return ([{"id": 5, "name": "Deep Sea 2"}, {"id": 6, "name": "Deep Sea"}]
                    if "search" in url else [{"url": "grid"}])
        self.patch(art, "_sgdb_get", answer)
        self.served["grid"] = "cover"
        self.assertEqual(art.resolve(game, dict(self.cfg, steamgriddb_key="k"))[1], "cover")
        self.assertTrue(all(u.startswith("https://www.steamgriddb.com/") for u in urls))
        self.assertIn("/game/6", urls[-1])

    def test_failed_sources_are_not_asked_again_on_every_load(self):
        game = self.game("deepsea", steam_appid=11, covers=["gone"])
        self.save(game, ".card.svg")
        art.resolve(game, self.cfg)
        self.asked.clear()
        art.resolve(game, self.cfg)
        self.assertEqual(self.asked, [])

    def test_the_address_changes_with_the_match_and_marks_unsaved_art(self):
        game = self.game("deepsea")
        kind, before = art.cache_state(game, self.cfg)
        self.assertTrue(before.startswith("0-"))
        self.assertIsNone(kind)
        self.assertNotEqual(before, art.cache_state(dict(game, steam_appid=11), self.cfg)[1])
        self.save(game, ".jpg")
        self.assertFalse(art.cache_state(game, self.cfg)[1].startswith("0-"))


class EpicArtTest(DetailsCase):
    def test_an_installed_game_gets_epics_own_cover(self):
        config.write_json(self.path("catalog.json"), {"cat1": {"keyImages": [
            {"type": "DieselGameBoxTall", "url": "https://example.test/tall"}]}})
        self.patch(owned_epic, "CATALOG_JSON", self.path("catalog.json"))
        os.makedirs(self.path("manifests"))
        for n, item in (("a", "cat1"), ("b", "unknown")):
            config.write_json(self.path(f"manifests/{n}.item"), {
                "AppName": n, "InstallLocation": "T:\\X", "DisplayName": n,
                "CatalogItemId": item})
        found = epic.scan({"epic_manifests": self.path("manifests")})
        self.assertEqual([g["art_url"] for g in found], ["https://example.test/tall", None])


class GroupValidatorTest(unittest.TestCase):
    def test_accepts_known_groups_and_none_at_all(self):
        self.assertEqual(server._v_groups(["Story", "Story"]), ["Story"])
        self.assertEqual(server._v_groups([]), [])

    def test_rejects_anything_else(self):
        for bad in ("Story", [1], ["Nope"], groups.NAMES[:3], {"Story": 1}):
            with self.assertRaises(server.Invalid, msg=repr(bad)):
                server._v_groups(bad)


if __name__ == "__main__":
    unittest.main()
