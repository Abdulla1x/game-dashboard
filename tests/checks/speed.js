// How long the work behind a press takes, with the browser's own layout included.

import { makeGroup } from "/changes.js";
import { openAddGames } from "/group-screens.js";
import { openCovers } from "/covers.js";
import { shownGroups } from "/library.js";
import {
  changeTheme, goHome, openAll, openBoard, openGroupFromBoard, openSettings, topView,
} from "/navigate.js";
import { openRules } from "/rules-screen.js";
import { size } from "/sizes.js";
import { openSpace } from "/space.js";
import { askStats, openStats } from "/stats.js";
import { THEMES } from "/themes.js";
import { openYear } from "/year.js";
import { change, frames, keyDown, keyUp, press, saved, shelves, until, wait } from "./tools.js";

function measure(action) {
  const start = performance.now();
  action();
  document.body.getBoundingClientRect();   // makes the browser work out the layout now
  return performance.now() - start;
}

function slowest5(times) {
  const sorted = [...times].sort((a, b) => a - b);
  return Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10;
}

async function repeat(n, action) {
  const times = [];
  for (let i = 0; i < n; i += 1) {
    times.push(measure(() => action(i)));
    await frames(1);
  }
  return slowest5(times);
}

/** Hold a direction while the library changes every 200 ms. */
async function holdThroughUpdates() {
  let updates = 0;
  let missed = 0;
  let last = null;
  const steps = [];
  openAll();
  const view = topView();
  const { move } = view;
  view.move = (...args) => {
    // Between two steps only the hold may move the selection.
    if (last !== null && view.selected.game?.id !== last) missed += 1;
    const moved = move.apply(view, args);
    last = view.selected.game?.id ?? null;
    steps.push(last);
    return moved;
  };
  keyDown("ArrowDown");
  for (let i = 0; i < 10; i += 1) {
    await wait(200);
    await change((games) => {
      games.find((g) => g.id === "folder:T--1").playtime_seconds += 3600;
      if (i % 2) games.push({ ...games[5], id: `folder:T--${900 + i}`, name: `A new game ${i}` });
    });
    updates += 1;
  }
  keyUp("ArrowDown");
  const { key } = view.selected;
  const { y } = view;
  await wait(400);
  delete view.move;
  return { updates, missed, steps: new Set(steps).size > 10,
    stayed: view.selected.key === key && view.y === y };
}

export async function speed() {
  await wait(800);
  const out = { view: size.layout.name, sizes: size.layout.sizes, ms: {} };
  const moves = ["ArrowDown", "ArrowRight", "ArrowRight", "ArrowLeft"];
  out.ms.move = await repeat(60, (i) => press(moves[i % 4]));
  out.ms["next group"] = await repeat(20, (i) => press(i % 4 === 3 ? "PageUp" : "PageDown"));

  const [opening, back] = [[], []];
  for (let i = 0; i < 15; i += 1) {
    opening.push(measure(() => press("End")));
    await frames(1);
    back.push(measure(() => press("Escape")));
    await frames(1);
  }
  out.ms["open All games"] = slowest5(opening);
  out.ms.back = slowest5(back);

  press("End");
  out.ms["move in All games"] = await repeat(40, (i) => press(i % 3 ? "ArrowDown" : "ArrowRight"));
  press("Escape");

  const groups = [];   // from a shelf and from the board
  for (let i = 0; i < 9; i += 1) {
    topView().goTo(shelves()[i].tiles.at(-1));
    groups.push(measure(() => press("Enter")));
    await frames(1);
    press("Escape");
    await frames(1);
  }
  const names = shownGroups();
  for (const group of names) {
    openBoard();
    topView().goTo(`group:${group}`);
    await frames(1);
    groups.push(measure(() => press("Enter")));
    await frames(1);
  }
  out.ms["next group's page"] = await repeat(20, () => press("PageDown"));
  goHome();
  out.ms["open a group"] = slowest5(groups);
  out.ms["open the board"] = await repeat(20, () => press("Tab"));

  // Every letter of a few searches, from the first one, which opens the screen.
  const letters = [];
  for (const text of ["a", "rapid", "zero s", "ae", "the 7th"]) {
    goHome();
    for (const letter of text) {
      letters.push(measure(() => press(letter)));
      await frames(1);
    }
    for (let i = 0; i < text.length; i += 1) {
      letters.push(measure(() => press("Backspace")));
      await frames(1);
    }
  }
  out.ms["type a letter"] = slowest5(letters);

  goHome();
  topView().goTo(shelves()[2].tiles[3]);
  out.ms.heart = await repeat(20, () => press(" "));
  openGroupFromBoard(names[0]);
  openAddGames(names[0]);
  out.ms["tick a game"] = await repeat(20, (i) => press(i % 2 ? "ArrowRight" : "Enter"));
  goHome();
  const pages = [[], []];
  for (let i = 0; i < 20; i += 1) {
    topView().goTo(shelves()[i % 9].tiles[i % 4]);
    await frames(1);
    pages[0].push(measure(() => press("Enter")));
    await wait(i % 2 ? 60 : 330);   // Back while it opens, and after
    pages[1].push(measure(() => press("Backspace")));
    await wait(60);
  }
  [out.ms["open a game"], out.ms["back from a game"]] = pages.map(slowest5);

  goHome();
  const covers = [[], []];
  for (let i = 0; i < 10; i += 1) {
    await wait(1300);   // the covers of the next one are loaded in the meantime
    covers[0].push(measure(() => press("Home")));
    await wait(i * 60);
    covers[1].push(measure(() => press("ArrowUp")));
  }
  [out.ms["start Pick for me"], out.ms["skip Pick for me"]] = covers.map(slowest5);
  goHome();

  const screens = { "open the covers": () => openCovers("folder:T--5"), "open Free up space": openSpace };
  for (const [name, open] of Object.entries(screens)) {
    const times = [];
    for (let i = 0; i < 10; i += 1) {
      times.push(measure(open));
      await wait(150);   // the server answers and the screen is laid out again
      if (i < 9) press("Escape");
      await frames(2);
    }
    out.ms[name] = slowest5(times);
    if (name === "open the covers") await until(() => !topView().looking);
    out.ms[`move in ${name.slice(5)}`] = await repeat(30, (i) => press(moves[i % 4]));
    goHome();
  }

  // A group with rules, which is a third of all games here.
  await makeGroup("By rules", { groups: names.slice(0, 5) });
  await saved.quiet();
  const rules = [];
  for (let i = 0; i < 15; i += 1) {
    goHome();
    await frames(1);
    rules.push(measure(() => openRules("By rules")));
    await frames(2);
  }
  out.ms["open the rules"] = slowest5(rules);
  topView().goTo("rule:hours");
  out.ms["change a rule"] = await repeat(20, () => press("ArrowRight"));
  out.ms["move in the rules"] = await repeat(30, (i) => press(moves[i % 4]));
  await saved.quiet();
  goHome();

  out.held = await holdThroughUpdates();
  return out;
}

/** The same goals in every theme, one after the other on the same page. */
export async function themesSpeed() {
  await askStats();
  await wait(800);
  const out = { view: size.layout.name, sizes: size.layout.sizes, ms: {} };
  const moves = ["ArrowDown", "ArrowRight", "ArrowRight", "ArrowLeft"];
  const opened = async (open) => {
    const times = [];
    for (let i = 0; i < 12; i += 1) {
      times.push(measure(() => open(i)));
      await wait(40);
      goHome();
      await frames(2);
    }
    return slowest5(times);
  };
  for (const [theme] of THEMES) {
    changeTheme(theme);
    await wait(100);
    const ms = {};
    ms.move = await repeat(40, (i) => press(moves[i % 4]));
    ms["open All games"] = await opened(openAll);
    openAll();
    ms["move in All games"] = await repeat(30, (i) => press(i % 3 ? "ArrowDown" : "ArrowRight"));
    goHome();
    ms["open the board"] = await opened(openBoard);
    ms["open a group"] = await opened((i) => openGroupFromBoard(shownGroups()[i % 9]));
    ms["open a game"] = await opened((i) => {
      topView().goTo(shelves()[i % 9].tiles[i % 4]);
      press("Enter");
    });
    ms["open Stats"] = await opened(() => openStats("2026"));
    openStats("2026");
    ms["move in Stats"] = await repeat(20, () => press("ArrowDown"));
    goHome();
    openSettings();
    topView().goTo("setting:theme");
    // Five presses come back to the same theme.
    ms["change the theme"] = await repeat(15, () => press("ArrowRight"));
    goHome();
    out.ms[theme] = ms;
  }
  return out;
}

/** Stats and the yearly summary, with a year of sessions, and Home, which has a block for them. */
export async function statsSpeed() {
  await askStats();
  await wait(500);
  const out = { view: size.layout.name, sizes: size.layout.sizes, ms: {} };
  const several = async (n, open, close) => {
    const times = [];
    for (let i = 0; i < n; i += 1) {
      times.push(measure(() => open(i)));
      await wait(60);
      close?.();
      await frames(2);
    }
    return slowest5(times);
  };
  out.ms["open Home"] = await several(15, () => goHome(), () => openAll());
  goHome();
  out.ms["open Stats"] = await several(20, () => openStats("2026"), () => press("Escape"));
  openStats("2026");
  const periods = ["menu:2026", "menu:30", "menu:all", "menu:7"];
  out.ms["change the period"] = await several(20, (i) => {
    topView().goTo("stats:period");
    press("Enter");
    topView().goTo(periods[i % 4]);
    press("Enter");
  });
  goHome();
  openStats("2026");
  const down = ["ArrowDown", "ArrowDown", "ArrowRight", "ArrowDown", "ArrowRight"];
  out.ms["move in Stats"] = Math.max(await repeat(25, (i) => press(down[i % 5])),
    await repeat(20, (i) => press(i % 4 ? "ArrowUp" : "ArrowLeft")));
  topView().goTo("stats:more");
  out.ms["show all"] = await several(10, () => press("Enter"));
  goHome();
  out.ms["open the year"] = await several(20, () => openYear("2026"), () => press("Escape"));
  openYear("2026");
  await wait(600);
  out.ms["turn a page"] = await several(36, (i) => press(i % 12 < 6 ? "ArrowRight" : "ArrowLeft"));
  goHome();

  // Nothing moves after a direction is let go.
  openStats("2026");
  keyDown("ArrowDown");
  await wait(900);
  keyUp("ArrowDown");
  const { selected, y } = topView();
  await wait(400);
  out.stayed = topView().selected === selected && topView().y === y && selected.band.index > 3;
  return out;
}
