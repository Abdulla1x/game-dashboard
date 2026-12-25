// The games and groups to show, made from /api/games. Everything the page draws comes from
// here, so "did anything visible change" is one comparison.

/** `version` goes up each time something visible changed. Each group is a
    { name, mood, colour, hidden }. Everywhere else a group is just its name. */
export const library = { games: [], groups: [], version: 0, loaded: false };

let answer = { games: [], group_details: [] };   // the server's last answer
let shownBefore = "";                     // what was made of it, as text
let remembered = new Map();               // lists worked out for this version

/** Use a new answer from the server. Returns whether anything visible changed. */
export function takeAnswer(next) {
  answer = next;
  library.loaded = true;
  const shown = answer.games.filter((g) => g.pictures).map(visibleParts);
  const text = JSON.stringify([answer.group_details, shown]);
  if (text === shownBefore) return false;
  shownBefore = text;

  library.games = shown.map(withSorting).sort((a, b) => sorter.compare(a.name, b.name));
  library.games.forEach((game, i) => { game.place = i; });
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
    groups: game.groups || [],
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
  };
}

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

const byRecent = (a, b) => b.last - a.last || a.place - b.place;

export const recentGames = () => once("recent", () => [...library.games].sort(byRecent));

/** The games of one group, most recent first. */
export const gamesOf = (group) => once(`group ${group}`, () => {
  if (group === "all") return recentGames();
  return recentGames().filter((g) => (
    group === "favourites" ? g.favourite : g.groups.includes(group)));
});

export const detailsOf = (group) => library.groups.find((g) => g.name === group);

/** Every group that is not hidden, in the chosen order. */
export const shownGroups = () => once("shown", () => (
  library.groups.filter((g) => !g.hidden).map((g) => g.name)));

/** Groups with a shelf on Home. An empty mood has none, an empty group of one's own does. */
export const shelfGroups = () => once("shelves", () => (
  shownGroups().filter((group) => gamesOf(group).length || !detailsOf(group).mood)));

/** What All games can be narrowed to. */
export const filterGroups = () => once("filters", () => (
  ["favourites", ...shownGroups()].filter((group) => gamesOf(group).length)));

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

// -- words ----------------------------------------------------------------

export const groupName = (group) => (
  { all: "All games", favourites: "Favourites" }[group] || group);

export const countOf = (n) => `${n} ${n === 1 ? "game" : "games"}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "21 Aug", or "21 Aug 2024" when it was another year. */
export function lastPlayed(game) {
  if (!game.last) return "";
  const day = new Date(game.last * 1000);
  const year = day.getFullYear() === new Date().getFullYear() ? "" : ` ${day.getFullYear()}`;
  return `${day.getDate()} ${MONTHS[day.getMonth()]}${year}`;
}

/** "12.5 hours", or "" for less than six minutes. */
export function hours(game) {
  const played = Math.round(game.seconds / 360) / 10;
  if (played < 0.1) return "";
  return `${played.toLocaleString("en")} ${played === 1 ? "hour" : "hours"}`;
}

export const playedLine = (game) => hours(game)
  || (game.last ? `Last played ${lastPlayed(game)}` : "Not played yet");

// -- colours --------------------------------------------------------------

/** Hue and strength, from DESIGN.md. Groups people make use the second list. */
const GROUP_COLOURS = {
  all: [262, 0.018], favourites: [12, 0.15], pick: [270, 0.012],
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
