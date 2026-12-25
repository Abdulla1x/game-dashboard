// What the checks share: pressing keys, faking controllers, changing the library.

import { makeGroup, putInGroup, setStatus, watchChanges } from "/changes.js";
import { choices } from "/choices.js";
import { openCovers } from "/covers.js";
import { openActions } from "/game-actions.js";
import { openGroupsOf, openStatus } from "/game-page.js";
import { openAddGames, openEditGroups } from "/group-screens.js";
import { ABSENT, TOOLS, gameOf, library } from "/library.js";
import { openAddApp } from "/library-screens.js";
import { update } from "/main.js";
import {
  goHome, openAll, openBoard, openCheck, openFolders, openGame, openGroup, openSettings, topView,
} from "/navigate.js";
import { openPick } from "/pick.js";
import { openRules } from "/rules-screen.js";
import { showFilter } from "/screens.js";
import { openSpace } from "/space.js";
import { startGame } from "/start-game.js";
import { askStats, openStats } from "/stats.js";
import { openYear } from "/year.js";
import { askName, openSearch } from "/typing.js";

export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export async function frames(n = 2) {
  for (let i = 0; i < n; i += 1) await new Promise((done) => requestAnimationFrame(done));
}

export const keyDown = (key, more = {}) => document.getElementById("stage").dispatchEvent(
  new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more }));
export const keyUp = (key) => document.getElementById("stage").dispatchEvent(
  new KeyboardEvent("keyup", { key, bubbles: true }));
export function press(key, more) {
  keyDown(key, more);
  keyUp(key);
}

/** Type on a real keyboard. */
export function type(text) {
  for (const letter of text) press(letter);
}

const warnings = [];
const { warn } = console;
console.warn = (...words) => { warnings.push(words.map((w) => w?.stack || w).join(" ")); warn(...words); };

/** Wait until something is so. A check that would wait for ever says what for. */
export async function until(condition) {
  const end = performance.now() + 10_000;
  while (!condition()) {
    if (performance.now() > end) throw Error(`waited in vain for ${condition}, on ${topView().name}, last message: "${
        document.getElementById("message").textContent}", warnings: ${warnings.join("; ") || "none"}`);
    await wait(25);
  }
}

/** Once everything is saved: does the server have what the page shows? */
export async function saved() {
  await saved.quiet();
  const now = await (await fetch("/api/games")).json();
  const ours = new Map([library.games, library.absent, library.tools, library.hidden].flat()
    .map((g) => [g.id, g]));
  return JSON.stringify(now.group_details) === JSON.stringify(library.groups)
    && now.games.length === ours.size && now.games.every((game) => (
      game.favourite === ours.get(game.id).favourite
      && (game.status || "") === ours.get(game.id).status
      && Boolean(game.hidden) === ours.get(game.id).hidden
      && (game.companions || []).join() === ours.get(game.id).companions.join()
      && game.groups.join() === ours.get(game.id).chosen.join()
      && (game.left_out || []).join() === ours.get(game.id).leftOut.join()));
}
saved.quiet = () => until(() => watchChanges()());

export const DUALSENSE = "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)";

export const shelves = () => topView().bands.filter((band) => band.group);

const gamePage = (i, then = () => {}) => {
  const id = typeof i === "number" ? `folder:T--${i}` : i;
  goHome();
  openGame(gameOf(id));
  then(id);
};
const under = (i, open) => { gamePage(i); open(`folder:T--${i}`); };
const more = (key) => {
  under(5, openActions);
  topView().goTo(`menu:${key}`);
  press("Enter");
};

const gamePicked = "folder:T--8";
const ruled = "A group that fills itself by its rules";

/** All games with only one of its lists. */
export function showOnly(group) {
  topView().goTo("filter:show");
  press("Enter");
  topView().goTo(`menu:${group}`);
  press("Enter");
}

/** Every screen there is, each opened from Home. */
export const SCREENS = {
  home: () => goHome(),
  all: () => openAll(),
  group: () => { goHome(); openGroup("Survival"); },
  "favourites, none yet": () => { goHome(); openGroup("favourites"); },
  board: () => { goHome(); openBoard(); },
  search: () => { goHome(); openSearch("ra"); },
  "search with keys": () => topView().onSearch(),
  "a group found by searching": () => { goHome(); openSearch("surv"); },
  "add games": () => { goHome(); openAddGames("Survival"); },
  "edit groups": () => { goHome(); openEditGroups(); },
  "a new group": () => { goHome(); openBoard(); topView().goTo("new"); press("Enter"); },
  "combine groups": () => { topView().goTo("menu:combine"); press("Enter"); },
  "rules of a group": async () => {
    if (!library.groups.some((g) => g.name === ruled)) {
      await makeGroup(ruled, { groups: ["Survival", "Chill & building"], hours: "under2" });
      putInGroup(["folder:T--0", "folder:T--1"], ruled, true);
      putInGroup(["folder:T--6"], ruled, false);
    }
    goHome();
    openRules(ruled);
  },
  "where its games come from": () => { topView().goTo("rule:groups"); press("Enter"); },
  "a group with rules": () => { goHome(); openGroup(ruled); },
  "name a group": () => { goHome(); askName("Name the new group", "x", () => {}); },
  menu: () => { openAll(); showFilter(topView()); },
  settings: () => { goHome(); openSettings(); },
  "game folders": async () => {
    goHome();
    openFolders();
    await until(() => topView().tiles.size > 2);
  },
  "a new key": async () => {
    goHome();
    openSettings();
    await until(() => topView().tiles.get("setting:port").value !== "…");
    topView().goTo("setting:steamgriddb_key");
    press("Enter");
  },
  "add a game": () => { goHome(); openAddApp(); },
  "path of a new game": () => { topView().goTo("menu:target"); press("Enter"); },
  "a game with a logo": () => gamePage(5),
  "a game with a name": () => gamePage(8),
  "play status": () => under(5, openStatus),
  "groups of a game": () => under(5, openGroupsOf),
  more: () => under(5, openActions),
  "launch with": () => more("with"),
  "choose the program": () => more("program"),
  "choose a cover": async () => {
    under(5, openCovers);
    await until(() => !topView().looking);
  },
  "an own cover": () => { topView().goTo("way:own"); press("Enter"); },
  "free up space": async () => {
    goHome();
    openSpace();
    await until(() => document.querySelector(".view-space .drives b"));
  },
  "asking once more": () => press("Enter"),
  "did not start": async () => {
    under(8, (id) => startGame(gameOf(id)));
    await until(() => topView().state !== "asking");
  },
  "pick for me": () => { goHome(); openPick(); press("ArrowUp"); },
  "pick from": () => { topView().goTo("pick:from"); press("Enter"); },
  "pick for me, one game": () => {   // the one that gets a long name when games are running
    setStatus([gamePicked], "want");
    choices.pickFrom = "\tstatus want";
    goHome();
    openPick();
  },
};

const statsOf = (period) => async () => {
  await askStats();
  goHome();
  openStats(period);
};

/** The screens of numbers, which need sessions. */
export const STATS_SCREENS = {
  stats: statsOf(),
  "stats of a year": statsOf("2026"),
  "every game of a year": () => { topView().goTo("stats:more"); press("Enter"); },
  "stats of a month": statsOf("2026-12"),
  "one day": () => { topView().goTo("bar:2026-12-27"); press("Enter"); },
  "stats of a week": statsOf("7"),
  "stats of all time": statsOf("all"),
  period: () => { topView().goTo("stats:period"); press("Enter"); },
};

/** Every page of the yearly summary. */
export const YEAR_SCREENS = Object.fromEntries(
  ["start", "most", "top", "months", "longest", "when", "counted"].map((page, i) => [`year, ${page}`, async () => {
    await askStats();
    goHome();
    openYear("2026");
    topView().goToPage(i);
    if (topView().page !== page) throw new Error(`page ${i} is ${topView().page}, not ${page}`);
  }]));

// -- the library, as the server would send it -----------------------------

let answer = null;

/** Change what the server answers, and let the page ask for it. */
export async function change(edit) {
  if (!answer) {
    answer = await (await fetch("/api/games")).json();
    const real = window.fetch;
    window.fetch = (address, options) => (address === "/api/games" && !options
      ? Promise.resolve(new Response(JSON.stringify(answer))) : real(address, options));
  }
  edit(answer.games);
  await update();
}

// -- controllers ----------------------------------------------------------

const pads = [null, null, null, null];

export function plugIn(id, index = 0) {
  navigator.getGamepads = () => pads.map((pad) => pad && {
    ...pad, axes: [...pad.axes],
    buttons: pad.values.map((value) => ({ value, pressed: value > 0.1 })),
  });
  pads[index] = { id, index, connected: true, mapping: "standard", timestamp: 1,
    axes: [0, 0, 0, 0], values: Array(17).fill(0) };
  return pads[index];
}

export function unplug(index) {
  pads[index] = null;
  dispatchEvent(Object.assign(new Event("gamepaddisconnected"), { gamepad: { index, id: "" } }));
}

export function set(pad, button, value) {
  pad.timestamp = performance.now();
  pad.values[button] = value;
}

export async function push(pad, button) {
  set(pad, button, 1);
  await frames(3);
  set(pad, button, 0);
  await frames(3);
}

/** Screens that need more than installed games. */
export const OTHER_SCREENS = {
  "not installed": () => { openAll(); showOnly(ABSENT); },
  "launchers and tools": () => { openAll(); showOnly(TOOLS); },
  "search for both": () => { goHome(); openSearch("abs"); },
  "a game that is not installed": () => gamePage("owned:S--503"),
  "install it": () => { topView().goTo("game:play"); press("Enter"); },
  "more about it": () => gamePage("owned:S--501", openActions),
  "a launcher": () => gamePage("folder:A--600"),
  "more about a launcher": () => gamePage("folder:A--602", openActions),
  kind: () => { topView().goTo("menu:kind"); press("Enter"); },
  "check the library": () => { goHome(); openCheck(); },
  "settings with something to look at": () => { goHome(); openSettings(); },
};
