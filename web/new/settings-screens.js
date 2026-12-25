// The Settings screen and the folders to look for games in.
//
// How this page looks is in choices.js. The rest here belongs to the scan (config.json). The
// server never sends a key back, only whether there is one.

import { ask } from "./ask.js";
import { message } from "./bar.js";
import { saveSettings, startWork, watchChanges } from "./changes.js";
import { choices } from "./choices.js";
import { buttons, openEditGroups } from "./group-screens.js";
import { countOf, dayOf, library, shownGroups, toCheck } from "./library.js";
import { openAddApp } from "./library-screens.js";
import { openMenu } from "./menus.js";
import {
  back, changeHints, changeScreen, changeSound, isOpen, openCheck, openFolders, openHidden, settingsChanged,
  toggleFullScreen, topView,
} from "./navigate.js";
import { title } from "./screens.js";
import { SCREENS, TEXTS, TILES, chosen, clamp, size } from "./sizes.js";
import { play } from "./sounds.js";
import { askName } from "./typing.js";

const HINTS = [["auto", "Automatic"], ["xbox", "Xbox"], ["playstation", "PlayStation"],
  ["plain", "Plain"]];
const ON_OFF = [[true, "On"], [false, "Off"]];
const SHOWN = [[true, "Shown"], [false, "Left out"]];

let server = null;   // the answer of /api/settings, once it is there

export async function loadSettings() {
  for (;;) {
    const isCurrent = watchChanges();
    const { said, problem } = await ask("/api/settings");
    if (problem) message(problem);
    else if (isCurrent()) server = said;
    else {   // from around a change that is on its way
      await new Promise((done) => { setTimeout(done, 100); });
      continue;
    }
    settingsChanged();
    return;
  }
}

/** Shown at once, then saved. For what the server has no reason to refuse. */
async function change(fields) {
  server = { ...server, config: { ...server.config, ...fields } };
  settingsChanged();
  if (!await save(fields)) loadSettings();
}

/** Returns the server's answer, or null when it refused. */
async function save(fields) {
  const said = await saveSettings(fields);
  if (!said) return null;
  await loadSettings();
  const notes = [...said.warnings];
  if (said.restart_required.length) notes.push("Saved. Restart the dashboard to use it");
  if (said.reinstall_required.length) notes.push('Saved. Run "py install.py" once to change the shortcut');
  if (notes.length) message(`${notes.join(". ")}.`);
  return said;
}

/** A value with a few answers, changed with left and right or by pressing it. */
function choice(options, current, change) {
  const i = Math.max(0, options.findIndex(([value]) => value === current));
  const adjust = (step) => change(options[(i + step + options.length) % options.length][0]);
  return { value: options[i][1], adjust, press: () => adjust(1) };
}

/** In steps of ten. Pressing it goes round, left and right stop at the ends. */
function volume() {
  const { volume: now, sound } = choices;
  const set = (next) => changeSound({ volume: next });
  return {
    value: `${now}%`, dim: !sound,
    adjust: (step) => set(clamp(now + step * 10, 10, 100)),
    press: () => set(now >= 100 ? 10 : now + 10),
  };
}

const forScreen = (what, options) => choice(options, chosen()[what],
  (value) => changeScreen({ [what]: value }));

// -- the library ----------------------------------------------------------

const time = (seconds) => new Date(seconds * 1000)
  .toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

function lastScan() {
  if (library.scanning) return "Looking now";
  if (!library.scanned) return "";
  const day = dayOf(library.scanned);
  return `Last: ${day === dayOf(Date.now() / 1000) ? time(library.scanned) : day}`;
}

/** Starting something that goes on by itself. */
const work = (name, isBusy, text) => () => {
  if (isBusy) return;
  play("open");
  message(text);
  startWork(name);
};

function libraryRows() {
  const { scanning, sizing } = library;
  const unmeasured = library.games.filter((game) => game.hasFolder && !game.bytes).length;
  const folderCount = server && foldersOf(server.config).length;
  const unsure = new Set(toCheck().map(({ game }) => game.id)).size;
  return [
    ["add", "Add a game or app", { value: "Choose", press: () => openAddApp() }],
    ["check", "Check the library", { value: unsure ? countOf(unsure) : "All fine", press: openCheck }],
    ["groups", "Edit groups", {
      value: `${shownGroups().length} shown`, press: () => openEditGroups(),
    }],
    ["hidden", "Hidden games", {
      value: library.hidden.length ? String(library.hidden.length) : "None", press: openHidden,
    }],
    ["folders", "Game folders", {
      value: server ? `${folderCount} ${folderCount === 1 ? "folder" : "folders"}` : "…",
      press: openFolders,
    }],
    ["owned", "Not installed games", server
      ? choice(SHOWN, server.config.include_owned, (on) => {
        play("open");
        change({ include_owned: on });
      }) : { value: "…" }],
    ["rescan", "Look for new games", {
      value: lastScan(), dim: scanning,
      press: work("rescan", scanning, "Looking for games. New ones appear by themselves."),
    }],
    ["sizes", "Measure sizes", {
      value: sizing ? "Measuring" : unmeasured ? `${unmeasured} to do` : "All measured",
      dim: sizing || !unmeasured,
      press: work("sizes", sizing || !unmeasured, "Measuring folders. This can take a few minutes."),
    }],
  ];
}

// -- accounts and keys ------------------------------------------------------

const PASTE = "Ctrl+V pastes.";
const KEYS = {
  steam_api_key: ["Steam key", `Free at steamcommunity.com/dev/apikey. ${PASTE}`],
  steamgriddb_key: ["SteamGridDB key", `Free at steamgriddb.com/profile/preferences/api. ${PASTE}`],
};

/** The box starts empty and shows dots. Leaving it empty never removes a key. */
function askKey(name) {
  const [key, note] = KEYS[name];
  askName(key, "", async (typed) => {
    if (!typed) {
      message("Paste the key first, or go back.");
      return null;
    }
    if (!await save({ [name]: typed })) return null;
    return () => {
      play("add");
      message(`${key} saved. Looking for games again.`);
    };
  }, { longest: 128, note, secret: true });
}

function openKey(name) {
  if (!server?.secrets[name].set) {
    askKey(name);
    return;
  }
  let view = null;
  view = openMenu(KEYS[name][0], () => [
    { key: "change", title: "Change the key", press: () => { back(); askKey(name); } },
    { key: "remove", title: view?.sure ? "Sure? Remove it" : "Remove the key", press: async () => {
      if (!view.sure) {
        view.sure = true;
        view.layOut();
        return;
      }
      back();
      play("remove");
      if (await save({ [name]: "" })) message(`${KEYS[name][0]} removed.`);
    } },
  ]);
}

function accountRows() {
  const id = server?.config.steam_id;
  const row = (name) => [name, KEYS[name][0], {
    value: server ? (server.secrets[name].set ? "Saved" : "Not set") : "…",
    press: () => server && openKey(name),
  }];
  return [
    ["steam_id", "Steam ID", { value: server ? id || "Not set" : "…", press: () => server && askName(
      "Steam ID", id || "", async (typed) => (typed === (id || "") || await save({ steam_id: typed }))
        && (() => play("add")),
      { longest: 20, note: "17 digits. With the Steam key it finds every game you own there." }) }],
    row("steam_api_key"), row("steamgriddb_key"),
  ];
}

const BROWSERS = [["chrome", "Chrome"], ["edge", "Edge"], ["default", "Standard browser"]];

function dashboardRows() {
  const now = server?.config;
  return [
    ["browser", "Opens in", now ? choice(BROWSERS, now.browser, (browser) => {
      play("open");
      change({ browser });
    }) : { value: "…" }],
    ["port", "Port", { value: now ? String(now.port) : "…", press: () => now && askName(
      "Port", String(now.port), async (typed) => (
        typed === String(now.port) || await save({ port: typed })) && (() => play("add")),
      { longest: 5, note: "Only when another program uses this one. From 1024 to 65535." }) }],
    // The dashboard's window has no address bar, so without this nobody could get there.
    ["old", "Old page", { value: "Open", press: () => { location.href = "/old"; } }],
  ];
}

// -- the screen -------------------------------------------------------------

function sections() {
  return [
    ["Controller and screen", [
      ["screen", "Screen", forScreen("view", SCREENS)],
      ["tiles", "Tile size", forScreen("tiles", TILES)],
      ["text", "Text size", forScreen("text", TEXTS)],
      ["hints", "Button hints", choice(HINTS, choices.hints, changeHints)],
      ["full", "Full screen", {
        value: document.fullscreenElement ? "On" : "Off", press: toggleFullScreen,
      }],
    ]],
    ["Sound", [
      ["sound", "Menu sounds", choice(ON_OFF, choices.sound, (sound) => changeSound({ sound }))],
      ["volume", "Volume", volume()],
    ]],
    ["Library", libraryRows()],
    ["Accounts", accountRows()],
    ["This dashboard", dashboardRows()],
  ];
}

export function settings(view) {
  const { layout, margin } = size;
  title(view, "Settings");
  let y = layout.top + layout.title + 54;
  sections().forEach(([name, rows], section) => {
    rows.forEach(([key, text, row], i) => {
      const band = view.band(y, layout.row, {
        key: `setting ${key}`, toTop: section === 0 && i < 3, roomAbove: 180, roomBelow: 60, after: 60 });
      if (i === 0) band.html = `<div class="heading section">${name}</div>`;
      view.add(band, `setting:${key}`, "row", margin, layout.rows,
        { title: text, look: `${text}${row.value}${row.dim}`, ...row });
      y += layout.row + 8;
    });
    y += 92;
  });
}

// -- game folders -----------------------------------------------------------

const plain = (path) => path.toLowerCase().replaceAll("/", "\\").replace(/\\+$/, "");
const same = (a, b) => plain(a) === plain(b);
const has = (list, path) => list.some((other) => same(other, path));
const foldersOf = (config) => [...(config.scan_roots || []), ...(config.extra_game_dirs || [])];

/** Found folders first, then the ones in use that were not found. A folder that is unticked stays
    in the list until the screen is left, so that it can be ticked again. */
function listOf(view, field) {
  const known = view.known[field];
  const found = field === "scan_roots" ? view.found || [] : [];
  for (const path of [...found.map((f) => f.path), ...(server?.config[field] || [])]) {
    if (!has(known, path)) known.push(path);
  }
  return known;
}

function whatItIs(view, path) {
  const found = view.found?.find((f) => same(f.path, path));
  if (!found) return "";
  if (found.source === "steam") return "Steam finds these itself";
  const { game_count: n, sampled } = found;
  return `${n}${sampled ? "+" : ""} ${n === 1 && !sampled ? "game" : "games"}`;
}

export function folders(view) {
  const { layout, margin } = size;
  view.known ||= { scan_roots: [], extra_game_dirs: [] };
  title(view, "Game folders", view.found ? "" : "Looking on your drives");
  let y = buttons(view, [
    ["folders:add", "Add a folder", layout.buttons[0], () => addFolder("scan_roots")],
    ["folders:one", "Add one game", layout.buttons[0], () => addFolder("extra_game_dirs")],
  ]) + 60;
  [["scan_roots", "Folders with a folder for each game"], ["extra_game_dirs", "Folders of one game"]]
    .forEach(([field, name]) => {
      const list = listOf(view, field);
      list.forEach((path, i) => {
        const inUse = server?.config[field] || [];
        const ticked = has(inUse, path);
        const band = view.band(y, layout.row,
          { key: `${field} ${path}`, roomAbove: 180, roomBelow: 60, after: 60 });
        if (i === 0) band.html = `<div class="heading section">${name}</div>`;
        const value = whatItIs(view, path);
        view.add(band, `folder:${path}`, "row", margin, layout.content, {
          title: path, value, ticked, look: `${path}${value}${ticked}`, press: () => {
            if (!server) return;
            play(ticked ? "remove" : "add");
            change({ [field]: ticked ? inUse.filter((other) => !same(other, path)) : [...inUse, path] });
          },
        });
        y += layout.row + 8;
      });
      if (list.length) y += 92;
    });
  view.first = view.tiles.keys().next().value;
}

function addFolder(field) {
  const note = field === "scan_roots" ? "A folder that has a folder for each game, like D:\\Games. "
    : "The folder of a single game, like D:\\Fortnite. ";
  askName(field === "scan_roots" ? "Path of the folder" : "Path of the game's folder", "", async (path) => {
    if (!path) {
      message("Type or paste a path first.");
      return null;
    }
    if (!server) await loadSettings();   // quicker than the server
    if (!server) return null;
    const inUse = server.config[field] || [];
    if (has(inUse, path)) {
      message("That folder is in the list already.");
      return null;
    }
    return await save({ [field]: [...inUse, path] }) && (() => play("add"));
  }, { longest: 400, note: note + PASTE });
}

/** Beside a scan there is too little time to find them all, so it waits for that. */
export async function lookForFolders(view) {
  while (isOpen(view) && library.scanning) await new Promise((done) => { setTimeout(done, 500); });
  if (!isOpen(view)) return;
  const { said, problem } = await ask("/api/detect");
  if (problem) message(problem);
  view.found = said?.candidates || [];
  if (topView() === view) view.layOut();
  else view.laidOut = "";   // when it is shown again
}
