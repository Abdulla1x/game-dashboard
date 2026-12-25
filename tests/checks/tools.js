// What the checks share: pressing keys, faking controllers, changing the library.

import { update } from "/new/main.js";
import { back, goHome, openAll, openSettings, showFilter, topView } from "/new/navigate.js";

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

export const shelves = () => topView().bands.filter((band) => band.group);

/** Every screen there is, each opened from Home. */
export const SCREENS = {
  home: () => goHome(),
  all: () => openAll(),
  "one group": () => { goHome(); openAll("Survival"); },
  menu: () => { openAll(); showFilter(topView()); },
  settings: () => { back(); openSettings(); },
};

// -- the library, as the server would send it -----------------------------

let answer = null;

/** Change what the server answers, and let the page ask for it. */
export async function change(edit) {
  if (!answer) {
    answer = await (await fetch("/api/games")).json();
    const real = window.fetch;
    window.fetch = (address, options) => (address === "/api/games"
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
