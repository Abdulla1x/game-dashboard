// Pick for me: covers run past and stop on one game. Then play it, look at it, or pick again.

import { drawBar, message } from "./bar.js";
import { choices, saveChoices } from "./choices.js";
import { View } from "./engine.js";
import { startOnce, watchStart } from "./game-page.js";
import { escaped } from "./html.js";
import { CIRCLE, STATUS_ICONS } from "./icons.js";
import {
  countOf, gameOf, gamesToPick, library, pickSources, playedLine, playingFor, sourceName, statusOf,
} from "./library.js";
import { openMenu } from "./menus.js";
import { fadeIn, fadeOut, passingTimes, runPast } from "./motion.js";
import { back, backTo, goBack, homeChanged, open, openGame, topView } from "./navigate.js";
import { size } from "./sizes.js";
import { hush, play } from "./sounds.js";
import { setImage } from "./tiles.js";

const COVERS = 9;   // that run past
const STOP = 7;     // the one it stops on, so there is one behind it too
const MOST_GROUPS = 3;   // in the line under the name
const APART = 36;
const BUTTONS = 84;
const LONG_NAME = 36;

const FRAME = `<div class="run"><div class="strip"></div></div>
  <div class="picked" role="status"><b></b><p></p></div>`;

// -- choosing -------------------------------------------------------------

/** What it picks from. A group that is gone, hidden or empty counts as the whole library. */
export const pickFrom = () => (
  pickSources().includes(choices.pickFrom) ? choices.pickFrom : "all");

let before = [];    // ids of the last choices, the newest last
let ready = null;   // the next choice, with its covers loaded

const random = (list) => list[Math.floor(Math.random() * list.length)];

function shuffled(list) {
  const rest = [...list];
  return Array.from(list, () => rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
}

/** Games that can come up now: not one that is running, and not one of the last few. */
function candidates(from) {
  const games = gamesToPick(from);
  const idle = games.filter((game) => !game.since);
  const pool = idle.length ? idle : games;
  const here = before.filter((id) => pool.some((game) => game.id === id));
  const recent = new Set(here.slice(here.length - Math.min(here.length, Math.floor(pool.length / 2))));
  const fresh = pool.filter((game) => !recent.has(game.id));
  return { pool, fresh: fresh.length ? fresh : pool };
}

/** Choose the next game and the covers that run past, and load them. */
function deal() {
  const from = pickFrom();
  const { pool, fresh } = candidates(from);
  const chosen = random(fresh);
  if (!chosen) return null;
  const others = shuffled(pool.filter((game) => game !== chosen)).slice(0, COVERS - 1);
  const games = others.length
    ? Array.from({ length: COVERS }, (_, i) => (i === STOP ? chosen : others[i % others.length]))
    : [chosen];
  const covers = games.map((game, i) => {
    const img = new Image();
    img.alt = "";
    img.draggable = false;
    img.src = game.cover;
    img.style.background = game.average;
    img.style.setProperty("--place", others.length ? i - STOP : 0);
    img.decode().catch(() => {});
    return img;
  });
  if (chosen.wide) new Image().src = chosen.wide;   // for its page and the start screen
  return { from, games, covers, chosen, cover: covers[games.indexOf(chosen)] };
}

/** Whether what was prepared can still be shown. */
function isGood({ from, games, chosen }) {
  return from === pickFrom()
    && games.every(({ id, cover }) => gameOf(id)?.cover === cover && !gameOf(id).hidden)
    && candidates(from).fresh.some((game) => game.id === chosen.id);
}

/** Called when there is time, so that the press itself has almost nothing to do. */
export function dealAhead() {
  if (!ready || !isGood(ready)) ready = deal();
}

// -- the screen -----------------------------------------------------------

function pickScreen(view) {
  const { layout, margin } = size;
  const part = (name) => view.el.querySelector(name);
  const game = gameOf(view.gameId);
  const couch = layout.name === "couch";

  // Cover, name and buttons stand in the middle together.
  const text = couch ? 108 : 124;
  const height = Math.min(size.height * 0.56, size.height - layout.top - text - BUTTONS - 120);
  const width = Math.round(height / 1.5);
  const top = Math.round((size.height - height - 40 - text - 36 - BUTTONS) / 2);
  view.coverPlace = { x: Math.round((size.width - width) / 2), y: top, width, height: width * 1.5 };
  const strip = part(".strip");
  Object.assign(strip.style, { left: `${view.coverPlace.x}px`, top: `${top}px` });
  strip.style.setProperty("--wide", `${width}px`);
  strip.style.setProperty("--pitch", `${width + APART}px`);
  view.pitch = width + APART;

  const words = part(".picked");
  words.style.top = `${top + height + 40}px`;
  words.hidden = view.running;
  if (view.running || !game) return;
  setImage(view.deal.cover, game.cover);
  const facts = [game.since ? `Playing now, ${playingFor(game)}` : playedLine(game), ...game.groups.slice(0, MOST_GROUPS)];
  const html = facts.map((fact) => `<span>${escaped(fact)}</span>`).join("");
  words.firstElementChild.textContent = game.name;
  words.firstElementChild.classList.toggle("long", game.name.length > LONG_NAME);
  if (view.shownFacts !== html) {
    view.shownFacts = html;
    words.lastElementChild.innerHTML = html;
  }

  const widths = layout.pick;
  const band = view.band(top + height + 40 + text + 36, BUTTONS, { key: "pick", toTop: true, after: 0 });
  let x = margin + (layout.content - widths.reduce((sum, w) => sum + w + 20, -20)) / 2;
  const from = sourceName(pickFrom());
  [
    ["play", "command", startOnce(view, game)],
    ["again", "command", { title: "Pick again", press: () => pickAgain(view, "again") }],
    ["page", "command", { title: "Open its page", press: () => openGame(game, view.coverPlace) }],
    ["from", "filter", { title: "Pick from", value: from, press: () => choosePickFrom(view) }],
  ].forEach(([key, type, tile], i) => {
    view.add(band, `pick:${key}`, type, x, widths[i],
      { look: `${tile.title} ${tile.value} ${layout.name}`, ...tile });
    x += widths[i] + 20;
  });
  view.first = `pick:${view.goOn}`;
}

/** Show a choice on the screen: the covers run, or it is simply there. */
function run(view, goOn) {
  const next = ready && isGood(ready) ? ready : deal();
  ready = null;
  before = [...before, next.chosen.id].slice(-library.games.length);
  // Pressing Pick again over and over must not end on Play.
  Object.assign(view, { deal: next, gameId: next.chosen.id, goOn, running: true, sure: false });
  view.onAnyPress = () => {
    if (view.running) stop(view);
    return true;
  };
  if (topView() === view) view.layOut();
  else open(view);

  const strip = view.el.querySelector(".strip");
  strip.replaceChildren(...next.covers);
  view.movement = next.covers.length > 1 ? runPast(strip, STOP * view.pitch) : null;
  if (!view.movement) {
    if (next.covers.length === 1) message(`Only one game to pick from: ${sourceName(next.from)}`);
    strip.replaceChildren(next.cover);
    fadeIn(strip);
    stop(view);
  } else {
    passingTimes(STOP).forEach((time) => play("passing", time));
    view.movement.finished.then(() => stop(view)).catch(() => {});
    drawBar();
  }
  setTimeout(() => requestIdleCallback(dealAhead, { timeout: 1500 }), 1200);
}

/** The covers stand still, on the choice. A press gets here early. */
function stop(view) {
  if (!view.running) return;
  view.running = false;
  view.onAnyPress = null;
  hush();
  view.movement?.finish();
  if (topView() === view) play("chosen");
  const { covers, cover } = view.deal;
  const others = covers.filter((img) => img !== cover && img.parentNode);
  Promise.all(others.map(fadeOut)).then(() => others.forEach((img) => img.remove())).catch(() => {});
  view.layOut();
  fadeIn(view.el.querySelector(".picked"));
  drawBar();
}

function pickAgain(view, goOn) {
  if (gamesToPick(pickFrom()).length) run(view, goOn);
}

/** From any screen. Pressed again on its own screen, it picks another one. */
export function openPick() {
  if (!library.games.length) {
    message("There are no games to pick from yet.");
    return;
  }
  while (topView().overlay) back();
  const shown = topView().name === "pick" ? topView() : backTo("pick");
  if (shown) {
    pickAgain(shown, "again");
    return;
  }
  const view = new View("pick", pickScreen, { frame: FRAME });
  view.sound = "";   // it has its own
  watchStart(view, "pick:play");
  view.onClose = () => {
    if (!view.running) return;
    view.running = false;
    view.movement?.cancel();
    hush();
  };
  run(view, "play");
}

// -- pick from ------------------------------------------------------------

function choosePickFrom(view) {
  openMenu("Pick from", () => pickSources().map((from) => ({
    key: from, title: sourceName(from), ticked: from === pickFrom(),
    value: countOf(gamesToPick(from).length),
    ...(statusOf(from) ? { icon: STATUS_ICONS[statusOf(from)] }
      : from.startsWith("\t") ? { icon: CIRCLE } : { group: from }),
    press: () => {
      if (from === pickFrom()) {
        goBack();
        return;
      }
      choices.pickFrom = from;
      saveChoices();
      homeChanged();
      back();
      pickAgain(view, "play");
    },
  })));
}
