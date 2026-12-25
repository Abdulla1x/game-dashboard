// The cover picker: every cover the server finds for a name, to choose one.
//
// The offers are drawn as ordinary covers in an ordinary grid. That is what keeps them few: a
// tile, and with it its small picture, is only made when it comes near the screen.

import { ask, sentence } from "./ask.js";
import { message } from "./bar.js";
import { changeGame } from "./changes.js";
import { View } from "./engine.js";
import { escaped } from "./html.js";
import { countOf, gameOf } from "./library.js";
import { choose, isOpen, open } from "./navigate.js";
import { grid, title } from "./screens.js";
import { size } from "./sizes.js";
import { play } from "./sounds.js";
import { askName } from "./typing.js";

const LONGEST_NAME = 120;
const LONGEST_PATH = 400;
const LINE = 66;   // a line of words under the buttons

const PLACES = { steam: "Steam", store: "The Microsoft Store", steamgriddb: "SteamGridDB" };
const fileOf = (path) => path.split(/[\\/]/).at(-1);

/** One line about what is missing from the list, or "". */
function problemLine(problems) {
  const silent = Object.keys(PLACES).filter((place) => problems[place] === "unreachable")
    .map((place) => PLACES[place]);
  return [
    silent.length && `${silent.join(" and ")} did not answer.`,
    problems.steamgriddb === "key"
      && "SteamGridDB has many more. Its key is free: Settings, Accounts.",
    problems.steamgriddb === "refused" && "SteamGridDB does not accept the key in Settings.",
  ].filter(Boolean).join(" ");
}

function covers(view) {
  const game = gameOf(view.gameId);
  if (!game) return;
  const { layout, margin } = size;
  const { offers, problems, looking } = view;
  title(view, "Choose a cover", looking ? "Looking" : offers.length ? countOf(offers.length, "cover")
    : "None found. Search for another name.");

  const top = layout.top + layout.title;
  const band = view.band(top, layout.filter, { key: "ways", roomAbove: 200, after: 40 });
  const width = Math.floor((Math.min(layout.content, 1900) - 2 * layout.gap) / 3);
  const automatic = !game.ownCover && !game.coverChosen;
  const ways = [
    ["automatic", automatic ? "In use" : "Go back to", "Automatic", () => goBackToAutomatic(game)],
    ["own", "Own file", game.ownCover ? fileOf(game.ownCover) : "None", () => ownFile(game)],
    ["name", "Search for", view.asked, () => searchFor(view)],
  ];
  ways.forEach(([key, name, value, press], i) => {
    view.add(band, `way:${key}`, "filter", margin + i * (width + layout.gap), width,
      { title: name, value, look: `${name}${value}`, press });
  });

  let y = top + layout.filter + 44;
  const line = looking ? "" : problemLine(problems);
  if (line) {
    view.band(y - 6, 0, { key: "words", html: `<div class="words line">${escaped(line)}</div>` });
    y += LINE;
  }
  view.first = "way:automatic";
  grid(view, offers, y, ({ id, note }) => ({
    detail: note, ticked: id === game.coverChosen, press: () => take(view, id),
  }), true);
}

/** Drawn like a game that is only a name and a picture. */
const asCover = ({ key, title: name, note }) => ({
  id: key, name, note, look: `${name}${note}`, cover: `/api/covers/small?key=${key}`, average: "",
  hue: 0, strength: 0, here: true, type: "game", seconds: 0, last: 0, favourite: false,
});

async function look(view, name) {
  view.looking = (view.looking || 0) + 1;
  const turn = view.turn = (view.turn || 0) + 1;
  const { said, problem } = await ask(`/api/covers?id=${encodeURIComponent(view.gameId)}`
    + `&name=${encodeURIComponent(name)}`);
  if (turn !== view.turn || !isOpen(view)) return;   // another name was asked for since
  Object.assign(view, { looking: 0, offers: (said?.offers || []).map(asCover),
    problems: said?.problems || {} });
  if (problem) message(sentence(problem));
  view.layOut();
}

export function openCovers(id) {
  const game = gameOf(id);
  const view = new View("covers", covers);
  Object.assign(view, { gameId: id, asked: game.name, offers: [], problems: {} });
  // One whose small picture is not there any more cannot be judged, so it goes.
  view.el.addEventListener("error", ({ target }) => {
    const left = view.offers.filter((offer) => offer.cover !== target.getAttribute("src"));
    if (left.length === view.offers.length) return;
    view.offers = left;
    view.layOut();
  }, true);
  view.onFavourite = choose;   // Space ticks here, as it does while adding games to a group
  look(view, "");
  open(view);
}

async function take(view, key) {
  const game = gameOf(view.gameId);
  if (view.taking || game.coverChosen === key) return;
  view.taking = true;
  const saved = await changeGame(game.id, { cover: key });
  view.taking = false;
  if (!saved) return;
  play("add");
  message("Saved. The new cover is on its way.");
}

async function goBackToAutomatic({ id, ownCover, coverChosen }) {
  if (!ownCover && !coverChosen) {
    message("The cover is automatic already.");
    return;
  }
  if (!await changeGame(id, { cover: null, art: null })) return;
  play("remove");
  message("The cover is automatic again.");
}

function ownFile({ id, ownCover }) {
  askName("Path of the cover", ownCover, async (path) => (
    path === ownCover || await changeGame(id, { art: path || null })) && (() => play("add")),
  { longest: LONGEST_PATH,
    note: "In File Explorer, use Copy as path on a picture. Then press Ctrl+V here. Empty removes it." });
}

function searchFor(view) {
  askName("Search for covers of", view.asked, async (name) => {
    if (!name) {
      message("Type a name first.");
      return null;
    }
    return () => {
      Object.assign(view, { asked: name, offers: [], problems: {} });
      look(view, name);
      view.layOut();
    };
  }, { longest: LONGEST_NAME });
}
