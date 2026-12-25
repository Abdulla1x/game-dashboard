// Controllers. The page asks for their state once per frame.

import { message, use } from "./bar.js";
import { ACTIONS, isUsedUp, press, release } from "./input.js";
import { choose, goBack, jump } from "./navigate.js";
import { wake } from "./sounds.js";

// The left stick starts a direction further out than it lets go, so it cannot flicker.
const STICK = { start: 0.55, stop: 0.4 };
const TRIGGER = { press: 0.5, release: 0.4 };
const LEFT_TRIGGER = 6;
const RIGHT_TRIGGER = 7;

// Browsers number the buttons of every known controller the same way.
const BUTTONS = {
  0: choose,                       // A, Cross
  1: goBack,                       // B, Circle
  2: later("favourite"),   // X, Square
  3: later("search"),      // Y, Triangle
  4: () => jump(-1),
  5: () => jump(1),
  [LEFT_TRIGGER]: later("groups"),
  [RIGHT_TRIGGER]: later("all"),
  8: later("pick"),        // View, Create
  9: later("settings"),    // Menu, Options
};

/** input.js and this file need each other, so ACTIONS is looked up when a button is pressed. */
function later(name) { return () => ACTIONS[name](); }

const MAKERS = { "054c": "playstation", "045e": "xbox", "28de": "xbox", "057e": "plain" };

/** Which hints fit: by maker number where the browser gives one, else by name. */
function kindOf(id) {
  const maker = /Vendor:\s*([0-9a-f]{4})/i.exec(id) || /^([0-9a-f]{4})-[0-9a-f]{4}-/i.exec(id);
  const known = maker && MAKERS[maker[1].toLowerCase()];
  if (known) return known;
  if (/dualsense|dualshock|playstation/i.test(id)) return "playstation";
  return /xbox|xinput/i.test(id) ? "xbox" : "plain";
}

let current = -1;        // the one controller that is listened to
let direction = "";
let pressed = new Set();

function isPressed(pad, button) {
  const state = pad.buttons[button];
  if (!state) return false;
  if (button !== LEFT_TRIGGER && button !== RIGHT_TRIGGER) return state.pressed;
  return state.value > (pressed.has(button) ? TRIGGER.release : TRIGGER.press);
}

/** Some controllers the browser does not know report their D-pad as one axis. */
function hat(pad) {
  const value = pad.axes[9];
  if (pad.mapping === "standard" || !value || Math.abs(value) > 1.05) return "";
  return ["up", "", "right", "", "down", "", "left", ""][Math.round((value + 1) * 3.5) % 8];
}

function directionOf(pad) {
  if (pad.mapping === "standard" || pad.buttons.length > 15) {
    const at = [12, 13, 14, 15].findIndex((button) => pad.buttons[button]?.pressed);
    if (at >= 0) return ["up", "down", "left", "right"][at];
  }
  if (hat(pad)) return hat(pad);
  const [x = 0, y = 0] = pad.axes;
  const push = Math.hypot(x, y);
  if (push < (direction ? STICK.stop : STICK.start)) return "";
  // Keep going the same way through small wobbles.
  const same = { up: -y, down: y, left: -x, right: x }[direction];
  if (same > 0.6 * push) return direction;
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? "left" : "right";
  return y < 0 ? "up" : "down";
}

const isTouched = (pad) => pad.buttons.some((b, i) => i < 17 && (b.pressed || b.value > 0.5))
  || Math.hypot(pad.axes[0] || 0, pad.axes[1] || 0) > STICK.start || Boolean(hat(pad));

/** Forget what is pressed on the controller, and stop moving. */
export function releaseController() {
  pressed = new Set();
  direction = "";
  release("pad");
}

/**
 * Only the controller touched last is listened to, because Steam can add a copy of the same
 * one. It changes only while the current one is let go, and prefers one the browser knows.
 */
function pick(pads) {
  let pad = pads[current];
  if (!pad?.connected) {
    if (current >= 0) releaseController();
    current = -1;
    pad = null;
  }
  if (pad && (isTouched(pad) || direction || pressed.size)) return pad;
  for (const other of pads) {
    if (!other?.connected || other === pad || other.buttons.length < 4 || !isTouched(other)) continue;
    if (pad && other.mapping !== "standard") continue;
    if (pad?.mapping === "standard" && other.timestamp <= pad.timestamp) continue;
    current = other.index;
    pressed = new Set();
    return other;
  }
  return pad;
}

export function readController() {
  let pads;
  try { pads = navigator.getGamepads(); } catch { return; }
  const pad = pick(pads);
  if (!pad || !(isTouched(pad) || direction || pressed.size)) return;
  if (isTouched(pad)) use("pad", kindOf(pad.id));

  for (const [name, action] of Object.entries(BUTTONS)) {
    const button = Number(name);
    if (!isPressed(pad, button)) pressed.delete(button);
    else if (!pressed.has(button)) {
      pressed.add(button);
      wake();
      if (!isUsedUp()) action();
    }
  }
  const now = directionOf(pad);
  if (now === direction) return;
  direction = now;
  if (now) press("pad", now);
  else release("pad");
}

const NAMES = { playstation: "PlayStation", xbox: "Xbox", plain: "Game" };
addEventListener("gamepadconnected", ({ gamepad }) => {
  message(`${NAMES[kindOf(gamepad.id)]} controller connected`);
});
addEventListener("gamepaddisconnected", ({ gamepad }) => {
  if (gamepad.index === current) {
    releaseController();
    current = -1;
  }
  message("Controller disconnected");
});
