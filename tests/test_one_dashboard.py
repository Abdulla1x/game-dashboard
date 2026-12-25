"""Only one dashboard may use data/. Tested with real second programs, because it is Windows
that decides what two programs may share."""

import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import server  # noqa: E402

# A dashboard with a data folder of its own, no games and no scan. Its tracker only leaves a mark.
DASHBOARD = """
import os, sys
sys.path.insert(0, sys.argv[1])
import config
config.DATA_DIR = sys.argv[2]
for name in ("ART_DIR", "LIBRARY_JSON", "OVERRIDES_JSON", "CONFIG_JSON"):
    setattr(config, name, os.path.join(sys.argv[2], os.path.basename(getattr(config, name))))
import server
server.scan.run = lambda *a, **k: {"schema": server.scan.SCHEMA, "generated": 1, "games": []}
def start(self):
    open(os.path.join(sys.argv[2], "tracker-%d" % os.getpid()), "w").close()
server.playtime.Tracker.start = start
server._PORT_WAIT = float(sys.argv[4])
ok = server.serve(int(sys.argv[3]))
sys.exit(0 if ok else 3)
"""


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class OneDashboardTest(unittest.TestCase):
    def setUp(self):
        self.data = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.data, True)

    def start(self, port, data=None, wait=0.5):
        run = subprocess.Popen(
            [sys.executable, "-c", DASHBOARD, ROOT, data or self.data, str(port), str(wait)],
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        self.addCleanup(run.stdout.close)
        self.addCleanup(run.wait, 20)
        self.addCleanup(run.kill)
        return run

    def answers(self, port, seconds=20):
        end = time.time() + seconds
        while time.time() < end:
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/games", timeout=2) as said:
                    return "games" in json.load(said)
            except OSError:
                time.sleep(0.05)
        return False

    def trackers(self, data=None):
        return len([n for n in os.listdir(data or self.data) if n.startswith("tracker-")])

    def test_a_second_one_stops_on_the_same_port_and_on_another(self):
        port, other = free_port(), free_port()
        first = self.start(port)
        self.assertTrue(self.answers(port))
        same, elsewhere = self.start(port), self.start(other)
        self.assertEqual((same.wait(20), elsewhere.wait(20)), (3, 3))
        self.assertIn(b"already running", same.stdout.read())
        self.assertEqual(self.trackers(), 1)
        self.assertIsNone(first.poll())
        self.assertTrue(self.answers(port, 2))

    def test_the_port_is_not_shared_even_with_other_data(self):
        """What went wrong before: Windows let the second one listen on the same port."""
        port, data = free_port(), tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, data, True)
        self.start(port)
        self.assertTrue(self.answers(port))
        second = self.start(port, data)
        self.assertEqual(second.wait(20), 3)
        self.assertEqual(self.trackers(data), 0)

    def test_a_new_one_starts_right_after_the_old_one_was_killed(self):
        port = free_port()
        first = self.start(port)
        self.assertTrue(self.answers(port))
        first.kill()
        first.wait(20)
        self.start(port, wait=8)
        self.assertTrue(self.answers(port))
        self.assertEqual(self.trackers(), 2)

    def test_it_waits_for_a_port_that_is_about_to_be_free(self):
        port = free_port()
        taken = socket.socket()
        self.addCleanup(taken.close)
        taken.bind(("127.0.0.1", port))
        taken.listen()
        self.start(port, wait=15)
        time.sleep(1.5)
        self.assertEqual(self.trackers(), 0)
        taken.close()
        self.assertTrue(self.answers(port))

    def test_a_browser_can_connect_many_times_at_once(self):
        """While the dashboard is busy they wait in line, and none is sent away."""
        httpd = server.Server(("127.0.0.1", 0), server.Handler)   # it answers nobody yet
        self.addCleanup(httpd.server_close)
        for _ in range(20):
            self.addCleanup(socket.create_connection(httpd.server_address, 0.4).close)


if __name__ == "__main__":
    unittest.main()
