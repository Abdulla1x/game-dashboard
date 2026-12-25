"""Which page is at which address, now that the new one is the main page."""

import http.client
import os
import sys
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import install  # noqa: E402
import server  # noqa: E402


class AddressTest(unittest.TestCase):
    def setUp(self):
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.port = httpd.server_address[1]
        state = mock.patch.dict(server.STATE, {"port": self.port})
        state.start()
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        for undo in (state.stop, httpd.server_close, httpd.shutdown):
            self.addCleanup(undo)

    def get(self, address, **headers):
        """(status, text, headers), without following a redirect."""
        link = http.client.HTTPConnection("127.0.0.1", self.port, timeout=20)
        self.addCleanup(link.close)
        link.request("GET", address, headers=headers)
        answer = link.getresponse()
        return answer.status, answer.read().decode("utf-8"), answer

    def test_the_new_page_is_the_main_page(self):
        for address in ("/", "/index.html", "/?anything"):
            status, page, _ = self.get(address)
            self.assertEqual(status, 200)
            self.assertIn("/new/main.js", page, address)

    def test_the_old_page_is_still_there_and_leads_back(self):
        status, page, _ = self.get("/old")
        self.assertEqual(status, 200)
        self.assertIn("/app.js", page)
        self.assertIn('href="/">New page', page)
        self.assertIn('href="/old"', self.get("/review.html")[1])

    def test_new_leads_to_the_main_page_and_browsers_do_not_keep_that(self):
        for address in ("/new", "/new/"):
            status, _, answer = self.get(address)
            self.assertEqual((status, answer.getheader("Location"), answer.getheader("Cache-Control")),
                             (302, "/", "no-store"))
        self.assertEqual(self.get("/new/main.js")[0], 200)

    def test_no_page_for_another_site(self):
        for address in ("/", "/old", "/new"):
            self.assertEqual(self.get(address, Origin="http://example.com")[0], 403)
            self.assertEqual(self.get(address, Host="example.com")[0], 403)


class ShortcutTest(unittest.TestCase):
    def test_the_shortcut_and_the_taskbar_open_the_main_page(self):
        """The taskbar knows the window by its address too, so it has to stay as it was."""
        made = {}

        def create(path, target, arguments="", **more):
            made[path.replace("\\", "/").split("/")[-2]] = arguments
            return True

        with mock.patch.multiple(
                install, build_icon=lambda: None, create_shortcut=create,
                pythonw_path=lambda: "pythonw.exe", start_menu_dir=lambda cfg: "C:\\Programs",
                pinned_shortcut=lambda cfg: "C:\\TaskBar\\Game Dashboard.lnk",
                find_browser=lambda cfg: ("C:\\chrome.exe", "app")), \
                mock.patch.object(install.winpath, "isdir", lambda path: True), \
                mock.patch.object(install.winpath, "exists", lambda path: True), \
                mock.patch.object(install.config, "ensure_dirs", lambda: None), \
                mock.patch.object(install.config, "load", lambda: {"port": 8777}), \
                mock.patch("builtins.print"):
            self.assertEqual(install.main(), 0)
        for place in ("Programs", "TaskBar"):
            self.assertEqual(made[place].split()[0], "--app=http://127.0.0.1:8777")


if __name__ == "__main__":
    unittest.main()
