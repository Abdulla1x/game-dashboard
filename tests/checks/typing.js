// Search, and typing with a keyboard and with a controller.

import { gamesOf, library } from "/library.js";
import { goHome, openAll, openBoard, topView } from "/navigate.js";
import { findGames, findGroups } from "/search.js";
import { DUALSENSE, change, frames, keyDown, plugIn, press, push, type, wait } from "./tools.js";

const names = (text) => findGames(text).map((g) => g.name);

/** The order from DESIGN.md, with names made up for it. */
export async function searchOrder() {
  await change((games) => {
    const wanted = ["Red Dust Riders 2", "Radar", "The Red Fort", "Shredder", "Pok\u00e9 Caf\u00e9",
      "Giant Tall Ape V", "007 Last Dawn", "Counter-Hit 2", "Bird's Eye"];
    wanted.forEach((name, i) => Object.assign(games[i], { name, last_played: 1_700_000_000 + i }));
    games.splice(wanted.length);
  });
  return {
    red: names("red"), rdr: names("rdr"), "gta v": names("gta v"), ch2: names("ch2"),
    "007": names("007"), "POKE CAFE": names("POKE CAFE"), "birds eye": names("birds eye"),
    "dust r": names("dust r"), nothing: names("zzz"), signs: names("!?").length,
    empty: names("").length, groups: findGroups("s"), group: findGroups("ga"),
  };
}

const heading = () => document.querySelector(".view-search .typed").textContent;

export async function searching() {
  const out = {};
  const view = topView();
  press("/");
  out.slash = [topView().name, topView().typing.text];
  press("Escape");
  type("rapid");
  out.opened = topView().name;
  out.found = topView().selected.game.name.startsWith("Rapid") && heading().startsWith("rapid");
  keyDown(" ");
  type("t");
  out.space = topView().typing.text;
  type("qqq");
  out.nothing = heading().includes("No match") && topView().tiles.size === 0;
  press("ArrowDown");
  press("Enter");
  // Held down, Backspace empties the text and stays. A new press goes back.
  keyDown("Backspace");
  for (let i = 0; i < 20; i += 1) keyDown("Backspace", { repeat: true });
  out.heldBackspace = [topView().name, topView().typing.text];
  press("Backspace");
  out.back = topView() === view;

  type("surv");
  topView().goTo("group:Survival");
  press("Enter");
  out.group = [topView().name, topView().group];
  press("Escape");
  out.backToTheResults = topView().typing?.text;
  press("Escape");
  out.escape = topView() === view;

  openAll();
  type("a");
  out.fromAllGames = topView().name;
  press("ArrowRight");
  const { game } = topView().selected;
  topView().typing.set("");
  press(" ");
  out.spaceIsAFavourite = gamesOf("favourites").length === 1 && topView().typing.text === ""
    && game !== topView().selected.game;
  press("End");
  out.all = topView().name;
  return out;
}

/** Typing with a PlayStation controller: Triangle searches, Square deletes. */
export async function padTyping() {
  const out = {};
  const pad = plugIn(DUALSENSE);
  const [CROSS, CIRCLE, SQUARE, TRIANGLE, L2, OPTIONS, UP, DOWN] = [0, 1, 2, 3, 6, 9, 12, 13];
  await frames(2);
  await push(pad, TRIANGLE);
  out.triangle = topView().name;
  const pressKey = async (name) => {
    topView().goTo(`key:${name}`);
    await push(pad, CROSS);
  };
  await pressKey("R");
  await pressKey("A");
  const { typing } = topView();
  out.typed = typing.text;
  out.results = document.querySelector(".view-search .cover.on b").textContent.startsWith("Ra");
  await push(pad, TRIANGLE);
  await pressKey("T");
  out.space = typing.text;
  await push(pad, SQUARE);
  await push(pad, SQUARE);
  out.square = typing.text;
  topView().goTo("key:M");
  await push(pad, UP);
  out.up = topView().selected.key;
  await push(pad, UP);
  out.upAgain = topView().name;
  out.fullHeight = topView().ownHeight === undefined;
  await push(pad, DOWN);
  await push(pad, TRIANGLE);
  await pressKey("Done");
  out.done = topView().name;
  await push(pad, L2);
  out.board = topView().name;
  await push(pad, L2);
  out.boardAgain = topView().name;
  await push(pad, TRIANGLE);
  await push(pad, OPTIONS);
  out.options = topView().name;

  // A new group without a keyboard.
  goHome();
  openBoard();
  topView().goTo("new");
  await push(pad, 0);
  await push(pad, CROSS);
  for (const letter of "CO OP") await pressKey(letter === " " ? "Space" : letter);
  out.capitals = topView().typing.text;
  // However long the name, the caret stays inside the field.
  const { typing: naming } = topView();
  naming.set("W".repeat(60));
  const [caret, field] = [".view-keys .caret", ".field"].map((s) =>
    document.querySelector(s).getBoundingClientRect());
  out.caretInSight = naming.text.length === 40 && caret.left > field.left
    && caret.right <= field.right;
  naming.set("Co Op");
  await pressKey("Done");
  await wait(300);
  out.named = `${topView().name}: ${topView().group}`;
  await push(pad, SQUARE);
  out.squareAdds = gamesOf("Co Op").length;
  await push(pad, TRIANGLE);
  await pressKey("Z");
  await push(pad, CIRCLE);
  out.filtered = topView().name === "add" && topView().tiles.size < library.games.length;
  await push(pad, CIRCLE);
  out.closed = topView().name;
  return out;
}
