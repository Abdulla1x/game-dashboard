# Game Dashboard

One place to see and launch every game on a Windows PC — Steam, Epic, Xbox, Riot, and the
loose folders that belong to no launcher at all — with real cover art for all of them.

**Pure Python 3 standard library.** No pip install, no npm, no build step, no service in
the cloud. It runs a small HTTP server on `127.0.0.1` and opens a browser window at it.

<img src="docs/screenshot-grid.jpg" width="900" alt="The game grid, showing 64 installed games with cover art">

## Quick start

```bat
git clone https://github.com/Abdulla1x/game-dashboard.git
cd game-dashboard
py install.py
```

`install.py` renders the icon and creates two Start Menu shortcuts:

| Shortcut | Where | What it does |
| --- | --- | --- |
| **Game Dashboard** | Start Menu | Opens the window. **Pin this one to the taskbar.** |
| Game Dashboard Server | Start Menu ▸ Startup | Runs the server headless at login |

Start it without rebooting:

```bat
cd /d C:\path\to\game-dashboard
start "" pythonw dashboard.pyw
```

Steam, Epic, Xbox and Riot are found automatically. Loose game folders need pointing at
once — open **⚙ Settings**, tick the folders it detected, and save. To see what it would
find before installing anything:

```bat
py detect.py
```

**Requirements:** Windows 10 or 11, Python 3.8+, and PowerShell (used for Start Menu
shortcut targets, Xbox app IDs, and icon rendering). That is all.

## Using it

- **Click a cover** to launch.
- **Installed / All** switches between what is on this PC and your whole library. Games
  you own but have not installed appear dimmed under **All**; clicking one hands the
  download to its launcher.
- **`/`** focuses search. Type to filter instantly.
- **Games / Launchers / Tools** keeps Battle.net and friends out of the way of the games.
- **All groups** narrows the games to a mood: Story, Competitive, Multiplayer,
  Friendslop, Racing & driving, Chill & building, Survival, Souls games, or Rhythm & aim.
- **Shop chips** filter by Steam, Epic, Xbox or Riot; everything else is **On this PC**.
  **Sort** by name, last played, playtime, or size on disk.
- **Right-click a cover** for: Open folder, Launch with…, Rename, Pick executable,
  Fix cover art, Hide. Apps you added yourself get Edit and Remove too.
- **+ Add** puts anything else in the library — see below.
- **Rescan** picks up newly installed games. **Measure sizes** walks folder games to fill
  in size on disk — slow, so it runs in the background and is never automatic.

Switching to **All** brings in everything you own but have not installed, dimmed beside
what is on disk. Clicking one hands the download to its launcher.

<img src="docs/screenshot-all.jpg" width="900" alt="The All view, with owned-but-not-installed games dimmed">

### Adding something the scanners cannot see

**+ Add** takes a name and a target: a path to a `.exe`, a `.lnk` or `.url` shortcut, or a
link like `steam://rungameid/570` or `https://tracker.gg/…`. Arguments are optional, and
unticking **Show in library** keeps it out of the grid — which is what you want for a
helper you only ever launch alongside something else.

That covers the things no scanner will ever reach: a launcher living in `%LOCALAPPDATA%`,
one game inside a bundle folder where only the other was detected, or a tracker the Start
Menu scanner deliberately filters out.

<img src="docs/screenshot-add.jpg" width="900" alt="The Add dialog, with a name and a path to a Start Menu shortcut filled in">

A `.lnk` is resolved as you add it — **target, arguments and icon**. That matters more
than it sounds: a launcher-hosted app puts its identity in the arguments and ships its
artwork as a loose `.ico`, so Overwolf's Valorant Tracker shortcut is
`OverwolfLauncher.exe -launchapp <id>` with its own icon file. Read only the target and
you get plain Overwolf, wearing the Overwolf logo. Anything you type in **Arguments** is
appended to whatever the shortcut already carried.

### Launching more than one thing

**Right-click ▸ Launch with…** picks other entries to start alongside a game — a tracker
with Valorant, a mod launcher with Minecraft. The tile then reads `+1 app`, and one click
starts the lot.

<img src="docs/screenshot-companions.jpg" width="900" alt="The Launch with dialog for VALORANT, with Valorant Tracker ticked at the top of the library list">

The game starts first, and a companion that fails is reported rather than allowed to stop
it. Companions are one level deep: a companion's own companions are not launched, which is
what makes a loop impossible to build rather than merely unlikely.

## How it finds things

| Source | Method |
| --- | --- |
| Steam | `libraryfolders.vdf` → each library's `appmanifest_*.acf` |
| Epic | `%ProgramData%\Epic\EpicGamesLauncher\Data\Manifests\*.item` |
| Xbox | `XboxGames` matched to app IDs from `Get-StartApps` |
| Riot | `RiotClientServices.exe --launch-product=…` |
| Folders | your `scan_roots`, gated by the executable heuristic below |
| Shortcuts | Start Menu `.lnk`/`.url`, conservatively filtered, runs last |
| Steam (owned) | `GetOwnedGames` with an API key, else the appids Steam cached art for |
| Epic (owned) | the account's library service, after `py epicauth.py` |

### The executable heuristic

A folder counts as a game **only if a plausible executable is found in it**.
Redistributables, uninstallers, crash handlers and console tools are rejected by name and
by parent directory; survivors are scored on name similarity to the folder, then depth,
then size.

That gate is load-bearing rather than a nicety. Clip recorders like Medal and ReLive
create a folder named after every game you play, sitting right beside real installs and
containing nothing but video. Without the gate each one becomes a phantom game that
cannot be launched.

If nothing is found at depth 4, one deeper pass at depth 6 catches Unreal-style repacks
that bury the binary at `…\Gameface\Binaries\Win64\`.

### Cover art

1. Steam's own cache — including the newer hash-subdirectory layout
2. Epic's own store art, for games from Epic
3. Steam's servers, by app ID. For non-Steam games the scan finds the ID by name; see below
4. SteamGridDB, if a key is set — this is what covers Riot titles, launchers and mod
   clients, which have no Steam app ID at all
5. A cover generated from the game's own artwork — the 256px icon inside the executable,
   the `.ico` a shortcut pointed at, or the tile art a Store package ships — centred on a
   gradient sampled from that icon
6. A generated lettered placeholder

Icons come out of the executable's PE resource directory rather than via PowerShell's
`ExtractAssociatedIcon`, which is capped at 32×32 and far too small to build a cover from.
Standalone `.ico` files are read the same way: the on-disk format is the same directory
the PE resource section keeps split apart, so a launcher-hosted app gets its *own*
artwork rather than its launcher's.

### Names and groups

A game from a bare folder is looked up on Steam by name. No key is needed. The sequel
number and every meaningful word have to agree, so "Subnautica" is never "Subnautica 2";
only spelling, short forms and edition words may differ. An exact match also corrects the
name (`FallGuys` → Fall Guys). A probable one, such as a one-letter typo, only supplies the
cover and is flagged for you to confirm.

Groups come from Steam's store tags, strongest first, two per game at most. By hand a game can
be in as many as you like. On the new page at `/new` you can mark favourites, make your own groups,
and rename, reorder or hide any group. A renamed mood keeps finding its games. Opening a game there
shows its art, hours, size and groups, starts it, and lets you give it a play status: Want to play,
Playing, Finished or Dropped. Pick for me chooses a game for you, from everything or from one group.

Its Settings cover what the panel on the main page does, plus the size of tiles and text for each screen,
and a short list of what may be wrong in the library. Games you own but have not installed, launchers and
tools are in All games, under Show.

**⚙ Settings → Review names, covers and groups** lists every installed game with what was
worked out, the doubtful ones first, and saves each correction as you make it.

## Configuration

Settings are written by the **⚙ Settings** panel; `config.json` is just where they land.
Copy `config.example.json` if you would rather write it by hand. It is gitignored.

Folders are detected rather than typed: it enumerates your drives, reads Steam's install
root from the registry, and counts how many subfolders of each candidate look like games.
Untick one to stop scanning it; **✕** removes the row outright, which is what you want for
a path that was a mistake rather than one you may re-enable. A detected folder that still
exists will be offered again next time either way.

<img src="docs/screenshot-settings.jpg" width="900" alt="The settings panel: detected game folders with game counts and a remove button, and the individual game folders list below">

### Games you do not own on Steam alone

**Steam.** A free key from [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey)
plus your 64-bit SteamID gives the real owned library, and needs Steam privacy set to
**Game details: Public**. Without a key the library is inferred from the appids Steam has
cached artwork for, which works but drags in DLC and delisted apps — so every candidate is
checked against the store and the verdicts are cached.

**Epic.** Epic keeps no offline record of what you own, so it needs a one-time sign-in:

```bat
py epicauth.py
```

This uses Epic's launcher OAuth flow, which is unofficial and unsupported — it is the same
approach [legendary](https://github.com/derrod/legendary) and Heroic use. It is entirely
optional; skip it and the Epic side stays install-only. Tokens live in `data/epic_auth.json`
and refresh themselves.

**Everything else.** Xbox/Game Pass, Battle.net, Riot, Rockstar and EA expose no ownership
API that can be read without per-launcher OAuth, so they are listed by hand in
`data/overrides.json` under `owned_games`.

## Fixing what it gets wrong

Everything the UI writes lands in `data/overrides.json`, keyed by game id, and survives
rescans. You can also edit it directly:

```json
{
  "folder:D--Games--Some Game": { "exe": "Bin\\SomeGame.exe" },
  "folder:D--Games--UE_4.26":   { "hidden": true },
  "folder:D--Games--Stray":     { "steam_appid": 1332010 },
  "folder:D--Games--Some Mod":  { "type": "tool" },
  "riot:valorant":              { "companions": ["manual:valorant-tracker"],
                                  "groups": ["Competitive"] },

  "extra_games": [
    { "id": "manual:example",
      "name": "A Game The Scanners Cannot See",
      "exe": "D:\\Games\\Bundle\\Sub Game\\Game.exe",
      "args": ["-windowed"] },
    { "id": "manual:valorant-tracker",
      "name": "Valorant Tracker",
      "url": "https://tracker.gg/valorant" }
  ]
}
```

An entry may also carry `icon`, a path to a `.ico` or a binary to take the cover from
when the launch target's own icon is the wrong one. **+ Add** fills it in from a shortcut.

`extra_games` is what **+ Add** writes, and it is still the place to add a title by hand —
useful for bundles where several games share one folder, so only one is detected
automatically. `exe` may be relative to the game's install folder or absolute, `args` is
optional, and `url` replaces `exe` for a protocol or web link. The id is generated from
the name when the entry is created and then frozen: renaming does not move it, so playtime
and cover art survive. Removing an entry and adding it again under the same name gets its
playtime back.

`type` is `game`, `launcher` or `tool`. `groups` replaces the automatic groups, and an empty
list means none. `own_groups` lists the groups you made that a game is in, and `favourite` is
`true` for a favourite. The reserved key `groups` beside `extra_games` holds the groups themselves:
their order, names and which are hidden. It is easier to change those on the page.

`"logo": false` shows a game's name as text on the new page, for a logo that is wrong.

`companions` lists the ids of entries to launch alongside a game. A hand-written one may
name anything; the picker in the UI only offers what is installed.

## Playtime

Every installed game is counted while it runs, whether it was started here, from Steam, from
another launcher or from the desktop. Every 15 seconds the dashboard asks Windows which
programs are running and matches them to games by full path. Any program inside a game's own
folder counts for that game, apart from launchers, crash handlers and similar helpers.

- A session starts when Windows says the program started, so a game that was already open
  counts in full, and restarting the dashboard during a game changes nothing.
- Time the PC spends asleep is not counted, and neither are sessions under 30 seconds.
- Launchers, tools and anything used under **Launch with** are not counted. An app added by
  hand is a game unless its `type` says otherwise.
- When two entries share one program, it counts only if you started one of them from here.
- Minecraft counts while it runs on the Java that the Minecraft, Modrinth or CurseForge
  launcher installs for it.

For Steam games, Steam's own lifetime hours are read from its files on this PC, adding up
every account that has signed in here. Steam already counted the sessions the dashboard saw,
so only time after Steam's last-played time is added on top. Steam's files are never written.

If the wrong program was found for a game outside its own folder, fix it with **Pick
executable**. Games played while the dashboard is not running can only be known from Steam.

## Security

The server binds `127.0.0.1` only and has no authentication, because it can start
arbitrary executables. **Do not change the bind address and do not put it behind a tunnel.**

Loopback is not a boundary against your own browser, though: any page you have open can
send requests to `127.0.0.1`. So every request is checked for a matching `Host` header
(which blocks DNS rebinding), a same-origin `Origin` when one is present, and
`Content-Type: application/json` on POST — the last is what forces a CORS preflight that a
cross-origin page cannot pass. An executable *corrected* over HTTP must resolve inside
that game's own install folder, and cover art is verified by magic bytes rather than file
extension, so the art endpoint cannot be turned into a file reader.

Adding a game by hand is the one route that names a program the dashboard has never seen,
which is the entire point of the feature — so it is fenced rather than forbidden. The
target must already exist on disk and be a `.exe`, `.lnk` or `.url` outside the Windows
directory, or a link whose scheme is on a fixed list. That narrows what a bug in the
request guard would be worth. It is not itself the boundary; the guard is.

A hand-edited `data/overrides.json` is deliberately *not* subject to those limits: that
file is already trusted, and the constraint belongs at the HTTP boundary.

If you find something, please open an issue.

## Development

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

See [ARCHITECTURE.md](ARCHITECTURE.md) for how the pieces fit and which invariants matter,
and [CONTRIBUTING.md](CONTRIBUTING.md) before opening a PR.

## Layout

```
dashboard.pyw   entry point (pythonw: no console window)
install.py      icon + Start Menu shortcuts
detect.py       works out where this machine keeps its games
server.py       HTTP server, 127.0.0.1 only
view.py         how the new page looks: sizes, hints, sound (data/view.json)
scan.py         runs scanners, merges, dedupes, applies overrides
scanners/       steam, epic, xbox, riot, folders, shortcuts, owned_steam, owned_epic
exefind.py      the executable heuristic
titles.py       decides whether two titles are the same game
storeinfo.py    what Steam knows: app ID, title, cover address, tags
groups.py       moods, which tags lead to them, and your own groups
art.py          cover art resolution
pictures.py     originals for the new page's pictures, and checks on the prepared ones
msstore.py      cover and wide art from the Microsoft Store
peicon.py       largest icon out of a PE binary, and PNG encode/decode
epicauth.py     one-time Epic sign-in
playtime.py     which game is running, and its sessions
processes.py    lists running programs through the Windows API
steamhours.py   the hours Steam already counted
vdf.py          Valve KeyValues parser
winpath.py      Windows/WSL path translation
winshell.py     PowerShell bridge
web/            index.html, app.js, review.html, review.js, style.css
web/new/        the new page, still being built, at /new
tests/          unittest suite, no external dependencies
data/           generated: library.json, overrides.json, art/, tokens (gitignored)
```

## License

GPL-3.0. See [LICENSE](LICENSE). The Archivo font in `web/new/fonts/` is under the SIL Open Font
License, see [OFL.txt](web/new/fonts/OFL.txt).
