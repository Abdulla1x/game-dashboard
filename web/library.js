// The games and groups to show, made from /api/games. Everything the page draws comes from
// here, so "did anything visible change" is one comparison.

import { LONG_AGO, STATUSES, fillGroups, neverPlayed } from "./rules.js";

/** `version` goes up each time something visible changed. Each group is a
    { name, mood, colour, hidden, rules }. Everywhere else a group is just its name. */
export const library = {
  games: [], groups: [], version: 0, loaded: false,
  scanning: false, sizing: false, scanned: 0,   // what the server is doing, and its last scan
  // `games` are the installed ones, and all that Home, groups and Pick for me know about.
  absent: [],   // games that are owned but not installed
  tools: [],    // launchers and tools
  hidden: [],   // anything that was taken out of the library, for the list in Settings
  apps: [],     // everything that can start together with a game: { id, name, type, hidden }
};

let answer = { games: [], group_details: [] };   // the server's last answer
let shownBefore = "";                     // what was made of it, as text
let remembered = new Map();               // lists worked out for this version

/** Use a new answer from the server. Returns whether anything visible changed. */
export function takeAnswer(next) {
  answer = next;
  library.loaded = true;
  const shown = answer.games.filter((g) => g.pictures).map(visibleParts);
  fillGroups(shown.filter(isMine), answer.group_details || []);
  const apps = answer.games.filter((g) => g.installed)
    .map(({ id, name, type, hidden }) => ({ id, name, type, hidden: Boolean(hidden) }));
  const { scanning = false, sizing = false, generated: scanned = 0 } = answer;
  const text = JSON.stringify([answer.group_details, shown, apps, scanning, sizing, scanned]);
  if (text === shownBefore) return false;
  shownBefore = text;

  const sorted = shown.map(withSorting).sort((a, b) => sorter.compare(a.name, b.name));
  const visible = sorted.filter((g) => !g.hidden);
  library.games = visible.filter(isMine);
  library.absent = visible.filter((g) => !g.here && g.type === "game");
  library.tools = visible.filter((g) => g.type !== "game").sort((a, b) => b.here - a.here);
  library.hidden = sorted.filter((g) => g.hidden);
  Object.assign(library, { apps, scanning, sizing, scanned });
  for (const list of [library.games, library.absent, library.tools]) {
    list.forEach((game, i) => { game.place = i; });
  }
  library.groups = answer.group_details || [];
  library.version += 1;
  remembered = new Map();
  return true;
}

/** Change the last answer the way the server is about to. Returns whether anything visible
    changed. */
export const changeAnswer = (edit) => takeAnswer(edit(answer));

/** One game's pictures were just prepared. Null means its logo turned out not to exist. */
export function takePictures(id, pictures) {
  const games = answer.games.map((game) => (
    game.id === id && game.pictures && pictures ? { ...game, pictures } : game));
  return takeAnswer({ ...answer, games });
}

/** Only what can be seen. Anything drawn later has to be added here, or it will not update. */
function visibleParts(game) {
  const { cover, scene, logo, wide } = game.pictures;
  const address = (kind, picture) =>
    `/api/picture?id=${encodeURIComponent(game.id)}&kind=${kind}&v=${picture.v}`;
  return {
    id: game.id,
    name: game.name,
    groups: game.groups || [],   // fillGroups adds the ones that fill themselves
    chosen: game.groups || [],
    leftOut: game.left_out || [],
    favourite: Boolean(game.favourite),
    seconds: game.playtime_seconds || 0,
    last: game.last_played || 0,
    cover: cover ? address("cover", cover)
      : `/api/art?id=${encodeURIComponent(game.id)}&v=${encodeURIComponent(game.art_version)}`,
    average: cover ? `rgb(${cover.red} ${cover.green} ${cover.blue})` : "",
    hue: cover ? cover.hue : 0,
    strength: cover ? cover.strength : 0,
    scene: scene ? address("scene", scene) : "",
    onGroupTile: Boolean(scene?.tile),
    focus: scene ? scene.focus : 50,
    dull: Boolean(scene?.dull),
    logo: logo ? address("logo", logo) : "",
    logoSize: logo ? logo.size : null,
    wide: wide ? address("wide", wide) : "",
    status: game.status || "",
    since: game.playing_since || 0,
    bytes: game.size_bytes || 0,
    hidden: Boolean(game.hidden),
    companions: game.companions || [],
    folder: game.install_dir || "",
    hasFolder: Boolean(game.install_dir),
    // What Play runs, which is not the game's own program when it starts through a launcher.
    program: (game.launch?.kind?.startsWith("exe") && game.launch.value) || game.exe_path || "",
    programChosen: Boolean(game.found_program),
    ownCover: game.art_override || "",
    coverChosen: game.cover_chosen?.key || "",   // one from the cover picker
    appid: game.steam_appid || 0,
    storeTitle: game.store_title || "",
    userAdded: Boolean(game.user_added),
    type: game.type || "game",
    here: game.installed !== false,
    store: storeOf(game),
    target: game.launch?.value || "",
    args: game.launch?.args || [],
    moods: game.moods || [],
    // For Check the library.
    match: game.match || "",
    via: cover?.via || "",
    missing: Boolean(game.missing),
    checked: game.checked || [],
  };
}

/** What takes over when a game is installed. */
function storeOf({ launch, source }) {
  const [scheme] = (launch?.value || "").split(":");
  return { steam: "Steam", "com.epicgames.launcher": "Epic Games", "ms-windows-store": "Microsoft Store",
    msxbox: "Xbox" }[scheme] || (source === "xbox" ? "Xbox" : "its store");
}

/** Whether it is an installed game: only those have groups, a heart and a play status. */
export const isMine = (game) => game.here && game.type === "game";

// `look` is everything that can be seen of the game. A tile is updated when it changed.
const sorter = new Intl.Collator("en", { numeric: true });

function withSorting(game) {
  const first = game.name.normalize("NFD")[0]?.toUpperCase() || "";
  return { ...game, look: JSON.stringify(game), letter: /[A-Z]/.test(first) ? first : "#" };
}

function once(key, work) {
  if (!remembered.has(key)) remembered.set(key, work());
  return remembered.get(key);
}

// -- lists ----------------------------------------------------------------

/** What is running comes before everything else. */
const byRecent = (a, b) => (b.since > 0) - (a.since > 0) || b.last - a.last || a.place - b.place;

/** A game, launcher or tool by its id, also a hidden one. */
export const gameOf = (id) => once("by id", () => (
  new Map([library.games, library.absent, library.tools, library.hidden].flat()
    .map((g) => [g.id, g])))).get(id);

/** Running now, the one started last first. */
export const playingGames = () => once("playing", () => (
  library.games.filter((g) => g.since).sort((a, b) => b.since - a.since)));

export const recentGames = () => once("recent", () => [...library.games].sort(byRecent));

// The games with one play status can be listed like a group. No group's name can have a tab.
const STATUS_GROUP = "\tstatus ";
export const statusOf = (group) => (
  group?.startsWith(STATUS_GROUP) ? group.slice(STATUS_GROUP.length) : "");
export const statusName = (status) => (
  STATUSES.find(([value]) => value === status)?.[1] || "None");

/** Listed like a group too, for Pick for me. */
export const UNPLAYED = "\tunplayed";

/** Not running and not played for three months, as far as anything here knows. What was put away
    longest ago comes first, and what was never seen running last. */
export const LYING = "\tlying";

/** What else All games can show. They are not groups, and nothing picks from these two. */
export const ABSENT = "\tabsent";
export const TOOLS = "\ttools";
const OTHERS = { [ABSENT]: "Not installed", [TOOLS]: "Launchers and tools" };
export const otherLists = () => [LYING, ABSENT, TOOLS].filter((list) => gamesOf(list).length);

/** The games of one group, most recent first. */
export const gamesOf = (group) => once(`group ${group}`, () => {
  if (group === "all") return recentGames();
  if (group in OTHERS) return [...(group === TOOLS ? library.tools : library.absent)].sort(byRecent);
  if (group === LYING) {
    const before = Date.now() / 1000 - LONG_AGO;
    return library.games.filter((g) => !g.since && g.last < before)
      .sort((a, b) => (a.last || Infinity) - (b.last || Infinity) || a.place - b.place);
  }
  if (group === UNPLAYED) return recentGames().filter(neverPlayed);
  if (statusOf(group)) return recentGames().filter((g) => g.status === statusOf(group));
  return recentGames().filter((g) => (
    group === "favourites" ? g.favourite : g.groups.includes(group)));
});

export const detailsOf = (group) => library.groups.find((g) => g.name === group);

/** Every group that is not hidden, in the chosen order. */
export const shownGroups = () => once("shown", () => (
  library.groups.filter((g) => !g.hidden).map((g) => g.name)));

/** Whether it takes games by rules, and not only by hand. */
export const fillsItself = (group) => Boolean(detailsOf(group)?.rules);
export { STATUSES };

/** Groups with a shelf on Home. An empty mood has none, an empty group of one's own does. */
export const shelfGroups = () => once("shelves", () => (
  shownGroups().filter((group) => gamesOf(group).length || !detailsOf(group).mood)));

/** What All games can be narrowed to. */
export const filterGroups = () => once("filters", () => (
  ["favourites", ...shownGroups(), ...STATUSES.map(([status]) => STATUS_GROUP + status)]
    .filter((group) => gamesOf(group).length)));

/** What Pick for me may choose. A game that is finished or dropped only comes up when that is
    what was asked for. */
export const gamesToPick = (from) => once(`pick ${from}`, () => {
  const games = gamesOf(from);
  if (statusOf(from)) return games;
  const left = games.filter((g) => g.status !== "finished" && g.status !== "dropped");
  return left.length || from !== "all" ? left : games;
});

/** What Pick for me can be narrowed to. */
export const pickSources = () => once("sources", () => (
  ["all", UNPLAYED, LYING, ...filterGroups()].filter((from) => from === "all" || gamesToPick(from).length)));

export const sourceName = (from) => (
  { all: "Whole library", [UNPLAYED]: "Not played yet" }[from] || groupName(from));

/** Each group's scene is the wide art of its most played game, never the same one twice. */
export const groupScenes = () => once("scenes", () => {
  const used = new Set();
  const scenes = new Map();
  for (const group of ["favourites", ...library.groups.map((g) => g.name)]) {
    const best = gamesOf(group)
      .filter((g) => g.onGroupTile && !used.has(g.id))
      .sort((a, b) => (b.groups[0] === group) - (a.groups[0] === group)
        || b.seconds - a.seconds || byRecent(a, b))[0];
    if (best) {
      scenes.set(group, best);
      used.add(best.id);
    }
  }
  return scenes;
});

/** Most played games that are not on a group tile yet, for All games and Pick for me. */
export const otherScenes = () => once("others", () => {
  const used = new Set([...groupScenes().values()].map((g) => g.id));
  return library.games.filter((g) => g.onGroupTile && !used.has(g.id))
    .sort((a, b) => b.seconds - a.seconds);
});

// -- what to have a look at -------------------------------------------------

/** Whether the moods it is in are not the ones worked out from Steam. */
export function moodsChosen(game) {
  const known = library.groups.filter((g) => g.mood);
  return known.some(({ name, mood }) => game.moods.includes(mood) !== game.groups.includes(name));
}

/** What is not sure or not complete: [{ game, what, text }]. `what` is a name the server knows,
    except "match", which is settled by saying which Steam game it is. */
export const toCheck = () => once("check", () => (
  [...library.games, ...library.tools.filter((g) => g.here)].flatMap((game) => {
    const mine = isMine(game);
    return [
      ["match", mine && game.match === "likely" && game.appid, `Is it "${game.storeTitle}"?`],
      ["missing", game.missing, "Its file is not there"],
      ["cover", mine && ["icon", "none"].includes(game.via), "No real cover"],
      ["group", mine && !game.groups.length, "In no group"],
    ].filter(([what, isSo]) => isSo && !game.checked.includes(what))
      .map(([what, , text]) => ({ game, what, text }));
  })));

// -- words ----------------------------------------------------------------

export const groupName = (group) => (
  { all: "All games", favourites: "Favourites", ...OTHERS, [LYING]: "Not played for 3 months" }[group]
    || (statusOf(group) ? statusName(statusOf(group)) : group));

export const countOf = (n, what = "game") => `${n} ${what}${n === 1 ? "" : "s"}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "21 Aug", or "21 Aug 2024" when it was another year. */
export function dayOf(seconds) {
  const day = new Date(seconds * 1000);
  const year = day.getFullYear() === new Date().getFullYear() ? "" : ` ${day.getFullYear()}`;
  return `${day.getDate()} ${MONTHS[day.getMonth()]}${year}`;
}

export const lastPlayed = (game) => (game.last ? dayOf(game.last) : "");

/** "12.5 hours", or "" for less than six minutes. */
export function hours(game) {
  const played = Math.round(game.seconds / 360) / 10;
  if (played < 0.1) return "";
  return `${played.toLocaleString("en")} ${played === 1 ? "hour" : "hours"}`;
}

export const playedLine = (game) => hours(game)
  || (game.last ? `Last played ${lastPlayed(game)}` : "Not played yet");

/** "1 h 12 min", for a game that is running. */
export const playingFor = (game) => duration(Date.now() / 1000 - game.since);

export function duration(seconds) {
  const minutes = Math.max(0, Math.floor(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export const megabytes = (bytes) => (bytes ? `${Math.max(1, Math.round(bytes / 2 ** 20))} MB` : "");
export const sizeOf = ({ bytes }) => (
  bytes >= 2 ** 30 ? `${(bytes / 2 ** 30).toFixed(1)} GB` : megabytes(bytes));

// -- colours --------------------------------------------------------------

/** Hue and strength, from DESIGN.md. Groups people make use the second list. */
const GROUP_COLOURS = {
  all: [262, 0.018], favourites: [12, 0.15], pick: [270, 0.012], stats: [256, 0.07],
  Story: [28, 0.13], Competitive: [48, 0.12], Multiplayer: [345, 0.14],
  Friendslop: [300, 0.15], "Racing & driving": [256, 0.13], "Chill & building": [190, 0.08],
  Survival: [148, 0.1], "Souls games": [270, 0.025], "Rhythm & aim": [72, 0.1],
};
const MORE_COLOURS = [[240, 0.09], [40, 0.1], [15, 0.09], [125, 0.09],
  [305, 0.11], [355, 0.11], [200, 0.08], [80, 0.09]];

/** What decides a group's colour and icon: its mood, also when renamed, or "own". */
export function groupKind(group) {
  const details = detailsOf(group);
  if (details) return details.mood || "own";
  return group in GROUP_COLOURS ? group : "own";
}

export const groupColour = (group) => GROUP_COLOURS[groupKind(group)]
  || MORE_COLOURS[(detailsOf(group)?.colour || 0) % MORE_COLOURS.length];

/** The glow under the outline. Nearly grey covers get a nearly grey glow. */
export const glow = (game) => {
  const strength = game.strength > 0.03 ? Math.min(0.17, game.strength * 2.2) : 0.02;
  return `oklch(.6 ${strength} ${game.hue} / .5)`;
};

/** Behind the text of a game's page. Dark yellow looks like mud, so it stays nearly grey. */
export const pageColour = ({ hue, strength }) => (
  `oklch(.225 ${hue > 40 && hue < 128 ? Math.min(0.028, strength) : strength} ${hue})`);
