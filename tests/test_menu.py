"""The "..." menu and the keyboard, in a real browser with the server's answers faked.

Needs Chrome or Edge, and skips without one. A page cannot press a real key, so this checks
that the card leaves the button's keys alone; pressing the button is then the browser's job.
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, "web")

GAMES = [{"id": f"g{i}", "name": f"Game {i}", "source": "folder", "type": "game",
          "installed": True, "install_dir": "T:\\G", "launch": {"kind": "exe", "value": "x"}}
         for i in range(3)]

SCRIPT = """
<script>
(async () => {
  const out = {};
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const launches = [];
  const realFetch = window.fetch;
  window.fetch = (url, opts) => {
    if (String(url).includes("/api/launch")) launches.push(JSON.parse(opts.body).id);
    return realFetch(url, opts);
  };
  const press = (el, key) => {
    const ev = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    return ev.defaultPrevented;
  };
  try {
    for (let i = 0; i < 100 && !document.querySelector(".card"); i++) await wait(20);
    const menu = document.getElementById("menu");
    const card = document.querySelector(".card");
    const more = card.querySelector(".more");
    const items = () => [...menu.querySelectorAll("button")];

    more.focus();
    out.keysLeftToTheButton = !press(more, "Enter") && !press(more, " ");
    out.launchedFromButton = launches.length;

    more.click();
    out.opened = !menu.hidden;
    out.focusOnFirstItem = document.activeElement === items()[0];
    press(document.activeElement, "ArrowDown");
    out.down = items().indexOf(document.activeElement);
    press(document.activeElement, "Home");
    press(document.activeElement, "ArrowUp");
    out.upWrapsToLast = document.activeElement === items().at(-1);
    press(document.activeElement, "ArrowDown");
    out.downWrapsToFirst = document.activeElement === items()[0];
    press(document.activeElement, "Escape");
    out.escape = menu.hidden && document.activeElement === more;

    more.click();
    press(document.activeElement, "Tab");
    out.tab = menu.hidden && document.activeElement === more;

    more.click();
    const search = document.getElementById("search");
    search.focus();
    search.click();
    out.clickElsewhere = menu.hidden && document.activeElement === search;

    more.focus();
    more.click();
    items().find((b) => b.textContent.startsWith("Rename")).click();
    out.dialogKeepsFocus = document.activeElement.closest("#modal") !== null;
    document.getElementById("modal-cancel").click();

    out.launchedBeforeCard = launches.length;
    card.focus();
    out.cardTakesEnter = press(card, "Enter");
    await wait(50);
    out.launchedFromCard = launches.length;
  } catch (err) {
    out.error = String(err && err.stack || err);
  }
  const pre = document.createElement("pre");
  pre.id = "result";
  pre.textContent = "RESULT" + JSON.stringify(out) + "END";
  document.body.appendChild(pre);
})();
</script>
"""


def find_browser():
    for name in ("google-chrome", "chromium", "chromium-browser", "chrome", "msedge"):
        if shutil.which(name):
            return shutil.which(name)
    for base in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"):
        for rest in (("Google", "Chrome", "Application", "chrome.exe"),
                     ("Microsoft", "Edge", "Application", "msedge.exe")):
            path = os.path.join(os.environ.get(base, ""), *rest)
            if os.environ.get(base) and os.path.isfile(path):
                return path
    return None


class Page(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB, **kwargs)

    def _json(self, payload):
        self._bytes(json.dumps(payload).encode(), "application/json")

    def _bytes(self, body, kind):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/":
            with open(os.path.join(WEB, "index.html"), encoding="utf-8") as fh:
                html = fh.read().replace("</body>", SCRIPT + "</body>")
            return self._bytes(html.encode(), "text/html; charset=utf-8")
        if self.path.startswith("/api/games"):
            return self._json({"games": GAMES, "groups": []})
        if self.path.startswith("/api/art"):
            return self._bytes(b'<svg xmlns="http://www.w3.org/2000/svg"/>', "image/svg+xml")
        return super().do_GET()

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        self._json({"ok": True})

    def log_message(self, *args):
        pass


BROWSER = find_browser()


@unittest.skipUnless(BROWSER, "no Chrome or Edge here")
class MenuKeyboardTest(unittest.TestCase):
    def test_the_menu_can_be_used_from_the_keyboard(self):
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), Page)
        self.addCleanup(httpd.server_close)
        self.addCleanup(httpd.shutdown)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        profile = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, profile, True)

        argv = [BROWSER, "--headless=new", "--disable-gpu", "--no-first-run",
                f"--user-data-dir={profile}", "--virtual-time-budget=8000", "--dump-dom"]
        if sys.platform.startswith("linux"):
            argv.append("--no-sandbox")   # not available in most containers
        page = subprocess.run(argv + [f"http://127.0.0.1:{httpd.server_address[1]}/"],
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
        dom = page.stdout.decode("utf-8", "replace")
        # The script itself is in the page too, so look for the filled-in result.
        start = dom.find('RESULT{')
        self.assertGreater(start, 0, page.stderr.decode("utf-8", "replace")[-800:])
        got = json.loads(dom[start + len("RESULT"):dom.index("END", start)])

        self.assertEqual(got, {
            "keysLeftToTheButton": True, "launchedFromButton": 0,
            "opened": True, "focusOnFirstItem": True, "down": 1,
            "upWrapsToLast": True, "downWrapsToFirst": True,
            "escape": True, "tab": True, "clickElsewhere": True, "dialogKeepsFocus": True,
            "launchedBeforeCard": 0, "cardTakesEnter": True, "launchedFromCard": 1,
        })


if __name__ == "__main__":
    unittest.main()
