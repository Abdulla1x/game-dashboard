// Free up space: the largest games first, each with one button that hands it to whatever can
// uninstall it. Nothing is ever deleted from here.

import { ask, sentence } from "./ask.js";
import { message } from "./bar.js";
import { startWork } from "./changes.js";
import { View } from "./engine.js";
import { buttons } from "./group-screens.js";
import { escaped } from "./html.js";
import { countOf, gamesOf, lastPlayed, library, sizeOf } from "./library.js";
import { isOpen, open, openGame, topView } from "./navigate.js";
import { title } from "./screens.js";
import { size } from "./sizes.js";
import { play } from "./sounds.js";

const LINE = 72;   // a line of words above the list

// For each way: what the button says, what it says when it asks once more, what happens then,
// and what is said afterwards.
const STORE = "It leaves the library once it is gone.";
const WAYS = {
  steam: ["Uninstall", "Sure? Open Steam", "Steam takes over, and asks first.", STORE],
  epic: ["Uninstall", "Sure? Open Epic", "Epic opens its library. Choose Uninstall there.",
    "In Epic's library, open the three dots beside the game and choose Uninstall."],
  xbox: ["Uninstall", "Sure? Open Windows", "Windows shows its page. Choose Uninstall there.",
    "Choose Uninstall on the page Windows opened."],
  loadingbay: ["Uninstall", "Sure? Open it", "Its launcher takes over, and asks first.", STORE],
  windows: ["Uninstall", "Sure? Start it", "Its own uninstaller starts.", STORE],
  apps: ["Uninstall", "Sure? Open Windows", "Windows opens its list of apps. Look for it there.",
    "Look for the game in the list Windows opened."],
  folder: ["Open folder", "Sure? Open it", "No uninstaller. Its saves may be in the folder too.",
    "Copy saves you want to keep before you delete the folder."],
};

let known = { drives: [], ways: {} };   // the last answer of /api/space
let asking = null;

/** What is on the drives, and how each game can be uninstalled. */
export function askSpace() {
  asking ||= ask("/api/space").then(({ said, problem }) => {
    asking = null;
    if (said) known = said;
    else message(sentence(problem));
  });
  return asking;
}

/** The button of one game: { title, about }. `about` says what a second press does. */
export function uninstallText(id, sure) {
  const [text, again, about] = WAYS[known.ways[id]] || ["Uninstall", "", ""];
  return sure && again ? { title: again, about } : { title: text, about: "" };
}

/** Hand it over, after it was asked twice. */
async function uninstall({ id, name }) {
  message(`Opening what uninstalls ${name}`);
  const { said, problem } = await ask("/api/uninstall", { id });
  if (problem) message(sentence(problem));
  else {
    play("open");
    message(WAYS[said.how][3]);
  }
}

/** A press on that button. Asks once more on the same button: view.sure is the game's id then. */
export async function pressUninstall(view, game) {
  if (view.sure === game.id) {
    view.sure = null;
    view.layOut();
    await uninstall(game);
    return;
  }
  if (!known.ways[game.id]) await askSpace();
  if (!isOpen(view)) return;
  if (!known.ways[game.id]) {
    message("Its files are not there now.");
    return;
  }
  view.sure = game.id;
  view.layOut();
}

// -- measuring ----------------------------------------------------------------

export const unmeasured = () => library.games.filter((game) => game.hasFolder && !game.bytes).length;

export function measureSizes() {
  if (library.sizing || !unmeasured()) return;
  play("open");
  message("Measuring folders. This can take a few minutes.");
  startWork("sizes");
}

// -- the screen -----------------------------------------------------------------

const GB = 2 ** 30;
const gigabytes = (bytes) => (bytes >= 1000 * GB ? `${(bytes / GB / 1024).toFixed(1)} TB`
  : `${Math.round(bytes / GB)} GB`);

const driveLine = () => known.drives
  .map(({ name, free, total }) => `<b>${escaped(name)}:</b> ${gigabytes(free)} free of ${gigabytes(total)}`)
  .join("<i></i>");

function space(view) {
  const { layout, margin } = size;
  if (view.scanned !== library.scanned) {   // something was uninstalled, or this is the first time
    view.scanned = library.scanned;
    askSpace().then(() => {
      if (topView() === view) view.layOut();
      else view.laidOut = "";   // when it is shown again
    });
  }
  const games = [...gamesOf("all")].filter((game) => !game.missing).sort((a, b) => b.bytes - a.bytes);
  title(view, "Free up space", games.length ? `${countOf(games.length)}, the largest first` : "No games here yet.");

  let y = layout.top + layout.title;
  const waiting = unmeasured();
  if (waiting) {
    y = buttons(view, [["space:measure", library.sizing ? "Measuring" : "Measure sizes",
      layout.filters[0], measureSizes, { title: `${waiting} to do` }]]);
  }
  const line = driveLine();
  // Its room is kept while the answer is on its way, so the list does not jump.
  view.band(y - 6, 0, { key: "words", html: `<div class="words line drives">${line}</div>` });
  y += LINE;

  const width = layout.start;
  games.forEach((game, i) => {
    const sure = view.sure === game.id;
    const { title: text, about } = uninstallText(game.id, sure);
    const value = about || [sizeOf(game) || "Not measured",
      game.last ? `played ${lastPlayed(game)}` : "not played"].join(", ");
    const band = view.band(y, layout.row, {
      key: `space ${game.id}`, toTop: i < 3, roomAbove: 120, roomBelow: 40, after: 60 });
    view.add(band, `size:${game.id}`, "row", margin, layout.content - width - 12, {
      title: game.name, value, look: `${game.name}${value}`, press: () => openGame(game),
    });
    view.add(band, `uninstall:${game.id}`, "button", margin + layout.content - width, width, {
      title: text, look: text, press: () => pressUninstall(view, game),
    });
    y += layout.row + 12;
  });
  // Not on a button: somebody who presses twice too often opens a page and no uninstaller.
  view.first = games.length ? `size:${games[0].id}` : view.tiles.keys().next().value;
}

export function openSpace() {
  const view = new View("space", space);
  view.onSelect = (tile) => {
    if (!view.sure || tile.key === `uninstall:${view.sure}`) return;
    view.sure = null;
    queueMicrotask(() => view.layOut());   // not in the middle of selecting
  };
  open(view);
}
