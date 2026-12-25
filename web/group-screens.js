// The group board, the page of one group, choosing games for a group, and editing groups.

import { message } from "./bar.js";
import { deleteGroup, hideGroup, makeGroup, moveGroup, putInGroup, renameGroup } from "./changes.js";
import { View } from "./engine.js";
import { ADD, COMBINE, DOWN, EDIT, RULES, UP } from "./icons.js";
import { countOf, detailsOf, gamesOf, groupName, library, shownGroups } from "./library.js";
import { openMenu } from "./menus.js";
import { back, goBack, open, openAll, openGroup, openGroupFromBoard } from "./navigate.js";
import { combineGroups, groupByRules, openRules } from "./rules-screen.js";
import { grid, title } from "./screens.js";
import { findGames } from "./search.js";
import { clamp, size } from "./sizes.js";
import { play } from "./sounds.js";
import { askName, openKeys, typedText } from "./typing.js";

const GAP = 24;

/** Buttons under a screen's title. Returns where the screen goes on. */
export function buttons(view, list) {
  const { layout, margin } = size;
  const y = layout.top + layout.title;
  const band = view.band(y, layout.filter, { key: "buttons", roomAbove: 200, after: 40 });
  let x = margin;
  for (const [key, name, width, press, options = {}] of list) {
    view.add(band, key, "filter", x, width,
      { value: name, look: `${name}${options.title || ""}`, press, ...options });
    x += width + GAP;
  }
  return y + layout.filter + 44;
}

// -- the board ------------------------------------------------------------

export function board(view) {
  const { layout, margin } = size;
  const { columns, least, twoLines } = layout.board;
  const shown = shownGroups();
  title(view, "Groups", `${shown.length} ${shown.length === 1 ? "group" : "groups"}`);
  const group = (name, press) => ({
    key: `group:${name}`, group: name, title: groupName(name),
    line: countOf(gamesOf(name).length), press,
  });
  const list = [
    group("all", () => openAll()),
    ...["favourites", ...shown].map((name) => group(name, () => openGroupFromBoard(name))),
    { key: "new", icon: ADD, title: "New group", line: "Make your own", press: newGroup },
    { key: "edit", icon: EDIT, title: "Edit groups", line: "Rename, reorder, hide",
      press: () => openEditGroups() },
  ];
  const width = (layout.content - (columns - 1) * GAP) / columns;
  const top = layout.top + layout.title;
  const rows = Math.ceil(list.length / columns);
  const height = Math.floor(clamp((size.height - top - 34 - (rows - 1) * GAP) / rows, least, 236));
  let band;
  list.forEach(({ key, ...tile }, i) => {
    const row = Math.floor(i / columns);
    if (i % columns === 0) {
      band = view.band(top + row * (height + GAP), height,
        { key: `row ${row}`, roomAbove: row ? 40 : top, roomBelow: 40, after: 30 });
    }
    view.add(band, key, "group", margin + (i % columns) * (width + GAP), width,
      { ...tile, lines: height < twoLines ? 1 : 2, look: `${library.version} ${height}` });
  });
  view.first = "group:all";
}

// -- one group ------------------------------------------------------------

export function groupPage(view) {
  const { group } = view;
  const { layout } = size;
  const games = gamesOf(group);
  const own = group !== "favourites";
  const filling = Object.keys(detailsOf(group)?.rules || {}).length > 0;
  let note = `${countOf(games.length)}${filling ? ", fills itself" : ""}`;
  if (!games.length && filling) note = "No game fits its rules";
  if (!games.length && !own) note = "None yet. Press the heart on a game to add it.";
  title(view, groupName(group), note, group);
  view.first = games.length ? `grid:${games[0].id}` : filling ? "group:rules" : "group:add";
  const y = own ? buttons(view, [
    ["group:add", "Add games", layout.buttons[0], () => openAddGames(group)],
    ["group:edit", "Edit group", layout.buttons[1], () => openEditGroups(group)],
    ...(detailsOf(group)?.mood ? [] : [["group:rules", "Rules", layout.buttons[2], () => openRules(group)]]),
  ]) : layout.top + layout.title;
  grid(view, games, y);
}

// -- choosing games -------------------------------------------------------

function addGames(view) {
  const { group, typing } = view;
  const { layout } = size;
  const chosen = new Set(gamesOf(group));
  title(view, `Add to ${groupName(group)}`, `${chosen.size} chosen`);
  const y = buttons(view, [
    ["add:done", "Done", 220, goBack],
    ["add:find", typing.text || "Just type", layout.find, () => openKeys(view),
      { title: "Search" }],
  ]);
  const games = typing.text ? findGames(typing.text) : library.games;
  const sorted = [...games].sort((a, b) => a.place - b.place);
  view.first = sorted.length ? `grid:${sorted[0].id}` : "add:done";
  grid(view, sorted, y, (game) => {
    const ticked = chosen.has(game);
    return { ticked, press: () => {
      play(ticked ? "remove" : "add");
      putInGroup([game.id], group, !ticked);
    } };
  });
}

export function openAddGames(group) {
  const view = new View("add", addGames);
  view.group = group;
  view.typing = typedText(() => view.restart());
  view.onFavourite = () => view.selected?.press();
  view.onSearch = () => openKeys(view);
  open(view);
}

// -- editing --------------------------------------------------------------

function editGroups(view) {
  const { layout, margin } = size;
  title(view, "Edit groups");
  let y = buttons(view, [["edit:new", "New group", layout.buttons[0], newGroup]]) + 6;
  const widths = layout.editing;
  const nameWidth = layout.content - widths.reduce((sum, width) => sum + width + 12, 0);
  library.groups.forEach(({ name, mood, hidden }, i) => {
    const band = view.band(y, layout.row,
      { key: `edit ${name}`, roomAbove: 120, roomBelow: 40, after: 60 });
    const value = hidden ? "Hidden" : countOf(gamesOf(name).length);
    view.add(band, `edit:${name}`, "row", margin, nameWidth, {
      group: name, title: name, value, dim: hidden, look: `${value}${library.version}`,
      press: () => openGroup(name),
    });
    const sure = view.sure === name;
    const last = i === library.groups.length - 1;
    let x = margin + nameWidth + 12;
    [
      ["add", { title: "Add games", press: () => openAddGames(name) }],
      ["rename", { title: "Rename", press: () => rename(name) }],
      ["up", { icon: UP, title: "Move up", dim: i === 0, press: () => moveGroup(name, -1) }],
      ["down", { icon: DOWN, title: "Move down", dim: last, press: () => moveGroup(name, 1) }],
      mood
        ? ["hide", { title: hidden ? "Show" : "Hide", press: () => hideGroup(name, !hidden) }]
        : ["delete", { title: sure ? "Sure? Delete" : "Delete", press: () => remove(view, name) }],
    ].forEach(([key, button], j) => {
      view.add(band, `${key}:${name}`, "button", x, widths[j],
        { ...button, look: `${button.title}${Boolean(button.dim)}` });
      x += widths[j] + 12;
    });
    y += layout.row + 12;
  });
  view.first = `edit:${library.groups[0]?.name}`;
}

/** Asks once more on the same button. */
function remove(view, name) {
  if (view.sure === name) {
    view.sure = null;
    play("remove");
    deleteGroup(name);
    message("Group deleted. Its games are still in your library.");
  } else {
    view.sure = name;
    view.layOut();
  }
}

/** On the line of one group, if given. */
export function openEditGroups(group) {
  const view = new View("edit", editGroups);
  view.onSelect = (tile) => {
    if (!view.sure || tile.key === `delete:${view.sure}`) return;
    view.sure = null;
    queueMicrotask(() => view.layOut());   // not in the middle of selecting
  };
  view.refresh();
  if (group) view.goTo(`edit:${group}`, { still: true });
  open(view);
}

/** Three ways to begin. The first one is the usual one, so it is selected. */
function newGroup() {
  const then = (next) => () => { back(); next(); };
  openMenu("New group", () => [
    { key: "choose", icon: ADD, title: "Choose the games", press: then(groupByHand) },
    { key: "combine", icon: COMBINE, title: "Combine groups", press: then(combineGroups) },
    { key: "rules", icon: RULES, title: "Fill it by rules", press: then(groupByRules) },
  ]);
}

function groupByHand() {
  askName("Name the new group", "", async (typed) => {
    const name = await makeGroup(typed);
    return name && (() => openAddGames(name));
  });
}

function rename(name) {
  if (!detailsOf(name)) return;
  askName(`Rename ${name}`, name, async (typed) => (
    typed === name || await renameGroup(name, typed)) && (() => play("add")));
}
