// Which screen is showing, and what each action does.

import { clearHeld } from "./input.js";
import { drawBar, message } from "./bar.js";
import { setFavourite } from "./changes.js";
import { choices, saveChoices } from "./choices.js";
import { View } from "./engine.js";
import { makeGamePage } from "./game-page.js";
import { board, groupPage } from "./group-screens.js";
import { detailsOf, gameOf, isMine, library, shownGroups } from "./library.js";
import { checkLibrary } from "./library-screens.js";
import { closeBack, isLeaving, openFrom } from "./motion.js";
import { dealAhead } from "./pick.js";
import { all, hiddenGames, home, letters } from "./screens.js";
import { folders, loadSettings, lookForFolders, settings } from "./settings-screens.js";
import { choose as chooseSize, clamp, fit, size } from "./sizes.js";
import { makeAhead, play, volumeChanged } from "./sounds.js";
import { askStats, rehearseStats } from "./stats.js";
import { showTheme } from "./themes.js";

export const stage = document.getElementById("stage");
const views = document.getElementById("views");

// These are kept when hidden, so going back only shows them again.
const homeView = new View("home", home, { kept: true });
const allView = new View("all", all, { kept: true });
const boardView = new View("board", board, { kept: true });
allView.sort = "name";   // see SORTS in screens.js
const stack = [homeView];

export const topView = () => stack.at(-1);
export const isOpen = (view) => stack.includes(view);

/** Whether a game's page or a summary can be seen. Its art leaves no room for what is on the bar. */
export const showsGame = () => stack.some((view) => (
  ["game", "year"].includes(view.name) && !view.el.classList.contains("off")));

/** Show the top screen, and whatever a menu or a page that is still opening lies over. */
function showStack() {
  let lowest = stack.length - 1;
  while (lowest > 0 && (stack[lowest].overlay || stack[lowest].opening)) lowest -= 1;
  const visible = stack.slice(lowest);
  const elements = new Set(visible.map((view) => view.el));
  for (const el of views.children) {
    if (!elements.has(el) && !isLeaving(el)) el.classList.add("off");
  }
  for (const view of visible) {
    if (view.el.parentNode !== views) views.append(view.el);
    view.el.classList.remove("off");
    view.el.classList.toggle("under", view !== topView());
  }
  const { selected } = topView();
  if (selected?.el) stage.setAttribute("aria-activedescendant", selected.el.id);
  drawBar();
}

/** Put a screen on top. `view.sound` is what is heard, "" for nothing. */
export function open(view) {
  const { sound = "open" } = view;
  if (sound) play(sound);
  stack.push(view);
  view.refresh();
  view.still();
  showStack();
}

/** A game's page goes back to its cover, unless several screens close at once. */
function close(view, { quick = true } = {}) {
  view.onClose?.();
  if (view.kept) return;
  if (view.name === "game" && !quick) closeBack(view);
  else view.el.remove();
}

/** Close the top screen without a sound, when it closes itself or because of something else. */
export function back() {
  if (stack.length < 2) return;
  close(stack.pop(), { quick: false });
  topView().refresh();
  showStack();
}

/** Somebody pressed Back. */
export function goBack() {
  if (stack.length > 1) play("back");
  back();
}

/** Close everything above the screen with this name. Returns it, or nothing when it is not open. */
export function backTo(name) {
  const view = stack.find((other) => other.name === name);
  if (!view) return null;
  while (topView() !== view) close(stack.pop());
  view.refresh();
  showStack();
  return view;
}

export function goHome() {
  if (stack.length < 2) return;
  stack.splice(1).forEach((view) => close(view));
  homeView.refresh();
  homeView.still();
  showStack();
}

/** All games, from the top. */
export function openAll() {
  if (topView() === allView && !allView.group) return;
  goHome();
  if (!library.games.length) return;
  const changed = allView.group || allView.sort !== "name";
  allView.group = null;
  allView.sort = "name";
  if (changed) allView.restart();
  else {
    allView.refresh();
    allView.still();
    allView.goTo(allView.first, { still: true });
    allView.columnX = null;
  }
  open(allView);
}

/** All games with only one of its lists. Back goes to the screen it was opened from. */
export function openList(group) {
  if (isOpen(allView)) goHome();
  allView.group = group;
  allView.sort = "name";
  allView.restart();
  open(allView);
}

/** The page of one group, or "favourites". */
export function openGroup(group) {
  const view = new View("group", groupPage);
  view.group = group;
  open(view);
}

/** Back from here goes to Home, not to the board. */
export function openGroupFromBoard(group) {
  goHome();
  openGroup(group);
}

/** The board, on the group you are in. The same button closes it. */
export function openBoard() {
  if (topView() === boardView) {
    goBack();
    return;
  }
  while (topView().overlay) back();
  const here = topView().group || topView().selected?.band.group
    || gameOf(topView().gameId)?.groups[0];
  if (backTo("board")) {
    play("open");
    return;
  }
  boardView.refresh();
  boardView.still();
  if (!boardView.goTo(`group:${here}`, { still: true })) boardView.goTo(boardView.first, { still: true });
  open(boardView);
}

/** The page of a game. It grows out of the tile it was opened from, or out of a cover at `at`. */
export function openGame(game, at = null) {
  while (topView().overlay) back();
  const from = topView();
  if (!game || (from.name === "game" && from.gameId === game.id)) return;
  const place = from.selected?.game?.id === game.id ? from.placeOf(from.selected) : at;
  const view = makeGamePage(game);
  view.opening = true;
  open(view);
  openFrom(view, place).then(() => {
    view.opening = false;
    if (isOpen(view)) showStack();   // what lies behind it can go now
  }).catch(() => {});                // turned round half-way
}

export function openSettings() {
  if (topView().name === "settings") {
    goBack();
    return;
  }
  while (topView().overlay) back();
  open(new View("settings", settings));
  loadSettings();
}

export function openFolders() {
  const view = new View("folders", folders);
  open(view);
  loadSettings();
  lookForFolders(view);
}

export function openHidden() {
  if (library.hidden.length) open(new View("hidden", hiddenGames));
  else message("No games are hidden.");
}

export function openCheck() {
  open(new View("check", checkLibrary));
}

/** Next or previous group on Home and on a group's page, letter in All games, page of a summary. */
export function jump(step) {
  const view = topView();
  if (view.turn) {
    view.turn(step);
    return;
  }
  if (view.name === "group") {
    const groups = ["favourites", ...shownGroups()];
    const at = groups.indexOf(view.group);   // -1 for a hidden one
    const to = at < 0 && step < 0 ? -1 : at + step;
    view.group = groups[(to + groups.length) % groups.length];
    view.restart();
    showStack();
    return;
  }
  const { selected } = view;
  if (!selected) return;
  if (view === homeView) {
    const shelves = view.bands.filter((band) => band.group);
    const at = shelves.indexOf(selected.band);
    const to = at < 0 ? (step > 0 ? 0 : -1) : at + step;
    if (to < 0) view.goTo(view.first);
    else if (to < shelves.length) {
      view.goTo(shelves[to].tiles[0], { top: size.layout.shelf.heading + 40 });
    }
  } else if (view === allView && view.sort === "name") {
    const first = [...letters(view)];
    const at = selected.game ? first.findIndex(([l]) => l === selected.game.letter) + step : 0;
    const target = first[clamp(at, 0, first.length - 1)];
    if (target) goToLetter(target[1]);
  }
}

export function goToLetter(key) {
  allView.goTo(key, { top: size.layout.title + 90 });
}

export function choose() {
  topView().selected?.press?.();
}

export function toggleFavourite() {
  const game = gameOf(topView().gameId) || topView().selected?.game;
  if (!game) return;
  if (!isMine(game)) {
    message(game.type === "game" ? "Install it first. Favourites are for games you have here."
      : "Favourites are for games.");
    return;
  }
  play(game.favourite ? "remove" : "add");
  setFavourite([game.id], !game.favourite);
  message(game.favourite ? "Removed from favourites" : "Added to favourites");
}

// -- settings -------------------------------------------------------------

/** Desk or couch, the tiles or the text, for the screen this window is on. */
export function changeScreen(change) {
  chooseSize(change);
  saveChoices();
  play("open");
  fitWindow(true);
}

/** One theme for every screen this is shown on. */
export function changeTheme(name) {
  choices.theme = name;
  saveChoices();
  showTheme();
  play("open");
  topView().layOut();
}

export function changeHints(name) {
  choices.hints = name;
  saveChoices();
  play("open");
  topView().layOut();
  drawBar();
}

/** Menu sounds on or off, and how loud. What is heard is the new volume. */
export function changeSound(change) {
  Object.assign(choices, change);
  saveChoices();
  volumeChanged();
  play("open");
  topView().layOut();
}

export function toggleFullScreen() {
  play("open");
  const change = document.fullscreenElement ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();
  change.catch(() => message("Press F11 for full screen."));
}

document.addEventListener("fullscreenchange", () => {
  settingsChanged();
});

/** Something these screens show changed that is not in the library. */
export function settingsChanged() {
  visibleViews().filter(({ name }) => ["settings", "folders", "menu"].includes(name))
    .forEach((view) => view.layOut());
}

/** What these screens show changed, and it is not in the library. */
export function drawAgain(names) {
  for (const view of stack.filter(({ name }) => names.includes(name))) {
    if (view.el.classList.contains("off")) view.laidOut = "";   // when it is shown again
    else view.layOut();
  }
}

// -- when the window or the library changes -------------------------------

const visibleViews = () => stack.filter((view) => !view.el.classList.contains("off"));

export function fitWindow(always = false) {
  if (!fit(stage) && !always) return;
  clearHeld();
  visibleViews().forEach((view) => view.layOut());
  drawBar();
}

/** Screens of a renamed group stay open. Call this before the library changes. */
export function groupRenamed(name, to) {
  for (const view of [...stack, allView]) if (view.group === name) view.group = to;
  if (choices.pickFrom !== name) return;
  choices.pickFrom = to;
  saveChoices();
}

/** Close the pages of groups and games that do not exist any more, and what lies over them. */
function closeGone() {
  const top = topView();
  const isGone = (view) => (view.gameId ? !gameOf(view.gameId)
    : view !== allView && view.group && view.group !== "favourites" && !detailsOf(view.group));
  let under = false;   // the screen below was closed, so a menu over it has to go too
  for (const view of stack.slice(1)) {
    under = isGone(view) || (under && view.overlay);
    if (!under) continue;
    stack.splice(stack.indexOf(view), 1);
    close(view);
  }
  if (topView() !== top) showStack();
}

/** Something on Home changed that is not in the library. It is drawn when Home is shown. */
export function homeChanged() { homeView.laidOut = ""; }

/** Lay out again after the library changed. Hidden screens follow when there is time. */
export function libraryChanged() {
  closeGone();
  // The first games are here: start on them, and not beside the button that is gone.
  if (library.games.length && homeView.tiles.has("welcome:folders")) homeView.restart();
  visibleViews().forEach((view) => view.refresh());
  drawBar();
  prepareHidden();
}

/** A running game says for how long. */
export function timePassed() {
  visibleViews().filter((view) => gameOf(view.gameId)?.since).forEach((view) => view.layOut());
  drawBar();
}

let waiting = 0;
function prepareHidden() {
  cancelIdleCallback(waiting);
  waiting = requestIdleCallback(() => {
    if (!library.games.length) return;
    for (const view of [allView, boardView]) {
      if (!view.el.parentNode) {
        view.el.classList.add("off");
        views.prepend(view.el);
      }
      view.refresh();
    }
    homeView.refresh();
    dealAhead();
    askStats().then(() => requestIdleCallback(rehearseStats));
  }, { timeout: 1500 });
}

export function start() {
  showTheme();
  fit(stage);
  homeView.refresh();
  showStack();
  stage.focus();
  setTimeout(() => requestIdleCallback(makeAhead), 1500);   // after the other work ahead of time
}
