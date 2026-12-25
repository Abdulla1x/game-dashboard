# Game Dashboard

One place to see and launch every game on a Windows PC — Steam, Epic, Xbox, Riot, and the
loose folders that belong to no launcher at all — with real cover art for all of them.

**Pure Python 3 standard library.** No pip install, no npm, no build step, no service in
the cloud. It runs a small HTTP server on `127.0.0.1` and opens a browser window at it.

<img src="docs/home.jpg" width="900" alt="The home screen: a large tile for the game to continue, five recent covers, buttons for All games, Favourites, Pick for me and Stats, and a shelf of covers for each group">

The games in the pictures on this page are made up.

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
once: open **Settings** (F2), choose **Game folders** and tick the ones it detected. To see what
it would find before installing anything:

```bat
py detect.py
```

**Requirements:** Windows 10 or 11, Python 3.8+, and PowerShell (used for Start Menu
shortcut targets, Xbox app IDs, and icon rendering). That is all.

## Using it

It works with a mouse, a keyboard or a controller, at a desk or on a TV.

| To do this | Keyboard | Xbox | PlayStation |
| --- | --- | --- | --- |
| Move | Arrow keys | D-pad or left stick | D-pad or left stick |
| Open | Enter | A | Cross |
| Back | Backspace or Escape | B | Circle |
| Search | Just type, or `/` | Y | Triangle |
| Favourite | Space | X | Square |
| Next group or letter | PgDn, PgUp | RB, LB | R1, L1 |
| All games | End | RT | R2 |
| Groups | Tab | LT | L2 |
| Pick for me | Home | View | Create |
| Settings | F2 | Menu | Options |

- **Home** starts with the game to continue and your recent games. Below that is a shelf for each
  group.
- **All games** can show one group, one play status, the games you own but have not installed, or
  launchers and tools. Sort it by name, last played, hours or size.
- **A game's page** shows its art, hours, size and groups. Play is selected when it opens, so
  pressing Enter twice on a cover starts the game.
- **More**, on that page, has what is needed once in a while: Launch with, choose the program,
  rename, cover, Steam match, open folder, kind, hide, and uninstall.
- **Cover** shows the covers Steam, the Microsoft Store and SteamGridDB have for the game's name, or for
  any other name you type. SteamGridDB has by far the most, and needs a free key under
  **Settings → Accounts**. You can also use a picture of your own.
- **Groups that fill themselves**: a group can take its games from other groups, hours played, last
  played, size and play status, and follows by itself when something changes. See
  [Names and groups](#names-and-groups).
- **Themes**: five looks under **Settings → Theme**. Black is for a TV in a dark room.
- **Play status** is Want to play, Playing, Finished or Dropped.
- **Pick for me** chooses a game for you, from everything or from one group.
- **Stats** shows what you play most, how much over time, on which days and at what time, and what has been
  lying around. See [Stats](#stats).
- **Installing** a game you own asks once more and then hands the download to its store.
- **Settings → Free up space** lists your games by size, with the free space on each drive. See
  [Uninstalling](#uninstalling).

<img src="docs/all-games.jpg" width="900" alt="All games, with buttons to choose what to show and how to sort it, and letters along the side to jump to">

<img src="docs/game.jpg" width="900" alt="The page of one game: its name, hours, last played, size and groups on the left, the art on the right, and buttons for Play, Favourite, Play status, Groups and More">

<img src="docs/pick.jpg" width="900" alt="Pick for me with the chosen game in the middle, and buttons for Play, Pick again, Open its page and Pick from">

### Stats

<img src="docs/stats.jpg" width="900" alt="Stats of a year: hours, days, the longest session and the busiest day, the most played games with a bar for each, and hours per month">

Choose the last 7 or 30 days, a year, or all time. Press a month to see its days, and a day to see its games.
**Your year** is a summary to step through, page by page.

<img src="docs/your-year.jpg" width="900" alt="A page of the yearly summary: the most played game with its logo, its hours, sessions and days, over its art">

The numbers come from the sessions the dashboard sees while it is running. It says where they stop:

- Until 24 December 2026 only games started from the dashboard were counted. Those hours have a darker colour.
- Steam's totals have no dates, so they are only in **All time**.
- Months from before the first session say "not counted yet".

### Uninstalling

The dashboard never deletes anything itself. After asking twice, it hands the game to whatever
can uninstall it:

| Game from | What happens |
| --- | --- |
| Steam | Steam asks and uninstalls it |
| Epic | Your Epic library opens, because Epic has no link for uninstalling one game |
| Xbox app | Windows opens the page of that app, with its Uninstall button |
| Anywhere else, with an uninstaller Windows knows | That uninstaller starts |
| Anywhere else, without one | Its folder opens. Saves may be in there, so look before you delete it |

An uninstaller only counts when Windows has it on record for that exact folder. A game that was
moved or copied has none, even when Windows still lists the old place.

### Adding something the scanners cannot see

**Settings → Add a game or app** takes a path and a name: a path to a `.exe`, a `.lnk` or `.url`
shortcut, or a link like `steam://rungameid/570` or `https://tracker.gg/…`. Arguments are
optional, and unticking **Show in the library** keeps it out of the lists, which is what you want
for a helper you only ever launch alongside something else.

That covers the things no scanner will ever reach: a launcher living in `%LOCALAPPDATA%`,
one game inside a bundle folder where only the other was detected, or a tracker the Start
Menu scanner deliberately filters out.

A `.lnk` is resolved as you add it — **target, arguments and icon**. That matters more
than it sounds: a launcher-hosted app puts its identity in the arguments and ships its
artwork as a loose `.ico`, so Overwolf's Valorant Tracker shortcut is
`OverwolfLauncher.exe -launchapp <id>` with its own icon file. Read only the target and
you get plain Overwolf, wearing the Overwolf logo. Anything you type in **Arguments** is
appended to whatever the shortcut already carried.

### Launching more than one thing

**More → Launch with** picks other entries to start alongside a game, such as a tracker or a mod
launcher. After that, Play starts the lot.

<img src="docs/launch-with.jpg" width="900" alt="The Launch with menu at the side of a game's page, with two apps ticked">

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

Groups come from Steam's store tags, strongest first, two per game at most: Story, Competitive,
Multiplayer, Friendslop, Racing & driving, Chill & building, Survival, Souls games, and Rhythm &
aim. By hand a game can be in as many as you like. You can make your own groups, and rename,
reorder or hide any group. A renamed mood keeps finding its games.

**Groups → New group** offers three ways to make one:

- **Choose the games** yourself.
- **Combine groups.** The new group shows every game of the ones you tick. Those stay as they are,
  and a game that joins one of them later turns up here too.
- **Fill it by rules.** Take games by group, hours played, last played, size and play status. A game
  has to fit every rule you set, and the covers below change as you set them.

**Rules** on a group's page changes them later. What you add or take out by hand always wins over the
rules. **Stop filling by itself** keeps the games that are in it and turns it into an ordinary group.

**Settings → Check the library** lists what may be wrong, such as a Steam match that is only
probable or a game without a real cover, with what to do about each.

## Configuration

The **Settings** screen writes `config.json`. Copy `config.example.json` if you would rather
write it by hand. It is gitignored. Every change there saves at once. How the page looks, such as
the size of tiles and text on each screen, is kept apart from it in `data/view.json`.

Folders are detected rather than typed: it enumerates your drives, reads Steam's install
root from the registry, and counts how many subfolders of each candidate look like games.
Untick one to stop scanning it.

<img src="docs/settings.jpg" width="900" alt="The Settings screen, with rows for sound, adding a game, checking the library, groups, hidden games and game folders">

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

What you change about a game lands in `data/overrides.json`, keyed by game id, and survives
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
when the launch target's own icon is the wrong one. **Add a game or app** fills it in from a shortcut.

`extra_games` is what **Add a game or app** writes, and it is still the place to add a title by hand —
useful for bundles where several games share one folder, so only one is detected
automatically. `exe` may be relative to the game's install folder or absolute, `args` is
optional, and `url` replaces `exe` for a protocol or web link. The id is generated from
the name when the entry is created and then frozen: renaming does not move it, so playtime
and cover art survive. Removing an entry and adding it again under the same name gets its
playtime back.

`type` is `game`, `launcher` or `tool`. `groups` replaces the automatic groups, and an empty
list means none. `own_groups` lists the groups you made that a game is in, and `favourite` is
`true` for a favourite. The reserved key `groups` beside `extra_games` holds the groups themselves:
their order, names, which are hidden and the `rules` of one that fills itself. `left_out` lists the
groups a game was taken out of although it fits. It is easier to change all of this on the page.

`"logo": false` shows a game's name as text, for a logo that is wrong.

`cover` is what the cover picker saved. An address from anywhere but Steam, the Microsoft Store and
SteamGridDB is ignored. `art` is the path of a picture of your own, and wins over it.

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

If the wrong program was found for a game outside its own folder, fix it with **Choose
the program** under More. Games played while the dashboard is not running can only be known from Steam.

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

Uninstalling takes a game's id and nothing else. The command comes from Windows' own list each time,
and is never sent to the page. The cover picker works the same way: the page gets short keys, and
only a key the server handed out leads to a picture, on a fixed list of hosts.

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

## License

GPL-3.0. See [LICENSE](LICENSE). The Archivo font in `web/fonts/` is under the SIL Open Font
License, see [OFL.txt](web/fonts/OFL.txt).
