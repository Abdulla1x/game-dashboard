// Keyboard and mouse, and what happens while a direction is held, for every input.
// One direction at a time and one step per beat. Nothing queues up, so nothing moves after
// it is let go.

import { use } from "./bar.js";
import { readController, releaseController } from "./controllers.js";
import { tileOf } from "./engine.js";
import {
  back, choose, comesLater, goToLetter, jump, openAll, openSettings, stage, topView,
} from "./navigate.js";
import { letters } from "./screens.js";
import { size } from "./sizes.js";

const FIRST_REPEAT = 300;   // ms before a held direction repeats
const REPEAT = 85;          // ms between steps after that

export const ACTIONS = {
  search: () => comesLater("Search"),
  groups: () => comesLater("The group board"),
  all: () => openAll(),
  pick: () => comesLater("Pick for me"),
  settings: () => openSettings(),
  favourite: () => { if (topView().selected?.game) comesLater("Favourites"); },
};

// -- holding a direction --------------------------------------------------

const held = { source: "", direction: "", due: 0 };
let whenHeld = () => {};

/** Called with true when a direction is pressed and false when it is let go. */
export function onHold(callback) { whenHeld = callback; }

export function press(source, direction) {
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
  Escape: back,
  Backspace: back,
  PageDown: () => jump(1),
  PageUp: () => jump(-1),
  End: ACTIONS.all,
  Home: ACTIONS.pick,
  F2: ACTIONS.settings,
  " ": ACTIONS.favourite,
};
let heldKey = "";

addEventListener("keydown", (event) => {
  const { key } = event;
  if (event.ctrlKey || event.metaKey || event.altKey || key === "Shift") return;
  use("key");
  let action = KEYS[key];
  if (key === "Tab") action = event.shiftKey ? ACTIONS.all : ACTIONS.groups;
  else if (key.length === 1 && key !== " ") action = ACTIONS.search;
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

addEventListener("pointerdown", () => use("mouse"));
addEventListener("mouseup", (event) => {
  if (event.button !== 3) return;   // the side button
  event.preventDefault();
  back();
});

addEventListener("click", (event) => {
  stage.focus({ preventScroll: true });
  const view = topView();
  const at = (selector) => event.target.closest(selector);
  const button = at("button");
  if (button?.dataset.do) return ACTIONS[button.dataset.do]();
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
    return choose();
  }
  if (view.overlay && !at(".panel") && !at("#bar")) back();
  return undefined;
});

startLoop();
