// What is on each screen: which bands, which tiles, and what pressing one does.

import { escaped } from "./html.js";
import { CLOCK, DOWNLOAD, NEXT, PREVIOUS, STATUS_ICONS, WINDOW, groupIcon } from "./icons.js";
import {
  ABSENT, LYING, TOOLS, countOf, fillsItself, filterGroups, gamesOf, groupColour, groupName, hours, library, otherLists,
  recentGames, shelfGroups, sizeOf, sourceName, statusOf,
} from "./library.js";
import { openAddApp } from "./library-screens.js";
import { startWork } from "./changes.js";
import { openMenu } from "./menus.js";
import { openPick, pickFrom } from "./pick.js";
import {
  back, openAll, openFolders, openGame, openGroup,
} from "./navigate.js";
import { openAddGames } from "./group-screens.js";
import { openRules } from "./rules-screen.js";
import { LARGE, chosen, clamp, size } from "./sizes.js";
import { play } from "./sounds.js";
import { openStats } from "./stats.js";

const SHELF = 20;   // games on a shelf, before its "Open" tile

// -- pieces ---------------------------------------------------------------

const small = (text) => (text === "" ? "" : `<small>${escaped(text)}</small>`);

export function heading(text, note, group = null, size = "") {
  let icon = "";
  if (group) {
    const [hue, strength] = groupColour(group);
    icon = `<i class="group-icon" style="--hue:${hue};--strength:${strength}">`
      + `${groupIcon(group)}</i>`;
  }
  return `<div class="heading ${size}">${icon}<span>${escaped(text)}</span>${small(note)}</div>`;
}

const ARROWS = `<div class="arrows">
  <button data-shelf="-1" aria-label="Back along this shelf">${PREVIOUS}</button>
  <button data-shelf="1" aria-label="Further along this shelf">${NEXT}</button></div>`;

export function title(view, text, note = "", group = null) {
  view.band(size.layout.top - 8, 0, { key: "title", html: heading(text, note, group, "large") });
}

export function cover(view, band, prefix, game, x, width, options = {}) {
  return view.add(band, `${prefix}:${game.id}`, "cover", x, width, {
    game, look: `${game.look} ${options.named} ${options.ticked} ${options.detail}`, press: () => openGame(game),
    ...options,
  });
}

const SECOND_LINE = 34;

/** Rows of covers with their names. `more(game)` gives a tile something extra. A `detail` is a
    second line under the name, which needs `twoLines`. */
export function grid(view, games, top, more = () => ({}), twoLines = false) {
  const { columns, width, height, pitch } = size.layout.grid;
  const second = twoLines ? Math.round(SECOND_LINE * (chosen().text === "large" ? LARGE : 1)) : 0;
  const below = size.layout.grid.below + second;
  let row;
  games.forEach((game, i) => {
    if (i % columns === 0) {
      row = view.band(top + (i / columns) * (height + below), height, {
        key: `row ${i / columns}`, after: below + 10, roomAbove: i < columns ? top + 99 : 60,
      });
    }
    cover(view, row, "grid", game, size.margin + (i % columns) * pitch, width,
      { named: true, ...more(game) });
  });
}

// -- home -----------------------------------------------------------------

/** The game to continue, the five before it, and four ways into the library. */
function blocks(view) {
  const { layout, margin } = size;
  const { gap, continueWidth, continueHeight: [low, high] } = layout;
  const height = clamp(size.height - 682, low, high);
  const band = view.band(layout.top, height, { key: "blocks", free: true, roomAbove: layout.top });
  const [game, ...others] = recentGames();
  view.add(band, `recent:${game.id}`, "continue", margin, continueWidth, {
    game, look: `${game.look} ${layout.name}`, press: () => openGame(game),
  });
  view.first = `recent:${game.id}`;

  const left = margin + continueWidth + gap;
  const room = layout.content - continueWidth - gap;
  const width = (room - 4 * gap) / 5;
  others.slice(0, 5).forEach((other, i) => {
    cover(view, band, "recent", other, left + i * (width + gap), width,
      { height: width * 1.5, noCaption: true });
  });

  const y = width * 1.5 + gap;
  const widths = layout.actions;
  let x = left;
  [
    ["all", `${library.games.length}, A to Z`, () => openAll()],
    ["favourites", countOf(gamesOf("favourites").length), () => openGroup("favourites")],
    ["pick", pickFrom() === "all" ? "Surprise me" : `From ${sourceName(pickFrom())}`, openPick],
    ["stats", "Hours", () => openStats()],
  ].forEach(([group, line, press], i) => {
    view.add(band, `action:${group}`, "action", x, widths[i], {
      y, height: height - y, group, title: { pick: "Pick for me", stats: "Stats" }[group] || groupName(group),
      line, press, look: `${library.version} ${line}`,
    });
    x += widths[i] + gap;
  });
  return layout.top + height + 48;
}

/** Nothing to show yet: the first start, or no folder that holds a game. */
function welcome(view) {
  const { layout, margin } = size;
  if (!library.loaded) {
    title(view, "Game library", "Loading");
    return;
  }
  const [heading, text] = library.scanning
    ? ["Looking for games", "The first time this can take a few minutes. They appear here by themselves."]
    : ["No games yet", "Steam, Epic, Xbox and Riot games are found by themselves. For any other games, "
      + "say which folders they are in."];
  title(view, heading);
  const top = layout.top + layout.title;
  view.band(top, 0, { key: "words", html: `<p class="words">${text}</p>` });
  if (library.scanning) return;
  const band = view.band(top + 130, layout.row, { key: "welcome", toTop: true });
  [
    ["folders", "Choose game folders", openFolders, true],
    ["add", "Add one yourself", () => openAddApp()],
    ["again", "Look again", () => { play("open"); startWork("rescan"); }],
  ].forEach(([key, name, press, main], i) => {
    view.add(band, `welcome:${key}`, "command", margin + i * (layout.start + 20), layout.start,
      { title: name, look: name, main, press });
  });
  view.first = "welcome:folders";
}

export function home(view) {
  if (!library.games.length) {
    welcome(view);
    return;
  }
  const { cover: tile, shelf } = size.layout;
  let y = blocks(view);
  for (const group of shelfGroups()) {
    const games = gamesOf(group);
    const band = view.band(y + shelf.heading, tile.height, {
      key: `shelf ${group}`, group, roomAbove: shelf.heading + 26,
    });
    let x = size.margin;
    for (const game of games.slice(0, SHELF)) {
      cover(view, band, group, game, x, tile.width);
      x += tile.width + tile.gap;
    }
    view.add(band, `open:${group}`, "group", x, shelf.openGroup, {
      group, tall: true, look: library.version,
      ...(games.length
        ? { title: `Open ${group}`, line: countOf(games.length), press: () => openGroup(group) }
        : fillsItself(group) ? { title: "Its rules", line: "No game fits", press: () => openRules(group) }
          : { title: "Add games", line: "Nothing here yet", press: () => openAddGames(group) }),
    });
    band.html = heading(group, games.length, group)
      + (band.contentWidth > size.width ? ARROWS : "");
    y += shelf.heading + tile.height + shelf.after;
  }
}

// -- all games ------------------------------------------------------------

const SORTS = [
  { key: "name", title: "A to Z", by: (a, b) => a.place - b.place },
  { key: "recent", title: "Recently played" },   // the order they are in already
  { key: "hours", title: "Most played", by: (a, b) => b.seconds - a.seconds || a.place - b.place,
    says: (game) => hours(game) || "Not played yet" },
  { key: "size", title: "Largest", by: (a, b) => b.bytes - a.bytes || a.place - b.place,
    says: (game) => (game.here ? sizeOf(game) || "Not measured" : "") },
];
const sortOf = (view) => SORTS.find(({ key }) => key === view.sort);

/** The games All games is showing, in its order. */
export function listed(view) {
  const games = gamesOf(view.group || "all");
  const { by } = sortOf(view);
  return by ? [...games].sort(by) : games;
}

export function all(view) {
  const { layout, margin } = size;
  if (view.group && ![...filterGroups(), ...otherLists()].includes(view.group)) view.group = null;
  const games = listed(view);
  title(view, "All games", countOf(games.length, view.group === TOOLS ? "app" : "game"));
  const top = layout.top + layout.title;
  const band = view.band(top, layout.filter, { key: "filters", roomAbove: 200, after: 40 });
  const [show, sort] = layout.filters;
  const shown = view.group ? groupName(view.group) : "All groups";
  view.add(band, "filter:show", "filter", margin, show, {
    title: "Show", value: shown, look: shown, press: () => showFilter(view),
  });
  const { title: order, says } = sortOf(view);
  view.add(band, "filter:sort", "filter", margin + show + layout.gap, sort, {
    title: "Sort", value: order, look: order, press: () => showSort(view),
  });
  view.first = games.length ? `grid:${games[0].id}` : "filter:show";
  grid(view, games, top + layout.filter + 44, says && ((game) => ({ detail: says(game) })),
    Boolean(says));
}

/** The first game of each letter, for the letters beside the grid and for jumping. */
export function letters(view) {
  const first = new Map();
  if (view.sort !== "name") return first;
  for (const game of listed(view)) {
    if (!first.has(game.letter)) first.set(game.letter, `grid:${game.id}`);
  }
  return first;
}

const LIST_ICONS = { [LYING]: CLOCK, [ABSENT]: DOWNLOAD, [TOOLS]: WINDOW };

/** What All games shows: everything, one group, the games with one play status, or what is not an
    installed game. */
export function showFilter(about) {
  openMenu("Show", () => {
    const current = about.group || "all";
    return ["all", ...filterGroups(), ...otherLists()].map((group) => ({
      key: group, title: group === "all" ? "All groups" : groupName(group), ticked: group === current,
      ...(statusOf(group) || LIST_ICONS[group]
        ? { icon: LIST_ICONS[group] || STATUS_ICONS[statusOf(group)] } : { group }),
      press: () => {
        about.group = group === "all" ? null : group;
        about.restart();
        play("open");
        back();
      },
    }));
  });
}

function showSort(about) {
  openMenu("Sort", () => SORTS.map(({ key, title: name }) => ({
    key, title: name, ticked: key === about.sort,
    press: () => {
      about.sort = key;
      about.restart();
      about.goTo("filter:sort", { still: true });   // to see what it did, and change it again
      play("open");
      back();
    },
  })));
}

/** Games that were hidden, to look at one and bring it back. */
export function hiddenGames(view) {
  const games = library.hidden;
  title(view, "Hidden games", games.length ? countOf(games.length) : "None are hidden now");
  view.first = games.length ? `grid:${games[0].id}` : null;
  grid(view, games, size.layout.top + size.layout.title);
}
