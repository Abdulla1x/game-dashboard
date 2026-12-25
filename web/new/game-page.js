// The page of one game: its art, what is known about it, and what can be done with it.

import { message } from "./bar.js";
import { makeGroup, putInGroup, setStatus } from "./changes.js";
import { View } from "./engine.js";
import { openActions } from "./game-actions.js";
import { escaped } from "./html.js";
import { ADD, DOWNLOAD, HEART, HEART_FILLED, PLAY, STATUS_ICONS, groupIcon } from "./icons.js";
import {
  STATUSES, gameOf, groupColour, hours, isMine, lastPlayed, library, pageColour, playingFor, sizeOf,
  statusName,
} from "./library.js";
import { openMenu } from "./menus.js";
import { forgetPlace } from "./motion.js";
import { back, toggleFavourite } from "./navigate.js";
import { geometry, size } from "./sizes.js";
import { play } from "./sounds.js";
import { startGame } from "./start-game.js";
import { logoBox, setImage } from "./tiles.js";
import { askName } from "./typing.js";

const FRAME = `<div class="behind"></div>
  <div class="art"><img class="wide-art" alt="" decoding="async" draggable="false">
    <img class="cover-art" alt="" draggable="false"><i class="fade"></i></div>
  <div class="panel"><div class="facts"></div></div>`;
const GAP = 20;
const LONG_NAME = 36;   // from here on in smaller letters, or it does not fit in three lines

function groupNames(game) {
  return game.groups.map((group) => {
    const [hue, strength] = groupColour(group);
    return `<span class="in-group"><i class="group-icon" style="--hue:${hue};--strength:${strength}">${
      groupIcon(group)}</i>${escaped(group)}</span>`;
  }).join("") || "None";
}

function facts(game, room) {
  const { width, logo: [across, down] } = size.layout.page;
  let title = `<b class="${game.name.length > LONG_NAME ? "long" : ""}">${escaped(game.name)}</b>`;
  if (game.logo) {
    const [w, h] = logoBox(game.logoSize, width - 190, Math.min(down, room - across));
    title = `<img class="logo" alt="${escaped(game.name)}" src="${escaped(game.logo)}"
      style="width:${w}px;height:${h}px" draggable="false">`;
  }
  if (!isMine(game)) {
    const kind = { launcher: "Launcher", tool: "Tool" }[game.type];
    const list = [
      kind && ["Kind", kind],
      ["Installed", game.here ? "Yes" : "No"],
      hours(game) && ["Played", hours(game)],
      game.here && game.bytes > 0 && ["Size", sizeOf(game)],
      game.missing && ["File", "Not there any more"],
    ].filter(Boolean).map(([name, value]) => `<div><dt>${name}</dt><dd>${escaped(value)}</dd></div>`);
    return `<h1>${title}</h1><dl>${list.join("")}</dl>`;
  }
  const list = [
    ["Played", hours(game) || (game.last ? "Under 6 minutes" : "No hours yet")],
    game.since ? ["Playing now", playingFor(game)] : ["Last played", lastPlayed(game) || "Not yet"],
    ["Size", sizeOf(game) || "Not measured"],
    ["Play status", statusName(game.status)],
  ].map(([name, value]) => `<div><dt>${name}</dt><dd>${escaped(value)}</dd></div>`).join("");
  return `<h1>${title}</h1><dl>${list}<div class="whole"><dt>Groups</dt>
    <dd>${groupNames(game)}</dd></div></dl>`;
}

function gamePage(view) {
  const game = gameOf(view.gameId);
  if (!game) return;
  const { page, name: layoutName } = size.layout;
  const part = (name) => view.el.querySelector(name);
  if (view.fitFor && view.fitFor !== geometry()) forgetPlace(view);
  view.fitFor = geometry();
  view.ownWidth = page.width;
  view.ownMargin = 0;

  part(".panel").style.width = `${page.width}px`;
  part(".art").style.left = `${page.width}px`;
  part(".art").classList.toggle("only-cover", !game.wide && !game.scene);
  view.el.style.setProperty("--page", pageColour(game));
  const wide = part(".wide-art");
  setImage(wide, game.wide || game.scene || game.cover);
  wide.style.objectPosition = game.wide ? `${game.focus}% 25%` : "50% 22%";
  setImage(part(".cover-art"), game.cover);

  // The buttons stand at the bottom, and everything else sits on top of them.
  const [first, second] = [96, 84];
  const under = isMine(game) ? 2 : 1;   // rows of buttons under the large one
  const top = size.height - 56 - (first + under * (GAP + second));
  const room = top - 44;
  const html = facts(game, room);
  const box = part(".facts");
  box.style.bottom = `${size.height + size.layout.bar - room}px`;
  if (view.shownFacts !== html) {
    view.shownFacts = html;
    box.innerHTML = html;
  }

  const inner = page.width - 96 - 72;
  const half = (inner - GAP) / 2;
  const row = (y, height, key) => view.band(y, height, { key, toTop: true, after: 0 });
  const command = (band, key, x, width, options) => view.add(band, `game:${key}`, "command",
    96 + x, width, { look: `${options.title} ${layoutName}`, ...options });
  command(row(top, first, "play"), "play", 0, inner, startOnce(view, game));
  view.first = "game:play";
  if (!isMine(game)) {
    command(row(top + first + GAP, second, "more"), "more", 0, inner,
      { title: "More", press: () => openActions(game.id) });
    return;
  }
  const middle = row(top + first + GAP, second, "choices");
  command(middle, "favourite", 0, half, {
    title: game.favourite ? "Favourite" : "Add to favourites",
    icon: game.favourite ? HEART_FILLED : HEART, press: toggleFavourite });
  command(middle, "status", half + GAP, half, { title: "Play status", press: () => openStatus(game.id) });
  const last = row(top + first + second + 2 * GAP, second, "more");
  command(last, "groups", 0, half, { title: "Groups", press: () => openGroupsOf(game.id) });
  command(last, "more", half + GAP, half, { title: "More", press: () => openActions(game.id) });
}

/** The button that starts the game of a screen. One that is running already is only started
    again when asked twice, and so is installing. */
export function startOnce(view, game) {
  let title = game.type === "game" ? "Play" : "Open";
  if (!game.here) title = view.sure ? `Sure? Open ${game.store}` : "Install";
  else if (game.since) title = view.sure ? "Sure? Start it again" : "Playing now";
  return { title, icon: game.here ? PLAY : DOWNLOAD, main: true, press: () => startOrAsk(view) };
}

function startOrAsk(view) {
  const game = gameOf(view.gameId);
  if ((game.since || !game.here) && !view.sure) {
    view.sure = true;
    view.layOut();
    return;
  }
  view.sure = false;
  view.layOut();
  startGame(game, view.coverPlace);
}

/** Going to another button takes the question back. */
export function watchStart(view, startKey) {
  view.onSelect = ({ key }) => {
    if (!view.sure || key === startKey) return;
    view.sure = false;
    queueMicrotask(() => view.layOut());   // not in the middle of selecting
  };
}

export function makeGamePage(game) {
  const view = new View("game", gamePage, { frame: FRAME });
  view.gameId = game.id;
  watchStart(view, "game:play");
  return view;
}

// -- its menus --------------------------------------------------------------

export function openStatus(id) {
  openMenu("Play status", () => [["", "No status"], ...STATUSES].map(([status, title]) => ({
    key: status || "none", title, icon: STATUS_ICONS[status],
    ticked: (gameOf(id)?.status || "") === status,
    press: () => {
      play(status ? "add" : "remove");
      setStatus([id], status);
      back();
      message(status ? `Marked as ${title.toLowerCase()}` : "Status removed");
    },
  })));
}

export function openGroupsOf(id) {
  const newGroup = () => askName("Name the new group", "", async (typed) => {
    const name = await makeGroup(typed);
    return name && (() => putInGroup([id], name, true));
  });
  openMenu(`Groups for ${gameOf(id).name}`, () => {
    const mine = gameOf(id)?.groups || [];
    return [
      ...library.groups.map(({ name: group }) => {
        const ticked = mine.includes(group);
        return { key: group, group, title: group, ticked,
          press: () => {
            play(ticked ? "remove" : "add");
            putInGroup([id], group, !ticked);
          } };
      }),
      { key: "\tnew", icon: ADD, title: "New group", press: newGroup },
    ];
  });
}
