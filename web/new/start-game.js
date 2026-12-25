// Starting a game: the screen that says so, and what is shown when it did not work.

import { ask, sentence } from "./ask.js";
import { message } from "./bar.js";
import { View } from "./engine.js";
import { openPrograms } from "./game-actions.js";
import { gameOf } from "./library.js";
import { widen } from "./motion.js";
import { back, goBack, isOpen, open, topView } from "./navigate.js";
import { size } from "./sizes.js";

const SLOW = 1200;          // ms before saying that Windows may be asking something
const STAYS = 2600;         // ms the screen is there when all went well
const STAYS_LONGER = 7000;  // with something to read

const FRAME = '<img class="start-art" alt="" draggable="false"><div class="text"><b></b><p></p></div>';

let asking = "";            // the game that is being started
let whenStarted = () => {};

/** Called when a game was started, to look for it sooner than usual. */
export function onStarted(callback) { whenStarted = callback; }

function startScreen(view) {
  const { layout, margin } = size;
  view.ownHeight = size.height + layout.bar;
  const failed = view.state === "failed";
  view.el.classList.toggle("failed", failed);
  const what = view.store || view.gameName;
  const [doing, done] = view.store ? ["Opening", "open"] : ["Starting", "start"];
  view.el.querySelector("b").textContent = failed ? `${what} did not ${done}` : `${doing} ${what}`;
  view.el.querySelector("p").textContent = view.line;
  if (!failed) return;
  const width = layout.start;
  const band = view.band(size.height - 84 - 40, 84, { key: "start", toTop: true, after: 0 });
  const game = gameOf(view.gameId);
  [
    ["again", "Try again", () => attempt(view), true],
    game?.hasFolder && ["program", "Choose the program", () => { back(); openPrograms(game); }],
    ["back", "Back", goBack],
  ].filter(Boolean).forEach(([key, title, press, main], i) => {
    view.add(band, `start:${key}`, "command", margin + i * (width + 20), width,
      { title, main, press, look: title });
  });
  view.first = "start:again";
}

function say(view, state, line) {
  Object.assign(view, { state, line });
  if (isOpen(view)) view.layOut();
}

async function attempt(view) {
  const began = performance.now();
  asking = view.gameId;
  say(view, "asking", "");
  const slow = setTimeout(() => say(view, "asking",
    "Windows may be asking for permission. Look for its window."), SLOW);
  const { said, problem } = await ask("/api/launch", { id: view.gameId });
  clearTimeout(slow);
  asking = "";

  if (problem) {
    if (isOpen(view)) say(view, "failed", sentence(problem));
    else message(`${view.gameName} did not start. ${sentence(problem)}`);
    return;
  }
  whenStarted();
  const lines = view.store
    ? [`Install ${view.gameName} there. Then choose Look for new games in Settings.`] : [];
  if (said.also.length) lines.push(`Also started: ${said.also.join(", ")}.`);
  if (said.failed.length) lines.push(`Not started: ${said.failed.join(", ")}.`);
  say(view, "started", lines.join(" "));
  if (said.failed.length && !isOpen(view)) message(lines.at(-1));
  const stays = said.failed.length || view.store ? STAYS_LONGER : STAYS;
  setTimeout(() => { if (topView() === view) back(); },
    Math.max(1000, stays - (performance.now() - began)));
}

/** `place`: where its cover is, when the screen should grow out of it. */
export function startGame(game, place) {
  if (asking) {
    message(`Still starting ${gameOf(asking)?.name || "the last game"}.`);
    return;
  }
  const view = new View("start", startScreen, { frame: FRAME, overlay: true });
  Object.assign(view, { gameId: game.id, gameName: game.name, state: "asking", line: "",
    store: game.here ? "" : game.store });
  const art = view.el.querySelector("img");
  art.src = game.wide || game.scene || game.cover;
  art.style.objectPosition = game.wide ? `${game.focus}% 25%` : "50% 22%";
  // Any press ends the screen early. The game starts all the same.
  view.onAnyPress = () => {
    if (view.state === "failed") return false;
    back();
    return true;
  };
  view.sound = "start";
  open(view);
  widen(view, place);
  attempt(view);
}
