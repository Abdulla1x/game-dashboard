"""The picture worker, from original to stored result, in a real browser.

Chrome or Edge opens the real test page on the real server. Only the originals are made up,
one for each case the worker has to judge. Skips without a browser.
"""

import os
import subprocess
import sys
import threading
import time
import unittest
from http.server import ThreadingHTTPServer
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import test_pictures  # noqa: E402
from test_menu import find_browser  # noqa: E402

import peicon  # noqa: E402
import pictures  # noqa: E402
import server  # noqa: E402

BROWSER = find_browser()

CLEAR, WHITE, INK = (0, 0, 0, 0), (255, 255, 255, 255), (12, 12, 14, 255)
SHADOW = (0, 0, 0, 200)


def draw(width, height, colour_at):
    rows = [b"".join(bytes(colour_at(x, y)) for x in range(width)) for y in range(height)]
    return peicon._png(width, height, rows)


def letters(left, right, shadow=None):
    """A logo of upright strokes, 320 x 180, optionally with a wide soft shadow."""
    def colour(x, y):
        if 40 <= x < 280 and 60 <= y < 120 and x % 20 < 9:
            return left if x < 200 else right
        if shadow and 25 <= x < 295 and 45 <= y < 135:
            return shadow
        return CLEAR
    return draw(320, 180, colour)


def photo(x, y):
    return (120 + x % 100, 90 + y % 120, 200, 255)


def wide_art(x, y):
    """Plain on the left, busy on the right."""
    return (200, 60, 40, 255) if x > 250 and (x // 12 + y // 12) % 2 else (30, 60, 120, 255)


@unittest.skipUnless(BROWSER, "no Chrome or Edge here")
class WorkerTest(test_pictures.PicturesCase):
    def setUp(self):
        super().setUp()
        cover = draw(200, 300, lambda x, y: (200, 30, 30, 255))
        wide = draw(480, 155, wide_art)
        # name: (cover, wide, logo)
        cases = {
            "Readable": ((cover, "steam"), (wide, "steam"), letters(WHITE, WHITE)),
            "Dark": ((cover, "steam"), (wide, "steam"), letters(INK, INK)),
            "Shadowed": ((cover, "steam"), (wide, "steam"), letters(WHITE, WHITE, SHADOW)),
            "Half dark": ((cover, "steam"), (wide, "steam"), letters(INK, WHITE)),
            "Photo": ((cover, "steam"), (wide, "steam"), draw(320, 180, photo)),
            "No wide art": ((cover, "store"), (None, "none"), None),
            "Icon & only?": ((draw(64, 64, lambda x, y: (20, 160, 60, 255)), "icon"),
                             (None, "none"), None),
            "Nothing": ((None, "none"), (None, "none"), None),
        }
        self.patch(pictures, "_cover", lambda g, cfg: cases[g["name"]][0])
        self.patch(pictures, "_wide", lambda g, cfg: cases[g["name"]][1])
        self.patch(pictures, "_logo", lambda g, cfg: (
            (cases[g["name"]][2], "steam") if cases[g["name"]][2] else (None, "none")))
        self.games = {n: self.game("folder:" + n, n, steam_appid=None) for n in cases}

        httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        httpd.handle_error = lambda *_: None   # Chrome closing is not worth a page of errors
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        port = httpd.server_address[1]
        state = mock.patch.dict(server.STATE, {
            "library": {"games": list(self.games.values())}, "cfg": self.cfg, "port": port,
            "tracker": None})
        state.start()
        self.addCleanup(state.stop)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.address = f"http://127.0.0.1:{port}/new/pictures.html"

    def open_page(self):
        argv = [BROWSER, "--headless=new", "--disable-gpu", "--no-first-run",
                "--remote-debugging-port=0",   # or headless Chrome closes after one look
                f"--user-data-dir={os.path.join(self.tmp, 'profile')}", self.address]
        if sys.platform.startswith("linux"):
            argv.insert(1, "--no-sandbox")
        page = subprocess.Popen(argv, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        def close():
            page.terminate()
            page.wait(20)
        self.addCleanup(close)

    def state(self, name):
        return pictures.state(self.games[name], self.cfg)

    def test_every_case_ends_with_something_good_to_show(self):
        self.open_page()
        deadline = time.time() + 90
        while time.time() < deadline and any(self.state(n)["todo"] for n in self.games):
            time.sleep(0.1)
        self.assertEqual({n: self.state(n)["todo"] for n in self.games if self.state(n)["todo"]}, {})

        with self.subTest("logos"):
            shown = {n for n in self.games if "logo" in self.state(n)}
            self.assertEqual(shown, {"Readable", "Shadowed"})
            width, height = self.state("Readable")["logo"]["size"]
            # Trimmed from 320 x 180 to the strokes.
            self.assertTrue(225 <= width <= 245 and 58 <= height <= 64, (width, height))

        with self.subTest("colours"):
            red, green = self.state("Readable")["cover"], self.state("Icon & only?")["cover"]
            self.assertTrue(red["hue"] < 45 or red["hue"] > 345, red)
            self.assertTrue(120 < green["hue"] < 170, green)
            self.assertAlmostEqual(red["red"], 200, delta=6)
            self.assertLess(self.state("Nothing")["cover"]["strength"], 0.03)

        with self.subTest("scenes"):
            scene = self.state("Readable")["scene"]
            self.assertTrue(scene["tile"] and not scene["dull"] and scene["focus"] > 40, scene)
            made = {n: (self.state(n)["scene"]["via"], self.state(n)["scene"]["tile"])
                    for n in ("No wide art", "Icon & only?", "Nothing")}
            self.assertEqual(made, {"No wide art": ("cover", False), "Nothing": ("none", False),
                                    "Icon & only?": ("icon", False)})

        with self.subTest("files"):
            for name in self.games:
                for kind, size in (("cover", (480, 720)), ("scene", (1152, 648))):
                    with open(pictures.find("folder:" + name, kind)[0], "rb") as fh:
                        self.assertEqual(pictures.webp_size(fh.read()), size)


if __name__ == "__main__":
    unittest.main()
