# Architecture

Notes on how this fits together, and on the decisions that were expensive to get right.
If you are changing something here, the reasoning matters more than the code.

## Constraints

**Standard library only.** No pip, no npm, no build step. The whole point is that it runs
from a double-clicked shortcut on a machine with nothing installed but Python. If
something seems to need a dependency, there is almost always a stdlib or PowerShell route.

**Loopback only, no auth.** The server starts arbitrary executables. It must never be
reachable from the network, and the bind address is not a configurable setting.

**`data/` is generated and gitignored.** It holds a full inventory of the user's installed
games with file paths, downloaded cover art, and — if Epic sign-in is used — a live OAuth
refresh token. All of it rebuilds from a scan.

## The pipeline

```
detect.py ──▶ config.json ──▶ scan.py ──▶ data/library.json ──▶ server.py ──▶ web/
              (where games      (scanners,                       (HTTP,
               live)             merge, dedupe,                    art on demand)
                                 overrides)
```

`scan.py` runs each scanner in priority order, merges the results, dedupes twice, applies
`data/overrides.json`, adds what Steam knows about each game, and writes `library.json`. The server reads that file, serves it as
JSON, and resolves cover art lazily per tile.

Scanners are deliberately independent and best-effort: each is wrapped so a failure prints
and yields `[]` rather than taking the scan with it. One broken launcher must not cost you
the rest of your library.

## Windows paths, tested from WSL

Production is Windows Python. Development often happens from WSL. `winpath.py` bridges
them: scanners speak **Windows** paths canonically — that is what gets stored and handed
to launchers — and call `winpath.native()` only when they actually touch the disk.

The two environments do not agree, so **verify on Windows before calling anything done.**
`Get-StartApps` only resolves Xbox app IDs in the Windows context, so a WSL run reports one
fewer game and a WSL-only pass will silently miss that.

This split has bitten before. `exefind._walk` measured directory depth by counting `/`,
which is correct for the WSL form and useless for the Windows one — every path measured as
depth 0, the depth limit never fired, and each game folder was walked to the bottom.
Anything that inspects a path's *shape* has to handle both separators.

## The executable heuristic (`exefind.py`)

A folder is a game only if a plausible executable survives. Reject lists by parent
directory and by filename, then scoring on name similarity, depth, and size. A deeper
retry at depth 6 runs only when the normal depth-4 pass finds nothing, because scanning
that deep everywhere is slow and noisy.

The gate is load-bearing. Clip recorders create a folder per game containing only video,
sitting right beside real installs; loosen the gate and each becomes a phantom game. Tune
the reject lists when a new game picks the wrong binary — and add a case to
`tests/test_exefind.py`, which builds its own trees rather than asserting against whatever
happens to be installed.

`quick_probe()` is a separate, bounded version used only by setup detection to *count*
likely games. `pick()` stays the authority on what a game actually is. Running `pick()`
across every folder on every drive takes minutes, because each miss is re-walked at depth 6.

## Folders of games, launchers and moves

- **A folder that holds several games has to be its own scan root.** Scanned from above it
  looks like one game, claims everything below it, and the rest vanish. Setup detection
  offers such folders but never splits one by itself: a trilogy shipped in a single folder
  has exactly the same shape. A folder that is, or contains, a scan root is never a game.
- **An existing shortcut outranks the executable heuristic.** It knows which games have to
  start through a launcher. If the shortcut is dead because the game moved, the path below
  the game's own folder name is tried in the new place. `launch` is then the launcher while
  `exe_name` stays the game's binary, because playtime follows `exe_name`.
- **A folder game's id is its path, so a move makes a new id.** `carry_moved` in `scan.py`
  copies the old settings across and records `previous_ids`, and playtime is summed over
  those ids when it is read. `playtime.json` is never rewritten by a scan, since the running
  server holds it in memory and would write its own copy back over the change.

## Dedupe

The same game reaches the merge from two sources constantly. It happens twice:

1. **By path containment, in both directions.** A launcher may install to a subdirectory of
   a folder the folder scanner also sees, so the parent case matters as much as the child.
2. **By normalised name**, with a source ranking that prefers launcher-backed records over
   bare folders — they carry better metadata and start the game the way it expects.

Owned-but-not-installed records are collected *after* everything on disk has been claimed,
so they can only ever add. An owned record must have no `install_dir` and must carry an
install URL; installed always outranks owned.

## Names, types and groups (`scan.enrich`)

Runs after `apply_overrides`, so a corrected appid is what gets looked up and nothing set by
hand is replaced. `found_name` and `found_appid` keep what the scanner saw.

- **`titles.compare` is not a similarity score.** It was once, and "Subnautica" scored a
  perfect match with "Subnautica 2". Numbers and meaningful words must agree outright.
  Loosen it and wrong covers come back; an icon card is always better than a wrong cover.
- **"exact" and "likely" are different promises.** Only an exact match may rename a game.
- **Unreachable is not "no such game".** `storeinfo.match` leaves out a name it could not
  look up and returns appid 0 for one Steam does not have. Only the second is cached, and
  only the second may cost a game its saved cover.
- **Search results include soundtracks and add-ons**, so a hit counts only when `GetItems`
  says it is a game.
- **A match can reveal a duplicate.** A folder game has no appid until now, so
  `drop_owned_copies` runs afterwards to remove its not-installed twin.
- **`scan.SCHEMA`** goes up when records gain a field the UI needs. The server rescans when
  the saved library is older.

## Groups and favourites (`groups.py`)

Everything chosen is in `overrides.json`, so a scan re-applies it like any other correction:

```json
"groups": [{"name": "Story"}, {"name": "Party", "mood": "Friendslop"},
           {"name": "Weekend picks", "colour": 0}, {"name": "Survival", "hidden": true},
           {"name": "Short ones", "colour": 1, "rules": {"groups": ["Story", "Party"], "size": "under5"}}],
"steam:123": {"favourite": true, "groups": ["Story"], "own_groups": ["Weekend picks"],
              "left_out": ["Short ones"], "status": "finished"}
```

- **The list is the order, the names and what is hidden.** `settle` adds the moods that are
  missing, so no list at all means the nine moods as they are.
- **A renamed mood remembers its `mood`.** A record keeps the automatic moods in `moods`, and
  `resolve` turns them into today's names. Renaming and deleting also rewrite the name in every
  game's rule, including games on a drive that is not connected.
- **Own groups are kept apart from moods.** In one list, adding a game to an own group would
  freeze its automatic moods, and "Use the automatic groups" would throw it out again.
- **An own group keeps its colour number**, so no change to one group recolours another.
- Moods can be hidden but not deleted. Deleting an own group never removes a game.
- **`config.OVERRIDES_LOCK` is held from reading `overrides.json` to writing it.** Without it, two
  quick changes, or a change during a scan, lose one of the two. A scan's result is placed in its
  groups again when it arrives, because it started from older choices.
- **A broken `overrides.json` is never written over.** A change is refused until the file is repaired.

**Groups that fill themselves.** The server checks and keeps the rules (`RULES`), the page works out
which games fit (`fillGroups` in `web/rules.js`). Hours, hearts and status change on the page first, so
a group follows at once, and the server needs the result for nothing.

- **A game has to fit every rule**, and no rules at all (`{}`) fit nothing. `rules` missing or `null` is
  an ordinary group. Combining is a group whose only rule is `groups`.
- **By hand always wins**: `own_groups` adds a game whatever the rules say, `left_out` keeps it out. The
  record a page gets has the filled groups in `groups` and what the server sent in `chosen`.
- **A source that is deleted leaves an empty list**, which fits nothing. Dropping the rule instead would
  let every game in.
- **No circles.** `set_rules` refuses a group that would take from itself, also through others, and
  `settle` repairs one from a hand edit. `fillGroups` relies on this to do sources first.
- Renaming and deleting a group cover `rules.groups` and `left_out` too.
- "Last 30 days" depends on the day, so the day is part of what `takeAnswer` compares.
- `web/rules.js` imports nothing, because `library.js` needs it while the page is still loading.

`POST /api/games` changes many games at once: `{ids, favourite, add, remove}`. `POST /api/groups`
makes, renames, deletes, hides and orders groups, sets rules, stops filling (`stop`, with the ids to
keep) and forgets what was done by hand (`forget`). Both only accept ids that are in the library
and groups that exist. `/api/games` sends the groups as `group_details`.

## Cover art (`art.py`)

The fallback chain is in [docs/finding-games.md](docs/finding-games.md#cover-art). Some things are easy to break:

- **Steam has two cache layouts** — files directly under the appid directory, and newer
  builds nesting each file in a hash-named subdirectory. Missing the second sends installed
  games to the network and then to a blurry icon.
- **Newer games have a hash in their cover address**, so it cannot be built from the appid.
  `GetItems` supplies it; the old address pattern is only a fallback.
- **A card or placeholder is a stand-in.** `art_sources.json` records what had been tried
  when it was made. When that changes (a new match, Epic art, a SteamGridDB key) the real
  cover is looked for again. Without it, saving a key changes nothing.
- **The version in the image address covers the sources as well as the file**, because the
  browser only asks again when the address changes. `0-` at the front means nothing was
  saved yet, and those responses are never cached.

`peicon.py` reads the largest icon out of a PE binary with `struct` and `zlib`, because
PowerShell's `ExtractAssociatedIcon` only ever returns 32×32. It handles both icon
flavours: modern PNG entries pass through, older bottom-up DIBs are re-encoded — note the
stored height is doubled to cover the AND mask.

A game with no cover gets a generated full-bleed 2:3 card tinted from its icon's dominant
colour, kept off both ends of the luminance range so near-black and near-white icons do
not produce flat grey cards.

## Prepared pictures (`pictures.py`, `web/`)

The page needs a small cover, a wide scene, a trimmed logo and a page colour for every
installed game. What is not an installed game (`_kinds`) only gets the cover, and the page asks for
those last. The standard library cannot resize an image, so the work is split. The server
finds the originals, a worker in the page prepares them, and the server checks and stores the
results in `data/pictures/`. `/pictures.html` is a plain test page that shows them all.

A worker, rather than PowerShell's imaging, because the browser already scales well, writes WebP
and runs on every system the tests run on. It draws on the processor (`willReadFrequently`), so it
does not compete with the page's own animation for the graphics card.

- **The server decides what is due.** `stamp` hashes everything a picture could be made from, plus
  `RECIPE`. A picture is due when its stamp is out of date, so a second start prepares nothing.
  Raise `RECIPE` when the worker's output changes. An upload names the stamp it was made from, and
  an outdated one gets a 409.
- **Stand-ins are looked for again after a week.** A failed request is never stored as "no art":
  `storeinfo.download` returns None only when the server said there is no such file, and raises
  `Unreachable` otherwise.
- **A newer Steam logo has a hash in its address.** Steam's disk cache uses the same hash as a
  folder name, which is how the double-size logo is found. `GetItems` does not give logos.
- **The automatic path in `msstore.py` never searches by name.** It has a short fixed list of products, and finds Xbox
  games by their package name. A wrong picture is worse than none.
- **A logo is used only when it can be read on the dark page.** At least 80% of its width must have
  something at 3:1 contrast, its brightest quarter must reach 4:1, and it must not be a full photo.
  Average darkness does not work as a rule, because the soft shadow around a good logo counts as
  dark. `"logo": false` in a game's rule covers what no rule can see, such as a logo that reads as
  another name.
- **A hidden game keeps its pictures but asks for none**, so its page does not go blank when it is
  hidden, and showing it again costs nothing.
- **Uploads are the only route that writes files from request data.** `POST /api/picture` passes
  `_guard`, then `pictures.keep` checks a known game id, one of three kinds, strict base64, a whole
  still WebP of the agreed size, and facts that are numbers in range. File names are a hash of the
  game id plus the kind, so nothing in a request can choose one.
- **A body over the limit gets a 413 and a closed connection.** Left unread on a kept-alive
  connection, its bytes would be taken for the next request.

## The page (`web/`)

`/new`, where this page was built, leads to `/` with a temporary redirect, because a browser never forgets a
permanent one. **The shortcut has to open the bare address**: the taskbar recognises the window by it.

DESIGN.md says how
it looks and behaves; this is what the code relies on.

| File | Job |
|---|---|
| `main.js` | Starts the page, asks `/api/games` for news, feeds the picture worker |
| `library.js` | Turns the answer into games and groups. Everything drawn comes from here |
| `screens.js` | Home, All games and the menus, as bands of tiles |
| `group-screens.js` | The board, a group's page, adding games, editing groups |
| `rules.js`, `rules-screen.js` | Which games fit a group's rules; setting them, and combining groups |
| `settings-screens.js` | Settings, game folders, accounts and keys |
| `library-screens.js` | Adding and editing an entry, and Check the library |
| `typing.js`, `search.js` | The search screen, the keys on the screen and naming; what matches and in which order |
| `game-page.js`, `game-actions.js` | The page of one game, and what is under More |
| `covers.js` | Choosing a cover |
| `space.js` | Free up space, and the Uninstall button |
| `stats.js`, `year.js` | Stats and its bars; the yearly summary, which draws the same numbers |
| `start-game.js` | Starting a game: waiting, started, or the error |
| `pick.js` | Pick for me: what may come up, the covers that run past, the choice |
| `sounds.js` | The menu sounds, made in code |
| `menus.js` | The menu at the side, from a function that returns its rows |
| `motion.js` | Opening a game out of its cover, turning that round, and the start screen |
| `changes.js`, `ask.js` | Every change: shown at once, then saved. One way to ask the server |
| `engine.js` | `View`: positions, which tiles exist, where a direction leads |
| `tiles.js` | How a tile looks: one function makes it, one brings it up to date |
| `navigate.js` | Which screen is showing, and what each action does |
| `input.js`, `controllers.js` | Keys, mouse, controllers, and holding a direction |
| `bar.js`, `sizes.js`, `choices.js` | Hints and messages; desk, couch and scaling; what is remembered |
| `themes.js` | The list of themes, and showing one |

- **Positions are numbers.** A layout function only calls `band()` and `add()`. A move never asks
  the browser where something is, which is what keeps it under 2 ms with 300 games.
- **An update never rebuilds.** `layOut` works out all positions again, then gives each band and
  tile the element it had, by key. `tile.look` says what can be seen on it. When that differs,
  `updateTile` sets only the parts that changed. **Anything new that is drawn has to be in
  `visibleParts` (`library.js`)**, or a change to it goes unnoticed.
- **`library.games` holds installed games only**, so Home, groups, counts and Pick for me need no exceptions.
  `library.absent` and `library.tools` hold the rest, and `gameOf` finds all of them. `isMine` says whether
  something can have a heart, groups and a play status.
- **How the page looks is in `data/view.json`** (`view.py`, `/api/view`), apart from `config.json`, because
  that one holds the keys and saving it scans. The page sends only what changed, so two windows do not undo
  each other. `choices.js` loads it before anything is drawn, and takes over what a browser kept before.
  Without `/api/view`, which is a server from before it, the browser keeps it.
- **A theme is five variables on `#stage`** (`style.css`), chosen by `data-theme`, so nothing is laid out or
  drawn again. A colour that has a meaning is not one of them. The list of names is in `view.py`,
  `choices.js` and `themes.js`; `test_themes.py` compares them and measures the contrast in each.
- **`layoutOf` makes the numbers for one tile and text size** and keeps them. Its `sizes` is part of `geometry()`,
  which is how a kept screen notices the change.
- **Keys must be stable and unique:** `prefix:game id` for games, the group's name for shelves.
- **What you look at stays put.** `_anchor` remembers where the selected tile was on screen, and
  `_holdPlace` scrolls to match when something above it came or went.
- **One direction is held at a time, with one step per beat and no queue.** An update that arrives
  meanwhile runs between two steps. Losing the window or the controller lets go of everything.
- **While another window is in front, the page stops asking for frames**, so it costs a running
  game nothing.
- **`onHold` pauses the picture worker** from the press until the release.
- **A change is drawn first and saved after**, one at a time and in order. An answer to `/api/games`
  asked for before or during a change is thrown away, because it would undo the change on screen.
  When saving fails, the page says so and loads what is really saved. Making and renaming a group
  wait for the server, because it can refuse the name.
- **A screen can give two actions its own meaning** with `view.onFavourite` and `view.onSearch`:
  delete and space on the keys, tick while adding games. A screen with a `typing` gets the letters.
- **A game's page keeps an id, never a game.** Each layout looks the game up again with `gameOf`,
  which also finds hidden games. `closeGone` closes the page when the id is gone.
- **The larger movements are the browser's own animations** (`motion.js`). Back pauses them where they
  are and animates to the start from there. `view.opening` keeps the screen behind visible
  meanwhile, and a page on its way out is out of the stack already, so it cannot be in the way. When the
  window changes size, the way back is not known any more and the page only fades.
- **`view.onAnyPress` uses up a press**: any key, direction, button or click ends the start screen and
  does nothing else. It returns false while there is an error to answer.
- **Starting does not go through the queue of changes.** It can wait minutes for Windows' permission
  window, and nothing else may wait for that. One start at a time. If its screen was closed, an error
  comes as a message.
- **Pick for me is chosen before it is asked for.** `dealAhead` picks the game and loads its covers when
  there is time, and `isGood` checks at the press that it can still be shown. The covers are put on the
  screen once per run and are not part of the layout, so an update cannot disturb them.
- **`back` is silent, `goBack` is a press on Back.** `open` plays `view.sound`, or the open sound. A new screen
  needs nothing else, unless it closes itself.
- **The audio is made in a quiet moment after the start** (`makeAhead`) and stays off until the first press. Making
  it holds the page up for 30 to 50 ms, or longer when Windows' audio is asleep. If a press comes first, it is made
  just after that press is drawn. Everything asked for meanwhile waits in `waiting`, at most 200 ms. It rests while another window is in front.
- **A guess is never saved as a choice.** The Steam number, name and path are only sent when they are
  different from what was there.
- The modules import each other. That works because they only use each other's functions later, never
  while loading. Keep it that way.

The checks (`tests/new_page.py`, `tests/checks/`) run inside a real browser against the real server
with made-up games. **No check can start or uninstall a game, open a folder or go online:** `serve` in
`tests/new_page.py` replaces all of that with fakes that work, fail, or are slow and get declined. The browser is told to
allow motion, because it follows the Windows setting otherwise, and it is muted. `py tests/new_page.py` serves the same library to look at by hand.

## Settings and scans

- **A scan claims its turn** (`_claim_scan`). A change that arrives during a scan may have come too late for it,
  so it sets `again`, and one more scan follows. Without that, ticking two folders quickly lost the second.
- **Only a change that a scan could notice starts one.** The port and the browser do not.
- **`/api/detect` is cached, but which folders are in use is not.** An outdated answer would show a folder in use as
  unticked, and saving that would drop it.
- **A `config.json` that does not parse is never written over**, as with `overrides.json`: it holds the keys.
- **JSON files are read and replaced under one lock** (`config._files`). Windows refuses to replace an open file and to
  open one that is being replaced, and `config.load` answers that with the defaults.
- **`checked` in a game's rule** is what "Leave it" was said to in Check the library: `group`, `cover` or
  `missing`. A Steam match is settled by saving its app ID instead, which makes it `pinned`.
- **JSON answers are `no-store`**, so nothing about keys ends up in the browser's cache on the disk.

## Playtime (`playtime.py`, `processes.py`, `steamhours.py`)

The tracker looks at everything that is running, so it no longer matters who started a game.
What keeps the numbers honest:

- **The path decides, not the name.** `Library.owners` tries the game's own program, then the
  deepest library folder holding it. A name alone counts only when Windows will not give a
  path and exactly one entry has that name. Unclear means not counted.
- **Launchers and tools stay in the lookup** even though they are never counted. That is how
  a tool installed inside a game's folder claims its own process.
- **The scan's program is often only a starter.** Fortnite, Marvel Rivals and Riot games run
  as something else in the same folder, which is why the folder counts, minus helpers.
- **The start time comes from Windows.** Open sessions live in `data/playing.json`, and after
  a restart one continues only if the running program is older than the last sighting.
- **A session never starts before that game's last recorded end** (`_begin`). This is what
  makes a crash between the two saves harmless. Record first, then forget.
- **`Tracker.playing()` gives the start of confirmed sessions only.** `/api/games` sends it as
  `playing_since`, and the page works out the time itself.
- **A failed listing is `None`, never an empty list**, and nothing is decided until the
  library has loaded. Either mistake would end every open session.
- **A long gap between looks is sleep**, and it splits the session.

Steam's total and the dashboard's sessions overlap. `steamhours.combine` lets Steam's total
stand for everything up to its last-played time and adds only what came after. The result is
worked out when it is read. `playtime.json` holds only what the dashboard saw itself, so
Steam's hours can never be added to it twice.

## Stats (`playstats.py`, `web/stats.js`, `web/year.js`)

`/api/stats` sends every period ready to draw, so the page adds nothing up and knows nothing about time zones.

- **`playtime.json` is only read here.** A test compares it byte for byte.
- **It is worked out once** and kept until a session is recorded, the library or Steam's hours change, or a new day
  begins. A year of sessions gives about 70 KB in under 10 ms.
- **Every session is cut at the full hours of the local clock** (`_pieces`). Days, months, weekdays and times of day are
  sums of the same pieces, so they always add up to the same total, also over midnight, New Year and a clock change.
- **`EVERY_GAME` is the first day on which every running game counted.** `partly` next to `seconds` is how much of a sum
  is from before it. The date is fixed in the code, because no version before it counted that way.
- **A bar says what it is**: `before` the first session, `counted`, or `after` today. Without that, a month nobody
  watched would look like a month without games.
- **Hours without dates never get into a period.** `all` comes from the hours the library shows, and has no bars.
- **Names outlive the library.** `remember_names` keeps name, kind and whether it was hidden in `data/played_names.json`
  before a scan replaces the library. A game that went before that file existed is "Removed game".
- **Sessions of a game that moved** are found through `previous_ids`, as everywhere else.
- **Stats is outside the library**, so a new answer redraws its screens with `drawAgain`. What is drawn of a game still
  comes from `gameOf`.
- **`rehearseStats` draws the screen once where nobody sees it**, when there is time after the start. The first drawing costs
  the browser about 13 ms and later ones 5.
- **A page of the summary is plain HTML** made from the answer, replaced only when it differs. Its one button is a tile, and
  `adjust` turns the page. `adjust` gets `held`, so that holding a direction turns one page and not all of them.

## One dashboard at a time (`alone.py`)

Two dashboards on one `data/` folder are two trackers writing the same sessions. Windows makes that easy
to do by accident: with `SO_REUSEADDR`, which Python's `HTTPServer` sets by itself, two programs can hold the
same port.

- **`serve` takes a lock, then the port, then starts the tracker.** Whichever is taken, the second one stops
  before it has written anything. The other order would let it write first.
- **The lock is on a file in `data/`**, so it also catches a second dashboard on another port. The system
  lets go of it when the process ends, also after a crash, so there is nothing to clean up.
- **The port is taken with `SO_EXCLUSIVEADDRUSE` on Windows**, and tried again for a few seconds, because a
  restart can come before the old one has let go.

## Choosing a cover (`covers.py`)

- **The page never sees or sends an address.** It gets a short key for each offer, and `/api/override` and
  `/api/covers/small` only accept keys that were handed out. Otherwise a request could make the server
  fetch anything.
- **`art.trusted` is asked again when the rule is applied**, so an address in `overrides.json` from anywhere
  else is ignored.
- **`cover` and `art` replace each other** in a game's rule.
- **`art._sources` includes the chosen cover only when there is one.** Adding an empty value would change the
  stamp of every game, and every picture would be prepared again. A test holds stamps from before.
- **A place that fails costs only its own offers**, and the page says which one it was.
- **`covers_named` in `msstore.py` may search by name, the automatic path may not:** here somebody looks at the
  picture before it is used.
- A chosen cover that cannot be found any more falls back to the automatic one.

## Uninstalling (`uninstall.py`)

- **The folder decides, never the name.** Windows keeps the entry of a game that was moved or copied, and
  starting that one removes another copy or nothing. The entry's folder has to be the game's folder or inside
  it, or the uninstaller itself has to be. An entry about a folder *above* never counts.
- **The one exception is Loading Bay**, which leaves the folder out. Its entry is matched by the exact title and
  only when it hands over by that launcher's own link.
- **Anything unclear opens Windows' list of apps**: two different uninstallers, one that is not there, or a
  command that is not a program with a full path, such as `msiexec`.
- **`/api/uninstall` takes an id.** The command is looked up again at that moment and never sent to the page,
  which only learns the kind (`steam`, `epic`, `xbox`, `loadingbay`, `windows`, `apps`, `folder`).
- **A Steam game is recognised by its id**, not by `steam_appid`, which can be corrected by hand for the cover.
- **Refused while the game runs**, and for launchers and tools, which would take their games with them.
- **Nothing says when an uninstaller is done**, so a thread looks every few seconds, for half an hour at most, whether
  the game's program is gone, and then scans once.

## The request guard

Binding `127.0.0.1` keeps the network out. It does **not** keep out the user's own
browser — any page they have open can send requests to loopback, and the same-origin policy
stops it reading the response, not sending the request.

So every request passes `_guard()`:

- **`Host` must match** the bound address, which is what defeats DNS rebinding.
- **`Origin`, when present, must be same-origin.**
- **POST must be `Content-Type: application/json`.** This is the load-bearing one: it is
  what forces a CORS preflight, and since no CORS headers are ever emitted, the preflight
  fails and the request never arrives. Without it, a POST is a "simple request" that gets
  sent regardless.

A CSRF token was considered and rejected. It would require templating `index.html` at serve
time, which breaks its ETag/304 path and adds a session concept to a stdlib server, and it
defends only against a bug in one of the three checks above. It offers nothing against
local malware, which can read the token off disk anyway.

**When adding a route:** anything that reaches the filesystem gets a validator, and values
that arrive over HTTP are validated at the boundary — not deeper in. A hand-edited
`overrides.json` may legitimately point anywhere; an HTTP request may not. Keeping that
distinction at the edge is what lets the documented hand-edit workflow stay permissive
while the network surface stays narrow.

### Manual entries move the trust boundary

Before **+ Add**, no HTTP request could cause a binary the scanners had not already found
to run. That is no longer true, and pretending otherwise would be worse than saying it.

`_v_target` is defence in depth around a feature whose entire purpose is to run a program
the dashboard has never seen; `_guard()` is what stops another origin reaching it at all.
The target must already exist on disk, carry a `.exe`/`.lnk`/`.url` extension, and sit
outside `%SystemRoot%` — one rule that rules out `cmd.exe`, `powershell.exe`, `mshta.exe`
and every other System32 binary worth borrowing, with no list to keep up to date. A URL
must match a scheme allowlist, which refuses `file:`, `javascript:`, `data:` and
`ms-msdt:` by construction.

Note the ordering inside the validator: a Windows drive letter is itself a syntactically
valid URL scheme, so `C:\Games\X.exe` parses as the scheme `c:`. The path branch has to be
tested first or every real path is classified as a rejected URL.

`shell:AppsFolder\<AUMID>` is the hand-edit/HTTP split in one line: `_blank_record`
supports the `shell` launch kind, and `_v_target` refuses the scheme. Launching any
installed Store app is real surface for no motivating case.

### A shortcut is three things, not one

`.lnk` targets are resolved when the entry is added rather than launched later: `Popen`
cannot run a `.lnk`, and storing the real binary is what gives the entry icon art and
playtime tracking. But `TargetPath` alone is not the app.

A launcher-hosted app — Overwolf, and every store client built the same way — puts the
app's identity in the **arguments** and its artwork in a **separate `.ico`**. Valorant
Tracker's shortcut is `OverwolfLauncher.exe -launchapp <app-id> -from-startmenu` with
`AppShortcutIcons\<app-id>.ico`. Read only the target and every Overwolf app collapses
into one entry called Overwolf, wearing the Overwolf logo. So `resolve_link()` returns
all three, arguments the user typed are appended to the shortcut's own, and `icon` lands
on the record as `icon_path`, which `art.resolve` prefers over `exe_path`.

`peicon` reads a standalone `.ico` for that reason. It is nearly free: the on-disk ICONDIR
is the same structure the PE resource directory keeps split apart, and the per-image blobs
are byte-identical, so only the container parsing differs.

### `/api/apps` is a separate route on purpose

`_override` refuses any id not already in the library, which is what keeps the reserved
list keys `extra_games` and `owned_games` unreachable — a dict written to one of those
breaks every later scan. `/api/apps` needs to write `extra_games`, so it cannot ride on
that route. Its rule is the mirror image: an update may only touch an id that is *already*
an entry in `extra_games`. That keeps `owned_games` and every scanner-found game out of
reach, and it gives the product rule — you may only remove what you added. Everything else
is Hide, because a rescan would bring it back anyway.

### Companion apps

One game, a list of other library ids, launched alongside it. Three things hold it up:

- **The game goes first.** It was what got clicked; a broken helper must never cost you it.
  A companion that fails is collected and reported, never raised.
- **One level, always.** `launch_companions` calls the launcher directly and never
  re-enters itself, so a cycle is impossible to build rather than merely unlikely. No
  visited-set is needed, and none should be added.
- **Companions are not tracked.** A helper left running all day would invent sessions for
  itself, so anything listed as a companion is left out of the count.

A companion id that no longer resolves is reported, not pruned: folder ids are
path-derived, so an offline drive makes a game disappear, and silently deleting the user's
configuration for that is worse than a skipped launch. `_v_companions` keeps an id that is
already stored for the same reason.

### `apply_overrides` only ever sets

It is written for freshly built records, so it sets derived fields — `hidden`,
`art_override`, `cover_chosen`, `companions` — and never clears them. `enrich` works the same way, and so do
`moods`, `groups`, `favourite`, `status` and `checked`. That is fine during a scan and wrong
on the in-place path `/api/override` uses to update the UI without rescanning: a cleared
rule left the last value stuck on the live record until the next scan, which is why Unhide
used to appear to do nothing. The route calls `scan.restore` before re-applying. Any new
derived field has to be undone there too. For a chosen program, `apply_overrides` first keeps what
the scan found in `found_program`, and `restore` puts it back.

## Where the fiddly bits are

- `scanners/shortcuts.py` runs last, fills gaps, and is deliberately conservative — the
  Start Menu is mostly not games, and its deny list is what keeps Office and editors out.
- `scanners/owned_steam.py`'s no-key fallback is noisy (DLC, adverts, delisted apps), so
  every appid is checked against the store and cached. Do not remove that filter.
- `scanners/owned_epic.py` queries the catalog per namespace, and a library spans dozens
  of them. Results are cached, because otherwise every scan is dozens of TLS handshakes.
- SteamGridDB's API lives on `www.steamgriddb.com`. There is no `api.` host.
- SteamGridDB disables itself for the rest of the run after its first failure, by design.
  Saving a new key clears that latch — otherwise a corrected key appears to do nothing.
