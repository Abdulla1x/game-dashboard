// The new page: starts it, asks the server for news, and prepares missing pictures.

import { message } from "./bar.js";
import { onLost, watchChanges } from "./changes.js";
import { onNotSaved } from "./choices.js";
import { onHold } from "./input.js";
import { takeAnswer, takePictures } from "./library.js";
import { fitWindow, libraryChanged, start, timePassed } from "./navigate.js";
import { preparePictures } from "./pictures.js";
import { onStarted } from "./start-game.js";

const EVERY = 30_000;        // how often to ask for news
const WHILE_WORKING = 2500;  // scanning or measuring
const AFTER_A_CHANGE = 300;
const AFTER_A_START = 5000;  // for a minute, because the server notices a game within 15 s

const asked = new Set();     // pictures being made, and ones that failed since the page opened
const jobKey = (id, kind) => `${kind} ${id}`;

const work = preparePictures({
  onChange(id, pictures) {
    // Null means there is no logo to make. A picture that is done may become due again.
    const done = pictures ? ["cover", "scene", "logo"].filter((k) => !pictures.todo.includes(k))
      : ["logo"];
    done.forEach((kind) => asked.delete(jobKey(id, kind)));
    if (takePictures(id, pictures)) libraryChanged();
  },
  // Tried again the next time the page opens. Until then the stand-in is shown.
  onProblem(id, kind, problem) { console.warn(`${kind} of ${id}: ${problem}`); },
});
onHold((held) => work.hold(held));
onLost(() => update());
onNotSaved((problem) => message(`${problem.replace(/\.$/, "")}, so that was not saved.`));

function prepare(games) {
  // Installed games first: the others are on no screen that opens by itself.
  const isOther = (g) => g.installed === false || g.type !== "game";
  const inOrder = [...games].sort((a, b) => isOther(a) - isOther(b));
  const due = inOrder.filter((g) => g.pictures?.todo?.length).map((game) => {
    const todo = game.pictures.todo.filter((kind) => !asked.has(jobKey(game.id, kind)));
    todo.forEach((kind) => asked.add(jobKey(game.id, kind)));
    return { ...game, pictures: { ...game.pictures, todo } };
  });
  if (due.length) work.add(due);
}

let lookingUntil = 0;
onStarted(() => {
  lookingUntil = Date.now() + 60_000;
  update();
});

let timer = 0;
let failing = false;

/** Ask for the library. Also used by the checks, which send their own answers. */
export async function update() {
  clearTimeout(timer);
  let wait = Date.now() < lookingUntil ? AFTER_A_START : EVERY;
  try {
    const isCurrent = watchChanges();
    const answer = await fetch("/api/games");
    if (!answer.ok) throw Error(answer.status);
    const library = await answer.json();
    if (library.scanning || library.sizing) wait = WHILE_WORKING;
    if (!isCurrent()) wait = AFTER_A_CHANGE;   // something was changed here in the meantime
    else {
      if (takeAnswer(library)) libraryChanged();
      else timePassed();
      prepare(library.games);
    }
    failing = false;
  } catch (problem) {
    if (!failing) message("The dashboard is not answering. Trying again.");
    failing = true;
    console.warn(problem);
    wait = WHILE_WORKING;
  }
  clearTimeout(timer);
  timer = setTimeout(update, wait);
}

addEventListener("resize", () => fitWindow());
addEventListener("focus", () => { fitWindow(); update(); });

start();
await update();
document.documentElement.dataset.ready = "yes";   // for the checks
