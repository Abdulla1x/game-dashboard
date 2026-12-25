// Favourites and groups: every way to change them, and whether the server ends up with what
// is on the screen.

import { choices } from "/new/choices.js";
import { deleteGroup, putInGroup, setFavourite } from "/new/changes.js";
import { tileOf } from "/new/engine.js";
import { openAddGames, openEditGroups } from "/new/group-screens.js";
import { detailsOf, gamesOf, library, shelfGroups, shownGroups } from "/new/library.js";
import { goHome, openBoard, openGroup, topView } from "/new/navigate.js";
import { DUALSENSE, frames, plugIn, press, push, saved, shelves, type, until } from "./tools.js";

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

/** An answer from before a change must not undo it, and a failure must not be hidden. */
export async function saving() {
  const out = {};
  const real = window.fetch;
  const { update } = await import("/new/main.js");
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
  const { makeGroup } = await import("/new/changes.js");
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
  const { makeGroup } = await import("/new/changes.js");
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
