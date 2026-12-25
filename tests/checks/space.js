// Free up space: the list by size, and handing a game over to be uninstalled.

import { gameOf, library, megabytes } from "/library.js";
import { update } from "/main.js";
import { goHome, openGame, topView } from "/navigate.js";
import { openSpace } from "/space.js";
import { change, frames, press, saved, until, wait } from "./tools.js";
import { unreachable } from "./moving.js";

const said = () => document.getElementById("message").textContent;
const id = (i) => `folder:T--${i}`;
const button = (i) => topView().tiles.get(`uninstall:${id(i)}`).title;
const line = (i) => topView().tiles.get(`size:${id(i)}`).value;
const go = (i) => topView().goTo(`uninstall:${id(i)}`);
const drives = () => document.querySelector(".view-space .drives")?.textContent || "";

/** Press twice, and return what both presses said. */
async function twice(i) {
  go(i);
  const before = said();
  press("Enter");
  await frames(1);
  const asks = [button(i), line(i)];
  press("Enter");
  await until(() => said() !== before && !said().startsWith("Opening"));
  return [...asks, said()];
}

export async function freeUpSpace() {
  goHome();
  openSpace();
  const out = { atOnce: topView().tiles.size };
  await until(drives);
  const rows = [...topView().tiles.values()].filter((t) => t.type === "row");
  const sizes = rows.map((t) => gameOf(t.key.slice(5)).bytes);
  out.largestFirst = sizes.every((bytes, i) => !i || bytes <= sizes[i - 1]) && sizes.length;
  out.onlyGames = rows.every((t) => gameOf(t.key.slice(5)).type === "game");
  out.drives = drives();
  out.startsAt = topView().selected.key;
  out.lines = [line(20), line(21), line(0)];
  out.unreachable = unreachable();

  go(14);
  press("Enter");
  press("ArrowLeft");         // leaving the button forgets the question
  await frames(2);
  out.forgotten = [button(14), topView().selected.key];
  press("Enter");
  out.theNameOpensThePage = topView().name;
  press("Escape");
  await until(() => topView().name === "space");

  for (const [how, i] of Object.entries({
    steam: 20, epic: 21, xbox: 22, folder: 24, apps: 25, loadingbay: 26 })) out[how] = await twice(i);

  out.declined = await twice(23);
  const count = library.games.length;
  await twice(23);
  await wait(1500);           // the server notices, and scans once
  await update();             // the page asks now and then by itself
  await until(() => library.games.length < count);
  await frames(2);
  out.gone = [topView().tiles.has(`uninstall:${id(23)}`), topView().selected.key.startsWith("uninstall:")];

  // Under More on the game's page.
  goHome();
  openGame(gameOf(id(13)));
  topView().goTo("game:more");
  press("Enter");
  topView().goTo("menu:uninstall");
  press("Enter");
  await frames(1);
  out.underMore = topView().tiles.get("menu:uninstall").title;
  press("Enter");
  await until(() => said().includes("declined"));
  press("Escape");
  press("Escape");

  // A game that is running stays.
  await change((games) => { games.find((g) => g.id === id(20)).missing = true; });
  openSpace();
  await wait(100);
  out.missing = topView().tiles.has(`uninstall:${id(20)}`);
  return out;
}

export async function measuring() {
  await change((games) => games.forEach((game) => { game.size_bytes = 0; }));
  openSpace();
  await until(drives);
  const tile = () => topView().tiles.get("space:measure");
  const out = { before: [tile().value, tile().title, line(5)] };
  topView().goTo("space:measure");
  press("Enter");
  out.said = said();
  await saved.quiet();
  await change((games) => games.forEach((game) => { game.size_bytes = 3 * 2 ** 20; }));
  await frames(2);
  out.after = [topView().tiles.has("space:measure"), line(5), megabytes(3 * 2 ** 20)];
  return out;
}
