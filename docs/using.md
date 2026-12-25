# Using it

[Back to the README](../README.md)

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
  [Groups](#groups).
- **Themes**: five looks under **Settings → Theme**. Black is for a TV in a dark room.
- **Play status** is Want to play, Playing, Finished or Dropped.
- **Pick for me** chooses a game for you, from everything or from one group.
- **Stats** shows what you play most, how much over time, on which days and at what time, and what has been
  lying around. See [Playtime and stats](playtime.md).
- **Installing** a game you own asks once more and then hands the download to its store.
- **Settings → Free up space** lists your games by size, with the free space on each drive. See
  [Uninstalling](#uninstalling).

<img src="images/home.webp" width="900" alt="The home screen: a large tile for the game to continue, five recent covers, buttons for All games, Favourites, Pick for me and Stats, and a shelf of covers for each group">

More pictures: [Screenshots](screenshots.md).

## Groups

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

<img src="images/rules.webp" width="900" alt="The rules of a group: its games come from two other groups and were played for 2 to 20 hours. The covers that fit are shown below the rules">

## Launching more than one thing

**More → Launch with** picks other entries to start alongside a game, such as a tracker or a mod
launcher. After that, Play starts the lot.

The game starts first, and a companion that fails is reported rather than allowed to stop
it. Companions are one level deep: a companion's own companions are not launched, which is
what makes a loop impossible to build rather than merely unlikely.

<img src="images/launch-with.webp" width="900" alt="The Launch with menu at the side of the page of a game, with one app ticked">

## Uninstalling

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

## Adding something the scanners cannot see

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
