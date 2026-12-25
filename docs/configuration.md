# Settings and corrections

[Back to the README](../README.md)

The **Settings** screen writes `config.json`. Copy `config.example.json` if you would rather
write it by hand. It is gitignored. Every change there saves at once. How the page looks, such as
the size of tiles and text on each screen, is kept apart from it in `data/view.json`.

Folders are detected rather than typed: it enumerates your drives, reads Steam's install
root from the registry, and counts how many subfolders of each candidate look like games.
Untick one to stop scanning it.

<img src="images/settings.webp" width="900" alt="The Settings screen, with rows for the screen, tile size, text size, theme, button hints and sound">

## Games you own but have not installed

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
