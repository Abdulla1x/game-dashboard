// Keyboard and mouse, and what happens while a direction is held, for every input.
// One direction at a time and one step per beat. Nothing queues up, so nothing moves after
// it is let go.

import { use } from "./bar.js";
import { readController, releaseController } from "./controllers.js";
import { tileOf } from "./engine.js";
import { gameOf } from "./library.js";
import {
  choose, goBack, goToLetter, jump, openAll, openBoard, openGame, openSettings, stage,
  toggleFavourite, topView,
} from "./navigate.js";
import { openPick } from "./pick.js";
import { letters } from "./screens.js";
import { size } from "./sizes.js";
import { wake } from "./sounds.js";
import { openSearch } from "./typing.js";

const FIRST_REPEAT = 300;   // ms before a held direction repeats
const REPEAT = 85;          // ms between steps after that

// A screen can use the buttons for a favourite and for searching for something of its own.
export const ACTIONS = {
  search: () => (topView().onSearch || openSearch)(),
  groups: () => openBoard(),
  all: () => openAll(),
  pick: () => openPick(),
  settings: () => openSettings(),
  favourite: () => (topView().onFavourite || toggleFavourite)(),
};

/** A larger moment, such as the start screen, ends early on any press. That press does nothing
    else. */
export const isUsedUp = () => Boolean(topView().onAnyPress?.());

// -- holding a direction --------------------------------------------------

const held = { source: "", direction: "", due: 0 };
let whenHeld = () => {};

/** Called with true when a direction is pressed and false when it is let go. */
export function onHold(callback) { whenHeld = callback; }

export function press(source, direction) {
  wake();
  if (isUsedUp()) return;
  Object.assign(held, { source, direction, due: performance.now() + FIRST_REPEAT });
  whenHeld(true);
  topView().move(direction);
}

export function release(source) {
  if (held.source !== source || !held.direction) return;
  held.direction = "";
  topView().pace(false);
  whenHeld(false);
}

/** Let go of everything, whatever is still pressed. */
export function clearHeld() {
  heldKey = "";
  release("key");
  releaseController();
}

let running = false;
function everyFrame() {
  if (!running) return;
  requestAnimationFrame(everyFrame);
  readController();
  if (held.direction && performance.now() >= held.due) {
    topView().move(held.direction, true);
    held.due = performance.now() + REPEAT;
  }
}

function startLoop() {
  if (running) return;
  running = true;
  requestAnimationFrame(everyFrame);
}

// While another window is in front, such as a game, this page does nothing at all.
addEventListener("focus", startLoop);
addEventListener("blur", () => { clearHeld(); running = false; });
document.addEventListener("visibilitychange", () => { if (document.hidden) clearHeld(); });

// -- keyboard -------------------------------------------------------------

const ARROWS = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
const KEYS = {
  Enter: choose,
  Escape: goBack,
  Backspace: goBack,
  PageDown: () => jump(1),
  PageUp: () => jump(-1),
  End: ACTIONS.all,
  Home: ACTIONS.pick,
  F2: ACTIONS.settings,
  " ": ACTIONS.favourite,
};
let heldKey = "";

/** Letters and Backspace, on a screen where text is typed. Returns whether it was one. */
function typeKey({ key, repeat }) {
  const { typing, overlay, onEnter } = topView();
  if (!typing) return false;
  if (key === "Backspace") {
    if (typing.text) typing.erase();
    // Holding it down stops at the empty text. Only a new press goes back.
    else if (!repeat && !overlay) goBack();
  } else if (key === "Enter" && onEnter) {
    if (!repeat) onEnter();
  } else if ([...key].length === 1 && (key !== " " || typing.text)) {
    typing.type(key);
  } else return false;
  return true;
}

addEventListener("keydown", (event) => {
  const { key } = event;
  if (event.ctrlKey || event.metaKey || event.altKey || key === "Shift") return;
  wake();
  use("key");
  if (topView().onAnyPress && !/^F\d/.test(key)) {
    // A key still held from before is not a new press.
    if (event.repeat || isUsedUp()) {
      event.preventDefault();
      return;
    }
  }
  if (typeKey(event)) {
    event.preventDefault();
    return;
  }
  let action = KEYS[key];
  if (key === "Tab") action = event.shiftKey ? ACTIONS.all : ACTIONS.groups;
  else if (key === "/") action = () => openSearch();   // the usual key for it, and no letter
  else if (key.length === 1 && key !== " ") action = () => openSearch(key);
  if (!ARROWS[key] && !action) return;   // F5, F11 and the like stay the browser's
  event.preventDefault();
  if (event.repeat) return;
  if (ARROWS[key]) {
    heldKey = key;
    press("key", ARROWS[key]);
  } else action();
});

addEventListener("keyup", ({ key }) => {
  if (key !== heldKey) return;
  heldKey = "";
  release("key");
});

/** Pasting needs no text box. File Explorer's "Copy as path" puts quotes around a path. */
addEventListener("paste", (event) => {
  const { typing } = topView();
  const [line] = (event.clipboardData?.getData("text") || "").trim().split(/[\r\n]/);
  if (!typing || !line) return;
  event.preventDefault();
  typing.set(typing.text + line.replace(/^"(.*)"$/, "$1"));
});

// -- mouse ----------------------------------------------------------------

let pointer = null;   // where the mouse was, to tell a real move from the page sliding under it

addEventListener("mousemove", (event) => {
  const { clientX: x, clientY: y } = event;
  if (!pointer) { pointer = { x, y }; return; }
  if (Math.hypot(x - pointer.x, y - pointer.y) < 3) return;
  pointer = { x, y };
  use("mouse");
  const view = topView();
  const tile = tileOf(event.target.closest?.(".tile"));
  if (tile && view.tiles.get(tile.key) === tile && view.selected !== tile) {
    view.pace(false);
    view.select(tile, false);
    view.columnX = view.middleOf(tile);
  }
}, { passive: true });

const bandAt = (view, target) => {
  const el = target.closest?.(".band");
  return el && view.bands.find((band) => band.el === el);
};

addEventListener("wheel", (event) => {
  use("mouse");
  const view = topView();
  const unit = ((event.deltaMode === 1 ? 40 : 1) * 1.3) / size.scale;
  const sideways = event.shiftKey && !event.deltaX;
  const across = (sideways ? event.deltaY : event.deltaX) * unit;
  const down = sideways ? 0 : event.deltaY * unit;
  view.scroll(across, Math.abs(across) > Math.abs(down) ? 0 : down, bandAt(view, event.target));
}, { passive: true });

addEventListener("pointerdown", () => { wake(); use("mouse"); });
addEventListener("mouseup", (event) => {
  if (event.button !== 3) return;   // the side button
  event.preventDefault();
  goBack();
});

addEventListener("click", (event) => {
  stage.focus({ preventScroll: true });
  if (isUsedUp()) return undefined;
  const view = topView();
  const at = (selector) => event.target.closest(selector);
  const button = at("button");
  if (button?.dataset.do) return ACTIONS[button.dataset.do]();
  if (button?.dataset.turn) return view.turn(Number(button.dataset.turn));
  if (button?.dataset.page) return view.goToPage(Number(button.dataset.page));
  if (button?.dataset.playing) return openGame(gameOf(button.dataset.playing));
  if (button?.dataset.letter) return goToLetter(letters(view).get(button.dataset.letter));
  if (button?.dataset.shelf) {
    const { width, gap } = size.layout.cover;
    const step = Math.floor(size.layout.content / (width + gap) - 0.5) * (width + gap);
    return view.scroll(button.dataset.shelf * step, 0, bandAt(view, button));
  }
  const tile = tileOf(at(".tile"));
  if (tile && view.tiles.get(tile.key) === tile) {
    view.select(tile, false);
    if (button?.dataset.adjust) return tile.adjust(Number(button.dataset.adjust));
    if (at(".heart")) return toggleFavourite();
    return choose();
  }
  if (view.overlay && !at(".panel") && !at("#bar")) goBack();
  return undefined;
});

startLoop();
