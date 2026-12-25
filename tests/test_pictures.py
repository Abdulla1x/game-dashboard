"""Which original each picture is made from, and what the server accepts back.

The upload route writes files, so most of this is about what it must refuse. It runs against
the real server, with a temporary data folder and no network.
"""

import base64
import contextlib
import http.client
import io
import json
import os
import shutil
import struct
import sys
import tempfile
import threading
import unittest
import urllib.parse
from http.server import ThreadingHTTPServer
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import art  # noqa: E402
import config  # noqa: E402
import msstore  # noqa: E402
import pictures  # noqa: E402
import scan  # noqa: E402
import server  # noqa: E402
import storeinfo  # noqa: E402

JPG = b"\xff\xd8\xff" + b"j" * 3000
PNG = b"\x89PNG\r\n\x1a\n" + b"p" * 3000
STEAM = storeinfo.ASSETS + "steam/apps/"


def webp(width, height, padding=64):
    """The structure of a lossless WebP file, with nothing worth looking at inside."""
    body = b"\x2f" + struct.pack("<I", (width - 1) | (height - 1) << 14) + b"\0" * padding
    body += b"\0" * (len(body) & 1)
    chunk = b"VP8L" + struct.pack("<I", len(body)) + body
    return b"RIFF" + struct.pack("<I", 4 + len(chunk)) + b"WEBP" + chunk


COVER_FACTS = {"red": 1, "green": 2, "blue": 3, "hue": 200, "strength": 0.05}
SCENE_FACTS = {"focus": 40, "tile": True, "dull": False}
LOGO_FACTS = {"spread": 0.9, "light": 12.5}


class PicturesCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.patch(pictures, "PICTURES_DIR", os.path.join(self.tmp, "pictures"))
        self.patch(pictures, "INDEX_JSON", os.path.join(self.tmp, "pictures.json"))
        self.patch(pictures, "_index", None)
        self.patch(msstore, "STORE_JSON", os.path.join(self.tmp, "store.json"))
        self.patch(config, "ART_DIR", os.path.join(self.tmp, "art"))
        self.patch(art, "_SOURCES_JSON", os.path.join(self.tmp, "sources.json"))
        self.patch(art, "_sources_cache", None)
        self.patch(art, "_download", lambda url, dest: False)
        self.patch(storeinfo, "download", self.download)
        self.cfg = {"steam_root": os.path.join(self.tmp, "steam"), "steamgriddb_key": ""}
        self.online = {}      # address -> bytes
        self.asked = []
        self.down = False
        quiet = contextlib.redirect_stdout(io.StringIO())
        quiet.__enter__()
        self.addCleanup(quiet.__exit__, None, None, None)

    def patch(self, target, name, value):
        patcher = mock.patch.object(target, name, value)
        patcher.start()
        self.addCleanup(patcher.stop)

    def download(self, url, timeout=0):
        self.asked.append(url)
        if self.down:
            raise storeinfo.Unreachable("no internet")
        return self.online.get(url)

    def game(self, game_id="steam:7", name="Alpha", **more):
        return dict({"id": game_id, "name": name, "source": "steam", "type": "game",
                     "installed": True, "steam_appid": 7}, **more)

    def on_disk(self, *parts, payload=PNG):
        path = os.path.join(self.tmp, "steam", "appcache", "librarycache", "7", *parts)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as fh:
            fh.write(payload)


class OriginalTest(PicturesCase):
    def setUp(self):
        super().setUp()
        # winpath joins with backslashes, which are not folders on Linux.
        self.patch(pictures.winpath, "join", lambda *parts: os.path.join(*parts))

    def test_the_double_size_wide_art_comes_first(self):
        self.online = {"x/library_hero_2x.jpg": JPG, "x/library_hero.jpg": PNG}
        self.on_disk("library_hero.jpg")
        game = self.game(heroes=["x/library_hero_2x.jpg", "x/library_hero.jpg"])
        self.assertEqual(pictures._wide(game, self.cfg), (JPG, "steam"))

    def test_steams_own_file_saves_a_download_of_the_same_size(self):
        self.on_disk("abc", "library_hero.jpg")
        game = self.game(heroes=["x/library_hero.jpg"])
        self.assertEqual(pictures._wide(game, self.cfg), (PNG, "steam"))
        self.assertEqual(self.asked, [])

    def test_the_folder_name_on_disk_leads_to_the_double_size_logo(self):
        self.on_disk("abc123", "logo.png")
        self.online = {STEAM + "7/abc123/logo_2x.png": JPG, STEAM + "7/logo_2x.png": PNG}
        self.assertEqual(pictures._logo(self.game(), self.cfg), (JPG, "steam"))

    def test_an_older_logo_has_a_plain_address(self):
        self.online = {STEAM + "7/logo.png": PNG}
        self.assertEqual(pictures._logo(self.game(), self.cfg), (PNG, "steam"))
        self.assertEqual(pictures._logo(self.game(steam_appid=None), self.cfg), (None, "none"))

    def test_your_own_cover_wins(self):
        own = os.path.join(self.tmp, "own.png")
        with open(own, "wb") as fh:
            fh.write(PNG)
        game = self.game(covers=["x/c.jpg"], art_override=own)
        self.online = {"x/c.jpg": JPG}
        self.assertEqual(pictures._cover(game, self.cfg), (PNG, "own"))

    def test_an_own_cover_that_is_not_a_picture_is_never_handed_out(self):
        secret = os.path.join(self.tmp, "secret.png")
        with open(secret, "wb") as fh:
            fh.write(b'{"token": "secret"}')
        game = self.game(covers=["x/c.jpg"], art_override=secret)
        self.online = {"x/c.jpg": JPG}
        self.assertEqual(pictures._cover(game, self.cfg), (JPG, "steam"))

    def test_a_game_without_a_cover_hands_over_its_icon(self):
        os.makedirs(config.ART_DIR)
        with open(art._paths("steam:7")[1], "wb") as fh:
            fh.write(PNG)
        self.assertEqual(pictures._cover(self.game(), self.cfg), (PNG, "icon"))
        self.assertEqual(pictures._cover(self.game("steam:8"), self.cfg), (None, "none"))

    def test_the_store_is_asked_by_product_or_package_and_never_by_name(self):
        ref = msstore.reference
        self.assertEqual(ref(self.game("riot:v", "VALORANT", steam_appid=None)),
                         "product:9NKCCHCFTHV2")
        self.assertEqual(ref(self.game("xbox:Maker.Thing_8wekyb3d8bbwe!App", "X", steam_appid=None)),
                         "package:Maker.Thing_8wekyb3d8bbwe")
        self.assertIsNone(ref(self.game("folder:v", "Valorant Tracker", steam_appid=None)))
        self.assertIsNone(ref(self.game("folder:v", "VALORANT", steam_appid=9)))

    def test_store_pictures_come_only_from_the_stores_own_address(self):
        def image(purpose, uri, width=100):
            return {"ImagePurpose": purpose, "Uri": uri, "Width": width, "Height": 10}
        good = "//store-images.s-microsoft.com/image/"
        images = [image("Poster", "//evil.example/a", 900), image("Poster", good + "small"),
                  image("Poster", good + "large", 300), image("Logo", good + "logo")]
        answer = {"Products": [{"LocalizedProperties": [{"Images": images}]}]}
        self.patch(storeinfo, "download", lambda url: json.dumps(answer).encode())
        found = msstore.art("product:X")
        self.assertTrue(found["cover"].startswith("https:" + good + "large?"))
        self.assertIsNone(found["wide"])


class DueTest(PicturesCase):
    """What is still to do. A second start must find nothing."""

    def prepare(self, game):
        for kind in pictures.state(game, self.cfg)["todo"]:
            payload, via, made_from = pictures.source(game, self.cfg, kind)
            if kind == "logo" and not payload:
                continue
            size = {"cover": (480, 720), "scene": (1152, 648), "logo": (300, 90)}[kind]
            facts = {"cover": COVER_FACTS, "scene": SCENE_FACTS, "logo": LOGO_FACTS}[kind]
            pictures.keep(game, self.cfg, {
                "kind": kind, "via": via, "from": made_from, "facts": facts,
                "data": base64.b64encode(webp(*size)).decode()})

    def test_a_second_start_prepares_nothing(self):
        self.online = {"x/c.jpg": JPG, "x/library_hero_2x.jpg": JPG}
        game = self.game(covers=["x/c.jpg"], heroes=["x/library_hero_2x.jpg"])
        self.assertEqual(pictures.state(game, self.cfg)["todo"], ["cover", "scene", "logo"])
        self.prepare(game)
        self.patch(pictures, "_index", None)   # as after a restart
        after = pictures.state(game, self.cfg)
        self.assertEqual(after["todo"], [])
        self.assertEqual((after["cover"]["via"], after["scene"]["via"], after["wide"]["via"]),
                         ("steam", "steam", "steam"))
        self.assertNotIn("logo", after)

    def test_a_deleted_file_is_due_again(self):
        self.online = {"x/c.jpg": JPG}
        game = self.game(covers=["x/c.jpg"])
        self.prepare(game)
        os.remove(pictures.find(game["id"], "cover")[0])
        self.patch(pictures, "_index", None)
        self.assertEqual(pictures.state(game, self.cfg)["todo"], ["cover"])

    def test_new_art_is_due_again_and_the_old_picture_stays_until_then(self):
        self.online = {"x/c.jpg": JPG}
        self.prepare(self.game(covers=["x/c.jpg"]))
        changed = pictures.state(self.game(covers=["x/c2.jpg"]), self.cfg)
        self.assertEqual(changed["todo"], ["cover", "scene"])
        self.assertIn("v", changed["cover"])

    def test_a_scene_is_made_from_the_cover_when_there_is_no_wide_art(self):
        self.online = {"x/c.jpg": JPG}
        game = self.game(covers=["x/c.jpg"])
        self.assertEqual(pictures.source(game, self.cfg, "scene")[:2], (JPG, "cover"))

    def test_nothing_found_is_looked_for_again_after_a_week(self):
        game = self.game()
        self.prepare(game)
        self.assertEqual(pictures.state(game, self.cfg)["todo"], [])
        with mock.patch("time.time", return_value=__import__("time").time() + 8 * 86400):
            self.assertEqual(pictures.state(game, self.cfg)["todo"], ["cover", "scene", "logo"])

    def test_no_internet_is_not_remembered_as_no_art(self):
        self.down = True
        game = self.game(heroes=["x/library_hero_2x.jpg"])
        for kind in ("logo", "scene"):
            with self.assertRaises(storeinfo.Unreachable):
                pictures.source(game, self.cfg, kind)
        self.assertEqual(pictures._records(), {})

    def test_a_logo_can_be_turned_off_for_one_game(self):
        self.online = {STEAM + "7/logo_2x.png": PNG}
        rules = {"steam:7": {"logo": False}}
        game, = scan.apply_overrides([self.game()], rules)
        self.assertNotIn("logo", pictures.state(game, self.cfg)["todo"])
        self.prepare(self.game())
        self.assertIn("logo", pictures.state(self.game(), self.cfg))
        self.assertNotIn("logo", pictures.state(game, self.cfg))
        scan.restore(game)
        self.assertIn("logo", pictures.state(game, self.cfg))

    def test_what_is_not_an_installed_game_only_gets_a_cover(self):
        self.online = {"x/c.jpg": JPG, "x/library_hero.jpg": JPG}
        for i, more in enumerate(({"installed": False}, {"type": "tool"}, {"type": "launcher"})):
            game = self.game(id=f"other:{i}", covers=["x/c.jpg"], heroes=["x/library_hero.jpg"], **more)
            self.assertEqual(pictures.state(game, self.cfg), {"todo": ["cover"]})
            self.prepare(game)
            state = pictures.state(game, self.cfg)
            self.assertEqual((state["todo"], sorted(state)), ([], ["cover", "todo"]))

    def test_a_game_that_was_installed_gets_the_rest(self):
        self.online = {"x/c.jpg": JPG}
        self.prepare(self.game(covers=["x/c.jpg"], installed=False))
        self.assertEqual(pictures.state(self.game(covers=["x/c.jpg"]), self.cfg)["todo"],
                         ["scene", "logo"])

    def test_a_hidden_game_keeps_its_pictures_and_asks_for_none(self):
        self.assertEqual(pictures.state(self.game(hidden=True), self.cfg), {"todo": []})
        self.online = {"x/c.jpg": JPG}
        self.prepare(self.game(covers=["x/c.jpg"]))
        state = pictures.state(self.game(hidden=True, covers=["x/new.jpg"]), self.cfg)
        self.assertEqual((state["todo"], "cover" in state), ([], True))

    def test_forgetting_a_game_removes_its_files(self):
        self.online = {"x/c.jpg": JPG, "x/library_hero.jpg": JPG}
        self.prepare(self.game(covers=["x/c.jpg"], heroes=["x/library_hero.jpg"]))
        self.assertEqual(len(os.listdir(pictures.PICTURES_DIR)), 3)
        pictures.forget("steam:7")
        self.assertEqual(os.listdir(pictures.PICTURES_DIR), [])


class WebpTest(unittest.TestCase):
    def test_size_is_read_from_a_whole_file_only(self):
        good = webp(480, 720)
        self.assertEqual(pictures.webp_size(good), (480, 720))
        for bad in (good[:-1], good + b"\0", good[:20], b"", b"RIFF", JPG, PNG):
            self.assertIsNone(pictures.webp_size(bad))

    def test_animation_is_refused(self):
        for flags, expected in ((0x10, (480, 720)), (0x12, None)):
            head = (bytes([flags, 0, 0, 0]) + (479).to_bytes(3, "little")
                    + (719).to_bytes(3, "little"))
            inner = webp(480, 720)[12:]
            body = b"WEBPVP8X" + struct.pack("<I", len(head)) + head + inner
            self.assertEqual(
                pictures.webp_size(b"RIFF" + struct.pack("<I", len(body)) + body), expected)


class RouteTest(PicturesCase):
    ODD = "folder:T--Games--Odd & Name?"

    def setUp(self):
        super().setUp()
        games = [self.game(), self.game(self.ODD, "Odd", steam_appid=None)]
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        self.port = httpd.server_address[1]
        state = mock.patch.dict(server.STATE, {
            "library": {"games": games}, "cfg": self.cfg, "port": self.port, "tracker": None})
        state.start()
        self.addCleanup(state.stop)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.link = http.client.HTTPConnection("127.0.0.1", self.port, timeout=20)
        self.addCleanup(self.link.close)

    def ask(self, method, path, body=None, headers=None):
        self.link.request(method, path, body, headers or {})
        reply = self.link.getresponse()
        return reply.status, reply.read(), reply.headers

    def post(self, body, **headers):
        raw = body if isinstance(body, (str, bytes)) else json.dumps(body)
        sent = {"Content-Type": "application/json"}
        sent.update({k.replace("_", "-"): v for k, v in headers.items()})
        status, reply, _ = self.ask("POST", "/api/picture", raw, sent)
        return status, json.loads(reply)

    def upload(self, game_id="steam:7", kind="cover", picture=None, **changes):
        game = server.find_game(game_id) or self.game()
        size = {"scene": (1152, 648), "logo": (640, 200)}.get(kind, (480, 720))
        facts = {"scene": SCENE_FACTS, "logo": LOGO_FACTS}.get(kind, COVER_FACTS)
        data = base64.b64encode(webp(*size) if picture is None else picture).decode()
        body = {"id": game_id, "kind": kind, "via": "none" if kind != "logo" else "steam",
                "from": pictures.stamp(game, self.cfg, "cover" if kind not in pictures.KINDS
                                       else kind), "data": data, "facts": facts}
        body.update(changes)
        return body

    def refused(self, body, status=400, **headers):
        got, reply = self.post(body, **headers)
        self.assertEqual(got, status, reply)
        self.assertEqual(pictures._records(), {})
        self.assertFalse(os.path.exists(pictures.PICTURES_DIR))

    def test_a_good_picture_is_kept_and_served(self):
        for kind in pictures.KINDS:
            status, reply = self.post(self.upload(self.ODD, kind))
            self.assertEqual(status, 200, reply)
            v = reply["pictures"][kind]["v"]
            where = "/api/picture?" + urllib.parse.urlencode({"id": self.ODD, "kind": kind, "v": v})
            status, body, headers = self.ask("GET", where)
            self.assertEqual((status, headers["Content-Type"]), (200, "image/webp"))
            self.assertIn("immutable", headers["Cache-Control"])
            self.assertIsNotNone(pictures.webp_size(body))
            self.assertIn("no-cache", self.ask("GET", where + "x")[2]["Cache-Control"])
        # Nothing about the game shows in a file name.
        for name in os.listdir(pictures.PICTURES_DIR):
            self.assertRegex(name, r"^[0-9a-f]{16}\.(cover|scene|logo)\.webp$")
        self.assertEqual(server.games_payload()["games"][1]["pictures"]["todo"], [])

    def test_an_unreadable_logo_is_an_answer_too(self):
        status, reply = self.post(self.upload(kind="logo", data=None))
        self.assertEqual(status, 200, reply)
        self.assertNotIn("logo", reply["pictures"]["todo"])
        self.assertNotIn("logo", reply["pictures"])
        self.assertEqual(self.post(self.upload(kind="cover", data=None))[0], 400)

    def test_only_games_in_the_library(self):
        for bad in ("steam:8", "", None, 7, ["steam:7"], {"a": 1}, "../../config.json",
                    "steam:7/../../x", "steam:7\x00"):
            self.refused(self.upload(id=bad), 404)

    def test_only_the_three_kinds(self):
        for bad in ("wide", "", None, 1, ["cover"], "../cover", "cover/../../x", "COVER"):
            self.refused(dict(self.upload(), kind=bad))

    def test_only_a_whole_webp_image(self):
        good = webp(480, 720)
        for bad in (PNG, JPG, b"<svg xmlns='http://www.w3.org/2000/svg'/>" * 40,
                    b"<!doctype html><script>alert(1)</script>" * 40, good[:-10],
                    good + b"<script>", b"RIFF" + good[4:8] + b"WAVE" + good[12:], b""):
            self.refused(self.upload(picture=bad))

    def test_only_strict_base64(self):
        good = self.upload()["data"]
        for bad in (good[:-1], good + "!", "data:image/webp;base64," + good, "\n" + good, 5, [],
                    {}, True, "\u00e9" * 40):
            self.refused(self.upload(data=bad))

    def test_only_the_agreed_sizes(self):
        for kind, size in (("cover", (480, 721)), ("cover", (720, 480)), ("cover", (1, 1)),
                           ("scene", (480, 720)), ("logo", (1281, 100)), ("logo", (100, 721))):
            self.refused(self.upload(kind=kind, picture=webp(*size)))

    def test_too_many_bytes_for_one_picture(self):
        self.refused(self.upload(picture=webp(480, 720, pictures.MAX_BYTES)))

    def test_facts_must_be_exactly_the_known_numbers(self):
        for change in ({"hue": 361}, {"hue": -1}, {"hue": "200"}, {"hue": True}, {"hue": None},
                       {"hue": float("nan")}, {"hue": float("inf")}, {"hue": [1]}, {"more": 1}):
            self.refused(self.upload(facts=dict(COVER_FACTS, **change)))
        less = dict(COVER_FACTS)
        del less["hue"]
        for bad in (less, None, [], "x", {}):
            self.refused(self.upload(facts=bad))
        self.refused(self.upload(kind="scene", facts=dict(SCENE_FACTS, tile=1)))

    def test_where_it_came_from_must_be_a_known_word(self):
        for bad in ("cover", "", None, [], "<b>"):
            self.refused(self.upload(via=bad))

    def test_a_picture_made_from_old_art_is_refused(self):
        for bad in ("0123456789", "", None, 5):
            self.refused(self.upload(**{"from": bad}), 409)

    def test_it_goes_through_the_same_guard_as_every_other_route(self):
        self.refused(self.upload(), 403, Origin="https://example.com")
        self.refused(self.upload(), 403, Sec_Fetch_Site="cross-site")
        self.refused(self.upload(), 403, Host="example.com")
        self.refused(self.upload(), 415, Content_Type="text/plain")
        for path in ("/api/picture?id=steam:7&kind=cover",
                     "/api/picture/source?id=steam:7&kind=cover"):
            self.assertEqual(self.ask("GET", path, headers={"Host": "example.com"})[0], 403)

    def test_an_oversized_request_does_not_break_the_next_one(self):
        body = json.dumps(self.upload(data="A" * (1 << 20)))
        # Sent by hand: the server answers without reading, which can cut the sender off.
        self.link.putrequest("POST", "/api/picture")
        self.link.putheader("Content-Type", "application/json")
        self.link.putheader("Content-Length", str(len(body)))
        self.link.endheaders()
        reply = self.link.getresponse()
        self.assertEqual((reply.status, reply.headers["Connection"]), (413, "close"))
        reply.read()
        reply.close()
        self.link.close()
        self.assertEqual(self.post(self.upload())[0], 200)

    def test_a_body_that_is_not_an_object(self):
        for bad in ("[]", '"x"', "{", "", "null"):
            self.refused(bad, 404)

    def test_originals_are_described_and_never_cached(self):
        self.online = {STEAM + "7/logo_2x.png": PNG}
        where = "/api/picture/source?id=steam%3A7&kind="
        status, body, headers = self.ask("GET", where + "logo")
        self.assertEqual((status, body, headers["Content-Type"]), (200, PNG, "image/png"))
        self.assertEqual((headers["X-Picture-Via"], headers["Cache-Control"]),
                         ("steam", "no-store"))
        self.assertEqual(self.ask("GET", where + "wide")[0], 404)
        self.assertEqual(self.ask("GET", where + "../x")[0], 404)
        self.down = True
        self.assertEqual(self.ask("GET", where + "logo")[0], 503)

    def test_only_known_pictures_are_served(self):
        for query in ("id=steam:7&kind=cover", "id=nope&kind=cover", "id=steam:7&kind=../x", ""):
            self.assertEqual(self.ask("GET", "/api/picture?" + query)[0], 404)

    def test_the_new_page_and_its_parts_are_served_as_what_they_are(self):
        for page in ("/new", "/new/pictures.html"):
            status, body, headers = self.ask("GET", page)
            self.assertEqual((status, headers["Content-Type"]), (200, "text/html"))
        self.assertEqual(self.ask("GET", "/new/fonts/archivo.woff2")[2]["Content-Type"],
                         "font/woff2")
        self.assertEqual(self.ask("GET", "/new/picture-worker.js")[2]["Content-Type"],
                         "text/javascript")


if __name__ == "__main__":
    unittest.main()
