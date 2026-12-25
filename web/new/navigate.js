// Which screen is showing, and what each action does.

import { clearHeld } from "./input.js";
import { drawBar, message } from "./bar.js";
import { setFavourite } from "./changes.js";
import { choices, saveChoices } from "./choices.js";
import { View } from "./engine.js";
import { board, groupPage } from "./group-screens.js";
import { detailsOf, library, shownGroups } from "./library.js";
import { MENU_FRAME, all, filterMenu, home, letters, settings } from "./screens.js";
import { chooseView, clamp, fit, size } from "./sizes.js";

const EASE_OUT = "cubic-bezier(.23, 1, .32, 1)";
export const stage = document.getElementById("stage");
const views = document.getElementById("views");
const lessMotion = matchMedia("(prefers-reduced-motion: reduce)");

// These are kept when hidden, so going back only shows them again.
const homeView = new View("home", home, { kept: true });
const allView = new View("all", all, { kept: true });
const boardView = new View("board", board, { kept: true });
const stack = [homeView];

export const topView = () => stack.at(-1);

/** Show the top screen, and whatever a menu lies over. */
function showStack() {
  let lowest = stack.length - 1;
  while (lowest > 0 && stack[lowest].overlay) lowest -= 1;
  const visible = stack.slice(lowest);
  const elements = new Set(visible.map((view) => view.el));
  for (const el of views.children) if (!elements.has(el)) el.classList.add("off");
  for (const view of visible) {
    if (view.el.parentNode !== views) views.append(view.el);
    view.el.classList.remove("off");
    view.el.classList.toggle("under", view !== topView());
  }
  const { selected } = topView();
  if (selected?.el) stage.setAttribute("aria-activedescendant", selected.el.id);
  drawBar();
}

export function open(view) {
  stack.push(view);
  view.refresh();
  view.still();
  showStack();
}

function close(view) {
  view.onClose?.();
  if (!view.kept) view.el.remove();
}

export function back() {
  if (stack.length < 2) return;
  close(stack.pop());
  topView().refresh();
  showStack();
}

export function goHome() {
  if (stack.length < 2) return;
  stack.splice(1).forEach(close);
  homeView.refresh();
  homeView.still();
  showStack();
}

/** All games, from the top. */
export function openAll() {
  if (topView() === allView && !allView.group) return;
  goHome();
  if (!library.games.length) return;
  const changed = allView.group || allView.recentFirst;
  allView.group = null;
  allView.recentFirst = false;
  if (changed) allView.restart();
  else {
    allView.refresh();
    allView.still();
    allView.goTo(allView.first, { still: true });
    allView.columnX = null;
  }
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
    back();
    return;
  }
  while (topView().overlay) back();
  const here = topView().group || topView().selected?.band.group;
  if (stack.includes(boardView)) {
    while (topView() !== boardView) close(stack.pop());
    boardView.refresh();
    showStack();
    return;
  }
  boardView.refresh();
  boardView.still();
  if (!boardView.goTo(`group:${here}`, { still: true })) boardView.goTo(boardView.first, { still: true });
  open(boardView);
}

export function sortAll(view) {
  view.recentFirst = !view.recentFirst;
  view.layOut();
  drawBar();
}

export function showFilter(about) {
  const view = new View("menu", filterMenu, { frame: MENU_FRAME, overlay: true });
  view.about = about;
  open(view);
  if (!lessMotion.matches) {
    view.el.querySelector(".panel").animate(
      [{ transform: "translateX(60px)", opacity: 0 }, { transform: "none", opacity: 1 }],
      { duration: 150, easing: EASE_OUT });
  }
}

export function openSettings() {
  if (topView().name === "settings") {
    back();
    return;
  }
  if (topView().overlay) back();
  open(new View("settings", settings));
}

/** Next or previous group on Home and on a group's page, letter in All games. */
export function jump(step) {
  const view = topView();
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
  } else if (view === allView && !view.recentFirst) {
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
  const game = topView().selected?.game;
  if (!game) return;
  setFavourite([game.id], !game.favourite);
  message(game.favourite ? "Removed from favourites" : "Added to favourites");
}

// -- what later sessions build --------------------------------------------

export function comesLater(what) {
  message(`${what} will be added in a later update.`);
}

export function openGame() { comesLater("The page for one game"); }

// -- settings -------------------------------------------------------------

export function changeScreen(name) {
  chooseView(name);
  saveChoices();
  fitWindow(true);
}

export function changeHints(name) {
  choices.hints = name;
  saveChoices();
  topView().layOut();
  drawBar();
}

export function toggleFullScreen() {
  const change = document.fullscreenElement ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();
  change.catch(() => message("Press F11 for full screen."));
}

document.addEventListener("fullscreenchange", () => {
  if (topView().name === "settings") topView().layOut();
});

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
}

/** Close the pages of groups that do not exist any more. */
function closeGone() {
  const top = topView();
  for (const view of stack.slice(1)) {
    if (view === allView || !view.group || view.group === "favourites" || detailsOf(view.group)) continue;
    stack.splice(stack.indexOf(view), 1);
    close(view);
  }
  if (topView() !== top) showStack();
}

/** Lay out again after the library changed. Hidden screens follow when there is time. */
export function libraryChanged() {
  closeGone();
  visibleViews().forEach((view) => view.refresh());
  drawBar();
  prepareHidden();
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
  }, { timeout: 1500 });
}

export function start() {
  fit(stage);
  homeView.refresh();
  showStack();
  stage.focus();
}
