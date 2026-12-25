// What is on each screen: which bands, which tiles, and what pressing one does.

import { escaped } from "./html.js";
import { NEXT, PREVIOUS, STATUS_ICONS, groupIcon } from "./icons.js";
import {
  countOf, filterGroups, gamesOf, groupColour, groupName, library, recentGames,
  shelfGroups, shownGroups, sourceName, statusOf,
} from "./library.js";
import { openMenu } from "./menus.js";
import { openPick, pickFrom } from "./pick.js";
import {
  back, changeHints, changeScreen, changeSound, openAll, openGame, openGroup, openHidden, sortAll,
  toggleFullScreen,
} from "./navigate.js";
import { choices } from "./choices.js";
import { openAddGames, openEditGroups } from "./group-screens.js";
import { chosenView, clamp, size } from "./sizes.js";
import { play } from "./sounds.js";

const SHELF = 20;   // games on a shelf, before its "Open" tile

// -- pieces ---------------------------------------------------------------

const small = (text) => (text === "" ? "" : `<small>${escaped(text)}</small>`);

function heading(text, note, group = null, size = "") {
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

function cover(view, band, prefix, game, x, width, options = {}) {
  return view.add(band, `${prefix}:${game.id}`, "cover", x, width, {
    game, look: `${game.look} ${options.named} ${options.ticked}`, press: () => openGame(game),
    ...options,
  });
}

/** Rows of covers with their names. `more(game)` gives a tile something extra. */
export function grid(view, games, top, more = () => ({})) {
  const { columns, width, height, pitch, below } = size.layout.grid;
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

/** The game to continue, the five before it, and three ways into the library. */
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
  const widths = layout.actions || Array(3).fill((room - 2 * gap) / 3);
  let x = left;
  [
    ["all", `${library.games.length}, A to Z`, () => openAll()],
    ["favourites", countOf(gamesOf("favourites").length), () => openGroup("favourites")],
    ["pick", pickFrom() === "all" ? "Surprise me" : `From ${sourceName(pickFrom())}`, openPick],
  ].forEach(([group, line, press], i) => {
    view.add(band, `action:${group}`, "action", x, widths[i], {
      y, height: height - y, group, title: group === "pick" ? "Pick for me" : groupName(group),
      line, press, look: `${library.version} ${line}`,
    });
    x += widths[i] + gap;
  });
  return layout.top + height + 48;
}

export function home(view) {
  if (!library.games.length) {
    title(view, "Game library", library.loaded ? "No games found yet" : "Loading");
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
        : { title: "Add games", line: "Nothing here yet", press: () => openAddGames(group) }),
    });
    band.html = heading(group, games.length, group)
      + (band.contentWidth > size.width ? ARROWS : "");
    y += shelf.heading + tile.height + shelf.after;
  }
}

// -- all games ------------------------------------------------------------

/** The games All games is showing, in its order. */
export function listed(view) {
  const games = gamesOf(view.group || "all");
  return view.recentFirst ? games : [...games].sort((a, b) => a.place - b.place);
}

export function all(view) {
  const { layout, margin } = size;
  if (view.group && !filterGroups().includes(view.group)) view.group = null;
  const games = listed(view);
  title(view, "All games", countOf(games.length));
  const top = layout.top + layout.title;
  const band = view.band(top, layout.filter, { key: "filters", roomAbove: 200, after: 40 });
  const [show, sort] = layout.filters;
  const shown = view.group ? groupName(view.group) : "All groups";
  view.add(band, "filter:show", "filter", margin, show, {
    title: "Show", value: shown, look: shown, press: () => showFilter(view),
  });
  const order = view.recentFirst ? "Recently played" : "A to Z";
  view.add(band, "filter:sort", "filter", margin + show + layout.gap, sort, {
    title: "Sort", value: order, look: order, press: () => sortAll(view),
  });
  view.first = games.length ? `grid:${games[0].id}` : "filter:show";
  grid(view, games, top + layout.filter + 44);
}

/** The first game of each letter, for the letters beside the grid and for jumping. */
export function letters(view) {
  const first = new Map();
  if (view.recentFirst) return first;
  for (const game of listed(view)) {
    if (!first.has(game.letter)) first.set(game.letter, `grid:${game.id}`);
  }
  return first;
}

/** What All games shows: everything, one group, or the games with one play status. */
export function showFilter(about) {
  openMenu("Show", () => {
    const current = about.group || "all";
    return ["all", ...filterGroups()].map((group) => ({
      key: group, title: group === "all" ? "All groups" : groupName(group), ticked: group === current,
      ...(statusOf(group) ? { icon: STATUS_ICONS[statusOf(group)] } : { group }),
      press: () => {
        about.group = group === "all" ? null : group;
        about.restart();
        play("open");
        back();
      },
    }));
  });
}

/** Games that were hidden, to look at one and bring it back. */
export function hiddenGames(view) {
  const games = library.hidden;
  title(view, "Hidden games", games.length ? countOf(games.length) : "None are hidden now");
  view.first = games.length ? `grid:${games[0].id}` : null;
  grid(view, games, size.layout.top + size.layout.title);
}

// -- settings -------------------------------------------------------------

const SCREENS = [["auto", "Automatic"], ["desk", "Desk"], ["couch", "Couch"]];
const HINTS = [["auto", "Automatic"], ["xbox", "Xbox"], ["playstation", "PlayStation"],
  ["plain", "Plain"]];

/** A value with a few answers, changed with left and right or by pressing it. */
function choice(options, current, change) {
  const i = Math.max(0, options.findIndex(([value]) => value === current));
  const adjust = (step) => change(options[(i + step + options.length) % options.length][0]);
  return { value: options[i][1], adjust, press: () => adjust(1) };
}

/** In steps of ten. Pressing it goes round, left and right stop at the ends. */
function volume() {
  const { volume: now, sound } = choices;
  const set = (next) => changeSound({ volume: next });
  return {
    value: `${now}%`, dim: !sound,
    adjust: (step) => set(clamp(now + step * 10, 10, 100)),
    press: () => set(now >= 100 ? 10 : now + 10),
  };
}

export function settings(view) {
  const { layout, margin } = size;
  title(view, "Settings");
  const sections = [
    ["Controller and screen", [
      ["screen", "Screen", choice(SCREENS, chosenView(), changeScreen)],
      ["hints", "Button hints", choice(HINTS, choices.hints, changeHints)],
      ["full", "Full screen", {
        value: document.fullscreenElement ? "On" : "Off", press: toggleFullScreen,
      }],
    ]],
    ["Sound", [
      ["sound", "Menu sounds", choice([[true, "On"], [false, "Off"]], choices.sound,
        (sound) => changeSound({ sound }))],
      ["volume", "Volume", volume()],
    ]],
    ["Library", [
      ["groups", "Edit groups", {
        value: `${shownGroups().length} shown`, press: () => openEditGroups(),
      }],
      ["hidden", "Hidden games", {
        value: library.hidden.length ? String(library.hidden.length) : "None", press: openHidden,
      }],
    ]],
  ];
  let y = layout.top + layout.title + 54;
  for (const [name, rows] of sections) {
    const isFirst = name === sections[0][0];
    rows.forEach(([key, text, row], i) => {
      const band = view.band(y, layout.row, {
        key: `setting ${key}`, toTop: isFirst, roomAbove: 180, roomBelow: 60, after: 60 });
      if (i === 0) band.html = `<div class="heading section">${name}</div>`;
      view.add(band, `setting:${key}`, "row", margin, layout.rows,
        { title: text, look: `${text}${row.value}${row.dim}`, ...row });
      y += layout.row + 8;
    });
    y += 92;
  }
}
