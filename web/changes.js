// Every change to a game or a group: shown at once, then saved. One request at a time and in
// order, so the server ends up with what is on the screen.

import { ask, sentence } from "./ask.js";
import { message } from "./bar.js";
import { changeAnswer, detailsOf, fillsItself, library } from "./library.js";
import { groupRenamed, libraryChanged } from "./navigate.js";

let saving = 0;          // requests that are not answered yet
let made = 0;            // changes since the page opened
let queue = Promise.resolve();
let whenLost = () => {};

/** Called when only the server knows what is true now: a change was not saved, or it works out
    more than was changed. */
export function onLost(callback) { whenLost = callback; }

/**
 * Call this before asking for the library. The function it returns says whether the answer can
 * be used. An answer from around a change may not know it yet, and would undo it on screen.
 */
export function watchChanges() {
  const [busy, before] = [saving > 0, made];
  return () => !busy && made === before;
}

/** Returns the server's answer, or null when the change was not saved. */
function save(route, body) {
  saving += 1;
  made += 1;
  const request = queue.then(async () => {
    const { said, problem } = await ask(route, body);
    if (!said) message(sentence(problem).replace(/^(The dashboard is not answering)\.$/, "$1, so that was not saved."));
    return said || null;
  }).finally(() => { saving -= 1; });
  queue = request;
  return request;
}

function show(edit) {
  if (changeAnswer(edit)) libraryChanged();
}

/** For changes that cannot be refused for a reason the user can do something about. */
async function showAndSave(edit, route, body) {
  show(edit);
  if (!await save(route, body)) whenLost();
}

// -- games ----------------------------------------------------------------

const editGames = (ids, change) => (answer) => ({
  ...answer, games: answer.games.map((g) => (ids.includes(g.id) ? { ...g, ...change(g) } : g)),
});

export function setFavourite(ids, favourite) {
  return showAndSave(editGames(ids, () => ({ favourite })), "/api/games", { ids, favourite });
}

/** One of STATUSES, or "" for none. */
export function setStatus(ids, status) {
  return showAndSave(editGames(ids, () => ({ status: status || null })), "/api/games", { ids, status });
}

/**
 * Settings of one game that a scan would otherwise decide: name, exe, art, steam_appid, hidden and
 * companions. Null makes one automatic again. `shown` is what can be drawn before the server
 * answers. Returns whether it was saved, once the page shows the result.
 */
export async function changeGame(id, fields, shown = null) {
  if (shown) show(editGames([id], () => shown));
  const said = await save("/api/override", { id, ...fields });
  if (said || shown) await whenLost();
  return Boolean(said);
}

/** Moods come before own groups, as in the server's answer. */
const inOrder = (names) => [...names.filter((n) => detailsOf(n)?.mood),
  ...names.filter((n) => !detailsOf(n)?.mood)];

const without = (names, group) => (names || []).filter((name) => name !== group);

/** A group that fills itself would put a game back, so taking one out is remembered too. */
export function putInGroup(ids, group, on) {
  const change = (game) => {
    const [others, leftOut] = [without(game.groups, group), without(game.left_out, group)];
    return { groups: on ? inOrder([...others, group]) : others,
      left_out: !on && fillsItself(group) ? [...leftOut, group] : leftOut };
  };
  return showAndSave(editGames(ids, change), "/api/games", { ids, [on ? "add" : "remove"]: [group] });
}

// -- games and apps somebody added -------------------------------------------

/** Without an id it is a new one. Returns the server's answer, or null when it refused. */
export async function saveApp(app) {
  const said = await save("/api/apps", app);
  if (said) await whenLost();
  return said;
}

export async function removeApp(id) {
  const said = await save("/api/apps/remove", { id });
  if (said) await whenLost();
  return Boolean(said);
}

// -- the library as a whole -------------------------------------------------

/** Settings that decide what is found: folders, accounts and keys. The server scans after most
    of them. Returns its answer, or null when it refused. */
export async function saveSettings(fields) {
  const said = await save("/api/settings", fields);
  if (said) await whenLost();
  return said;
}

/** "rescan" looks for games again, "sizes" measures folders. Both go on in the background. */
export async function startWork(name) {
  if (await save(`/api/${name}`, {})) await whenLost();
}

// -- groups ---------------------------------------------------------------

const editGroups = (change) => (answer) => (
  { ...answer, group_details: change(answer.group_details) });

const swap = (names, name, to) => (names || []).map((other) => (other === name ? to : other));

/** The server can refuse a name, so these two wait for it. Null means it was refused. With rules
    the group fills itself. */
export async function makeGroup(name, rules = null) {
  const said = await save("/api/groups", { change: "make", name, rules });
  if (said) show(editGroups(() => said.group_details));
  return said && said.name;
}

export async function renameGroup(name, to) {
  const said = await save("/api/groups", { change: "rename", name, to });
  if (!said) return null;
  groupRenamed(name, said.name);
  show((answer) => ({
    ...answer, group_details: said.group_details,
    games: answer.games.map((game) => ({
      ...game, groups: swap(game.groups, name, said.name),
      left_out: swap(game.left_out, name, said.name),
    })),
  }));
  return said.name;
}

export function deleteGroup(name) {
  return showAndSave((answer) => ({
    ...answer, group_details: answer.group_details.filter((g) => g.name !== name)
      .map((g) => (g.rules?.groups
        ? { ...g, rules: { ...g.rules, groups: without(g.rules.groups, name) } } : g)),
    games: answer.games.map((game) => ({ ...game, ...nowhere(game, name) })),
  }), "/api/groups", { change: "delete", name });
}

const nowhere = (game, group) => (
  { groups: without(game.groups, group), left_out: without(game.left_out, group) });

/** What a group fills itself by, all of it: { groups, hours, last, size, status }. */
export function setRules(name, rules) {
  return showAndSave(
    editGroups((all) => all.map((g) => (g.name === name ? { ...g, rules } : g))),
    "/api/groups", { change: "rules", name, rules });
}

/** From now on by hand only, starting with the games that are in it. */
export function stopFilling(name) {
  const keep = [...library.games, ...library.hidden].filter((g) => g.groups.includes(name)).map((g) => g.id);
  return showAndSave((answer) => ({
    ...answer, group_details: answer.group_details.map((g) => (g.name === name ? { ...g, rules: null } : g)),
    games: answer.games.map((game) => ({ ...game, left_out: without(game.left_out, name),
      groups: keep.includes(game.id) ? inOrder([...without(game.groups, name), name]) : without(game.groups, name),
    })),
  }), "/api/groups", { change: "stop", name, keep });
}

/** Only the rules count again. */
export function forgetByHand(name) {
  return showAndSave((answer) => ({
    ...answer, games: answer.games.map((game) => ({ ...game, ...nowhere(game, name) })),
  }), "/api/groups", { change: "forget", name });
}

export function hideGroup(name, hidden) {
  return showAndSave(
    editGroups((all) => all.map((g) => (g.name === name ? { ...g, hidden } : g))),
    "/api/groups", { change: "hide", name, hidden });
}

/** One place up (-1) or down (1). */
export function moveGroup(name, step) {
  const names = library.groups.map((g) => g.name);
  const from = names.indexOf(name);
  const to = from + step;
  if (from < 0 || to < 0 || to >= names.length) return undefined;
  names.splice(to, 0, ...names.splice(from, 1));
  return showAndSave(
    editGroups((all) => names.map((n) => all.find((g) => g.name === n)).filter(Boolean)),
    "/api/groups", { change: "order", names });
}
