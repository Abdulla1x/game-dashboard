// The bar at the bottom: key hints for whatever was used last, and buttons for the mouse.
// Also the short messages above it, and the letters beside All games.

import { choices } from "./choices.js";
import { element } from "./html.js";
import { FOUR_BUTTONS, PLAYSTATION } from "./icons.js";
import { ABSENT, TOOLS, gameOf, isMine, library, playingFor, playingGames } from "./library.js";
import { showsGame, topView } from "./navigate.js";
import { letters } from "./screens.js";
import { chosen } from "./sizes.js";

const stage = document.getElementById("stage");
const hints = document.getElementById("hints");
const buttons = document.getElementById("buttons");
const playing = document.getElementById("playing");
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
    all: named("Shift+Tab"), settings: named("F2"), favourite: named("Space"),
    search: named("Type"), groups: named("Tab"), leave: named("Esc"),
    pick: named("Home") },
  xbox: { ok: named("A"), back: named("B"), jump: named("LB RB"), all: named("RT"),
    settings: named("Menu"), favourite: named("X"), search: named("Y"), groups: named("LT"),
    pick: named("View") },
  playstation: { ok: round(PLAYSTATION[0]), back: round(PLAYSTATION[1]), jump: named("L1 R1"),
    all: named("R2"), settings: named("Options"), favourite: round(PLAYSTATION[2]),
    search: round(PLAYSTATION[3]), groups: named("L2"), pick: named("Create") },
  plain: { ok: round(FOUR_BUTTONS[0]), back: round(FOUR_BUTTONS[1]), jump: named("L R"),
    all: named("RT"), settings: named("Start"), favourite: round(FOUR_BUTTONS[2]),
    search: round(FOUR_BUTTONS[3]), groups: named("LT"), pick: named("Select") },
};

const BACK = ["back", "Back"];
const GROUPS = ["groups", "Groups"];
const SEARCH = ["search", "Search"];
const FAVOURITE = ["favourite", "Favourite"];
const HINTS = {
  home: [["ok", "Open"], GROUPS, ["jump", "Next group"], SEARCH, FAVOURITE, ["all", "All games"],
    ["pick", "Pick for me"]],
  all: [["ok", "Open"], BACK, ["jump", "Next letter"], SEARCH, FAVOURITE, GROUPS],
  group: [["ok", "Open"], BACK, ["jump", "Next group"], FAVOURITE, GROUPS],
  board: [["ok", "Go"], BACK, ["all", "All games"], SEARCH],
  search: [["ok", "Open"], BACK, FAVOURITE, GROUPS],
  add: [["ok", "Add or remove"], ["back", "Done"], SEARCH],
  edit: [["ok", "Choose"], BACK, GROUPS],
  rules: [["ok", "Change"], BACK, FAVOURITE, GROUPS],
  keys: [["ok", "Type"], ["back", "Close"], ["favourite", "Delete"], ["search", "Space"]],
  menu: [["ok", "Choose"], ["back", "Close"]],
  settings: [["ok", "Change"], BACK],
  hidden: [["ok", "Open"], BACK, GROUPS],
  folders: [["ok", "Choose"], BACK],
  check: [["ok", "Choose"], BACK],
  space: [["ok", "Choose"], BACK],
  covers: [["ok", "Choose"], BACK, SEARCH],
  stats: [["ok", "Choose"], BACK, SEARCH, GROUPS],
  year: [["ok", "Choose"], BACK, ["jump", "Turn the page"]],
  game: [["ok", "Choose"], BACK, FAVOURITE, SEARCH, GROUPS],
  start: [["ok", "Choose"], BACK],
  pick: [["ok", "Choose"], BACK, ["pick", "Pick again"], FAVOURITE, GROUPS],
};

/** The hints of a screen. With a keyboard, a screen for typing uses some keys as letters. */
function hintsFor(view, kind) {
  let list = HINTS[view.name].filter(([action]) => action !== "jump" || (view.sort || "name") === "name");
  if (view.name === "menu" && view.typing) list = [...list, SEARCH];
  const shown = gameOf(view.gameId);
  if (shown ? !isMine(shown) : view.group === ABSENT || view.group === TOOLS) {
    list = list.filter((hint) => hint !== FAVOURITE);
  }
  if (view.name === "home" && !library.games.length) list = [["ok", "Choose"], GROUPS];
  // The last ones make room for the name of a running game, and for large text.
  const running = playingGames().length > 0;
  const large = chosen().text === "large";
  list = list.slice(0, 7 - (running ? 2 : 0) - (large ? 1 : 0));
  if (view.onAnyPress && !view.selected) {
    list = view.name === "pick" ? [["ok", "Stop"]] : [BACK];   // nothing to choose yet
  }
  if (kind !== "key" || !view.typing) return list;
  if (view.name === "keys") {
    return [["ok", view.asks ? "Save" : "Type"], ["back", "Delete"], ["leave", "Close"]];
  }
  return list.filter(([action]) => action !== "favourite" || !view.typing.text)
    .map(([action, text]) => [action === "back" && view.typing.text ? "leave" : action, text]);
}

const BUTTONS = [["search", "Search"], ["groups", "Groups"], ["all", "All games"],
  ["pick", "Pick for me"], ["settings", "Settings"]]
  .map(([action, text]) => `<button data-do="${action}">${text}</button>`).join("");
buttons.innerHTML = BUTTONS;

let shownHints = "";

export function drawBar() {
  const view = topView();
  const kind = input.kind !== "pad" ? "key" : choices.hints === "auto" ? input.pad : choices.hints;
  const html = hintsFor(view, kind)
    .map(([action, text]) => `<span>${KEYS[kind][action]}${text}</span>`).join("");
  stage.dataset.input = input.kind;
  stage.classList.toggle("shows-game", showsGame());
  drawPlaying();
  if (html !== shownHints) {
    shownHints = html;
    hints.innerHTML = html;
  }
  if (view.name === "all") drawLetters(view);
}

/** The game that is running, and for how long. A press opens its page. */
function drawPlaying() {
  const [game, ...more] = playingGames();
  playing.hidden = !game;
  if (!game) return;
  playing.dataset.playing = game.id;
  playing.ariaLabel = `Playing now: ${game.name}`;
  const [name, time] = playing.querySelectorAll("b, span");
  const text = playingFor(game) + (more.length ? `, and ${more.length} more` : "");
  if (name.textContent !== game.name) name.textContent = game.name;
  if (time.textContent !== text) time.textContent = text;
}

let hiding = 0;
/** Said for a moment above the bar. A long text stays longer. */
export function message(text) {
  toast.textContent = text;
  toast.classList.add("on");
  clearTimeout(hiding);
  hiding = setTimeout(() => toast.classList.remove("on"),
    2200 + Math.max(0, text.length - 40) * 45);
}

const ALPHABET = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

/** The letters beside All games. The one you are on is marked. */
function drawLetters(view) {
  if (!view.letters) {
    view.letters = element('<div class="letters"></div>');
    view.el.append(view.letters);
    view.onSelect = () => markLetter(view);
  }
  const known = view.sort === "name" ? letters(view) : null;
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
