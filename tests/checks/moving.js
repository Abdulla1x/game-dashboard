// Moving around: with every input, on every screen, and while the library changes.

import { choices, saveChoices } from "/choices.js";
import { tileOf } from "/engine.js";
import { gamesOf, library, shelfGroups } from "/library.js";
import { back, changeScreen, goHome, openAll, topView } from "/navigate.js";
import { letters, listed } from "/screens.js";
import { screenWidth, size } from "/sizes.js";
import {
  DUALSENSE, OTHER_SCREENS, SCREENS, change, frames, keyDown, keyUp, plugIn, press, push, set,
  shelves, unplug, until, wait,
} from "./tools.js";

const DIRECTIONS = ["left", "right", "up", "down"];

/** Tiles that no series of moves leads to. */
export function unreachable() {
  const view = topView();
  if (!view.selected) return [...view.tiles.keys()];
  const seen = new Set([view.selected.key]);
  const queue = [...seen];
  while (queue.length) {
    const key = queue.shift();
    for (const direction of DIRECTIONS) {
      view.goTo(key, { still: true });
      const to = view.next(direction);
      if (to && !seen.has(to.key)) {
        seen.add(to.key);
        queue.push(to.key);
      }
    }
  }
  return [...view.tiles.keys()].filter((key) => !seen.has(key));
}

/** Text that is too small in real pixels, cut off, or in the way of something else. */
export function untidy() {
  const smallest = size.layout.name === "couch" ? 25.99 : 20.99;
  const found = [];
  const walker = document.createTreeWalker(document.getElementById("stage"), NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const { data, parentElement: el } = walker.currentNode;
    const shown = el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    if (!data.trim() || !shown) continue;
    const pixels = parseFloat(getComputedStyle(el).fontSize) * size.scale * devicePixelRatio;
    if (pixels < smallest) found.push(`${data.trim().slice(0, 20)}: ${pixels.toFixed(1)} px`);
  }
  for (const face of document.querySelectorAll(
    ".filter .face, .row .face, .button .face, .panel h2, .field, .action b, .action p, " +
    ".command .face, .figures dd, .figures dt, .facts h1 b, .facts dd, .view-start .text b, .picked b, .picked p")) {
    if (!face.checkVisibility({ visibilityProperty: true })) continue;
    if (face.scrollWidth > face.clientWidth + 1 || face.scrollHeight > face.clientHeight + 1) {
      found.push(`cut off: ${face.textContent.trim().slice(0, 30)}`);
    }
  }
  for (const name of document.querySelectorAll(".view-settings .row b, .view-check .row u, .view-space .row u, .words.line")) {
    if (name.checkVisibility({ visibilityProperty: true }) && name.scrollWidth > name.clientWidth + 1) {
      found.push(`cut short: ${name.textContent}`);
    }
  }
  // The text of a group tile grows upwards, which the browser does not count as too much.
  for (const face of document.querySelectorAll(".group .face")) {
    if (!face.checkVisibility({ visibilityProperty: true })) continue;
    const box = (el) => el.getBoundingClientRect();
    const [name, icon, line] = ["b", ".drawing > .icon", "p"].map((s) => face.querySelector(s));
    const top = icon.checkVisibility() ? box(icon).bottom : box(face).top;
    if (box(name).top < top - 1 || box(line).bottom > box(face).bottom
        || name.scrollWidth > name.clientWidth + 1) found.push(`does not fit: ${name.textContent}`);
  }
  for (const heading of document.querySelectorAll(".heading")) {
    if (heading.checkVisibility({ visibilityProperty: true })
        && (heading.lastElementChild ?? heading).getBoundingClientRect().right > innerWidth - 90 * size.scale) {
      found.push(`too wide: ${heading.textContent}`);
    }
  }
  // The numbers of a chart, and what stands beside its heading.
  const boxes = (selector) => [...document.querySelectorAll(`.view-stats:not(.off) ${selector}`)]
    .filter((el) => el.textContent && el.checkVisibility({ visibilityProperty: true }))
    .map((el) => ({ el, box: el.getBoundingClientRect() }));
  for (const selector of [".bar b", ".bar small", ".heading, .view-stats .legend"]) {
    const all = boxes(selector);
    all.forEach(({ el, box }, i) => all.slice(i + 1).forEach(({ box: other }) => {
      if (box.left < other.right && other.left < box.right && box.top < other.bottom
          && other.top < box.bottom) found.push(`meets the next one: ${el.textContent.trim()}`);
    }));
  }
  const leaf = document.querySelector(".view-year:not(.off) .leaf");
  if (leaf) {
    const [frame, button] = [leaf, document.querySelector(".view-year .command")].map((el) => el.getBoundingClientRect());
    for (const el of leaf.querySelectorAll("h2, p, li, .chart, .wall, .logo, .legend, .top img, .wall img")) {
      const box = el.getBoundingClientRect();
      if (box.top < 16 * size.scale || box.right > frame.right + 1 || box.bottom > button.top - 13 * size.scale) {
        found.push(`outside the page: ${leaf.dataset.page} ${el.className || el.tagName} ${Math.round(box.top)} ${Math.round(box.bottom)}`);
      }
      if (el.matches("h2, p, li") && (el.scrollWidth > el.clientWidth + 1)) found.push(`cut off: ${el.textContent}`);
    }
    const parts = [...leaf.children].map((el) => el.getBoundingClientRect());
    parts.slice(1).forEach((box, i) => { if (box.top < parts[i].bottom - 1) found.push(`${leaf.dataset.page}: part ${i + 1} meets the one above`); });
  }
  const [hints, buttons] = ["hints", "buttons"].map((id) =>
    document.getElementById(id).getBoundingClientRect());
  const strip = document.getElementById("playing");
  if (strip.checkVisibility()) {
    const name = strip.querySelector("b").getBoundingClientRect();
    const box = strip.getBoundingClientRect();
    if (box.left < hints.right - 1 || (buttons.width && box.right > buttons.left)
        || box.right > innerWidth - 40 * size.scale) found.push("the strip meets something");
    if (name.width < 100 * size.scale) found.push("the strip has no room for a name");
  }
  const lists = [...document.querySelectorAll(".view-game:not(.off) .facts")];
  if (lists.some((el) => el.getBoundingClientRect().top < 0)) found.push("the facts reach the top");
  if (hints.right > innerWidth - 90 * size.scale) found.push("hints reach the edge");
  if (buttons.width && hints.right > buttons.left) found.push("hints meet the buttons");
  return found;
}

export async function screens(only) {
  const out = { view: size.layout.name, tiles: {}, problems: [] };
  const list = only || { ...SCREENS, ...(library.absent.length ? OTHER_SCREENS : {}) };
  for (const [name, open] of Object.entries(list)) {
    await open();
    await frames(3);
    const { tiles } = topView();
    out.tiles[name] = tiles.size;
    for (const key of unreachable()) out.problems.push(`${name}: cannot reach ${key}`);
    topView().goTo([...tiles.keys()].at(-1));
    await frames(3);
    for (const problem of untidy()) out.problems.push(`${name}: ${problem}`);
  }
  return out;
}

/** Every other tile and text size, one after the other. */
export async function everySize(only) {
  const out = { view: size.layout.name, problems: [], perRow: {} };
  for (const text of ["normal", "large"]) {
    for (const tiles of ["small", "normal", "large"]) {
      changeScreen({ tiles, text });
      goHome();
      await frames(3);
      out.perRow[tiles] = size.layout.grid.columns;
      if (tiles === "normal" && text === "normal" && !only) continue;   // that is what `screens` checks
      out.problems.push(...(await screens(only)).problems.map((p) => `${tiles}, ${text}: ${p}`));
    }
  }
  return out;
}

export async function everySizeWhilePlaying() {
  await playThree();
  return everySize();
}

/** All games in each order. */
export async function sorting() {
  const out = {};
  openAll();
  const view = topView();
  const sortBy = (key) => {
    view.goTo("filter:sort");
    press("Enter");
    topView().goTo(`menu:${key}`);
    press("Enter");
  };
  const value = () => view.tiles.get("filter:sort").value;
  const falls = (what) => listed(view).every((g, i, all) => !i || all[i - 1][what] >= g[what]);
  const line = (i) => {
    view.goTo(`grid:${listed(view)[i].id}`);
    return view.selected.el.querySelector(".caption small").textContent;
  };
  sortBy("hours");
  await frames(2);
  out.hours = [value(), falls("seconds"), line(0), document.querySelector(".letters").children.length];
  out.staysOnTheButton = (sortBy("size"), view.selected.key);
  out.size = [value(), falls("bytes"), line(0)];
  const at = view.selected.key;
  press("PageDown");
  out.noLettersToJump = view.selected.key === at;
  out.fits = untidy();
  press("Escape");
  press("End");
  await frames(2);
  out.again = [value(), listed(view)[0].place, line(0), letters(view).size > 5];
  return out;
}

/** The same with games running, one of them with a long name. */
export async function screensWhilePlaying() {
  await playThree();
  return screens();
}

const playThree = () => change((games) => [6, 5, 8].forEach((i, place) => {
  const game = games.find((g) => g.id === `folder:T--${i}`);
  game.playing_since = Date.now() / 1000 - 50_000 + place;
  if (i === 8) game.name = "The Extraordinarily Long Chronicle of a Game: Definitive Edition";
}));

export async function goingBack() {
  const out = {};
  const view = topView();
  const { key } = shelves()[2].tiles[3];
  view.goTo(key);
  const { y } = view;
  press("End");
  out.allOpened = topView().name;
  press("Escape");
  out.sameTileAndPlace = topView() === view && view.selected.key === key && view.y === y;
  press("Tab", { shiftKey: true });
  out.shiftTab = topView().name;
  press("Backspace");
  press("F2");
  out.settings = topView().name;
  press("F2");
  out.settingsAgain = topView().name;

  // All games shows one group, and then all of them again.
  const { group } = shelves()[1];
  press("End");
  topView().goTo("filter:show");
  press("Enter");
  topView().goTo(`menu:${group}`);
  press("Enter");
  out.onlyThatGroup = topView().name === "all"
    && listed(topView()).length === gamesOf(group).length;
  topView().goTo("filter:show");
  press("Enter");
  out.menu = topView().name;
  topView().goTo("menu:all");
  press("Enter");
  out.allAgain = topView().name === "all" && listed(topView()).length === library.games.length;
  topView().goTo("filter:sort");
  press("Enter");
  topView().goTo("menu:recent");
  press("Enter");
  out.recentFirst = listed(topView())[0].id === gamesOf("all")[0].id;
  press("Escape");
  out.enterOnAGame = (view.goTo(key), press("Enter"),
    topView().name === "game" && topView().gameId === view.tiles.get(key).game.id);
  return out;
}

/** Hold a direction with key events the way Windows sends them, then let go. */
async function hold(key, ms) {
  const from = topView().selected.key;
  const until = performance.now() + ms;
  keyDown(key);
  while (performance.now() < until) {
    await wait(33);
    keyDown(key, { repeat: true });
  }
  keyUp(key);
  const at = topView().selected.key;
  const { y } = topView();
  await wait(400);
  return { moved: at !== from, stayed: topView().selected.key === at && topView().y === y };
}

export async function holding() {
  const told = [];
  const { postMessage } = Worker.prototype;
  Worker.prototype.postMessage = function post(data) {
    if ("hold" in data) told.push(data.hold);
    postMessage.call(this, data);
  };
  const out = {};
  topView().goTo(shelves()[0].tiles[0]);
  out.right = await hold("ArrowRight", 700);
  out.down = await hold("ArrowDown", 700);
  openAll();
  out.downInAll = await hold("ArrowDown", 900);
  out.pictureWorkerTold = told.join();

  // Another window coming to the front lets go of everything.
  keyDown("ArrowUp");
  await wait(450);
  dispatchEvent(new Event("blur"));
  const { key } = topView().selected;
  await wait(400);
  out.stopsWithTheWindow = topView().selected.key === key;
  dispatchEvent(new Event("focus"));
  keyUp("ArrowUp");
  press("ArrowDown");
  out.worksAgain = topView().selected.key !== key;
  return out;
}

const CONTROLLERS = {
  "Xbox by cable": "Xbox 360 Controller (XInput STANDARD GAMEPAD)",
  "Xbox by Bluetooth": "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)",
  DualSense: DUALSENSE,
  "DualShock 4": "Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)",
  unknown: "8BitDo (STANDARD GAMEPAD Vendor: 2dc8 Product: 3106)",
};

export async function controllers() {
  const out = {};
  for (const [name, id] of Object.entries(CONTROLLERS)) {
    goHome();
    const view = topView();
    view.goTo(view.first);
    const pad = plugIn(id);
    await frames(2);
    const places = [view.selected.key];
    for (const button of [13, 15, 5]) {   // down, right, right bumper
      await push(pad, button);
      places.push(view.selected.key);
    }
    const hint = document.querySelector("#hints kbd");
    await push(pad, 7);
    const all = topView().name;
    await push(pad, 1);
    out[name] = {
      moves: new Set(places).size, all, back: topView().name,
      hint: hint.textContent || hint.querySelectorAll("circle, path, rect").length,
    };
  }
  return out;
}

export async function controllerTrouble() {
  const out = {};
  const view = topView();
  const row = shelves()[0].tiles;
  const id = CONTROLLERS["Xbox by cable"];

  const [pad, copy] = [plugIn(id, 0), plugIn(id, 1)];   // Steam adds a copy
  await frames(2);
  view.goTo(row[0]);
  set(pad, 15, 1);
  set(copy, 15, 1);
  await frames(4);
  set(pad, 15, 0);
  set(copy, 15, 0);
  await frames(4);
  out.copyMoves = view.selected.index;

  unplug(1);
  view.goTo(row[0]);
  set(pad, 15, 1);
  await wait(600);
  unplug(0);
  await frames(2);
  const at = view.selected.index;
  await wait(400);
  out.unplugged = { moved: at > 1, stayed: view.selected.index === at };

  const other = plugIn(CONTROLLERS["Xbox by Bluetooth"]);
  view.goTo(row[0]);
  Object.assign(other, { axes: [0.3, 0.2, 0, 0], timestamp: performance.now() });
  await frames(5);
  out.drift = view.selected.index;
  Object.assign(other, { axes: [0.95, 0.2, 0, 0], timestamp: performance.now() });
  await wait(1000);
  other.axes = [0, 0, 0, 0];
  await frames(3);
  const stick = view.selected.index;
  await wait(300);
  out.stick = { moved: stick > 4 && stick < 12, stayed: view.selected.index === stick };
  return out;
}

export async function mouse() {
  const out = {};
  const view = topView();
  const point = (type, el, more = {}) => {
    const box = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true,
      clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, ...more }));
  };
  const target = shelves()[0].tiles[2];
  point("mousemove", document.getElementById("bar"));
  point("mousemove", target.el);
  out.pointingSelects = view.selected === target;
  target.el.dispatchEvent(new WheelEvent("wheel", { deltaY: 900, bubbles: true }));
  out.wheelScrolls = view.y > 500;
  press("ArrowDown");
  out.keyStartsFromWhatIsSeen = view.isSeen(view.selected);

  view.goTo(view.first, { still: true });
  await frames(3);
  const arrow = document.querySelector('.arrows [data-shelf="1"]');
  const shelf = view.bands.find((band) => band.el === arrow.closest(".band"));
  point("click", arrow);
  out.shelfArrow = shelf.x > 500;
  point("click", view.tiles.get("action:all").el);
  out.clickOpensAll = topView().name;
  point("click", document.querySelector('[data-letter="S"]'));
  out.letter = topView().selected.game.letter;
  out.markedLetter = document.querySelector(".letters .on").textContent;
  topView().goTo("filter:show");
  point("click", topView().selected.el);
  out.menu = topView().name;
  point("click", document.querySelector(".shade"));
  out.clickBesideCloses = topView().name;
  point("mouseup", document.getElementById("stage"), { button: 3 });
  out.sideButton = topView().name;
  return out;
}

/** The library changes while the page is open. */
export async function updates() {
  const out = {};
  const view = topView();
  const shelf = shelves()[4];
  view.goTo(shelf.tiles[4]);
  await wait(300);
  const { key, game } = view.selected;
  const images = () => new Map([...view.el.querySelectorAll(".cover")]
    .map((el) => [tileOf(el).key, el.querySelector("img")]));
  const kept = (before) => {
    const after = images();
    return [...before].filter(([k]) => after.has(k)).every(([k, img]) => after.get(k) === img);
  };
  const place = () => {
    const box = view.selected.el.getBoundingClientRect();
    return `${Math.round(box.x)} ${Math.round(box.y)}`;
  };
  let changes = 0;
  const watcher = new MutationObserver((list) => { changes += list.length; });
  const watch = () => watcher.observe(view.el,
    { subtree: true, childList: true, attributes: true, characterData: true });
  const seen = () => { changes += watcher.takeRecords().length; const n = changes; changes = 0; return n; };

  // The same answer again.
  await change(() => {});
  watch();
  await change(() => {});
  out.sameAnswerChanges = seen();

  // More hours for one game: only its words change.
  let before = images();
  const added = [];
  const pictures = new MutationObserver((list) => added.push(...list));
  pictures.observe(view.el, { subtree: true, attributeFilter: ["src"] });
  await change((games) => { games.find((g) => g.id === game.id).playtime_seconds += 360_000; });
  out.hours = {
    kept: kept(before), pictures: added.length, sameTile: view.selected.key === key,
    changes: seen() < 12,
    said: view.selected.el.querySelector("small").textContent
      === `${((game.seconds + 360_000) / 3600).toLocaleString("en", { maximumFractionDigits: 1 })} hours`,
  };

  // A new game and a removed one above the selected shelf. The tile stays under your eyes.
  before = images();
  const at = place();
  const first = shelfGroups()[0];
  await change((games) => {
    const gone = games.findIndex((g) => g.groups[0] === first);
    games.splice(gone, 1);
    games.push({ ...games[0], id: "folder:T--999", name: "New arrival", groups: [first],
      last_played: 1_800_000_000 });
  });
  await frames(4);
  out.arrival = {
    kept: kept(before), samePlace: place() === at, sameTile: view.selected.key === key,
    shown: view.tiles.has(`${first}:folder:T--999`) && view.tiles.has("recent:folder:T--999"),
  };

  // A whole shelf above goes away.
  const y = place();
  await change((games) => games.forEach((g) => { g.groups = g.groups.filter((x) => x !== first); }));
  await frames(4);
  out.shelfGone = { samePlace: place() === y, sameTile: view.selected.key === key,
    gone: !shelfGroups().includes(first) };

  // The selected game itself goes away: its neighbour takes over.
  const { index, band } = view.selected;
  await change((games) => games.splice(games.findIndex((g) => g.id === game.id), 1));
  out.selectedGone = view.selected.band.group === band.group && view.selected.index === index
    && view.selected.el.classList.contains("on")
    && document.querySelectorAll(".view-home .on").length === 1;

  // A new cover is a new address on the same image.
  const other = view.selected;
  const img = other.el.querySelector("img");
  await change((games) => { games.find((g) => g.id === other.game.id).pictures.cover.v = "new"; });
  out.newCover = view.selected.el.querySelector("img") === img && img.src.endsWith("v=new");

  // Everything goes, and comes back.
  let saved;
  await change((games) => { saved = games.splice(0); });
  press("ArrowDown");
  out.empty = view.tiles.size === 3 && document.querySelector(".heading").textContent === "No games yet";
  await change((games) => games.push(...saved));
  press("ArrowDown");
  out.fullAgain = view.tiles.size > 100 && Boolean(view.selected);
  return out;
}

export async function choosingTheView() {
  const out = { automatic: size.layout.name, screen: screenWidth() };
  changeScreen({ view: "couch" });
  out.chosen = size.layout.name;
  const onServer = async () => (await (await fetch("/api/view")).json()).view;
  await wait(600);
  out.saved = (await onServer()).screens;
  // A visit later, the page reads the choice again.
  const later = await import("/choices.js?later");
  out.remembered = later.choices.screens;
  // On another screen the choice does not apply.
  Object.defineProperty(screen, "width", { configurable: true, get: () => 2000 });
  dispatchEvent(new Event("resize"));
  out.onAnotherScreen = size.layout.name;
  changeScreen({ tiles: "large" });
  await wait(600);
  out.both = (await onServer()).screens;
  choices.screens = {};
  saveChoices();
  await wait(600);
  out.cleared = (await onServer()).screens;
  back();
  return out;
}

/** Settings the browser kept before the server did are taken over once. */
export async function takingOver() {
  const out = {};
  const KEY = "game-dashboard";
  const onServer = async () => (await fetch("/api/view")).json();
  const visit = async (n) => (await import(`/choices.js?visit${n}`)).choices;
  const brief = ({ screens, hints, sound, volume, pickFrom }) => [screens, hints, sound, volume, pickFrom];
  localStorage.setItem(KEY, JSON.stringify({
    screens: { 3840: "desk" }, hints: "xbox", sound: false, volume: 30, pickFrom: "Survival" }));
  out.nothingYet = (await onServer()).saved;
  out.taken = brief(await visit(1));
  out.server = (await onServer()).view;
  out.browser = localStorage.getItem(KEY);

  // From now on the server's count, whatever another browser still has.
  localStorage.setItem(KEY, JSON.stringify({ volume: 90 }));
  out.serverCounts = (await visit(2)).volume;

  // A dashboard that was not restarted yet does not keep them: then the browser does.
  localStorage.setItem(KEY, JSON.stringify({ screens: { 2560: "couch" }, volume: 80 }));
  const real = window.fetch;
  window.fetch = async () => new Response('{"error": "unknown endpoint"}', { status: 404 });
  const old = await import("/choices.js?visit3");
  old.choices.volume = 70;
  old.saveChoices();
  await wait(400);
  window.fetch = real;
  out.without = [old.choices.screens, JSON.parse(localStorage.getItem(KEY)).volume,
    (await onServer()).view.volume];
  return out;
}
