// What is in the library besides installed games: not installed ones, launchers and tools, entries
// somebody adds, and the list of what may be wrong.

import { ABSENT, TOOLS, gameOf, gamesOf, library, pickSources, toCheck } from "/new/library.js";
import { goHome, openAll, openGame, openSettings, topView } from "/new/navigate.js";
import { findGames } from "/new/search.js";
import { untidy } from "./moving.js";
import { frames, press, saved, showOnly, until } from "./tools.js";

const go = (key) => { if (!topView().goTo(key)) throw Error(`no ${key} on ${topView().name}`); };
const choose = (key) => { go(key); press("Enter"); };
const said = () => document.getElementById("message").textContent;
const heading = () => topView().el.querySelector(".heading").textContent;
const names = (list) => list.map((game) => game.name);
const title = (key) => topView().tiles.get(key)?.title;
const hints = () => document.getElementById("bar").textContent;
const paste = (words) => {
  topView().typing.set("");
  const clipboardData = new DataTransfer();
  clipboardData.setData("text", words);
  dispatchEvent(new ClipboardEvent("paste", { clipboardData, cancelable: true }));
};
const servers = async (id) => (await (await fetch("/api/games")).json()).games.find((g) => g.id === id);

export async function theOthers() {
  const out = {};
  out.games = [library.games.length, gamesOf("all").length];
  out.notToPickFrom = pickSources().filter((from) => [ABSENT, TOOLS].includes(from)).length;
  openAll();
  showOnly(ABSENT);
  await frames(2);
  out.absent = [heading(), names(gamesOf(ABSENT)).length, title("filter:show"),
    topView().tiles.get("filter:show").value];
  const cover = document.querySelector(".view-all .cover[data-note]");
  out.note = [cover.dataset.note, getComputedStyle(cover, "::after").content.replaceAll('"', "")];
  out.noFavourites = !hints().includes("Favourite");
  showOnly(TOOLS);
  await frames(2);
  out.tools = [heading(), names([...library.tools])];
  out.search = names(findGames("absent"));
  out.installedFirst = names(findGames("a")).findIndex((name) => name.includes("Absent"))
    > names(findGames("a")).findIndex((name) => !name.includes("Absent"));

  // Installing asks first, and only then hands it to the store.
  goHome();
  openGame(gameOf("owned:S--500"));
  await frames(2);
  out.page = [...topView().tiles.values()].map((t) => t.title);
  press(" ");
  out.heart = said();
  press("Enter");
  out.asks = [topView().name, title("game:play")];
  press("ArrowDown");
  await frames(1);
  out.takenBack = title("game:play");
  choose("game:play");
  press("Enter");
  await until(() => topView().state === "started");
  out.installs = [document.querySelector(".view-start b").textContent,
    document.querySelector(".view-start p").textContent.slice(0, 29)];
  press("Enter");
  out.backTo = topView().name;
  choose("game:more");
  out.moreOfAbsent = [...topView().tiles.keys()].map((key) => key.slice(5));
  choose("menu:steam");
  topView().typing.set("54321");
  press("Enter");
  await until(() => gameOf("owned:S--500").appid === 54321);

  goHome();
  openGame(gameOf("folder:A--600"));
  await frames(2);
  out.launcher = [...topView().tiles.values()].map((t) => t.title);
  choose("game:more");
  out.more = [...topView().tiles.keys()].map((key) => key.slice(5));
  // Something else can start with a launcher too, and Steam can lend it a cover.
  choose("menu:with");
  choose("menu:folder:T--3");
  await saved.quiet();
  press("Escape");
  choose("menu:steam");
  topView().typing.set("12345");
  press("Enter");
  await until(() => gameOf("folder:A--600").appid === 12345);
  await frames(2);
  out.launcherHas = [topView().tiles.get("menu:with").value, topView().tiles.get("menu:steam").value];
  choose("menu:kind");
  choose("menu:game");
  await until(() => gameOf("folder:A--600").type === "game");
  await frames(2);
  out.nowAGame = [library.games.some((g) => g.name === "Steam"), topView().name, said()];
  press("Escape");
  out.pageGrew = topView().tiles.has("game:favourite");
  out.saved = await saved();
  return out;
}

export async function adding() {
  const out = {};
  const file = document.documentElement.dataset.file;   // a program the test made
  goHome();
  openSettings();
  choose("setting:add");
  const value = (key) => topView().tiles.get(`menu:${key}`).value;
  choose("menu:save");
  out.nothingYet = said();
  choose("menu:target");
  paste(`"${file}"`);
  press("Enter");
  await until(() => topView().name === "menu");
  out.suggested = [value("target"), value("name"), topView().selected.key];
  choose("menu:args");
  paste('-dir "C:\\Some Folder"');
  press("Enter");
  await until(() => topView().name === "menu");
  out.fits = untidy();
  choose("menu:save");
  await until(() => topView().name === "settings");
  const game = library.games.find((g) => g.name === "My Own Game");
  out.added = [said(), game.args, game.userAdded];
  await until(() => topView().tiles.size > 5);

  // The same name is refused, and what was typed stays.
  choose("setting:add");
  choose("menu:target");
  paste("steam://rungameid/42");
  press("Enter");
  await until(() => topView().name === "menu");
  out.link = [value("target"), value("name")];
  choose("menu:name");
  paste("My Own Game");
  press("Enter");
  await until(() => topView().name === "menu");
  choose("menu:save");
  await until(() => said().includes("already in your library"));
  out.refused = [topView().name, value("name")];
  press("Escape");

  goHome();
  openGame(game);
  choose("game:more");
  choose("menu:edit");
  out.edit = [value("target"), value("name"), value("args")];
  choose("menu:name");
  paste("Another Name");
  press("Enter");
  await until(() => topView().name === "menu");
  choose("menu:save");
  await until(() => gameOf(game.id)?.name === "Another Name");
  await frames(2);
  out.edited = [topView().name, topView().heading(), gameOf(game.id).args.length];
  choose("menu:remove");
  await frames(1);
  out.asks = [title("menu:remove"), Boolean(gameOf(game.id))];
  press("Enter");
  await until(() => !gameOf(game.id));
  out.removed = [topView().name, said(), await servers(game.id) === undefined];
  out.saved = await saved();
  return out;
}

export async function checkingTheLibrary() {
  const out = {};
  const rows = () => [...topView().tiles.values()].map((t) => t.value || t.title);
  goHome();
  openSettings();
  out.row = topView().tiles.get("setting:check").value;
  choose("setting:check");
  out.list = rows();
  out.selected = topView().selected.key;
  choose("settle:match:folder:T--4");
  await until(() => gameOf("folder:T--4").match === "pinned");
  choose("settle:cover:folder:T--10");
  choose("settle:group:folder:T--12");
  await frames(2);
  out.done = [heading(), topView().tiles.size];
  await saved.quiet();
  out.kept = [(await servers("folder:T--10")).checked, (await servers("folder:T--12")).checked,
    (await servers("folder:T--4")).steam_appid];
  await fetch("/api/rescan", {
    method: "POST", body: "{}", headers: { "Content-Type": "application/json" } });
  const before = (await (await fetch("/api/games")).json()).generated;
  let now = before;
  while (now === before) ({ generated: now } = await (await fetch("/api/games")).json());
  out.afterAScan = [(await servers("folder:T--10")).checked, toCheck().length];
  return out;
}

/** Groups somebody chose go back to the ones from Steam. */
export async function automaticAgain() {
  const out = {};
  const id = "folder:T--1";
  openGame(gameOf(id));
  choose("game:more");
  out.notChosen = topView().tiles.has("menu:moods");
  press("Escape");
  const before = gameOf(id).groups.join();
  choose("game:groups");
  choose(`menu:${gameOf(id).groups[0]}`);
  await saved.quiet();
  press("Escape");
  choose("game:more");
  choose("menu:moods");
  await until(() => said().includes("automatic again"));
  await frames(2);
  out.back = [before !== "", topView().tiles.has("menu:moods")];
  return out;
}
