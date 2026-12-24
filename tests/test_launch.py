"""Starting a program that Windows will only run as administrator."""

import os
import subprocess
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import launch  # noqa: E402


def refused(code):
    exc = OSError("refused")
    exc.winerror = code
    return exc


class ElevationTest(unittest.TestCase):
    def spawn(self, error, shell_code=0):
        with mock.patch.object(subprocess, "Popen", side_effect=error), \
                mock.patch.object(launch, "_shell_execute", return_value=shell_code) as shell:
            try:
                launch._spawn(["C:\\Some Game\\Game.exe", "-mode", "two words"], "C:\\Some Game")
            finally:
                self.shell = shell

    def test_goes_through_the_shell_with_arguments_and_folder_intact(self):
        self.spawn(refused(740))
        self.shell.assert_called_once_with(
            "C:\\Some Game\\Game.exe", '-mode "two words"', "C:\\Some Game")

    def test_a_normal_start_never_uses_the_shell(self):
        self.spawn(None)
        self.shell.assert_not_called()

    def test_any_other_failure_is_not_retried(self):
        with self.assertRaises(OSError):
            self.spawn(refused(5))
        self.shell.assert_not_called()

    def test_declining_the_prompt_is_explained(self):
        with self.assertRaisesRegex(launch.LaunchError, "declined"):
            self.spawn(refused(740), 1223)

    def test_a_shell_failure_is_reported(self):
        with self.assertRaisesRegex(launch.LaunchError, "error 2"):
            self.spawn(refused(740), 2)


if __name__ == "__main__":
    unittest.main()
