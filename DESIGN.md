# Design rules

How the dashboard looks, moves, sounds and is controlled. The values come from a tested
prototype, so treat them as decisions, not suggestions. If you change one, change it here too.

Sizes are in layout pixels unless a line says otherwise. The layout is drawn at a fixed width
and scaled to the window, see [Sizes](#sizes).

## The idea

One screen. A few large blocks at the top (the game to continue, recent games, All games,
Favourites, Pick for me, Stats), then one shelf per group. Finding a game matters more than showing
every game, so the page stays calm with 60 games and with 300.

- Dark background, large type, real game art. The art brings the colour.
- Everything can be reached with a mouse, a keyboard or a controller.
- The same background everywhere. It does not follow the selected game.
- Group tiles show a wide scene from a game in that group, never covers.
- No list of tabs on the left, and no bar of settings across the top.

## Colour

| Use | Value |
|---|---|
| Page behind everything | `#101010` |
| Text | `#ffffff` |
| Quiet text (counts, captions) | `#c4c4c4` |
| Bottom bar text | `#d3d3d6` |
| Tile with no picture yet | `#1d1d1d`, or the cover's average colour |
| Side menus and the on-screen keyboard | `#1b1b1b` over a `#000a` shade |
| Lines | `#8a8a8a` |
| Main action (Play), typing cursor, ticks | `#ffd400` or the theme's own, with `#111` text on it |
| Favourite heart | `oklch(.5 .19 18)`, white heart |

Buttons and rows are white at low strength over the background: `#ffffff14` rows, `#ffffff17`
keys and shelf arrows, `#ffffff1c` filter buttons, `#ffffff1f` page buttons and key hints.

**Background.** Two soft glows on near-black, with grain (a small tiled image) at 3.5% on top:

```css
radial-gradient(70% 90% at 14% -10%, #26304a, #0000),
radial-gradient(60% 80% at 100% 0, #2b2140, #0000),
#0b0c10
```

**Themes.** A theme changes those three colours, how far the glows reach, and the accent. One theme goes
for every screen this is shown on.

| Theme | Left glow | Right glow | Behind | Accent |
|---|---|---|---|---|
| Midnight, the standard | `#26304a` | `#2b2140` | `#0b0c10` | `#ffd400` |
| Forest | `#063822` | `#2a3407` | `#06160e` | `#a8e05f` |
| Ember | `#571e0c` | `#551233` | `#1f0d09` | `#ff9f45` |
| Ocean | `#03353f` | `#122a6d` | `#071420` | `#4fe0cf` |
| Black, without glows and grain | | | `#000000` | `#ffd400` |

- **A colour that means something stays**: groups, a game's own colour, the heart, the white outline, and the
  blues of the charts. So does the dark page behind a game's art.
- **Stronger means purer and wider, not lighter.** No glow is lighter than Midnight's, because the darker
  chart blue needs 3:1 on it. In Forest, Ember and Ocean the glows reach 1.35 times as far.
- All themes are dark. Whether a logo can be read was measured on dark.

**Groups.** Each group has a hue and a strength (`--h`, `--k`), and every colour for it is made
from those two.

| Group | Hue | Strength |
|---|---|---|
| All games | 262 | .018 |
| Favourites | 12 | .15 |
| Story | 28 | .13 |
| Competitive | 48 | .12 |
| Multiplayer | 345 | .14 |
| Friendslop | 300 | .15 |
| Racing & driving | 256 | .13 |
| Chill & building | 190 | .08 |
| Survival | 148 | .1 |
| Souls games | 270 | .025 |
| Rhythm & aim | 72 | .1 |

Groups people make take the next pair from: 240 .09, 40 .1, 15 .09, 125 .09, 305 .11, 355 .11,
200 .08, 80 .09.

- Tile: `linear-gradient(115deg, oklch(.43 k h), oklch(.27 k*.72 h))`, with the scene on the
  right 82% melting into `oklch(.36 k h)` on the left, where the text sits.
- Small icon on a tile: `oklch(.9 k*.5 h)`. Beside a heading: `oklch(.8 k*.95 h)`.
- Pick for me is neutral: `#4a4d55` to `#24262b`. Stats is 256 .07.

**A game's own colour** is the strongest hue in its cover. It is used twice:
- Game page panel: `oklch(.225 c h)`. Between hue 40 and 128 the strength is capped at .028,
  because dark yellow looks like mud.
- Glow under the outline: `oklch(.6 c h / .5)`, strength `min(.17, c * 2.2)`, or .02 for covers
  that are nearly grey.

**Charts** have one blue in two shades, because they always show one thing, hours:

| Part of a bar | Value |
|---|---|
| Time in which every game was counted | `#9cc4ff` |
| Time from before that, when only games started from the dashboard were | `#5c7ab0` |
| Hours without dates | `#c4c4c4`, the quiet text colour |

The two differ in lightness, so they can be told apart with any colour vision. Wherever both are in one chart
there is a legend. Text in a chart has the normal text colours, never these.

**Contrast.** All text is at least 4.5:1 against the brightest pixel behind it. Outside the
tiles, the lowest measured in the prototype is 7.5:1.

## Type

Archivo, a variable font served from this PC. Weights 400 to 800, widths 75% to 125%. Fallback:
Segoe UI. Headings use weight 800, width 112%, letter spacing -.02em. Numbers in counts are
tabular.

| Text | Desk | Couch |
|---|---|---|
| The year, on the first page of the summary | 420 | 340 |
| Starting a game | 96 | 72 |
| Your year, title or name of a game | 88, from 37 letters on 72 | 68, from 37 letters on 54 |
| Game page title, when there is no logo | 88, from 37 letters on 72 | 64, from 37 letters on 50 |
| Screen title | 72 | 64 |
| Continue playing title, when there is no logo | 64 | 52 |
| Stats, the largest numbers | 56 | 48 |
| Pick for me, name of the game | 64, from 37 letters on 50 | 52, from 37 letters on 42 |
| Side menu title | 44 | 44 |
| Shelf heading | 42 | 38 |
| Block title (All games, Favourites, Pick for me, Stats) | 42 | 34 |
| Group board tile | 40 | 36 |
| Play button | 36 | 28 |
| Group tile title | 36 | 34 |
| Settings section heading, title of a chart | 34 | 32 |
| Game page facts | 32 | 29 |
| Settings and menu rows | 30 | 30 |
| Base text, caption on a shelf | 28 | 28 |
| Second line on a tile | 27 | 26 to 27 |
| Name under a cover in a grid | 26 | 26 |
| Bottom bar | 23 | 26 |
| Key hints | 21 | 26 |

Nothing is smaller than 21 on the desk or 26 on the couch, measured in real pixels at 2560 and
1920 wide. Use a game's logo as its title where there is one that reads well on dark, and text
otherwise. Titles may wrap; names under covers are cut with an ellipsis.

**A logo reads well** when at least 80% of its width has something at 3:1 contrast on the page, its
brightest quarter reaches 4:1, and it is not a full photo. The dashboard measures this itself. It
measures on dark, so a logo over light art still needs the dark shade behind it.

**The shade** lies behind the logo and the line under it, as wide as the tile and always as tall as
the two together: black at 87% at the bottom, 73% at the top of the logo, then gone 120 further up.
It must not fade towards the side: on light art that took the line down to 2.2:1. A black logo cannot
be saved by a shade. `"logo": false` writes the name instead, where that looks better.

## Sizes

The window is scaled to fit the layout: `min(width / W, height / minH)`.

| | Desk | Couch |
|---|---|---|
| Layout width / least height | 2560 / 1200 | 1920 / 960 |
| Content width (margin left and right) | 2368 (96) | 1728 (96) |
| Space above the first block | 48 | 54 |
| Bottom bar | 92 | 118, of which 54 is kept empty for TV edges |
| Continue playing tile | 1180 x 520 to 650, by window height | 800 x 450 |
| All games, Favourites, Pick for me, Stats | 276, 296, 330, 190 wide | 204, 222, 222, 184 wide |
| Gap between blocks | 24 | 24 |
| Cover on a shelf, and gap | 240 x 360, 30 | 212 x 318, 28 |
| "Open group" tile at the end of a shelf | 300 | 260 |
| Heading room / space after a shelf | 74 / 84 | 64 / 84 |
| Covers per row in a grid | 9 | 7 |
| Cover in a grid | 225 x 337, one every 253 | 208 x 312, one every 234 |
| Space below a grid row, for names | 91 | 92 |
| Group board | 5 per row | 4 per row |
| Group board tile height | 178 to 236, by window height | 172 to 236 |
| Two lines for a name on the board, from a tile height of | 222 | 212 |
| Filter button height | 76 | 76 |
| Settings or menu row | 84 | 80 |
| Side menu width | 900 | 820 |
| Chart height, with its labels | 360 | 330 |
| Bar, at most | 48 | 48 |
| Game page panel width | 1120 | 900 |
| On-screen key | 84 | 76 |

A shelf holds the 20 most recent games of a group, then the "Open group" tile.

**Tile and text size** are chosen in Settings, for each screen size. Normal is the table above.

| Covers per row | Small | Normal | Large |
|---|---|---|---|
| Desk | 11 | 9 | 7 |
| Couch | 9 | 7 | 6 |

Shelves change by the same steps. The large blocks at the top of Home stay as they are. Large text makes names,
hours, rows and key hints 20% larger, and rows and the bar grow with it. Titles do not. Where the
larger hints do not fit, the last ones are left out.

**Which one is used.** Automatic picks couch on screens up to 1920 real pixels wide and from 3840
up, and desk between them. A 4K monitor cannot be told from a 4K TV, so a choice made in Settings
is remembered for that screen size, rounded to 20 pixels because display scaling can shift it.

**Picture sizes**, enough for a 4K TV, where one couch pixel is two real ones:

| Picture | Drawn at most (4K) | Prepare |
|---|---|---|
| Cover | 443 x 665, selected | 480 x 720 |
| Scene on a group tile | 680 x 472, or 520 x 636 on "Open group" | 1152 x 648 |
| Logo | About 1100 wide, more for very long ones | Up to 1280 wide, trimmed |
| Wide art | 1600 x 900 tile, 2040 x 2160 page | The largest there is, 3840 x 1240 on Steam |

**When something is missing**

| Missing | Shown instead |
|---|---|
| Logo, or one that does not read well | The game's name as text |
| Wide art | The cover, blurred across the scene, with the sharp cover melting in on the right |
| Cover | The game's icon and name on the icon's colour |
| Everything but the cover, for what is not an installed game | The cover, blurred |
| Cover and wide art | A scene in the icon's colour, with the icon on the right |

A scene made from a cover or an icon is never used on a group tile.

## Corners, depth and edges

- Corners: 14 on the desk, 12 on the couch. Panels 1.4 times that, small controls .6 to .7.
  The outline has 25 and 23, so it runs parallel to the tile.
- Tiles have a soft shadow `0 10px 24px -4px #0009` and a hairline inside,
  `inset 0 0 0 1.5px #ffffff14`, which keeps dark covers visible on the dark page.
- Scrolling content fades out over the last 30 pixels above the bottom bar.

## The selected tile

There is always exactly one, for every input.

- White outline, 5 wide, 13 away from the tile, with the game's glow
  `0 12px 44px -4px` and a shadow `0 10px 26px #0008`.
- A cover grows to 1.045. Other tiles do not.
- On a shelf, the name and hours appear below the selected cover only.
- **Favourite heart:** bottom right, 36 square, following the tile's corner. Not top right, where
  most covers have their title. An empty heart appears when the mouse points at a game. Its press
  area is 8 larger than it looks on the two inner sides.

## Motion

Moving between games must feel instant. Larger movement is only for opening a game, starting it,
Pick for me and turning a page of the yearly summary.

| Moment | What happens |
|---|---|
| One move | Outline, row and page slide for 110 ms, `cubic-bezier(.23,1,.32,1)` |
| Holding a direction | First repeat after 300 ms, then a step every 85 ms, each sliding 95 ms, linear |
| Moving to a tile of another size | The outline jumps, it never stretches |
| A jump further than one screen | Lands at once |
| Open All games, a group or the board | At once, no fade |
| Open a game | 260 ms. The cover grows into the art while the panel slides in from the left |
| Back from a game | 170 ms from wherever it had got to, 120 ms for fades |
| Side menu | 150 ms, slides in 60 |
| Start a game | Art widens over 400 ms, `cubic-bezier(.32,.72,0,1)`, text follows after 140 ms |
| Pick for me | Nine covers run past for 820 ms, `cubic-bezier(.16,.84,.3,1)`, and slow down on the choice. The others then fade out in 90 ms |
| Turn a page of Your year | The art fades over 200 ms, and the text comes 40 from the side of the next page meanwhile. The text before it is gone at once |
| Message at the bottom | 160 ms in and out, stays 2.2 s, a long one longer |
| Pressing with the mouse | The tile gives to .97, the large one to .985, over 120 ms |

- Only position, scale, opacity and clipping are animated.
- Any press ends a larger moment early, and Back can interrupt opening half-way.
- Nothing queues up. When a direction is released, nothing moves after it.
- The cover stays over the art until the art can be drawn, 600 ms at most, so nothing is ever empty.
- With "reduce motion" on in Windows: no sliding, no shuffle, and short fades instead.
- Charts do not grow or move. They are there at once.

## Sound

Made in code from one chord (D major), short and quiet. On at 50% by default, with a volume
control and an off switch. Sound is never the only signal, and nothing plays before the first
press. **Moving is silent**, and so are jumping to the next group or letter and a screen that closes
by itself. Ticking a game, a group or an app sounds like adding and removing a favourite.

| Sound | Made of |
|---|---|
| Open | Soft tap, A4 (440 Hz), then D5 (587.3) 45 ms later |
| Back | D5, then A4 45 ms later, duller |
| Add to favourites | F#5 (740), then A5 (880) with a quiet octave above it |
| Remove | D5 sliding down to A4 |
| Start a game | Low D3 (146.8) with D4, A4, D5, F#5 rising 85 ms apart, then a faint D6 |
| Pick for me, passing | Light tap with a short tone at 520 Hz |
| Pick for me, chosen | D5, F#5, A5, 30 ms apart |

Volume follows `(percent / 100) ^ 1.6 * 2`, so the lower half of the control stays useful. A
compressor keeps overlapping sounds even. Skipping Pick for me also silences what it had
planned, with a fade of a few milliseconds, because cutting a tone off clicks. A sound that cannot play
within 200 ms is dropped.

## Controls

| Action | Keyboard | Xbox | PlayStation |
|---|---|---|---|
| Move | Arrow keys | D-pad or left stick | D-pad or left stick |
| Open, choose | Enter | A | Cross |
| Back | Backspace or Escape | B | Circle |
| Favourite | Space | X | Square |
| Search | Just type, or `/` | Y | Triangle |
| Next or previous group, letter or page of Your year | PgDn, PgUp | RB, LB | R1, L1 |
| Group board | Tab | LT | L2 |
| All games | Shift+Tab or End | RT | R2 |
| Pick for me | Home | View | Create |
| Settings | F2 | Menu | Options |

- **Mouse:** pointing selects, a click opens, the wheel scrolls, the side button goes back.
- **Up and down keep the column.** Going back returns to the same game in the same place.
- **While typing** on the on-screen keyboard, X or Square deletes and Y or Triangle is a space. Up
  from the top row goes back to the results. A capital comes only at the start of a word. A text
  that is too long loses its start, so the last letter is always in sight.
- **On the search screen**, Space types a space once there is a letter, and marks a favourite before that.
  Holding Backspace stops at the empty text. Only a new press goes back.
- **While choosing games for a group**, Space and X or Square tick the game, and hearts are hidden.
- **New group** asks how first: choose the games, combine groups, or fill it by rules.
- **The board** opens on the group you were in, and its key closes it again.
- **Key hints** follow whatever was used last. A controller that is not recognised gets a drawing of
  its four buttons with the right one marked. Settings can fix the hints to one kind, because
  Steam can present a PlayStation controller as an Xbox one.
- The pointer is hidden while a controller or the keyboard is used.
- **Left stick:** starts at .55, lets go at .4, one direction at a time, and keeps the current one
  through small wobbles. **Triggers:** press at .5, let go at .4.
- Only one controller is listened to, the one touched last, because Steam can add a copy of it.
- Losing the controller or the window stops all movement at once.

**Search order:** names that start with the text, then the first letters of its words, then any word that
starts with it, then names containing it. Accents and punctuation are ignored.

## One game

- **Play is selected when the page opens**, so Enter twice from a cover starts the game. While it is
  running already, Play asks once more on the same button.
- **What is needed once in a while is under More.** Every choice there saves at once.
- **Play status** is one of Want to play, Playing, Finished and Dropped, or none. It is a filter in All
  games. Covers carry no mark for it, because the heart is enough on a cover.
- **Starting** fills the screen and says what is going on: that Windows may be asking something after
  1.2 s, what was started with the game, or the real error, which stays until it is answered.
- **What is running** stands on the bar with its time, and comes first on Home. That tile is how a
  controller gets to it. The strip makes room for a long name by dropping the last key hints, and
  gives way to the art on a game's page.

## All games, and what is not a game here

- **Sort** is a menu: A to Z, Recently played, Most played, Largest. The last two write the hours or the size under
  the name.
- **Not installed games, launchers and tools** are only in All games, under Show, and in search, after the installed
  games. Home, groups, favourites and Pick for me are about games that can be played now.
- A cover that is not installed is dimmed and says so.
- **Install** asks once more on the same button and names the store that takes over.

## Groups that fill themselves

- **Its rules are a screen of rows**, changed with left and right like Settings, with the covers that fit below. They
  change with every press, so nobody has to imagine the result.
- **Every rule has a few fixed answers** and Any. A number to type would be slow on a controller.
- **Without a rule the group is empty** and says so. It never shows everything by surprise.
- **By hand always wins**, in both directions, and one row says how many games that is and can undo it. That and
  "Stop filling by itself" ask once more.
- The group's page says "fills itself" beside the count. On Home and the board it looks like any other group.

## Settings

- One list, in the order of how often something is needed: screen, sound, library, accounts, this dashboard.
- **Everything saves at once**, and there is no Save button. The one exception is adding a game, which is nothing until
  it has a path and a name.
- **A key is never shown.** Typing it shows dots, and afterwards the row says Saved. An empty box never removes one:
  that is a row of its own, and it asks once more.
- **Check the library** has one line for each doubt, with what to do about it on the right.
- **With no games yet**, Home says so and offers the folders, adding one by hand, and looking again.

## Choosing a cover

- A screen of its own, with the covers in the same grid as All games. Above them: Automatic, Own file, and the name
  that is searched for.
- **Choosing saves at once and stays on the screen**, so another one is one press away. Only the chosen cover
  has a tick. The others have no empty box, because that would cover the art.
- Where nothing came from is said in one line, with what to do about it. Never an empty screen without a next step.

## Free up space

- One line for each game, the largest first: name, size and last played, and one button on the right. The free space of
  each drive is above the list.
- **It opens on a name, not on a button.** Pressing twice too often then opens a page and no uninstaller.
- **The button asks once more and says what takes over.** The line explains what will happen meanwhile. Moving away
  forgets the question.
- **A game without an uninstaller says Open folder**, and warns that saves may be inside. The word Uninstall is only
  used where something really uninstalls.

## Pick for me

- It has a screen of its own: the covers run past, and the chosen one stays in the middle with its name, hours
  and groups. Under it: Play, Pick again, Open its page, Pick from.
- **Play is selected first.** After Pick again, that button stays selected, so pressing the same key over and over
  never starts a game.
- **Pick from** is the whole library, games not played yet, one play status or one group. It is remembered,
  and the tile on Home says what it is. Choosing one picks again at once.
- Finished and dropped games only come up when exactly that status was chosen. A running game is left out, and
  so are the last choices, up to half of the list.
- Going back from the game's page leads to the choice again.

## Stats

- Opened from its block on Home. The largest numbers first, then most played, over time, when, and what lies around.
- **Nothing is shown that the data does not support.** A month from before the first session has no bar, no number and
  says "not counted yet". A 0 means that counting was on and nothing was played.
- **Hours that were counted differently look different.** Until 24 December 2026 only games started from the dashboard
  counted, so those hours have the darker blue, and no sentence ever compares the two kinds.
- **Hours without dates have a place of their own**, All time, in grey and without charts.
- **Every bar is a tile** with its number on it. The heading of the chart says the selected one in full, also where the bars
  are too narrow for numbers. Nothing needs the mouse.
- A month opens that month, a day opens a menu with its games, and a game opens its page. Back undoes each of them.
- **Period** opens on this year. In January it opens on the last 30 days, because the year has hardly begun.
- **Left lying around** is about now, so the period does not change it. It says "as far as this PC knows".

## Your year

- Up to seven pages, one thing on each: the year, most played, the top five, month by month, the longest session, the busiest
  weekday and time of day, and what is counted. **A page with too little to say is left out**, and so is a summary of
  under one hour.
- The text stands at the bottom left, over the art of the game it is about. The other pages have the normal background.
- **One button, always in the same place.** Left and right turn the page, and so do PgUp and PgDn, LB and RB, and the arrows
  and dots at the bottom right. One page for each press, however long it is held.
- **The last page says what is not in the numbers**, in plain words, above every cover of the year.
- Until the end of January, the summary offered is that of the year before.

## Words

Short and plain, in sentence case. A button says what happens ("Add games", "Edit group").
Deleting asks once more on the same button and says what stays. An empty result says what to try
next.

## Speed

Measured with 300 games, in real Chrome on Windows, on the slowest 5% of presses.

| What | Limit |
|---|---|
| One move | 8 ms |
| Opening a game, All games, the board, a group, Stats or the summary, or going back | 16 ms |
| Another period, or the next page of the summary | 16 ms |
| A typed letter, a heart, a tick, another rule, another theme | 16 ms |
| Movement after a direction is released | None |

What makes it possible, and has to stay:

- Positions are plain numbers worked out once. A move is arithmetic, not a question to the page.
- Only tiles near the screen exist. The rest are made when they come close and removed later.
- Laying out again keeps every tile that did not change, so pictures never blink.
- Home, All games and the group board are kept when hidden. Going back shows them again.
