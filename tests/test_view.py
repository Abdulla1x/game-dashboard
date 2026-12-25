"""What the Settings screen of the new page keeps, and what it refuses to keep."""

import os
import shutil
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import config  # noqa: E402
import view  # noqa: E402


class ViewTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, folder, True)
        self.path = os.path.join(folder, "view.json")
        patch = mock.patch.object(view, "VIEW_JSON", self.path)
        patch.start()
        self.addCleanup(patch.stop)

    def test_nothing_saved_yet_is_said(self):
        self.assertEqual(view.load(), {"saved": False, "view": {}})
        view.change({"volume": 70})
        self.assertEqual(view.load(), {"saved": True, "view": {"volume": 70, "screens": {}}})

    def test_two_windows_do_not_undo_each_other(self):
        view.change({"hints": "xbox", "screens": {"2560": {"tiles": "large"}}})
        view.change({"sound": False, "screens": {"3840": {"view": "couch"}}})
        view.change({"screens": {"2560": {"text": "large"}}})
        self.assertEqual(view.load()["view"], {
            "hints": "xbox", "sound": False,
            "screens": {"2560": {"tiles": "large", "text": "large"}, "3840": {"view": "couch"}}})

    def test_a_screen_with_nothing_chosen_is_not_kept(self):
        view.change({"screens": {"2560": {"view": "couch", "tiles": "small"}}})
        view.change({"screens": {"2560": {"view": "auto", "tiles": "normal", "text": "normal"}}})
        self.assertEqual(view.load()["view"]["screens"], {})

    def test_anything_else_is_refused_and_changes_nothing(self):
        view.change({"volume": 30})
        for bad in ([], {"volume": 5}, {"volume": True}, {"volume": "50"}, {"sound": 1},
                    {"hints": "wii"}, {"hints": []}, {"theme": "pink"}, {"theme": None}, {"theme": []},
                    {"pickFrom": ""}, {"pickFrom": "x" * 61},
                    {"steam_api_key": "abc"}, {"screens": []}, {"screens": {"wide": {}}},
                    {"screens": {"2560": "couch"}}, {"screens": {"2560": {"tiles": "huge"}}},
                    {"screens": {"2560": {"tiles": ["small"]}}},
                    {"screens": {"2560": {"colour": "red"}}}, {"volume": 60, "sound": "no"},
                    {"screens": {str(1000 + i): {"view": "desk"} for i in range(41)}}):
            with self.assertRaises(view.Refused, msg=bad):
                view.change(bad)
        self.assertEqual(view.load()["view"], {"volume": 30, "screens": {}})

    def test_a_file_that_cannot_be_read_counts_as_nothing_saved(self):
        for broken in ("{", "[1]"):
            with open(self.path, "w", encoding="utf-8") as fh:
                fh.write(broken)
            self.assertFalse(view.load()["saved"])
        config.write_json(self.path, {"screens": {"2560": "couch"}, "volume": 40})
        view.change({"screens": {"2560": {"tiles": "small"}}})
        self.assertEqual(view.load()["view"]["screens"], {"2560": {"tiles": "small"}})


if __name__ == "__main__":
    unittest.main()
