// Typing: the search screen, the keys on the screen, and giving a group its name.
// A screen where letters are typed has a `typing`. input.js sends the real keyboard's letters
// there, and the keys on the screen use the same one.

import { drawBar, input } from "./bar.js";
import { View } from "./engine.js";
import { escaped } from "./html.js";
import { countOf, gamesOf, groupName, recentGames } from "./library.js";
import { back, goBack, open, openGroup, topView } from "./navigate.js";
import { grid, title } from "./screens.js";
import { findGames, findGroups } from "./search.js";
import { size } from "./sizes.js";

const LONGEST = 40;   // the server's limit for a name too
export const CARET = '<i class="caret"></i>';

/** Text somebody types or pastes. `changed` is called each time it is another text. */
export function typedText(changed, text = "", longest = LONGEST) {
  return {
    text,
    set(next) {
      const cut = next.slice(0, longest).replace(/^ +/, "");
      if (cut === this.text) return;
      this.text = cut;
      changed();
      drawBar();
    },
    type(letter) { this.set(this.text + letter); },
    erase() { this.set([...this.text].slice(0, -1).join("")); },
  };
}

// -- search ---------------------------------------------------------------

function search(view) {
  const { layout, margin } = size;
  view.ownHeight = view.keys ? size.height - keysHeight() - 28 : undefined;
  const { text } = view.typing;
  const typed = text.trim();
  const { board: { columns }, grid: { columns: perRow } } = layout;
  const games = typed ? findGames(typed) : recentGames().slice(0, 2 * perRow);
  const groups = findGroups(typed).slice(0, columns);

  let note = "Recently played";
  if (typed) {
    note = games.length ? countOf(games.length)
      : groups.length ? "" : "No match. Delete a letter and try again.";
  }
  title(view, "", note);
  view.bands[0].html = `<div class="heading large typed">${
    text ? `<span>${escaped(text)}</span>` : "<em>Type a name</em>"}${CARET}${
    note && `<small>${note}</small>`}</div>`;

  let y = layout.top + layout.title;
  if (groups.length) {
    const width = (layout.content - (columns - 1) * 24) / columns;
    const band = view.band(y, 112, { key: "groups", roomAbove: 200, after: 40 });
    groups.forEach((group, i) => {
      const line = countOf(gamesOf(group).length);
      view.add(band, `group:${group}`, "group", margin + i * (width + 24), width, {
        group, low: true, title: groupName(group), line, look: line, press: () => openGroup(group),
      });
    });
    y += 156;
  }
  view.first = games.length ? `grid:${games[0].id}` : `group:${groups[0]}`;
  grid(view, games, y);
}

/** From any screen. On the search screen itself it brings up the keys, for a controller. */
export function openSearch(letter = "") {
  if (topView().overlay) return;
  const isOpen = topView().name === "search";
  const view = isOpen ? topView() : new View("search", search);
  if (!isOpen) {
    view.typing = typedText(() => view.restart(), letter);
    view.onSearch = () => openKeys(view);
    open(view);
  } else if (letter) view.typing.type(letter);
  if (input.kind === "pad") openKeys(view);
}

// -- keys on the screen ---------------------------------------------------

const ROWS = ["ABCDEFGHIJ", "KLMNOPQRST", "UVWXYZ0123", "456789'&-:"];
const EDGE = 28;
const FIELD = 150;   // the title and the text above the keys, when a name is asked for
const NOTE = 84;     // two lines under them

const pitch = () => size.layout.key + 8;
const keysHeight = () => 5 * pitch() + 2 * EDGE - 8;

const KEYS_FRAME = '<div class="panel"></div>';
const NAME_FRAME = `<div class="shade"></div><div class="panel"><h2></h2>
  <div class="field"><span></span>${CARET}</div><p></p></div>`;

function keys(view) {
  const { layout } = size;
  const { typing, asks, note, atSide, secret } = view;
  const top = asks ? FIELD + (note ? NOTE : 0) : 0;
  view.ownWidth = 10 * pitch() - 8 + 2 * EDGE;
  view.ownMargin = EDGE;
  view.ownHeight = top + keysHeight();
  const middle = Math.max(20, (size.height - view.ownHeight) / 2);
  Object.assign(view.el.querySelector(".panel").style, {
    width: `${view.ownWidth}px`, height: `${view.ownHeight}px`,
    left: `${atSide ? size.margin : (size.width - view.ownWidth) / 2}px`,
    bottom: `${layout.bar + (asks ? middle : 14)}px`,
  });
  if (asks) {
    view.el.querySelector("h2").textContent = asks;
    view.el.querySelector(".field span").textContent = secret
      ? "•".repeat([...typing.text].length) : typing.text;
    view.el.querySelector("p").textContent = note;
  }

  const row = (i) => view.band(top + EDGE + i * pitch(), layout.key,
    { key: `keys ${i}`, toTop: true, after: 0 });
  const key = (band, name, at, wide, press, text = name) => view.add(band, `key:${name}`, "button",
    EDGE + at * pitch(), wide * pitch() - 8, { title: text, isKey: true, press });
  ROWS.forEach((letters, i) => {
    const band = row(i);
    [...letters].forEach((letter, j) => key(band, letter, j, 1, () => {
      // A capital only at the start of a word.
      typing.type(/[^ ]$/.test(typing.text) ? letter.toLowerCase() : letter);
    }));
  });
  const last = row(4);
  key(last, "Space", 0, 4, () => typing.type(" "));
  key(last, "Delete", 4, 3, () => typing.erase());
  key(last, "Done", 7, 3, asks ? view.save : goBack, asks ? "Save" : "Done");
  view.first = "key:A";
}

function keysView(typing, options) {
  const view = new View("keys", keys, { overlay: true, frame: options.asks ? NAME_FRAME : KEYS_FRAME });
  Object.assign(view, { typing, ...options });
  view.onFavourite = () => view.typing.erase();   // X or Square
  view.onSearch = () => view.typing.type(" ");    // Y or Triangle
  return view;
}

/** The keys under a screen that shows what is typed. */
export function openKeys(about) {
  if (topView() !== about) return;
  const view = keysView(about.typing, {
    atSide: about.overlay,   // not over the menu it is for
    onEdge: (direction) => { if (direction === "up") back(); },
    onClose: () => { about.keys = false; about.layOut(); },
  });
  about.keys = true;
  about.layOut();
  open(view);
}

/**
 * Ask for a name. `save` gets the text and answers with what to do once the question is closed,
 * or with nothing when the name was refused. `note` is a line of help. `secret` shows dots.
 */
export function askName(question, text, save, { longest = LONGEST, note = "", secret = false } = {}) {
  let saving = false;
  const view = keysView(null, {
    asks: question, note, secret,
    async save() {
      if (saving) return;
      saving = true;
      const next = await save(view.typing.text.trim());
      saving = false;
      if (!next || topView() !== view) return;   // refused, or closed in the meantime
      back();
      next();
    },
  });
  view.typing = typedText(() => view.layOut(), text, longest);
  view.onEnter = view.save;
  open(view);
}
