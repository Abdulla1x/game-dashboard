// The Settings screen.

import { choices } from "./choices.js";
import { openEditGroups } from "./group-screens.js";
import { library, shownGroups } from "./library.js";
import {
  changeHints, changeScreen, changeSound, openHidden, toggleFullScreen,
} from "./navigate.js";
import { title } from "./screens.js";
import { SCREENS, TEXTS, TILES, chosen, clamp, size } from "./sizes.js";

const HINTS = [["auto", "Automatic"], ["xbox", "Xbox"], ["playstation", "PlayStation"],
  ["plain", "Plain"]];
const ON_OFF = [[true, "On"], [false, "Off"]];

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
    ["Library", [
      ["groups", "Edit groups", {
        value: `${shownGroups().length} shown`, press: () => openEditGroups(),
      }],
      ["hidden", "Hidden games", {
        value: library.hidden.length ? String(library.hidden.length) : "None", press: openHidden,
      }],
    ]],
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
