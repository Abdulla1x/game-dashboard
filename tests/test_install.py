"""The browser flags the installed shortcut carries."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import install  # noqa: E402


class WindowArgsTest(unittest.TestCase):
    def test_maximised_in_its_own_profile_by_default(self):
        args = install.window_args({}, "http://127.0.0.1:1", "C:\\App Dir")
        self.assertIn("--start-maximized", args)
        self.assertIn('--user-data-dir="C:\\App Dir\\data\\browser-profile"', args)

    def test_a_configured_size_is_respected(self):
        args = install.window_args({"window_size": "800,600"}, "u", "C:\\x")
        self.assertIn("--window-size=800,600", args)
        self.assertNotIn("--start-maximized", args)


if __name__ == "__main__":
    unittest.main()
