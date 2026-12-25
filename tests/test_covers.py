"""The cover picker: what the three places offer, what a request may choose, and what is kept.

Nothing here goes online. The three places are stand-ins that answer the way the real ones do.
"""

import contextlib
import http.client
import io
import json
import os
import sys
import unittest
import urllib.error
import urllib.parse
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import art  # noqa: E402
import config  # noqa: E402
import covers  # noqa: E402
import msstore  # noqa: E402
import pictures  # noqa: E402
import scan  # noqa: E402
import server  # noqa: E402
import storeinfo  # noqa: E402
from test_groups import ServerCase  # noqa: E402
from test_pictures import JPG, PNG, PicturesCase  # noqa: E402

GRID = "https://cdn2.steamgriddb.com/"
KEY = "secret-key-that-must-not-leak"


def steam(name):
    return storeinfo.ASSETS + f"steam/apps/{name}/library_600x900.jpg"


def shop(name):
    return f"https://store-images.s-microsoft.com/image/{name}?q=90"


class PlacesCase(unittest.TestCase):
    """Three places with an answer each."""

    def setUp(self):
        self.named = [(1, {"title": "Alpha", "game": True, "covers": [steam("1"), steam("1s")]}),
                      (2, {"title": "Alpha Two", "game": True, "covers": [steam("2")]}),
                      (3, {"title": "No picture", "game": True, "covers": []})]
        self.shop = [("Alpha", shop("a"), shop("a-small"))]
        self.grid = [("Alpha", "Ann", GRID + "grid/a.png", GRID + "thumb/a.jpg"),
                     ("Alpha", "", GRID + "grid/b.png", GRID + "thumb/b.jpg")]
        quiet = contextlib.redirect_stdout(io.StringIO())
        self.printed = quiet.__enter__()
        self.addCleanup(quiet.__exit__, None, None, None)
        for target, name, value in (
                (storeinfo, "items", lambda ids: {}),
                (storeinfo, "games_named", lambda name: self.give(self.named)),
                (msstore, "covers_named", lambda name: self.give(self.shop)),
                (art, "steamgriddb_offers", lambda name, appid, cfg: self.give(self.grid)),
                (covers, "_offers", {})):
            patcher = mock.patch.object(target, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    @staticmethod
    def give(what):
        if isinstance(what, Exception):
            raise what
        return what

    def look(self, cfg=None):
        return covers.look({"id": "x", "name": "Alpha", "steam_appid": 1}, cfg or {}, "Alpha")


class LookTest(PlacesCase):
    def test_every_place_is_in_the_list_and_no_address_is(self):
        said = self.look()
        self.assertEqual([(o["from"], o["title"], o["note"]) for o in said["offers"]], [
            ("steam", "Alpha", "Steam"), ("steam", "Alpha Two", "Steam"),
            ("store", "Alpha", "Microsoft Store"),
            ("steamgriddb", "Alpha", "By Ann"), ("steamgriddb", "Alpha", "SteamGridDB")])
        self.assertEqual(said["problems"], {})
        self.assertNotIn("http", json.dumps(said))

    def test_a_place_that_fails_costs_only_itself(self):
        self.named = storeinfo.Unreachable("no")
        self.shop = KeyError("not what it used to send")
        said = self.look()
        self.assertEqual({o["from"] for o in said["offers"]}, {"steamgriddb"})
        self.assertEqual(said["problems"], {"steam": "unreachable", "store": "unreachable"})

    def test_it_says_whether_the_key_is_missing_or_wrong(self):
        self.grid = art.KeyRefused("no")
        self.assertEqual(self.look()["problems"], {"steamgriddb": "key"})
        self.assertEqual(self.look({"steamgriddb_key": KEY})["problems"], {"steamgriddb": "refused"})
        self.assertNotIn(KEY, self.printed.getvalue())

    def test_a_picture_from_anywhere_else_is_left_out(self):
        self.shop = [("Bad", "https://example.com/a.jpg", shop("a")), ("Bad", shop("a"), "file:///c:/x")]
        self.assertNotIn("store", {o["from"] for o in self.look()["offers"]})

    def test_only_keys_that_were_handed_out_mean_anything(self):
        key = self.look()["offers"][0]["key"]
        self.assertEqual(covers.chosen(key), {"from": "steam", "url": steam("1")})
        for wrong in ("0" * 16, steam("1"), "", None, 5, [key]):
            self.assertIsNone(covers.chosen(wrong))
            self.assertIsNone(covers.small(wrong))

    def test_old_offers_are_forgotten_in_the_end(self):
        first = self.look()["offers"][0]["key"]
        with mock.patch.object(covers, "_MOST", 2):
            self.look()
        self.assertIsNone(covers.chosen(first))
        self.assertEqual(len(covers._offers), 2)


class TrustedTest(unittest.TestCase):
    def test_addresses(self):
        for good in (steam("1"), shop("a"), GRID + "grid/a.png"):
            self.assertTrue(art.trusted(good), good)
        for bad in ("http://cdn2.steamgriddb.com/a.png", "https://steamgriddb.com.example.com/a.png",
                    "https://evilsteamgriddb.com/a.png", "https://cdn2.steamgriddb.com:8080/a.png",
                    "https://cdn2.steamgriddb.com@example.com/a.png", "https://a@cdn2.steamgriddb.com/a.png",
                    "file:///c:/x.png", "https://[", "https://127.0.0.1/a.png", "", None, 7):
            self.assertFalse(art.trusted(bad), bad)


class SteamGridDBTest(unittest.TestCase):
    """What is asked for, with the answers as its API documents them."""

    def setUp(self):
        self.asked, self.answers = [], {}
        patcher = mock.patch.object(art.urllib.request, "urlopen", self.open)
        patcher.start()
        self.addCleanup(patcher.stop)

    def open(self, request, timeout):
        self.asked.append(request)
        path = urllib.parse.urlsplit(request.full_url).path.replace("/api/v2/", "")
        answer = self.answers.get(path, 404)
        if isinstance(answer, int):
            raise urllib.error.HTTPError(request.full_url, answer, "no", {}, None)
        reply = mock.MagicMock()
        reply.__enter__.return_value = io.BytesIO(json.dumps({"success": True, "data": answer}).encode())
        return reply

    def test_the_matched_game_first_then_three_by_name(self):
        self.answers = {
            "games/steam/9": {"id": 1, "name": "Alpha"},
            "search/autocomplete/Alpha%2FBeta": [{"id": i, "name": f"Game {i}"} for i in (1, 2, 3, 4)],
            "grids/game/1": [{"url": GRID + "1.png", "thumb": GRID + "1s.jpg", "author": {"name": "Ann"}},
                             {"url": "https://example.com/x.png", "thumb": GRID + "x.jpg"}, "nonsense"],
            "grids/game/2": [{"url": GRID + "2.png"}]}
        self.assertEqual(art.steamgriddb_offers("Alpha/Beta", 9, {"steamgriddb_key": KEY}), [
            ("Alpha", "Ann", GRID + "1.png", GRID + "1s.jpg"),
            ("Game 2", "", GRID + "2.png", GRID + "2.png")])
        self.assertEqual({r.get_header("Authorization") for r in self.asked}, {"Bearer " + KEY})
        self.assertEqual({r.host for r in self.asked}, {"www.steamgriddb.com"})

    def test_a_wrong_key_and_a_silent_server_are_told_apart(self):
        for status, problem in ((401, art.KeyRefused), (403, art.KeyRefused), (500, storeinfo.Unreachable)):
            self.answers = {"search/autocomplete/A": status}
            with self.assertRaises(problem) as raised:
                art.steamgriddb_offers("A", None, {"steamgriddb_key": KEY})
            self.assertNotIn(KEY, str(raised.exception))
        self.asked.clear()
        with self.assertRaises(art.KeyRefused):
            art.steamgriddb_offers("A", None, {})
        self.assertEqual(self.asked, [])   # nothing is asked for without a key


class MicrosoftStoreTest(PicturesCase):
    def test_covers_by_name(self):
        def product(title, kind="Game", purpose="Poster"):
            return {"ProductKind": kind, "LocalizedProperties": [{"ProductTitle": title, "Images": [
                {"ImagePurpose": purpose, "Uri": f"//store-images.s-microsoft.com/image/{len(title)}",
                 "Width": 1440, "Height": 2160}]}]}
        found = [{"ProductId": "9NBLGGH4R315"}, {"ProductId": "../../../x"}, {"ProductId": "9NBLGGH4R316"}]
        served = {"autosuggest": {"Results": [{"Products": found}]},
                  "bigIds=9NBLGGH4R315,9NBLGGH4R316&": {"Products": [
                      product("Alpha Two"), product("Alpha"), product("Coins", "Consumable"),
                      product("Icon only", purpose="Logo")]}}

        def download(url, timeout=25, least=1024):
            return json.dumps(next(a for part, a in served.items() if part in url)).encode()
        self.patch(storeinfo, "download", download)
        got = msstore.covers_named("Alpha")
        self.assertEqual([title for title, _, _ in got], ["Alpha", "Alpha Two"])
        self.assertIn("w=1440&h=2160", got[0][1])
        self.assertIn("w=300&h=450", got[0][2])
        served["autosuggest"] = {"Results": []}
        self.assertEqual(msstore.covers_named("Alpha"), [])


class ChosenPictureTest(PicturesCase):
    CHOSEN = {"url": GRID + "a.png", "key": "k"}

    def test_the_chosen_cover_is_what_the_picture_is_made_from(self):
        game = self.game(covers=[steam("7")], cover_chosen=self.CHOSEN)
        self.online = {GRID + "a.png": PNG, steam("7"): JPG}
        self.assertEqual(pictures.source(game, self.cfg, "cover")[:2], (PNG, "own"))
        # One that was taken off the site must not cost the game its cover.
        self.online = {steam("7"): JPG}
        self.assertEqual(pictures.source(game, self.cfg, "cover")[:2], (JPG, "steam"))
        self.down = True
        with self.assertRaises(storeinfo.Unreachable):
            pictures.source(game, self.cfg, "cover")

    def test_choosing_makes_a_cover_due_and_nobody_elses(self):
        """These stamps were worked out before the picker existed. If they change, every picture
        of every game is made again."""
        game = {"id": "steam:7", "name": "Seven", "steam_appid": 7, "covers": ["https://x/7.jpg"],
                "heroes": ["https://x/hero.jpg"]}
        cfg = {"steamgriddb_key": ""}
        self.assertEqual([pictures.stamp(game, cfg, kind) for kind in ("cover", "scene", "logo")],
                         BEFORE)
        chosen = dict(game, cover_chosen=self.CHOSEN)
        self.assertNotEqual(pictures.stamp(chosen, cfg, "cover"), BEFORE[0])
        self.assertEqual(pictures.stamp(chosen, cfg, "logo"), BEFORE[2])


BEFORE = ["80a6e2ee6d", "b7df4f2127", "0cf2be57ed"]


class SavingTest(ServerCase, PlacesCase):
    def setUp(self):
        ServerCase.setUp(self)
        PlacesCase.setUp(self)
        self.alpha = self.id("Alpha")

    def offers(self, name=""):
        status, said = self.ask(f"/api/covers?id={urllib.parse.quote(self.alpha)}&name={name}")
        self.assertEqual(status, 200, said)
        return said

    def game(self):
        _, answer = self.ask("/api/games")
        return next(g for g in answer["games"] if g["id"] == self.alpha)

    def test_choosing_survives_a_scan_and_can_be_taken_back(self):
        key = self.offers()["offers"][3]["key"]
        self.ok("/api/override", {"id": self.alpha, "cover": key})
        self.assertEqual(self.saved()[self.alpha],
                         {"cover": {"from": "steamgriddb", "url": GRID + "grid/a.png"}})
        self.assertEqual(self.game()["cover_chosen"]["key"], key)
        server.load_library(True)
        self.assertEqual(self.game()["cover_chosen"]["key"], key)
        self.ok("/api/override", {"id": self.alpha, "cover": None, "art": None})
        self.assertNotIn("cover_chosen", self.game())
        self.assertNotIn(self.alpha, self.saved())

    def test_an_own_file_and_a_chosen_cover_replace_each_other(self):
        own = os.path.join(self.tmp, "own.png")
        with open(own, "wb") as fh:
            fh.write(PNG)
        key = self.offers()["offers"][0]["key"]
        for change, kept in (({"art": own}, "art"), ({"cover": key}, "cover"), ({"art": own}, "art")):
            self.ok("/api/override", dict(change, id=self.alpha))
            self.assertEqual(list(self.saved()[self.alpha]), [kept])
            self.assertEqual("cover_chosen" in self.game(), kept == "cover")

    def test_what_a_request_cannot_choose(self):
        self.offers()
        for cover in ("0" * 16, steam("1"), {"from": "steam", "url": steam("1")}, [], 5, True):
            if not cover:
                continue
            status, said = self.ask("/api/override", {"id": self.alpha, "cover": cover})
            self.assertEqual(status, 400, cover)
            self.assertIn("Look again", said["error"])
        self.assertEqual(self.saved(), {})

    def test_a_hand_written_address_from_elsewhere_is_ignored(self):
        config.write_json(config.OVERRIDES_JSON, {self.alpha: {"cover": {"url": "https://example.com/a.png"}}})
        server.load_library(True)
        self.assertNotIn("cover_chosen", self.game())

    def test_looking(self):
        self.assertEqual(self.offers()["name"], "Alpha")
        self.assertEqual(self.offers("Other%20name")["name"], "Other name")
        self.assertEqual(self.ask("/api/covers?id=nope")[0], 404)
        self.assertEqual(self.ask(f"/api/covers?id={urllib.parse.quote(self.alpha)}&name={'x' * 500}")[0], 400)

    def test_small_pictures(self):
        def small(key):
            link = http.client.HTTPConnection("127.0.0.1", self.port, timeout=20)
            self.addCleanup(link.close)
            link.request("GET", "/api/covers/small?key=" + key)
            answer = link.getresponse()
            return answer.status, answer.read(), answer.getheader("Content-Type")
        key = self.offers()["offers"][0]["key"]
        asked, given = [], [JPG]

        def download(url):
            asked.append(url)
            return self.give(given[0])
        self.patch(storeinfo, "download", download)
        self.assertEqual(small(key), (200, JPG, "image/jpeg"))
        self.assertEqual(asked, [steam("1s")])   # the small one, not the original
        given[0] = b"<html>" + b"x" * 2000
        self.assertEqual(small(key)[0], 404)
        given[0] = storeinfo.Unreachable("no")
        self.assertEqual(small(key)[0], 503)
        asked.clear()
        self.assertEqual(small("0" * 16)[0], 404)
        self.assertEqual(asked, [])


class ScanTest(unittest.TestCase):
    def test_restore_undoes_it(self):
        game = {"id": "a", "name": "A"}
        scan.apply_overrides([game], {"a": {"cover": {"from": "store", "url": shop("a")}}})
        self.assertEqual(game["cover_chosen"]["url"], shop("a"))
        scan.restore(game)
        self.assertNotIn("cover_chosen", game)


if __name__ == "__main__":
    unittest.main()
