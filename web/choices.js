// What was chosen on the Settings screen. The server keeps it (data/view.json), so clearing the
// browser loses nothing. It is loaded here before anything is drawn, or the page would jump
// from one size to another.

import { ask } from "./ask.js";

const KEY = "game-dashboard";   // where the browser kept it before the server did
const SOON = 250;               // ms, so that turning the volume up is one request and not nine

export const choices = {
  screens: {},      // screen width in real pixels -> { view, tiles, text }, see sizes.js
  hints: "auto",    // or "xbox", "playstation", "plain"
  theme: "midnight",   // see themes.js
  sound: true,      // menu sounds
  volume: 50,       // 10 to 100
  pickFrom: "all",  // what Pick for me chooses from, see pickSources in library.js
};

const known = {
  screens: (value) => value && typeof value === "object",
  hints: (value) => ["auto", "xbox", "playstation", "plain"].includes(value),
  theme: (value) => ["midnight", "forest", "ember", "ocean", "black"].includes(value),
  sound: (value) => typeof value === "boolean",
  volume: (value) => value >= 10 && value <= 100,
  pickFrom: (value) => value && typeof value === "string",
};

function take(saved) {
  for (const [name, isGood] of Object.entries(known)) {
    if (isGood(saved?.[name])) choices[name] = saved[name];
  }
}

/** What this browser kept. A screen was only "desk" or "couch" then. */
function inBrowser() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    const screens = Object.entries(saved?.screens || {})
      .map(([width, chosen]) => [width, typeof chosen === "string" ? { view: chosen } : chosen]);
    return saved && { ...saved, screens: Object.fromEntries(screens) };
  } catch { return null; }   // nothing saved, or nothing that can be read
}

const copy = () => structuredClone(choices);
let sent = copy();       // what the server has
let noServer = false;    // it does not keep these yet, so the browser goes on doing it
let timer = 0;
let whenLost = () => {};

/** Called with the reason when a choice could not be saved. */
export function onNotSaved(callback) { whenLost = callback; }

/** Only what is different from what the server has, so another window's choices stay. */
function changes() {
  const out = {};
  for (const name of Object.keys(known)) {
    if (name !== "screens" && choices[name] !== sent[name]) out[name] = choices[name];
  }
  const normal = { view: "auto", tiles: "normal", text: "normal" };
  for (const width of new Set([...Object.keys(choices.screens), ...Object.keys(sent.screens)])) {
    if (JSON.stringify(choices.screens[width]) === JSON.stringify(sent.screens[width])) continue;
    (out.screens ||= {})[width] = { ...normal, ...choices.screens[width] };
  }
  return out;
}

async function send() {
  clearTimeout(timer);
  const body = changes();
  if (!Object.keys(body).length) return true;
  if (noServer) {
    try { localStorage.setItem(KEY, JSON.stringify(choices)); } catch { /* private window */ }
    return true;
  }
  const before = sent;
  sent = copy();
  const { problem } = await ask("/api/view", body, { keepalive: true });
  if (!problem) return true;
  sent = before;
  whenLost(problem);
  return false;
}

/** Keep what is in `choices` now. */
export function saveChoices() {
  clearTimeout(timer);
  timer = setTimeout(send, SOON);
}
addEventListener("pagehide", send);

const { said, problem } = await ask("/api/view");
noServer = Boolean(problem);
if (said?.saved) {
  take(said.view);
  sent = copy();
} else {
  take(inBrowser());
  // Taken over once. From then on the server's are the ones that count.
  if (said && await send()) localStorage.removeItem(KEY);
}
