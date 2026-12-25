// Favourites and groups: every way to change them, and whether the server ends up with what
// is on the screen.

import { choices } from "/choices.js";
import {
  deleteGroup, makeGroup, putInGroup, setFavourite, setRules, setStatus,
} from "/changes.js";
import { tileOf } from "/engine.js";
import { openAddGames, openEditGroups } from "/group-screens.js";
import { detailsOf, gamesOf, library, shelfGroups, shownGroups } from "/library.js";
import { goHome, openBoard, openGroup, topView } from "/navigate.js";
import { DUALSENSE, change, frames, plugIn, press, push, saved, shelves, type, until } from "./tools.js";

const at = () => `${topView().name}:${topView().selected?.key ?? ""}`;
const order = () => library.groups.map((g) => g.name);
const go = (key) => { if (!topView().goTo(key)) throw Error(`no ${key} on ${topView().name}`); };
const said = () => document.getElementById("message").textContent;

/** The page of this group, with only its games, and one of them selected in sight. */
function showsOnly(group) {
  const view = topView();
  const shown = [...view.tiles.values()].filter((t) => t.game).map((t) => t.game.id).sort();
  return view.name === "group" && view.group === group && view.isSeen(view.selected)
    && shown.join() === gamesOf(group).map((g) => g.id).sort().join() && shown.length > 0;
}

export async function groupPages() {
  const out = {};
  press("Tab");
  out.tab = topView().name;
  out.everyGroup = shownGroups().every((group) => {
    if (topView().name !== "board") press("Tab");
    go(`group:${group}`);
    press("Enter");
    return showsOnly(group);
  });
  press("Tab");
  go("group:Survival");
  press("Enter");
  press("Tab");
  out.boardOpensHere = at();
  press("Tab");
  out.sameKeyCloses = topView().name;
  press("PageDown");
  out.nextGroup = showsOnly("Souls games");
  press("PageUp");
  press("Escape");
  out.backFromTheBoard = topView().name;

  // The tile at the end of a shelf. Back returns to it.
  const shelf = shelves()[1];
  const open = shelf.tiles.at(-1).key;
  go(open);
  press("Enter");
  out.openOnAShelf = showsOnly(shelf.group);
  press("Escape");
  out.backToTheShelf = at() === `home:${open}`;

  go("action:favourites");
  press("Enter");
  out.noFavourites = topView().tiles.size === 0 && topView().bands[0].html.includes("None yet");
  press("PageDown");
  out.onFromNothing = showsOnly(shownGroups()[0]);
  return out;
}

export async function favourites() {
  const out = {};
  const view = topView();
  const { game, key } = shelves()[0].tiles[1];
  const isFavourite = () => gamesOf("favourites").some((g) => g.id === game.id);
  const elements = [...view.el.querySelectorAll(".cover, .continue")];
  const images = elements.map((el) => el.querySelector("img"));
  let pictures = 0;
  new MutationObserver((list) => { pictures += list.length; })
    .observe(view.el, { subtree: true, attributeFilter: ["src"] });

  view.goTo(key);
  await frames(3);
  press(" ");
  const tile = view.tiles.get(key);
  out.key = isFavourite() && getComputedStyle(tile.el.querySelector(".heart")).display === "grid"
    && tile.el.getAttribute("aria-label").endsWith(", favourite");
  out.said = said();
  out.count = view.tiles.get("action:favourites").el.querySelector("p").textContent;
  await frames(3);
  out.nothingRebuilt = pictures === 0 && elements.every((el, i) =>
    el.isConnected && el.querySelector("img") === images[i]);
  await saved();
  press(" ");
  out.again = !isFavourite() && said() === "Removed from favourites";

  // The mouse: an empty heart appears, and pressing it does not open the game.
  const heart = tile.el.querySelector(".heart");
  const other = shelves()[0].tiles[3].el;
  const point = (type_, el) => {
    const box = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent(type_, { bubbles: true, cancelable: true,
      clientX: box.x + 5, clientY: box.y + 5 }));
  };
  const looks = (el) => getComputedStyle(el).display;
  out.hiddenBefore = looks(heart);
  point("mousemove", other);
  point("mousemove", tile.el);
  out.shownToTheMouse = looks(heart);
  document.getElementById("message").textContent = "";
  point("click", heart);
  out.mouse = isFavourite() && said() === "Added to favourites";

  const pad = plugIn(DUALSENSE);
  await frames(2);
  await push(pad, 2);
  out.pad = !isFavourite() && looks(heart) === "none";

  // On its own page, taking one out hands over to its neighbour.
  await setFavourite(library.games.slice(0, 5).map((g) => g.id), true);
  openGroup("favourites");
  const [first, second] = topView().bands.flatMap((b) => b.tiles).map((t) => t.key);
  go(first);
  press(" ");
  out.neighbour = topView().tiles.size === 4 && topView().selected.key === second;
  out.saved = await saved();
  return out;
}

/** The whole life of a group, with the keyboard. */
export async function ownGroup() {
  const out = {};
  const name = "Weekend picks";
  press("Tab");
  go("new");
  press("Enter");
  out.usualWay = topView().selected.key;
  press("Enter");
  type(name);
  press("Enter");
  press("Enter");   // a second press while it is being saved
  await until(() => topView().name === "add");
  out.goesOnToChoosing = topView().name === "add" && topView().group === name
    && order().filter((g) => g === name).length === 1;
  const moods = topView().selected.game.groups.join();
  press("Enter");
  press("ArrowRight");
  press("Enter");
  press("ArrowRight");
  press(" ");
  type("zero");
  press("Enter");
  out.fourAdded = gamesOf(name).length;
  out.ticked = document.querySelectorAll(".view-add:not(.off) .ticked").length > 0;
  out.moodsStay = library.games[0].groups.join() === `${moods},${name}`;
  out.saved = await saved();

  goHome();
  out.lastShelf = shelfGroups().at(-1) === name && shelves().at(-1).tiles.length === 5;
  openEditGroups(name);
  go(`up:${name}`);
  press("Enter");
  press("Enter");
  out.twoUp = order().indexOf(name) === order().length - 3 && at() === `edit:up:${name}`;
  go(`rename:${name}`);
  press("Enter");
  for (let i = 0; i < name.length + 3; i += 1) press("Backspace");
  type("stor y");
  press("Enter");
  await until(() => said().includes("already"));
  out.takenNameRefused = topView().name === "keys" && Boolean(detailsOf(name));
  for (let i = 0; i < 6; i += 1) press("Backspace");
  type("<b>Party</b> & more");
  press("Enter");
  await until(() => topView().name === "edit");
  const renamed = "<b>Party</b> & more";
  out.renamed = gamesOf(renamed).length === 4 && !detailsOf(name)
    && detailsOf(renamed).colour === 0 && at() === `edit:rename:${renamed}`;

  // A mood: renamed it keeps its games, colour and place. Hidden it leaves Home and the board.
  const before = gamesOf("Survival").length;
  go("rename:Survival");
  press("Enter");
  for (let i = 0; i < 8; i += 1) press("Backspace");
  type("Tough");
  press("Enter");
  await until(() => detailsOf("Tough"));
  out.moodRenamed = gamesOf("Tough").length === before && detailsOf("Tough").mood === "Survival";
  go("hide:Story");
  press("Enter");
  goHome();
  out.hidden = !shelfGroups().includes("Story") && !shelves().some((b) => b.group === "Story");
  openBoard();
  out.notOnTheBoard = !topView().tiles.has("group:Story") && topView().tiles.has("group:Tough");
  out.savedToo = await saved();

  // Deleting asks once more, and moving away takes the question back.
  openGroup(renamed);
  openEditGroups(renamed);
  const question = () => topView().tiles.get(`delete:${renamed}`).title;
  go(`delete:${renamed}`);
  press("Enter");
  out.asks = question();
  press("ArrowLeft");
  await frames(2);
  out.takenBack = question();
  press("ArrowRight");
  press("Enter");
  press("Enter");
  out.deleted = !detailsOf(renamed) && library.games.length === 300
    && library.games.every((g) => !g.groups.includes(renamed));
  press("Escape");
  out.itsPageIsGone = topView().name;
  out.savedAtLast = await saved();
  return out;
}

// The made-up games have a multiple of 37 minutes and of 0.65 GB. Every third was never played.
const HOURS = { none: (g) => !g.last && !g.seconds, under2: (g) => g.last && g.seconds < 7200,
  to20: (g) => g.seconds >= 7200 && g.seconds < 72_000, over20: (g) => g.seconds >= 72_000 };
const same = (group, fits) => {
  const [got, want] = [gamesOf(group), library.games.filter(fits)].map((l) => l.map((g) => g.id).sort().join());
  return got === want && want !== "";
};
const row = (key) => topView().tiles.get(`rule:${key}`);

/** A group made by rules, on the screen, with the keyboard. */
export async function fillingByRules() {
  const out = {};
  const name = "Quick ones";
  press("Tab");
  go("new");
  press("Enter");
  press("ArrowUp");
  press("ArrowDown");
  press("ArrowDown");
  press("ArrowDown");
  out.third = topView().selected.key;
  press("Enter");
  type(name);
  press("Enter");
  await until(() => topView().name === "rules");
  out.emptyAtFirst = [gamesOf(name).length, topView().selected.key, topView().bands[0].html.includes("Choose a rule")];

  go("rule:hours");
  out.hours = ["none", "under2", "to20", "over20"].map((answer) => {
    press("ArrowRight");
    return same(name, HOURS[answer]) && topView().selected.key === "rule:hours";
  });
  press("ArrowRight");
  out.anyAgain = [row("hours").value, gamesOf(name).length];
  for (let i = 0; i < 3; i += 1) press("ArrowRight");
  out.saved = await saved();

  // Together with groups and a size: all of them have to fit.
  go("rule:groups");
  press("Enter");
  for (const from of ["Survival", "Competitive"]) { go(`menu:${from}`); press("Enter"); }
  press("Escape");
  out.from = row("groups").value;
  go("rule:size");
  press("ArrowLeft");
  out.together = [row("size").value, same(name, (g) => HOURS.to20(g) && g.bytes >= 50 * 2 ** 30
    && (g.groups.includes("Survival") || g.groups.includes("Competitive")))];
  out.covers = [...topView().tiles.keys()].filter((key) => key.startsWith("grid:")).length === gamesOf(name).length;
  go("rule:groups");
  press("Enter");
  go("menu:\tany");
  press("Enter");
  out.anyGroup = topView().tiles.get("menu:\tany").ticked && !topView().tiles.get("menu:Competitive").ticked;
  out.notItself = !topView().tiles.has(`menu:${name}`);
  press("Escape");
  out.savedToo = await saved();

  goHome();
  out.onHome = shelves().some((b) => b.group === name);
  openGroup(name);
  out.itsPage = [topView().tiles.has("group:rules"), topView().bands[0].html.includes("fills itself")];
  openGroup("Story");
  out.notForMoods = !topView().tiles.has("group:rules");
  return out;
}

/** Every answer of the other rules, exactly at its limits. */
export async function ruleLimits() {
  const out = {};
  const now = Math.floor(Date.now() / 1000);
  const [DAY, GB] = [86_400, 2 ** 30];
  const id = library.games[0].id;
  const fitting = async (kind, answers, edit) => {
    await saved.quiet();   // an answer from beside a change is thrown away
    await change((games) => Object.assign(games.find((g) => g.id === id), edit));
    return answers.filter((answer) => {
      setRules("Test", { [kind]: answer });
      return gamesOf("Test").some((g) => g.id === id);
    }).join();
  };
  await makeGroup("Test", {});
  await change(() => {});    // from here on the page sees made-up answers, which know the group
  const kinds = { size: ["under5", "to50", "over50"], last: ["month", "long", "never"],
    hours: ["none", "under2", "to20", "over20"] };
  const list = [
    ["size", { size_bytes: 0 }], ["size", { size_bytes: null }], ["size", { size_bytes: 5 * GB - 1 }],
    ["size", { size_bytes: 5 * GB }], ["size", { size_bytes: 50 * GB }],
    ["last", { last_played: null }], ["last", { last_played: now - 29 * DAY }],
    ["last", { last_played: now - 31 * DAY }], ["last", { last_played: now - 92 * DAY }],
    ["last", { last_played: now - 400 * DAY, playing_since: now }],
    ["hours", { playtime_seconds: 0, last_played: null, playing_since: null }],
    ["hours", { playtime_seconds: 0, last_played: now }], ["hours", { playtime_seconds: 7199 }],
    ["hours", { playtime_seconds: 7200 }], ["hours", { playtime_seconds: 72_000 }],
  ];
  out.fits = [];
  for (const [kind, edit] of list) out.fits.push(await fitting(kind, kinds[kind], edit));
  return out;
}

/** What somebody chose by hand stays, whatever the rules say afterwards. */
export async function byHandWins() {
  const out = {};
  const name = "Quick ones";
  await makeGroup(name, { hours: "none" });
  const isIn = (game) => gamesOf(name).some((g) => g.id === game.id);
  const [outside, inside] = [library.games.find(HOURS.over20), library.games.find(HOURS.none)];
  openAddGames(name);
  go(`grid:${inside.id}`);
  out.ticksAreRight = topView().selected.ticked;
  press("Enter");
  go(`grid:${outside.id}`);
  press(" ");
  const chosen = () => [isIn(outside), isIn(inside)];
  out.chosen = chosen();
  setRules(name, { hours: "over20" });
  out.otherRule = chosen();
  setRules(name, { hours: "none" });
  out.sameRule = chosen();
  // Taken out while no rule wants it. It must not come in later by itself.
  setRules(name, { hours: "under2" });
  putInGroup([outside.id], name, false);
  setRules(name, { hours: "over20" });
  out.stillOut = isIn(outside);
  putInGroup([outside.id], name, true);
  setRules(name, { hours: "none" });
  out.saved = await saved();

  goHome();
  openGroup(name);
  go("group:rules");
  press("Enter");
  out.words = row("hand").value;
  go("rule:hand");
  press("Enter");
  out.asks = row("hand").title;
  press("ArrowUp");
  await frames(2);
  out.takenBack = row("hand").title;
  press("ArrowDown");
  press("Enter");
  press("Enter");
  out.forgotten = same(name, HOURS.none) && !row("hand");
  out.savedToo = await saved();

  // An ordinary group again, with the same games, that no longer changes by itself.
  putInGroup([inside.id], name, false);
  const before = gamesOf(name).map((g) => g.id).sort().join();
  go("rule:stop");
  press("Enter");
  press("Enter");
  out.stopped = topView().name === "group" && detailsOf(name).rules === null
    && gamesOf(name).map((g) => g.id).sort().join() === before;
  out.savedAtLast = await saved();
  return out;
}

/** Two groups shown as one, with a controller. Then what happens to the group they are in. */
export async function combining() {
  const out = {};
  const pad = plugIn(DUALSENSE);
  await frames(2);
  openBoard();
  go("new");
  await push(pad, 0);
  await push(pad, 13);
  await push(pad, 0);
  out.starts = [topView().selected.key, topView().tiles.get("menu:\tdone").title];
  await push(pad, 0);
  go("menu:Survival");
  await push(pad, 0);
  go("menu:\tdone");
  out.done = topView().selected.title;
  await push(pad, 0);
  const name = topView().typing.text;
  out.name = name;
  topView().save();
  await until(() => topView().name === "group");
  const both = (g) => g.groups.includes("Story") || g.groups.includes("Survival");
  out.both = topView().group === name && same(name, both);
  out.saved = await saved();

  // A game that joins one of them later is in here too.
  const other = library.games.find((g) => !both(g));
  putInGroup([other.id], "Story", true);
  out.follows = gamesOf(name).some((g) => g.id === other.id);
  putInGroup([other.id], "Story", false);
  out.andLeaves = !gamesOf(name).some((g) => g.id === other.id);

  // A group from a group, and no circles.
  await makeGroup("Wanted ones", { groups: [name], status: "want" });
  const wanted = gamesOf(name)[3];
  setStatus([wanted.id], "want");
  setStatus([other.id], "want");
  out.throughTwo = gamesOf("Wanted ones").map((g) => g.id).join() === wanted.id;
  const { openRules } = await import("/rules-screen.js");
  openRules(name);
  go("rule:groups");
  press("Enter");
  out.noCircle = !topView().tiles.has("menu:Wanted ones") && !topView().tiles.has(`menu:${name}`);

  // The source goes: nothing fits, and not everything.
  goHome();
  out.scenes = shelves().length;
  await deleteGroup(name);
  out.sourceGone = [gamesOf("Wanted ones").length, detailsOf("Wanted ones").rules.groups.length];
  openRules("Wanted ones");
  out.saysSo = row("groups").value;
  out.savedToo = await saved();
  goHome();
  const shelf = shelves().find((b) => b.group === "Wanted ones");
  topView().goTo(shelf.tiles[0]);
  press("Enter");
  out.emptyLeadsToRules = topView().name;
  return out;
}

/** An answer from before a change must not undo it, and a failure must not be hidden. */
export async function saving() {
  const out = {};
  const real = window.fetch;
  const { update } = await import("/main.js");
  const ids = library.games.slice(0, 40).map((g) => g.id);
  const count = () => gamesOf("favourites").length;

  let letGo;
  const held = new Promise((done) => { letGo = done; });
  window.fetch = async (address, options) => {
    const answer = await real(address, options);
    if (!options) await held;   // asked before the change, arriving after it
    return answer;
  };
  const asking = update();
  await frames(4);
  setFavourite(ids, true);
  await saved.quiet();
  letGo();
  await asking;
  out.oldAnswerIgnored = count();

  // Many changes in a row arrive in order.
  window.fetch = real;
  for (let i = 0; i < 9; i += 1) putInGroup([ids[i % 3]], "Survival", i % 2 === 0);
  out.inOrder = await saved();

  window.fetch = async (address, options) => {
    if (options) throw Error("off");
    return real(address);
  };
  await setFavourite(ids, false);
  await until(() => count() === 40);
  out.failure = [count(), said()];

  // The group disappears while its page is open.
  window.fetch = real;
  const { makeGroup } = await import("/changes.js");
  await makeGroup("Short");
  openGroup("Short");
  openAddGames("Short");
  await deleteGroup("Short");
  out.closed = topView().name;
  out.choices = Object.keys(choices).join();   // groups are not kept in the browser
  return out;
}

/** What stays in place while a list is edited under the pointer. */
export async function manyGroups() {
  const { makeGroup } = await import("/changes.js");
  for (let i = 1; i <= 14; i += 1) await makeGroup(`${"Wide name of group ".repeat(2)}${i}`);
  await putInGroup(library.games.slice(0, 30).map((g) => g.id), order().at(-1), true);
  const out = { board: 0 };
  openBoard();
  out.board = topView().tiles.size;
  openEditGroups(order().at(-1));
  const key = `up:${order().at(-1)}`;
  go(key);
  const place = () => Math.round(topView().selected.el.getBoundingClientRect().y);
  const before = place();
  press("Enter");
  await frames(3);
  out.staysUnderThePointer = topView().selected.key === key && Math.abs(place() - before) < 3;
  out.element = tileOf(topView().selected.el) === topView().selected;
  const { screens } = await import("./moving.js");
  goHome();
  out.problems = (await screens()).problems;
  const { untidy } = await import("./moving.js");
  for (const open of [openGroup, openAddGames, openEditGroups]) {
    open(order().at(-1));
    await frames(3);
    out.problems.push(...untidy());
  }
  return out;
}
