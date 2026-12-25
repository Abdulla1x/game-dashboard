// "More" on a game's page: the things that are needed once in a while.

import { ask } from "./ask.js";
import { message } from "./bar.js";
import { changeGame } from "./changes.js";
import { gameOf, library, megabytes } from "./library.js";
import { openMenu } from "./menus.js";
import { back } from "./navigate.js";
import { plain } from "./search.js";
import { play } from "./sounds.js";
import { askName } from "./typing.js";

const MOST_WITH = 8;     // the server's limit too
const LONGEST_NAME = 120;
const LONGEST_PATH = 400;

const fileOf = (path) => path.split(/[\\/]/).at(-1);

export function openActions(id) {
  openMenu(() => gameOf(id)?.name || "", () => {
    const game = gameOf(id);
    if (!game) return [];
    const { companions: mates, hidden } = game;
    return [
      { key: "with", title: "Launch with", press: () => openWith(id),
        value: mates.length ? `${mates.length} ${mates.length === 1 ? "app" : "apps"}` : "Nothing else" },
      game.hasFolder && { key: "program", title: "Choose the program",
        value: game.programChosen ? fileOf(game.program) : "Automatic", press: () => openPrograms(game) },
      // An entry somebody added has its name in the entry itself, so it is edited there.
      !game.userAdded && { key: "rename", title: "Rename", press: () => rename(game) },
      { key: "cover", title: "Own cover", value: game.ownCover ? fileOf(game.ownCover) : "None",
        press: () => chooseCover(game) },
      { key: "steam", title: "Steam match", value: game.storeTitle || "None", press: () => matchSteam(game) },
      game.hasFolder && { key: "folder", title: "Open folder", press: () => openFolder(game) },
      { key: "hide", title: hidden ? "Show in the library" : "Hide from the library",
        press: () => hide(game) },
    ].filter(Boolean);
  });
}

function hide({ id, hidden }) {
  play(hidden ? "add" : "remove");
  changeGame(id, { hidden: hidden ? null : true }, { hidden: !hidden });
  message(hidden ? "Back in your library" : "Hidden. You find it in Settings, under Hidden games.");
}

async function openFolder({ id }) {
  const { problem } = await ask("/api/reveal", { id });
  message(problem || "Opened in File Explorer");
}

// -- launch with ------------------------------------------------------------

const KINDS = { launcher: "Launcher", tool: "Tool" };

/** Apps that start together with the game. They stay in place while they are ticked. */
function openWith(id) {
  const before = gameOf(id).companions;
  const known = new Set(library.apps.map((app) => app.id));
  const isTicked = (app) => before.includes(app.id);
  const list = [
    // Its drive may only be unplugged, so it stays until it is unticked.
    ...before.filter((mate) => !known.has(mate))
      .map((mate) => ({ id: mate, name: mate, note: "Not here right now" })),
    ...library.apps.filter((app) => app.id !== id)
      .sort((a, b) => isTicked(b) - isTicked(a) || a.name.localeCompare(b.name)),
  ];
  openMenu("Launch with", (typed) => {
    const mates = gameOf(id)?.companions || [];
    const rows = list.filter((app) => plain(app.name).includes(plain(typed))).map((app) => {
      const ticked = mates.includes(app.id);
      return {
        key: app.id, title: app.name, ticked,
        value: app.note || KINDS[app.type] || (app.hidden ? "Hidden" : ""),
        press: () => {
          if (!ticked && mates.length >= MOST_WITH) {
            message(`At most ${MOST_WITH} apps can start with a game.`);
            return;
          }
          const companions = ticked ? mates.filter((m) => m !== app.id) : [...mates, app.id];
          play(ticked ? "remove" : "add");
          changeGame(id, { companions }, { companions });
        },
      };
    });
    return rows.length ? rows : [{ key: "\tnone", title: "Nothing found", dim: true }];
  }, { searchable: true });
}

// -- the program --------------------------------------------------------------

/** The programs in the game's folder, best guess first. */
export function openPrograms({ id, name }) {
  let found = null;
  const choose = async (path) => {
    if (!await changeGame(id, { exe: path })) return false;
    play("add");
    message(path ? `${name} starts with ${fileOf(path)}` : `The program of ${name} is automatic again`);
    return true;
  };
  const view = openMenu("Choose the program", () => {
    const game = gameOf(id);
    if (!game) return [];
    const pick = (path) => async () => { if (await choose(path)) back(); };
    return [
      { key: "\tauto", title: "Automatic", ticked: !game.programChosen, press: pick(null) },
      ...(found || []).map(({ path, name: file, size }) => ({
        key: path, title: file, ticked: game.programChosen && path === game.program,
        value: [below(path, game.folder), megabytes(size)].filter(Boolean).join(", "), press: pick(path),
      })),
      found ? { key: "\tpath", title: "Type a path", press: () => typePath(game, choose) }
        : { key: "\twait", title: "Looking in its folder", dim: true },
    ];
  });
  ask(`/api/candidates?id=${encodeURIComponent(id)}`).then(({ said, problem }) => {
    found = said?.candidates || [];
    if (problem) message(problem);
    view.layOut();
  });
}

/** The folder a program is in, seen from the game's folder. */
const below = (path, folder) => (path.toLowerCase().startsWith(folder.toLowerCase())
  ? path.slice(folder.length).split("\\").filter(Boolean).slice(0, -1).join("\\") : "");

function typePath(game, choose) {
  askName("Path of the program", game.program, async (path) => {
    if (!path) {
      message("Type or paste a path first.");
      return null;
    }
    return await choose(path) && back;
  }, { longest: LONGEST_PATH, note: "It has to be in the game's folder. Ctrl+V pastes." });
}

// -- name, cover and Steam ------------------------------------------------------

const DONE = () => play("add");

function rename({ id, name }) {
  askName(`Rename ${name}`, name, async (typed) => (
    typed === name || await changeGame(id, { name: typed || null })) && DONE,
  { longest: LONGEST_NAME, note: "Leave it empty to get the automatic name back." });
}

function chooseCover({ id, ownCover }) {
  askName("Path of the cover", ownCover, async (path) => (
    path === ownCover || await changeGame(id, { art: path || null })) && DONE,
  { longest: LONGEST_PATH,
    note: "In File Explorer, use Copy as path on a picture. Then press Ctrl+V here. Empty removes it." });
}

function matchSteam({ id, appid, storeTitle }) {
  const before = String(appid || "");
  askName("Steam app ID", before, async (typed) => {
    // Sending the scan's own guess back would turn it into a correction for good.
    if (typed === before) return DONE;
    if (/\D/.test(typed)) {
      message("An app ID has only digits.");
      return null;
    }
    message("Asking Steam");
    return await changeGame(id, { steam_appid: typed ? Number(typed) : null }) && DONE;
  }, { longest: 8, note: `${storeTitle ? `Now: ${storeTitle}. ` : ""}Empty makes it automatic again.` });
}
