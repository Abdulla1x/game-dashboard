// Pick for me: the covers that run past, what may come up, and what can be done with it.

import { deleteGroup, makeGroup, putInGroup, renameGroup, setStatus } from "/new/changes.js";
import { choices, saveChoices } from "/new/choices.js";
import { detailsOf, gameOf, gamesToPick, library, pickSources } from "/new/library.js";
import { goHome, openGame, openSettings, topView } from "/new/navigate.js";
import { pickFrom } from "/new/pick.js";
import { size } from "/new/sizes.js";
import { DUALSENSE, change, frames, plugIn, press, push, saved, until, wait } from "./tools.js";

const at = () => `${topView().name}:${topView().selected?.key ?? ""}`;
const covers = () => document.querySelectorAll(".view-pick .strip img").length;
const picks = () => document.querySelectorAll(".view-pick").length;
const said = () => document.getElementById("message").textContent;
const hints = () => [...document.querySelectorAll("#hints span")]
  .map((el) => el.lastChild.textContent).join();
const line = () => document.querySelector(".action.pick p").textContent;
const id = (i) => `folder:T--${i}`;
const choose = (key) => { topView().goTo(key); press("Enter"); };
/** One choice, without waiting for the covers. Returns the game's id. */
function pick() {
  press("Home");
  if (topView().running) press("ArrowUp");
  return topView().gameId;
}
function many(n) { return new Set(Array.from({ length: n }, pick)); }
function from(source) { choices.pickFrom = source; }

export async function picking() {
  const out = {};
  await wait(1200);   // for the covers that are loaded ahead
  press("Home");
  const view = topView();
  out.runs = [at(), covers(), view.running, hints()];
  out.moving = view.movement.playState;
  await wait(150);
  press("ArrowDown");
  out.anyKey = [at(), view.running, hints()];
  await wait(250);
  out.oneLeft = covers();
  const { x, y, width } = document.querySelector(".strip img").getBoundingClientRect();
  out.inTheMiddle = Math.abs(x + width / 2 - innerWidth / 2) < 2
    && Math.abs(y / size.scale - view.coverPlace.y) < 2;
  out.named = document.querySelector(".picked b").textContent === gameOf(view.gameId).name;

  // It ends by itself after 820 ms, and the next press counts.
  press("Escape");
  out.back = at().split(":")[0];
  press("Home");
  const began = performance.now();
  await until(() => !topView().running);
  out.after = Math.round((performance.now() - began) / 200) * 200;
  press("ArrowRight");
  out.nextPressCounts = at();

  // Pressing Enter over and over never starts a game by accident.
  const first = topView().gameId;
  press("Enter");
  out.again = [topView().running, topView().gameId !== first];
  press("Enter");
  out.staysOnAgain = at();
  press("Enter");
  press("Escape");   // Back only stops the covers too
  out.escapeStops = at();
  out.onlyOne = picks();

  // Its page grows out of the cover, and Back comes back here.
  choose("pick:page");
  out.page = [at(), topView().moves.length > 1];
  await until(() => !topView().opening);
  press("Escape");
  out.backHere = at();
  await until(() => !document.querySelector(".view-game"));
  press(" ");
  out.favourite = gameOf(topView().gameId).favourite;
  press("Escape");
  out.home = topView().name;
  press("ArrowRight");
  out.goesOn = topView().name;

  // The mouse and a controller. A click on the bar stops it too.
  document.querySelector('[data-do="pick"]').click();
  out.click = topView().running;
  document.querySelector('[data-do="all"]').click();
  out.clickStops = [topView().name, topView().running];
  goHome();
  const pad = plugIn(DUALSENSE);
  await wait(100);
  await push(pad, 8);
  out.create = [topView().name, topView().running];
  await push(pad, 1);
  out.circleStops = [topView().name, topView().running];
  await push(pad, 1);
  out.circleGoesBack = topView().name;

  // Leaving while the covers run.
  press("Home");
  press("F2");
  await wait(1000);
  out.settingsOnTop = [at(), topView().name];
  press("Escape");
  out.under = [topView().name, topView().running];
  goHome();
  press("Home");
  goHome();
  await wait(50);
  out.nothingLeft = picks();
  return out;
}

export async function pickStarts() {
  const out = {};
  const sent = [];
  const real = window.fetch;
  window.fetch = (address, options) => {
    if (address === "/api/launch") sent.push(JSON.parse(options.body).id);
    return real(address, options);
  };
  setStatus([id(12)], "want");
  from("\tstatus want");
  press("Home");
  out.only = [topView().running, topView().gameId, said()];
  press("Enter");
  out.starts = topView().name;
  await until(() => topView().state !== "asking");
  press("x");
  out.backOnTheChoice = at();
  out.sent = sent;
  await saved.quiet();
  await change((games) => {
    Object.assign(games.find((g) => g.id === id(12)), { running: true, playing_since: Date.now() / 1000 - 60 });
  });
  press("Enter");
  out.asks = [topView().name, topView().tiles.get("pick:play").title];
  press("ArrowRight");
  await frames(1);
  out.takenBack = topView().tiles.get("pick:play").title;
  await change((games) => games.splice(games.findIndex((g) => g.id === id(12)), 1));
  out.gone = topView().name;
  return out;
}

export async function pickingFrom() {
  const out = {};
  setStatus([id(1), id(2), id(3)], "finished");
  setStatus([id(4), id(5)], "dropped");
  setStatus([id(6), id(7)], "want");
  await saved.quiet();
  await change((games) => {
    games.find((g) => g.id === id(8)).hidden = true;
    games.find((g) => g.id === id(9)).playing_since = 5;
  });
  const never = [1, 2, 3, 4, 5, 8, 9].map(id);
  const all = many(120);
  // Half the library passes before anything comes up again.
  out.noRepeat = [all.size, never.some((one) => all.has(one))];
  out.count = gamesToPick("all").length;

  const matches = {};
  for (const source of pickSources().filter((s) => s !== "all")) {
    from(source);
    const games = new Set(gamesToPick(source).map((g) => g.id));
    const got = [...many(12)];
    matches[source.trim()] = got.length > 1 && got.every((one) => games.has(one));
  }
  out.matches = Object.entries(matches).filter(([, fine]) => !fine);
  out.sources = Object.keys(matches).length;
  from("\tstatus finished");
  // Often enough that chance cannot leave one of the three out.
  out.finished = [...many(40)].sort().join() === [1, 2, 3].map(id).sort().join();
  from("\tunplayed");
  out.unplayed = [...many(12)].every((one) => !gameOf(one).last && !gameOf(one).seconds);

  // Chosen on the screen itself: it picks again at once, and Home says so.
  from("all");
  goHome();
  out.surprise = line();
  pick();
  choose("pick:from");
  out.menu = [at(), topView().tiles.get("menu:all").value];
  press("Enter");
  out.sameAgain = at();
  choose("pick:from");
  choose("menu:Survival");
  out.picksAtOnce = [topView().name, topView().running, gameOf(topView().gameId).groups.includes("Survival")];
  press("ArrowUp");
  out.startsOnPlay = at();
  goHome();
  out.tile = line();
  await wait(500);   // it is saved a moment later
  const again = await import("/new/choices.js?again");
  out.remembered = again.choices.pickFrom;
  return out;
}

export async function pickingFromOwnGroup() {
  const out = {};
  await makeGroup("Mine");
  await putInGroup([id(20), id(21)], "Mine", true);
  from("Mine");
  saveChoices();
  out.two = many(4).size;
  await renameGroup("Mine", "Ours");
  out.renamed = [pickFrom(), choices.pickFrom, detailsOf("Ours") !== undefined];
  await deleteGroup("Ours");
  out.deleted = pickFrom();
  out.stillPicks = many(8).size;
  goHome();
  out.tile = line();

  // Everything finished, and nothing at all.
  await saved.quiet();
  await change((games) => games.forEach((g) => { g.status = "finished"; }));
  out.allFinished = pick() !== undefined;
  goHome();
  await change((games) => games.splice(0));
  press("Home");
  out.empty = [topView().name, said()];
  return out;
}

export async function pickLessMotion() {
  press("Home");
  const out = { at: at(), running: topView().running, covers: covers(),
    moves: topView().movement };
  openGame(gameOf(topView().gameId));
  await wait(300);
  press("Escape");
  out.back = at();
  openSettings();
  return { ...out, games: library.games.length };
}
