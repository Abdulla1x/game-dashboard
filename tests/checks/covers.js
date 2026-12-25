// The cover picker.

import { gameOf } from "/library.js";
import { goHome, openGame, openSettings, topView } from "/navigate.js";
import { size } from "/sizes.js";
import { frames, press, saved, type, until, wait } from "./tools.js";
import { unreachable } from "./moving.js";

const ID = "folder:T--5";
const said = () => document.getElementById("message").textContent;
const go = (key) => { topView().goTo(key); press("Enter"); };
const looked = () => until(() => !topView().looking);
const note = () => topView().el.querySelector(".heading small").textContent;
const way = (key) => topView().tiles.get(`way:${key}`).value;
const ticked = () => [...topView().tiles.values()].filter((t) => t.ticked).map((t) => t.game.name);

async function openPicker() {
  goHome();
  openGame(gameOf(ID));
  await wait(400);
  go("game:more");
  const row = topView().tiles.get("menu:cover").value;
  go("menu:cover");
  return row;
}

/** Look, choose, go back to the automatic one, look for another name. */
export async function picker() {
  const out = { row: await openPicker(), looking: [topView().name, note()] };
  const { name } = gameOf(ID);
  await looked();
  out.found = [note(), topView().selected.key, way("automatic")];
  out.line = topView().el.querySelector(".words").textContent;
  out.unreachable = unreachable();

  const third = [...topView().tiles.keys()].filter((key) => key.startsWith("grid:"))[2];
  const before = topView().tiles.get(third).el;
  go(third);
  await until(() => gameOf(ID).coverChosen);
  await saved.quiet();
  await frames(2);
  out.chosen = [ticked(), said(), topView().selected.key === third, way("automatic")];
  out.nothingRebuilt = topView().tiles.get(third).el === before;
  out.saved = (await (await fetch("/api/games")).json()).games.find((g) => g.id === ID).cover_chosen.url;
  press("Enter");   // the same one again changes nothing
  await wait(100);
  out.again = ticked();
  topView().goTo(third);
  press("ArrowRight");
  press(" ");       // Space ticks here, and is not a heart
  await until(() => gameOf(ID).coverChosen !== third.slice(5));
  await saved.quiet();
  out.space = [ticked(), gameOf(ID).favourite];
  press("Escape");
  out.backTo = [topView().name, topView().tiles.get("menu:cover").value];
  go("menu:cover");
  await looked();
  out.stillTicked = ticked();
  go("way:automatic");
  await until(() => !gameOf(ID).coverChosen);
  out.automatic = [ticked(), way("automatic")];

  go("way:name");
  out.asks = topView().typing.text === name;
  topView().typing.set("");
  press("Enter");
  await frames(1);
  out.needsAName = [topView().name, said()];
  topView().typing.set("none");
  press("Enter");
  await until(() => topView().name === "covers" && !topView().looking);
  out.none = [note(), way("name"), topView().selected.key];
  go("way:name");
  topView().typing.set("Other");
  press("Enter");
  await until(() => topView().name === "covers" && !topView().looking);
  out.other = topView().tiles.size - 3;
  go("way:name");
  topView().typing.set("Broken");
  press("Enter");
  await until(() => topView().name === "covers" && topView().offers.length === 39);
  out.broken = [note(), topView().offers.some((offer) => offer.name === "Broken 2")];
  return out;
}

/** Small pictures are only asked for near the screen. */
export async function nearTheScreen() {
  await openPicker();
  await looked();
  await wait(500);
  const { grid } = size.layout;
  const loaded = () => topView().el.querySelectorAll(".cover img[src]").length;
  const fits = (Math.ceil((size.height + 460) / (grid.height + grid.below)) + 1) * grid.columns;
  const first = loaded();
  topView().goTo([...topView().tiles.keys()].at(-1));
  await wait(300);
  return { few: first <= fits && first < 40, all: loaded() };
}

/** With a key, SteamGridDB is asked too. */
export async function withAKey() {
  openSettings();
  await until(() => topView().tiles.get("setting:port").value !== "…");
  go("setting:steamgriddb_key");
  type("abcdefabcdefabcdefabcdefabcdef12");
  press("Enter");
  await until(() => topView().name === "settings" && said().includes("saved"));
  await openPicker();
  await looked();
  return [note(), topView().el.querySelector(".words").textContent];
}
