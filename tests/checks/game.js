// One game: its page, starting it, and everything that can be changed there.

import { gameOf, gamesOf, library, playingGames } from "/library.js";
import {
  goHome, openAll, openGame, openHidden, openSettings, topView,
} from "/navigate.js";
import { listed, showFilter } from "/screens.js";
import {
  DUALSENSE, change, frames, plugIn, press, push, saved, shelves, type, until, wait,
} from "./tools.js";

const stage = document.getElementById("stage");
const at = () => `${topView().name}:${topView().selected?.key ?? ""}`;
const go = (key) => { if (!topView().goTo(key)) throw Error(`no ${key} on ${topView().name}`); };
const choose = (key) => { go(key); press("Enter"); };
const said = () => document.getElementById("message").textContent;
const text = (el) => el.textContent.replace(/\s+/g, " ").trim();
const facts = () => Object.fromEntries([...topView().el.querySelectorAll(".facts dl > div")]
  .map((el) => [text(el.children[0]), text(el.children[1])]));
const pages = () => stage.querySelectorAll(".view-game").length;
const still = (view) => until(() => !view.opening);
const rows = () => [...topView().tiles.values()].map((t) => t.title);
const id = (i) => `folder:T--${i}`;
const show = (i) => { goHome(); openGame(gameOf(id(i))); return topView(); };
const paste = (words) => {
  const clipboardData = new DataTransfer();
  clipboardData.setData("text", words);
  dispatchEvent(new ClipboardEvent("paste", { clipboardData, cancelable: true }));
};
const button = (key) => text(topView().tiles.get(key).el);

export async function gamePage() {
  const out = {};
  const home = topView();
  const { key, game } = shelves()[2].tiles[3];
  home.goTo(key, { still: true });
  await frames(2);
  const cover = home.selected.el.getBoundingClientRect();
  press("Enter");
  const view = topView();
  out.opened = at();
  // The art starts exactly where the cover is.
  const { animation } = view.moves[0];
  animation.pause();
  animation.currentTime = 0;
  const art = view.el.querySelector(".art");
  const box = art.getBoundingClientRect();
  const [top, side] = getComputedStyle(art).clipPath.match(/[\d.]+(e-?\d+)?/g).map(Number);
  const scale = box.width / art.offsetWidth;
  const from = [box.x + side * scale, box.y + top * scale, box.width - 2 * side * scale,
    box.height - 2 * top * scale];
  out.growsOutOfTheCover = [cover.x, cover.y, cover.width, cover.height]
    .every((value, i) => Math.abs(value - from[i]) < 4) || [cover, from];
  animation.play();
  out.homeStaysBehind = !home.el.classList.contains("off");
  await still(view);
  out.thenItIsOff = home.el.classList.contains("off");
  out.names = Object.keys(facts());
  out.title = text(view.el.querySelector("h1")) === game.name
    || view.el.querySelector("h1 img").alt === game.name;
  out.noButtonsOnTheBar = !document.getElementById("buttons").checkVisibility();

  // Back, half-way through opening, lands on the same game, and moving goes on at once.
  press("Backspace");
  out.back = at() === `home:${key}`;
  press("Enter");
  await wait(90);
  press("Backspace");
  out.halfWay = at() === `home:${key}`;
  press("ArrowRight");
  out.movesAtOnce = topView().selected.key !== key;
  home.goTo(key);
  for (let i = 0; i < 8; i += 1) {
    press("Enter");
    await wait(i * 12);
    press("Escape");
  }
  await until(() => !pages());
  out.nothingLeft = [pages(), at() === `home:${key}`];

  // Going elsewhere from the page, and pages that close because their game is gone.
  press("Enter");
  press("Tab");
  out.board = at() === `board:group:${game.groups[0]}`;
  press("Escape");
  press("s");
  out.search = topView().name;
  goHome();
  out.homeAtOnce = pages();
  openGame(game);
  press("ArrowDown");
  press("ArrowRight");
  press("Enter");
  out.status = topView().name;
  await change((games) => games.splice(games.findIndex((g) => g.id === game.id), 1));
  out.gone = [topView().name, pages(), said()];

  // Another window size while it is open: the way back is not known any more.
  const other = shelves()[1].tiles[1];
  home.goTo(other.key);
  press("Enter");
  await still(topView());
  Object.defineProperty(window, "innerHeight", { value: innerHeight - 100, configurable: true });
  dispatchEvent(new Event("resize"));
  await frames(3);
  out.forgotten = topView().moves.length;
  press("Escape");
  await until(() => !pages());
  out.closedAllTheSame = [pages(), at() === `home:${other.key}`];
  return out;
}

export async function lessMotion() {
  openGame(shelves()[1].tiles[0].game);
  const out = { asked: matchMedia("(prefers-reduced-motion: reduce)").matches,
    moves: topView().moves.length };
  await still(topView());
  press("Escape");
  await until(() => !pages());
  return { ...out, left: pages(), at: topView().name };
}

export async function choices() {
  const out = {};
  const view = show(10);
  const { el } = view.tiles.get("game:play");
  choose("game:favourite");
  out.favourite = [button("game:favourite"), gameOf(id(10)).favourite];
  press(" ");
  out.spaceToo = gameOf(id(10)).favourite;
  choose("game:status");
  out.statuses = rows();
  out.startsAt = topView().selected.key;
  choose("menu:finished");
  out.status = [topView().name, facts()["Play status"], said()];
  choose("game:groups");
  const before = gameOf(id(10)).groups.length;
  choose(`menu:${library.groups.find((g) => !gameOf(id(10)).groups.includes(g.name)).name}`);
  out.group = [topView().name, gameOf(id(10)).groups.length - before];
  choose("menu:\tnew");
  type("Mine");
  press("Enter");
  await until(() => topView().name === "menu");
  out.newGroup = gameOf(id(10)).groups.includes("Mine");
  press("Escape");
  out.inTheFacts = facts().Groups.includes("Mine");
  out.nothingRebuilt = view.tiles.get("game:play").el === el;
  out.saved = await saved();

  // In All games, only what is finished. A status nobody used is not offered.
  openAll();
  showFilter(topView());
  out.offered = rows().filter((title) => ["Want to play", "Playing", "Finished", "Dropped"].includes(title));
  choose("menu:\tstatus finished");
  out.listed = listed(topView()).map((g) => g.id).join();
  show(10);
  choose("game:status");
  choose("menu:none");
  out.cleared = facts()["Play status"];
  out.savedAgain = await saved();
  return out;
}

export async function starting() {
  const out = {};
  const start = () => ({ name: topView().name, state: topView().state, line: topView().line });
  const settled = () => until(() => topView().state !== "asking");
  const sent = [];
  const real = window.fetch;
  window.fetch = (address, options) => {
    if (address === "/api/launch") sent.push(JSON.parse(options.body).id);
    return real(address, options);
  };

  show(12);
  press("Enter");
  press("Enter");   // the second press of a double press only closes the screen
  out.twice = [topView().name, sent.length];
  await wait(300);
  press("Enter");
  await settled();
  out.works = [start(), text(topView().el.querySelector(".text"))];
  await wait(1500);
  out.stays = topView().name;
  await until(() => topView().name === "game");
  out.closesItself = topView().name;

  show(18);   // fails the first time
  press("Enter");
  await settled();
  out.fails = [start(), rows(), at()];
  press("ArrowRight");
  out.anArrowKeepsIt = at();
  press("Enter");
  out.choosesTheProgram = topView().heading();
  press("Escape");
  press("Enter");
  await settled();
  out.triedAgain = start().state;
  press("x");
  out.anyKey = topView().name;

  show(17);   // Windows asks for permission, and the answer is no
  press("Enter");
  await wait(1400);
  out.waiting = topView().line;
  await settled();
  out.declined = start();
  press("Backspace");
  out.backToThePage = topView().name;
  press("Enter");
  press("Escape");
  openGame(gameOf(id(12)));
  press("Enter");
  out.oneAtATime = said().startsWith("Still starting");
  await until(() => said().includes("did not start"));
  out.saidLater = said().includes("declined");

  show(28);
  const pad = plugIn(DUALSENSE);
  await wait(100);
  await push(pad, 0);
  await settled();
  out.pad = start().state;
  await push(pad, 1);
  out.circle = topView().name;
  return out;
}

export async function running() {
  const out = {};
  const now = Date.now() / 1000;
  const strip = document.getElementById("playing");
  out.before = strip.checkVisibility();
  const { key } = topView().selected;
  await change((games) => {
    Object.assign(games.find((g) => g.id === id(100)), { running: true, playing_since: now - 4321 });
    Object.assign(games.find((g) => g.id === id(101)), { running: true, playing_since: now - 99999 });
  });
  out.strip = text(strip).replace(gameOf(id(100)).name, "NAME");
  out.firstOnHome = topView().bands[0].tiles[0].game.id;
  out.selectionStays = topView().selected.key === key || [key, topView().selected.key];
  strip.click();
  out.click = [topView().name, topView().gameId];
  await still(topView());
  out.hiddenHere = strip.checkVisibility();
  out.fact = facts()["Playing now"];
  out.button = [button("game:play")];
  press("Enter");
  out.button.push(button("game:play"), topView().name);
  press("ArrowDown");
  await frames(1);
  out.button.push(button("game:play"));
  go("game:play");
  press("Enter");
  press("Enter");
  out.startsAgain = topView().name;
  await change((games) => games.forEach((g) => { g.running = false; g.playing_since = null; }));
  out.after = [strip.checkVisibility(), playingGames().length];
  return out;
}

export async function actions() {
  const out = {};
  const { name } = gameOf(id(20));
  const more = (key) => { show(20); choose("game:more"); choose(`menu:${key}`); };
  const value = (key) => topView().tiles.get(`menu:${key}`).value;
  const settle = (condition) => until(condition).then(() => saved.quiet());
  show(20);
  choose("game:more");
  out.menu = rows();

  choose("menu:with");
  out.notItself = !rows().includes(name);
  const all = rows().length;
  type(gameOf(id(21)).name.slice(0, 6));
  out.narrower = rows().length < all && rows().includes(gameOf(id(21)).name);
  choose(`menu:${id(21)}`);
  out.ticked = [topView().tiles.get(`menu:${id(21)}`).ticked, topView().typing.text.length];
  press("Escape");
  out.with = value("with");
  choose("menu:with");
  out.tickedFirst = topView().selected.key === `menu:${id(21)}`;
  for (let i = 30; i < 39; i += 1) choose(`menu:${id(i)}`);
  out.most = [gameOf(id(20)).companions.length, said()];

  more("program");
  await until(() => topView().tiles.has("menu:\tpath"));
  out.programs = rows();
  choose("menu:T:\\8\\bin\\x64\\Other.exe");
  await settle(() => topView().heading() === name);
  out.program = value("program");
  choose("menu:program");
  await until(() => topView().tiles.has("menu:\tpath"));
  choose("menu:\tauto");
  await settle(() => topView().heading() === name);
  out.automatic = value("program");

  more("rename");
  out.asksForTheName = topView().typing.text === name;
  topView().typing.set("Another name");
  press("Enter");
  await settle(() => topView().name === "menu");
  out.renamed = [topView().heading(), gameOf(id(20)).name];
  choose("menu:rename");
  topView().typing.set("");
  press("Enter");
  await settle(() => topView().name === "menu");
  out.ownNameAgain = gameOf(id(20)).name === name;

  more("steam");
  type("12a");
  press("Enter");
  await frames(1);
  out.onlyDigits = [topView().name, said()];
  topView().typing.set("440");
  press("Enter");
  await settle(() => topView().name === "menu");
  out.steam = gameOf(id(20)).appid;

  more("cover");
  await until(() => !topView().looking);
  choose("way:own");
  paste('"T:\\Pictures\\no such.png"\r\n');
  out.pasted = topView().typing.text;
  press("Enter");
  await until(() => said() !== "" && !said().includes("Asking"));
  out.refusedStaysOpen = [topView().name, gameOf(id(20)).ownCover];

  more("folder");
  await until(() => said() === "Opened in File Explorer");
  out.folder = said();

  const count = library.games.length;
  more("hide");
  out.hide = [library.games.length - count, topView().heading() === name, rows().at(-2)];
  out.saved = await saved();
  goHome();
  openSettings();
  out.settings = topView().tiles.get("setting:hidden")?.value;
  openHidden();
  out.list = [topView().name, topView().tiles.size];
  press("Enter");
  choose("game:more");
  choose("menu:hide");
  out.shownAgain = library.games.length - count;
  out.savedAgain = await saved();
  press("Escape");
  press("Escape");
  out.emptyList = [topView().name, topView().tiles.size];
  out.inAll = gamesOf("all").some((g) => g.id === id(20));
  return out;
}
