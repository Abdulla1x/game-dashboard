// How long the work behind a press takes, with the browser's own layout included.

import { openAll, topView } from "/new/navigate.js";
import { size } from "/new/sizes.js";
import { change, frames, keyDown, keyUp, press, shelves, wait } from "./tools.js";

function measure(action) {
  const start = performance.now();
  action();
  document.body.getBoundingClientRect();   // makes the browser work out the layout now
  return performance.now() - start;
}

function slowest5(times) {
  const sorted = [...times].sort((a, b) => a - b);
  return Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10;
}

async function repeat(n, action) {
  const times = [];
  for (let i = 0; i < n; i += 1) {
    times.push(measure(() => action(i)));
    await frames(1);
  }
  return slowest5(times);
}

/** Hold a direction while the library changes every 200 ms. */
async function holdThroughUpdates() {
  let updates = 0;
  let missed = 0;
  let last = null;
  const steps = [];
  openAll();
  const view = topView();
  const { move } = view;
  view.move = (...args) => {
    // Between two steps only the hold may move the selection.
    if (last !== null && view.selected.game?.id !== last) missed += 1;
    const moved = move.apply(view, args);
    last = view.selected.game?.id ?? null;
    steps.push(last);
    return moved;
  };
  keyDown("ArrowDown");
  for (let i = 0; i < 10; i += 1) {
    await wait(200);
    await change((games) => {
      games.find((g) => g.id === "folder:T--1").playtime_seconds += 3600;
      if (i % 2) games.push({ ...games[5], id: `folder:T--${900 + i}`, name: `A new game ${i}` });
    });
    updates += 1;
  }
  keyUp("ArrowDown");
  const { key } = view.selected;
  const { y } = view;
  await wait(400);
  delete view.move;
  return { updates, missed, steps: new Set(steps).size > 10,
    stayed: view.selected.key === key && view.y === y };
}

export async function speed() {
  await wait(800);
  const out = { view: size.layout.name, ms: {} };
  const moves = ["ArrowDown", "ArrowRight", "ArrowRight", "ArrowLeft"];
  out.ms.move = await repeat(60, (i) => press(moves[i % 4]));
  out.ms["next group"] = await repeat(20, (i) => press(i % 4 === 3 ? "PageUp" : "PageDown"));

  const [opening, back] = [[], []];
  for (let i = 0; i < 15; i += 1) {
    opening.push(measure(() => press("End")));
    await frames(1);
    back.push(measure(() => press("Escape")));
    await frames(1);
  }
  out.ms["open All games"] = slowest5(opening);
  out.ms.back = slowest5(back);

  press("End");
  out.ms["move in All games"] = await repeat(40, (i) => press(i % 3 ? "ArrowDown" : "ArrowRight"));
  press("Escape");

  topView().goTo(shelves()[1].tiles[2]);
  const groups = [];
  for (let i = 0; i < 9; i += 1) {
    topView().goTo(shelves()[i].tiles.at(-1));
    groups.push(measure(() => press("Enter")));
    await frames(1);
    press("Escape");
    await frames(1);
  }
  out.ms["open one group"] = slowest5(groups);
  out.held = await holdThroughUpdates();
  return out;
}
