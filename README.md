<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.png">
    <img src="docs/images/logo-light.png" alt="Game Dashboard" width="420">
  </picture>
</h1>

<p align="center"><b>One place to see and launch every game on a Windows PC: Steam, Epic, Xbox, Riot, and the loose folders<br>that belong to no launcher at all. For a mouse, a keyboard or a controller, at a desk or on a TV.</b></p>

<p align="center">
  <a href="#quick-start"><b>Quick start</b></a> ·
  <a href="docs/screenshots.md">Screenshots</a> ·
  <a href="docs/using.md">Using it</a> ·
  <a href="#engineering-notes">Engineering notes</a> ·
  <a href="#read-more">Docs</a>
  <br>
  <sub>Pure Python standard library: no pip install, no npm, no build step, nothing in the cloud.</sub>
</p>

<p align="center">
  <a href="https://github.com/Abdulla1x/game-dashboard/actions/workflows/test.yml"><img src="https://github.com/Abdulla1x/game-dashboard/actions/workflows/test.yml/badge.svg?branch=main" alt="Tests"></a>
  <img src="https://img.shields.io/badge/Python-3.8%2B-3776AB" alt="Python 3.8 or newer">
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4" alt="Windows 10 or 11">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-lightgrey" alt="License: GPL-3.0"></a>
</p>

<p align="center">
  <img src="docs/images/home.webp" width="900" alt="The home screen: a large tile for the game to continue, five recent covers, buttons for All games, Favourites, Pick for me and Stats, and a shelf of covers for each group">
</p>

<table>
<tr>
<td width="33%"><a href="docs/screenshots.md#a-games-page"><img src="docs/images/game.webp" alt="The page of one game, with Play selected and its art filling the screen"></a></td>
<td width="33%"><a href="docs/screenshots.md#groups"><img src="docs/images/groups.webp" alt="The board of groups, each with a scene from one of its games"></a></td>
<td width="33%"><a href="docs/screenshots.md#stats"><img src="docs/images/stats.webp" alt="Stats of a year: total hours, days played and the most played games"></a></td>
</tr>
</table>

<p align="center"><sub>My own library, with made-up hours. Game art belongs to its publishers.</sub></p>

## Highlights

<table>
<tr>
<td valign="top" width="50%">

🎮 **[Finds games no launcher knows about](docs/finding-games.md)**

It reads what Steam, Epic, Xbox and Riot have installed, then looks through your own folders and works out which program is the game and which is the uninstaller.

</td>
<td valign="top" width="50%">

⚡ **[A move takes about 2 ms](DESIGN.md#speed)**

With 300 games, and in every theme. The limit is 8 ms for a move and 16 ms for opening a screen, and tests check both.

</td>
</tr>
<tr>
<td valign="top">

⏱️ **[Counts every game, however it starts](docs/playtime.md)**

From here, from Steam or from the desktop. Steam's own hours are added without counting anything twice.

</td>
<td valign="top">

✅ **[440 tests, no dependencies](https://github.com/Abdulla1x/game-dashboard/actions/workflows/test.yml)**

On Windows and Linux, with Python 3.8 and 3.13. The page is tested in a real browser, with a pretend controller.

</td>
</tr>
</table>

## What it does

- **Continue where you stopped**, or search by typing. Every game has a page with its art, hours, size and groups.
- **Groups by mood**, such as Story, Friendslop or Chill & building, worked out from Steam's store tags. Make your own too.
- **Groups that fill themselves**: combine others, or set rules such as "under 5 GB and not played yet".
- **Pick for me** when you cannot decide.
- **Stats and a summary of your year**: what you played most, how much over time, and what has been lying around.
- **Mouse, keyboard, Xbox or PlayStation controller**, with the right button names on the screen. On a TV everything is larger.
- **Real covers** from Steam, Epic, the Microsoft Store and SteamGridDB. A game without one gets a card made from its icon.
- **Launch with**: start a tracker or a mod launcher along with a game.
- **Free up space**: your games by size, each handed to its own uninstaller.
- **Five themes**, one of them black for a TV in a dark room.

Everything, in detail: [docs/using.md](docs/using.md).

<img src="docs/images/themes.webp" width="900" alt="The home screen in the themes Forest, Ember, Ocean and Black">

## Quick start

You need Windows 10 or 11 and Python 3.8 or newer. That is all.

```bat
git clone https://github.com/Abdulla1x/game-dashboard.git
cd game-dashboard
py install.py
start "" pythonw dashboard.pyw
```

`install.py` makes two Start Menu shortcuts: **Game Dashboard** opens the window, and is the one to pin to the taskbar.
The other one starts the server when you log in, so the last line is only needed today.

Steam, Epic, Xbox and Riot are found by themselves. For games in folders of your own, press **F2**, open **Game folders**
and tick the ones it found. `py detect.py` shows what it would find without changing anything.

| To do this | Keyboard | Xbox | PlayStation |
| --- | --- | --- | --- |
| Open, go back | Enter, Backspace | A, B | Cross, Circle |
| Search | Just type | Y | Triangle |
| Favourite | Space | X | Square |
| Groups, All games | Tab, End | LT, RT | L2, R2 |
| Pick for me | Home | View | Create |

All keys: [docs/using.md](docs/using.md).

## Engineering notes

- [**Which `.exe` is the game?**](docs/finding-games.md#the-executable-heuristic) A folder only counts as a game when a
  plausible program is in it. Without that rule, a clip recorder's folders full of videos turn up as games that cannot
  be started. Installers, crash handlers and helpers are ruled out by name and place, and the rest get a score.
- [**Fast because nothing asks the page where things are.**](ARCHITECTURE.md#the-page-web) Every position is a number worked
  out once, only covers near the screen exist, and an update keeps every tile that did not change. So a move is
  arithmetic, and covers never blink.
- [**A web server that starts programs has to be careful.**](docs/security.md) It only listens on this PC, but any website
  you have open can send requests there. Every request is checked for where it came from, and starting or
  uninstalling a game takes only its id, never a command.
- [**Numbers only where the data supports them.**](docs/playtime.md#stats) Months from before the first session say "not
  counted yet" and not 0, and Steam's hours have no dates, so they are only part of "All time".

## Read more

| | |
|---|---|
| [Using it](docs/using.md) | every key and screen, groups, launching several things, uninstalling |
| [Screenshots](docs/screenshots.md) | every screen |
| [How it finds games](docs/finding-games.md) | where it looks, names, and where covers come from |
| [Playtime and stats](docs/playtime.md) | what is counted and what is not |
| [Settings and corrections](docs/configuration.md) | keys, games you own but have not installed, fixing a wrong guess |
| [Security](docs/security.md) | what the server accepts, and why |
| [Development](docs/development.md) | tests, commands and what each file does |
| [Architecture](ARCHITECTURE.md) | how it fits together, and what must stay true |
| [Design rules](DESIGN.md) | colours, sizes, motion, sound and the speed goals |

## Built with

Python 3 and its standard library · plain HTML, CSS and JavaScript modules · PowerShell and the Windows API for shortcuts, Xbox apps and running programs · the [Archivo](web/fonts/OFL.txt) font.

## Licence and contributing

[GPL-3.0](LICENSE). Bug reports and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

**Abdulla** · [github.com/Abdulla1x](https://github.com/Abdulla1x)
