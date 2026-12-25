// What each kind of tile looks like. MAKE builds one, UPDATE brings an existing one up to
// date. An update sets only what differs: giving a picture the address it already has would
// still make some browsers draw it again.

import { CHECK, NEXT, PREVIOUS, groupIcon } from "./icons.js";
import { element } from "./html.js";
import {
  groupColour, groupScenes, hours, isMine, lastPlayed, otherScenes, playedLine,
} from "./library.js";
import { size } from "./sizes.js";

export function makeTile(tile) {
  const el = MAKE[tile.type](tile);
  tile.el = el;
  updateTile(tile);
  return el;
}

export function updateTile(tile) {
  UPDATE[tile.type](tile.el, tile);
}

function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

export function setImage(img, address) {
  if (img.getAttribute("src") === address) return;
  if (address) img.src = address;
  else img.removeAttribute("src");
}

function setLabel(el, text) {
  if (el.getAttribute("aria-label") !== text) el.setAttribute("aria-label", text);
}

/** `--hue` and `--strength`, which every colour of a group is made from. */
export function setGroupColour(el, group) {
  const [hue, strength] = groupColour(group);
  el.style.setProperty("--hue", hue);
  el.style.setProperty("--strength", strength);
}

/** Children made of pictures that change rarely: drawn again only when they differ. */
function setDrawing(el, html) {
  if (el.drawing === html) return;
  el.drawing = html;
  el.innerHTML = html;
}

const favouriteToo = (game) => (game.favourite ? ", favourite" : "");

const picture = (address, style = "") =>
  `<img alt="" src="${address}" style="${style}" decoding="async" draggable="false">`;

/** Behind the text of a group tile: a scene that melts into the group's colour. */
function groupDrawing(group) {
  if (group === "all") return slices();
  const game = groupScenes().get(group);
  return (game ? `${picture(game.scene)}<i class="melt"></i>` : "") + groupIcon(group);
}

/** Behind "All games": three of the most played games, cut at an angle. */
function slices() {
  return `<i class="slices">${otherScenes().slice(0, 3)
    .map((g) => picture(g.scene, `object-position:${g.focus}% 50%`)).join("")}</i>`
    + `<i class="melt"></i>${groupIcon("all")}`;
}

const ACTION_DRAWING = {
  all: slices,
  favourites: () => groupDrawing("favourites"),
  stats: () => groupIcon("stats"),
  pick: () => `<i class="fan">${otherScenes().slice(3, 6)
    .map((g) => picture(g.cover)).join("")}</i>${groupIcon("pick")}`,
};

/** How large a logo is drawn: about the same area for every shape, inside the space it has. */
export function logoBox([width, height], roomAcross, roomDown) {
  const scale = Math.min(roomAcross / width, roomDown / height,
    Math.sqrt((roomAcross * roomDown * 0.42) / (width * height)));
  return [Math.round(width * scale), Math.round(height * scale)];
}

const MAKE = {
  cover: () => element(`<div class="cover"><div class="face"><img alt="" decoding="async"
    draggable="false"></div><i class="heart"></i><div class="caption"><b></b><small></small></div>
    </div>`),

  continue: () => element(`<div class="continue"><div class="face">
    <img class="art" alt="" draggable="false">
    <div class="text"><img class="logo" alt="" draggable="false"><b></b><p></p></div>
    </div><i class="heart"></i></div>`),

  action: (tile) => {
    const el = element(`<div class="action ${tile.group}"><div class="face">
      <i class="drawing"></i><b></b><p></p></div></div>`);
    setGroupColour(el, tile.group);
    return el;
  },

  /** On the board, low in search results, or tall at the end of a shelf. */
  group: ({ group, tall, low }) => element(`<div class="group ${tall ? "tall" : ""}
    ${low ? "low" : ""} ${group ? "" : "plain"}"><div class="face">
    <i class="drawing"></i><b></b><p></p></div></div>`),

  filter: () => element(`<div class="filter"><div class="face"><small></small><b></b></div></div>`),

  row: () => element(`<div class="row"><div class="face"><i class="group-icon"></i><b></b>
    <i class="tick"></i><span><button data-adjust="-1" aria-label="Previous">${PREVIOUS}</button>
    <u></u><button data-adjust="1" aria-label="Next">${NEXT}</button></span></div></div>`),

  /** The large buttons on a game's page. */
  command: ({ main }) => element(`<div class="command ${main ? "main" : ""}"><div class="face">
    <i class="drawing"></i><b></b></div></div>`),

  /** One game in a ranking. */
  score: () => element(`<div class="score"><div class="face"><img alt="" decoding="async" draggable="false">
    <b></b><i class="lane"><i class="length"><i class="partly"></i><i class="full"></i></i></i><u></u>
    <small></small></div></div>`),

  /** One bar of a chart, as wide as its place, so that it is easy to point at. */
  bar: () => element(`<div class="bar"><i class="lane"><i class="length"><b></b><i class="full"></i>
    <i class="partly"></i></i></i><small></small></div>`),

  button: ({ isKey }) => element(`<div class="button ${isKey ? "key" : ""}">
    <div class="face"></div></div>`),
};

/** The two parts of a bar: `share` of the longest one, and how much of it was only partly counted. */
function setLength(el, { share, partly, undated }) {
  el.style.setProperty("--share", share);
  for (const [name, size] of [["partly", partly], ["full", 1 - partly]]) {
    const part = el.querySelector(`.${name}`);
    part.hidden = !share || !size;
    part.style.flexGrow = size;
  }
  el.classList.toggle("undated", Boolean(undated));
}

const UPDATE = {
  cover(el, { game, named, noCaption, ticked, detail = "" }) {
    const [face, , caption] = el.children;
    face.style.backgroundColor = game.average;
    setImage(face.firstElementChild, game.cover);
    el.classList.toggle("named", Boolean(named));
    el.classList.toggle("no-caption", Boolean(noCaption));
    el.classList.toggle("favourite", game.favourite);
    el.classList.toggle("other", !isMine(game));
    if (game.here) delete el.dataset.note;
    else el.dataset.note = "Not installed";
    if (ticked !== undefined) {   // choosing games for a group
      if (!face.children[1]) face.append(element('<i class="chosen"></i>'));
      setDrawing(face.children[1], ticked ? CHECK : "");
      el.classList.add("choosing");
      el.classList.toggle("ticked", ticked);
    }
    setText(caption.children[0], game.name);
    setText(caption.children[1], named ? detail : playedLine(game));
    el.classList.toggle("detailed", Boolean(detail));
    const state = ticked === undefined ? favouriteToo(game) : ticked ? ", chosen" : ", not chosen";
    setLabel(el, `${game.name}, ${game.here ? "" : "not installed, "}${detail || playedLine(game)}${state}`);
  },

  continue(el, { game }) {
    const art = el.querySelector(".art");
    const logo = el.querySelector(".logo");
    const [name, line] = [el.querySelector("b"), el.querySelector("p")];
    el.firstElementChild.style.backgroundColor = game.average;
    setImage(art, game.wide || game.scene || game.cover);
    art.style.objectPosition = `50% ${game.wide ? 25 : 22}%`;
    art.classList.toggle("dull", Boolean(game.wide) && game.dull);

    logo.hidden = !game.logo;
    name.hidden = Boolean(game.logo);
    setImage(logo, game.logo);
    if (game.logo) {
      const { continueWidth, name: view } = size.layout;
      const [width, height] = logoBox(game.logoSize, continueWidth * 0.62,
        view === "desk" ? 230 : 170);
      logo.style.width = `${width}px`;
      logo.style.height = `${height}px`;
    }
    setText(name, game.name);
    const facts = [game.since ? "Playing now" : "Continue playing", hours(game),
      game.last && !game.since ? `last played ${lastPlayed(game)}` : ""].filter(Boolean);
    setDrawing(line, facts.map((fact) => `<span>${fact}</span>`).join(""));
    el.classList.toggle("favourite", game.favourite);
    setLabel(el, `Continue ${game.name}, ${playedLine(game)}${favouriteToo(game)}`);
  },

  action(el, { group, title, line }) {
    setDrawing(el.querySelector(".drawing"), ACTION_DRAWING[group]());
    setText(el.querySelector("b"), title);
    setText(el.querySelector("p"), line);
  },

  group(el, { group, icon, title, line, lines = 2 }) {
    el.classList.toggle("one-line", lines === 1);
    if (group) setGroupColour(el, group);
    setDrawing(el.querySelector(".drawing"), group ? groupDrawing(group) : icon);
    setText(el.querySelector("b"), title);
    setText(el.querySelector("p"), line);
  },

  filter(el, { title = "", value }) {
    el.querySelector("small").hidden = !title;
    setText(el.querySelector("small"), title);
    setText(el.querySelector("b"), value);
    setLabel(el, title ? `${title}: ${value}` : value);
  },

  command(el, { title, icon }) {
    const [drawing, name] = el.firstElementChild.children;
    drawing.hidden = !icon;
    setDrawing(drawing, icon || "");
    setText(name, title);
    setLabel(el, title);
  },

  score(el, { game, title, value, about, ...bar }) {
    const [img, name, , played, line] = el.firstElementChild.children;
    img.style.backgroundColor = game?.average || "";
    img.style.visibility = game ? "" : "hidden";
    setImage(img, game?.cover || "");
    setText(name, title);
    setLength(el, bar);
    setText(played, value);
    setText(line, about);
    setLabel(el, [title, value, about].filter(Boolean).join(", "));
  },

  bar(el, { label, value, name, narrow, ...bar }) {
    setText(el.querySelector("b"), value);
    setText(el.lastElementChild, label);
    el.classList.toggle("narrow", narrow);
    setLength(el, bar);
    setLabel(el, name);
  },

  button(el, { title, icon, dim }) {
    if (icon) setDrawing(el.firstElementChild, icon);
    else setText(el.firstElementChild, title);
    el.classList.toggle("dim", Boolean(dim));
    setLabel(el, title);
  },

  /** A line in a menu or in Settings: a group, something to tick, or a value to change. */
  row(el, { title, value, group, icon: drawn, ticked, adjust, dim }) {
    el.classList.toggle("dim", Boolean(dim));
    const [icon, name, tick, choice] = el.firstElementChild.children;
    icon.hidden = !group && !drawn;
    if (group) setGroupColour(icon, group);
    if (group || drawn) setDrawing(icon, drawn || groupIcon(group));
    setText(name, title);
    tick.hidden = ticked === undefined;
    setDrawing(tick, ticked ? CHECK : "");
    choice.hidden = !value;
    choice.classList.toggle("plain", !adjust);
    setText(choice.children[1], value || "");
    setLabel(el, value ? `${title}: ${value}` : title);
  },
};
