# Development

[Back to the README](../README.md)

```bat
py -m unittest discover tests    :: portable; runs anywhere
py scan.py --selftest            :: structural invariants over your real library
py scan.py --dry-run -v          :: full table plus dedupe decisions, writes nothing
py detect.py                     :: what setup detection sees on this machine
```

Python changes need a server restart; `web/` is served from disk and only needs a reload.

```bat
cd /d C:\path\to\game-dashboard      :: pythonw has no console, so starting it from the
taskkill /F /IM pythonw.exe          :: wrong directory fails silently and looks like a
start "" pythonw dashboard.pyw       :: dead port
```

See [ARCHITECTURE.md](../ARCHITECTURE.md) for how the pieces fit and which invariants matter,
and [CONTRIBUTING.md](../CONTRIBUTING.md) before opening a PR.

## Layout

```
dashboard.pyw   entry point (pythonw: no console window)
install.py      icon + Start Menu shortcuts
detect.py       works out where this machine keeps its games
server.py       HTTP server, 127.0.0.1 only
alone.py        keeps a second dashboard from running beside the first
view.py         how the page looks: sizes, theme, hints, sound (data/view.json)
scan.py         runs scanners, merges, dedupes, applies overrides
scanners/       steam, epic, xbox, riot, folders, shortcuts, owned_steam, owned_epic
exefind.py      the executable heuristic
titles.py       decides whether two titles are the same game
storeinfo.py    what Steam knows: app ID, title, cover address, tags
groups.py       moods, which tags lead to them, your own groups and their rules
art.py          cover art resolution
covers.py       the cover picker: what each place offers for a name
pictures.py     originals for the page's pictures, and checks on the prepared ones
msstore.py      cover and wide art from the Microsoft Store
peicon.py       largest icon out of a PE binary, and PNG encode/decode
epicauth.py     one-time Epic sign-in
uninstall.py    which uninstaller belongs to a game, and handing it over
playtime.py     which game is running, and its sessions
processes.py    lists running programs through the Windows API
playstats.py    adds the sessions up for Stats
steamhours.py   the hours Steam already counted
vdf.py          Valve KeyValues parser
winpath.py      Windows/WSL path translation
winshell.py     PowerShell bridge
web/            the page itself: HTML, CSS and JavaScript modules, no build step
tests/          unittest suite, no external dependencies
data/           generated: library.json, overrides.json, art/, tokens (gitignored)
```
