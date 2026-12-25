// The bar at the bottom: key hints for whatever was used last, and buttons for the mouse.
// Also the short messages above it, and the letters beside All games.

import { choices } from "./choices.js";
import { element } from "./html.js";
import { FOUR_BUTTONS, PLAYSTATION } from "./icons.js";
import { topView } from "./navigate.js";
import { letters } from "./screens.js";

const stage = document.getElementById("stage");
const hints = document.getElementById("hints");
const buttons = document.getElementById("buttons");
const toast = document.getElementById("message");

/** What was used last: "key", "mouse" or "pad", and which kind of controller. */
export const input = { kind: "key", pad: "xbox" };

export function use(kind, pad = input.pad) {
  if (input.kind === kind && input.pad === pad) return;
  input.kind = kind;
  input.pad = pad;
  drawBar();
}

const round = (drawing) => `<kbd class="round">${drawing}</kbd>`;
const named = (names) => names.split(" ")
  .map((name) => `<kbd class="${name.length === 1 ? "round" : ""}">${name}</kbd>`).join("");

const KEYS = {
  key: { ok: named("Enter"), back: named("Backspace"), jump: named("PgUp PgDn"),
    all: named("Shift+Tab"), settings: named("F2") },
  xbox: { ok: named("A"), back: named("B"), jump: named("LB RB"), all: named("RT"),
    settings: named("Menu") },
  playstation: { ok: round(PLAYSTATION[0]), back: round(PLAYSTATION[1]), jump: named("L1 R1"),
    all: named("R2"), settings: named("Options") },
  plain: { ok: round(FOUR_BUTTONS[0]), back: round(FOUR_BUTTONS[1]), jump: named("L R"),
    all: named("RT"), settings: named("Start") },
};

// Only what works today. Groups, search and favourites join with their own sessions.
const HINTS = {
  home: [["ok", "Open"], ["jump", "Next group"], ["all", "All games"], ["settings", "Settings"]],
  all: [["ok", "Open"], ["back", "Back"], ["jump", "Next letter"], ["settings", "Settings"]],
  menu: [["ok", "Choose"], ["back", "Close"]],
  settings: [["ok", "Change"], ["back", "Back"]],
};

const BUTTONS = [["search", "Search"], ["groups", "Groups"], ["all", "All games"],
  ["pick", "Pick for me"], ["settings", "Settings"]]
  .map(([action, text]) => `<button data-do="${action}">${text}</button>`).join("");
buttons.innerHTML = BUTTONS;

let shownHints = "";

export function drawBar() {
  const view = topView();
  const kind = input.kind !== "pad" ? "key" : choices.hints === "auto" ? input.pad : choices.hints;
  const html = HINTS[view.name]
    .filter(([action]) => action !== "jump" || !view.recentFirst)
    .map(([action, text]) => `<span>${KEYS[kind][action]}${text}</span>`).join("");
  stage.dataset.input = input.kind;
  if (html !== shownHints) {
    shownHints = html;
    hints.innerHTML = html;
  }
  if (view.name === "all") drawLetters(view);
}

let hiding = 0;
export function message(text) {
  toast.textContent = text;
  toast.classList.add("on");
  clearTimeout(hiding);
  hiding = setTimeout(() => toast.classList.remove("on"), 2200);
}

const ALPHABET = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

/** The letters beside All games. The one you are on is marked. */
function drawLetters(view) {
  if (!view.letters) {
    view.letters = element('<div class="letters"></div>');
    view.el.append(view.letters);
    view.onSelect = () => markLetter(view);
  }
  const known = view.recentFirst ? null : letters(view);
  const html = known ? ALPHABET.map((letter) =>
    `<button data-letter="${letter}" ${known.has(letter) ? "" : "disabled"}>${letter}</button>`)
    .join("") : "";
  if (view.shownLetters !== html) {
    view.shownLetters = html;
    view.letters.innerHTML = html;
    view.letter = null;
  }
  markLetter(view);
}

function markLetter(view) {
  const letter = view.selected?.game?.letter;
  if (letter === view.letter) return;
  view.letter = letter;
  for (const button of view.letters.children) {
    button.classList.toggle("on", button.dataset.letter === letter);
  }
}
