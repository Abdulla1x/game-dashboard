// "More" on a game's page: the things that are needed once in a while.

import { ask } from "./ask.js";
import { message } from "./bar.js";
import { changeGame, removeApp } from "./changes.js";
import { openCovers } from "./covers.js";
import { gameOf, isMine, library, megabytes, moodsChosen } from "./library.js";
import { openAddApp } from "./library-screens.js";
import { openMenu } from "./menus.js";
import { back, isOpen } from "./navigate.js";
import { plain } from "./search.js";
import { play } from "./sounds.js";
import { askSpace, pressUninstall, uninstallText } from "./space.js";
import { askName } from "./typing.js";

const MOST_WITH = 8;     // the server's limit too
const LONGEST_NAME = 120;
const LONGEST_PATH = 400;

const fileOf = (path) => path.split(/[\\/]/).at(-1);

export function openActions(id) {
  let view = null;
  view = openMenu(() => gameOf(id)?.name || "", () => {
    const game = gameOf(id);
    if (!game) return [];
    const { companions: mates, hidden } = game;
    const mine = isMine(game);
    return [
      game.userAdded && { key: "edit", title: "Edit", press: () => openAddApp(game) },
      game.here && { key: "with", title: "Launch with", press: () => openWith(id),
        value: mates.length ? `${mates.length} ${mates.length === 1 ? "app" : "apps"}` : "Nothing else" },
      game.hasFolder && { key: "program", title: "Choose the program",
        value: game.programChosen ? fileOf(game.program) : "Automatic", press: () => openPrograms(game) },
      // An entry somebody added has its name in the entry itself, so it is edited there.
      !game.userAdded && { key: "rename", title: "Rename", press: () => rename(game) },
      { key: "cover", title: "Cover", value: game.ownCover ? fileOf(game.ownCover)
        : game.coverChosen ? "Chosen" : "Automatic", press: () => openCovers(id) },
      // Launchers and tools have no title from Steam, only the number that decides their cover.
      { key: "steam", title: "Steam match", value: game.storeTitle || String(game.appid || "None"),
        press: () => matchSteam(game) },
      game.hasFolder && { key: "folder", title: "Open folder", press: () => openFolder(game) },
      { key: "kind", title: "Kind", value: KIND_NAMES[game.type], press: () => openKind(id) },
      mine && moodsChosen(game) && { key: "moods", title: "Use the automatic groups",
        press: () => automaticGroups(game) },
      { key: "hide", title: hidden ? "Show in the library" : "Hide from the library",
        press: () => hide(game) },
      mine && game.hasFolder && !game.missing && { key: "uninstall",
        ...uninstallRow(view, game), press: () => pressUninstall(view, game) },
      game.userAdded && { key: "remove", title: view?.sure === "remove" ? "Sure? Remove it" : "Remove",
        press: () => remove(view, game) },
    ].filter(Boolean);
  });
  // An answer that is there already is good enough: the server looks again before it starts anything.
  askSpace().then(() => { if (isOpen(view)) view.layOut(); });
}

function uninstallRow(view, { id }) {
  const { title, about } = uninstallText(id, view?.sure === id);
  return { title: title === "Open folder" ? "Uninstall" : title,
    value: title === "Open folder" ? "No uninstaller" : about };
}

const KIND_NAMES = { game: "Game", launcher: "Launcher", tool: "Tool" };

function openKind(id) {
  openMenu("Kind", () => Object.entries(KIND_NAMES).map(([type, title]) => ({
    key: type, title, ticked: gameOf(id)?.type === type,
    press: async () => {
      back();
      if (gameOf(id)?.type === type || !await changeGame(id, { type })) return;
      play("add");
      message(type === "game" ? "Now one of your games" : "Now under Launchers and tools, in All games");
    },
  })));
}

async function automaticGroups({ id }) {
  if (!await changeGame(id, { groups: null })) return;
  play("remove");
  message("The groups are automatic again. Your own groups stay.");
}

/** Only takes it out of the list. Nothing on the disk is touched. */
async function remove(view, { id, name }) {
  if (view.sure !== "remove") {
    view.sure = "remove";
    view.layOut();
    return;
  }
  if (!await removeApp(id)) return;
  play("remove");
  message(`${name} removed from the library. Its files are still there.`);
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
        value: app.note || (app.type !== "game" && KIND_NAMES[app.type]) || (app.hidden ? "Hidden" : ""),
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

// -- name and Steam ------------------------------------------------------

const DONE = () => play("add");

function rename({ id, name }) {
  askName(`Rename ${name}`, name, async (typed) => (
    typed === name || await changeGame(id, { name: typed || null })) && DONE,
  { longest: LONGEST_NAME, note: "Leave it empty to get the automatic name back." });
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
