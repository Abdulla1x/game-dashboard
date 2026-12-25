# How it finds games

[Back to the README](../README.md)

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

## The executable heuristic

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

## Names

A game from a bare folder is looked up on Steam by name. No key is needed. The sequel
number and every meaningful word have to agree, so "Subnautica" is never "Subnautica 2";
only spelling, short forms and edition words may differ. An exact match also corrects the
name (`FallGuys` → Fall Guys). A probable one, such as a one-letter typo, only supplies the
cover and is flagged for you to confirm.

**Settings → Check the library** lists what may be wrong, such as a Steam match that is only
probable or a game without a real cover, with what to do about each.

Which group a game goes in is decided by the same lookup. See [Groups](using.md#groups).

## Cover art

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
