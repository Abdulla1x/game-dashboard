// Settings that decide what is found: folders, keys, scanning, and the first start.

import { library } from "/new/library.js";
import { goHome, openSettings, topView } from "/new/navigate.js";
import { frames, press, until, wait } from "./tools.js";
import { untidy } from "./moving.js";

const go = (key) => { if (!topView().goTo(key)) throw Error(`no ${key} on ${topView().name}`); };
const choose = (key) => { go(key); press("Enter"); };
const said = () => document.getElementById("message").textContent;
const value = (name) => topView().tiles.get(`setting:${name}`)?.value;
const asked = async (route) => (await fetch(route)).json();
const config = async () => (await asked("/api/settings")).config;
const quiet = () => until(() => !library.scanning && !library.sizing);
const paste = (words) => {
  const clipboardData = new DataTransfer();
  clipboardData.setData("text", words);
  dispatchEvent(new ClipboardEvent("paste", { clipboardData, cancelable: true }));
};
const ticks = () => Object.fromEntries([...topView().tiles.values()]
  .filter((t) => t.ticked !== undefined).map((t) => [t.title, t.ticked]));

async function settings() {
  goHome();
  openSettings();
  await until(() => value("port") !== "…");
}

export async function gameFolders() {
  const out = {};
  await settings();
  out.none = value("folders");
  choose("setting:folders");
  await until(() => topView().tiles.size > 2);
  out.found = [...topView().tiles.values()].map((t) => t.value);
  out.ticks = ticks();
  const view = topView();
  choose("folder:T:\\Games");
  choose("folder:T:\\");      // the first scan is still going on
  out.atOnce = ticks();
  await until(() => library.scanning);
  await quiet();
  out.saved = (await config()).scan_roots;

  choose("folders:add");
  paste('"T:\\Games"');
  press("Enter");
  out.known = [topView().name, said()];
  await frames(1);
  topView().typing.set("games");
  press("Enter");
  await until(() => said().includes("not a Windows path"));
  out.refused = topView().name;
  await frames(1);
  topView().typing.set("T:/New/");
  press("Enter");
  await until(() => topView().name === "folders");
  out.added = ticks()["T:\\New"];
  await until(() => library.games.some((g) => g.name === "Found by scanning"));
  out.itsGame = library.games.length;

  choose("folders:one");
  paste("T:\\Alone");
  press("Enter");
  await until(() => topView().name === "folders");
  choose("folder:T:\\New");
  out.staysInTheList = ticks()["T:\\New"];
  await until(() => library.games.length === 300);
  out.oneGame = (await config()).extra_game_dirs;
  out.fits = untidy();
  out.sameScreen = topView() === view;
  press("Escape");
  await until(() => value("folders") === "3 folders");
  out.count = value("folders");
  return out;
}

export async function keys() {
  const out = {};
  const KEY = "Abc123-xyzzy_99";
  const row = "setting:steamgriddb_key";
  const nowhere = async () => !document.documentElement.innerHTML.includes("xyzzy")
    && !JSON.stringify(await asked("/api/settings")).includes("xyzzy");
  await settings();
  out.before = value("steamgriddb_key");
  choose(row);
  press("Enter");
  out.empty = [topView().name, said()];
  await frames(1);
  paste("two words");
  press("Enter");
  await until(() => said().includes("does not look like a key"));
  out.refused = [topView().name, said()];
  await frames(1);
  topView().typing.set("");
  paste(KEY);
  await frames(1);
  out.dots = document.querySelector(".view-keys .field span").textContent;
  out.hidden = await nowhere();
  press("Enter");
  await until(() => value("steamgriddb_key") === "Saved");
  await wait(50);
  out.saved = [topView().name, value("steamgriddb_key"), said()];
  out.neverSentBack = await nowhere();
  choose(row);
  choose("menu:change");
  out.startsEmpty = topView().typing.text;
  press("Escape");
  choose(row);
  choose("menu:remove");
  await frames(1);
  out.asksOnce = [topView().name, topView().selected.title];
  press("Enter");
  await until(() => value("steamgriddb_key") === "Not set");
  out.removed = [value("steamgriddb_key"), (await asked("/api/settings")).secrets.steamgriddb_key];

  choose("setting:steam_id");
  topView().typing.set("76561190000000000");
  press("Enter");
  await until(() => (value("steam_id") || "Not set") !== "Not set");
  out.id = value("steam_id");
  await quiet();
  return out;
}

export async function scanning() {
  const out = {};
  await settings();
  go("setting:owned");
  press("ArrowRight");
  out.owned = [value("owned")];
  await until(() => library.scanning);
  await quiet();
  out.owned.push((await config()).include_owned, value("owned"));
  out.last = /^Last: \d\d:\d\d$/.test(value("rescan"));
  choose("setting:rescan");
  await until(() => value("rescan") === "Looking now");
  out.now = value("rescan");
  await quiet();
  out.after = value("rescan") !== "Looking now";
  out.selected = topView().selected.key;

  out.sizes = [value("sizes")];
  choose("setting:sizes");
  await until(() => value("sizes") === "All measured");
  out.sizes.push(value("sizes"));

  // Neither of these is anything to scan for.
  go("setting:browser");
  press("ArrowRight");
  await until(() => said().includes("install.py"));
  out.browser = [value("browser"), (await config()).browser];
  choose("setting:port");
  topView().typing.set("80");
  press("Enter");
  await until(() => said().includes("between"));
  out.badPort = topView().name;
  await frames(1);
  topView().typing.set("8778");
  press("Enter");
  await until(() => said().includes("Restart"));
  out.port = [value("port"), library.scanning];
  return out;
}

/** Leaves this page, so what it returns has to be sent first. */
export async function toTheOldPage() {
  goHome();
  openSettings();
  go("setting:old");
  setTimeout(() => press("Enter"), 300);
  return [topView().selected.title, topView().selected.value];
}

export async function firstStart() {
  const out = {};
  const words = () => document.querySelector(".words")?.textContent.slice(0, 20);
  const heading = () => topView().el.querySelector(".heading span").textContent;
  out.start = [heading(), words(), topView().selected.title];
  out.fits = untidy();
  press("ArrowRight");
  press("ArrowRight");
  press("Enter");
  await until(() => library.scanning);
  await frames(2);
  out.looking = [heading(), topView().tiles.size];
  await quiet();
  await frames(2);
  out.stillNone = [heading(), topView().tiles.size];
  // Quicker than the server's answer about the settings.
  const { fetch: normal } = window;
  window.fetch = async (...asks) => {
    if (asks[0] === "/api/settings") await wait(400);
    return normal(...asks);
  };
  choose("welcome:folders");
  out.opens = topView().name;
  choose("folders:add");
  paste("T:\\New");
  press("Enter");
  await until(() => library.games.length);
  goHome();
  out.arrived = topView().selected.game?.name;
  return out;
}
