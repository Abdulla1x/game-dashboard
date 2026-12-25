// The menu at the side: a title and a list of rows. Used for everything with a short list.

import { View } from "./engine.js";
import { escaped } from "./html.js";
import { slideIn } from "./motion.js";
import { open } from "./navigate.js";
import { size } from "./sizes.js";
import { CARET, openKeys, typedText } from "./typing.js";

const EDGE = 40;
const FRAME = `<div class="shade"></div><div class="panel"><h2></h2>
  <div class="field" hidden></div></div>`;

function sideMenu(view) {
  const { panel, row, bar } = size.layout;
  const { typing } = view;
  view.ownWidth = panel;
  view.ownMargin = EDGE;
  view.ownHeight = size.height + bar - (typing ? 250 : 150);
  view.el.querySelector(".panel").style.width = `${panel}px`;
  view.el.querySelector("h2").textContent = view.heading();
  if (typing) {
    const field = view.el.querySelector(".field");
    field.hidden = false;
    field.innerHTML = `${typing.text ? `<span>${escaped(typing.text)}</span>`
      : "<em>Type to search</em>"}${CARET}`;
    view.el.classList.add("searchable");
  }
  const rows = view.rows(typing?.text.trim() || "");
  rows.forEach(({ key, ...tile }, i) => {
    const band = view.band(16 + i * (row + 8), row, {
      key: `menu ${key}`, roomAbove: 20, roomBelow: 30, after: 30,
    });
    const { title, value, ticked, dim, group } = tile;
    view.add(band, `menu:${key}`, "row", EDGE, panel - 2 * EDGE,
      { look: JSON.stringify([title, value, ticked, dim, group]), ...tile });
  });
  const start = rows.find((r) => r.start) || rows.find((r) => r.ticked) || rows[0];
  view.first = start && `menu:${start.key}`;
}

/** A value with a few answers, [value, words], changed with left and right or by pressing it. */
export function choice(options, current, change) {
  const i = Math.max(0, options.findIndex(([value]) => value === current));
  const adjust = (step) => change(options[(i + step + options.length) % options.length][0]);
  return { value: options[i][1], adjust, press: () => adjust(1) };
}

/**
 * The heading is a text, or a function when it can change while the menu is open.
 * rows(typed) returns [{ key, title, value, group or icon, ticked, press }] and runs again after
 * every change. It starts on the row with `start`, or else on the ticked one. searchable: letters narrow the list down.
 */
export function openMenu(heading, rows, { searchable = false } = {}) {
  const view = new View("menu", sideMenu, { frame: FRAME, overlay: true });
  Object.assign(view, { rows, heading: typeof heading === "function" ? heading : () => heading });
  if (searchable) {
    view.typing = typedText(() => view.restart());
    view.onSearch = () => openKeys(view);
  }
  open(view);
  slideIn(view.el.querySelector(".panel"));
  return view;
}
