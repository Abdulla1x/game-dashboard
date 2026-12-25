// The two layouts, and how one is fitted to the window. The numbers are from DESIGN.md.
//
// Everything is laid out at a fixed width and scaled to the window as a whole, so positions
// are the same numbers on every screen.

import { choices } from "./choices.js";

const DESK = {
  name: "desk",
  width: 2560, leastHeight: 1200, content: 2368,
  top: 48, bar: 92, gap: 24,
  continueWidth: 1180, continueHeight: [520, 650],
  actions: [276, 296, 330, 190],
  cover: { width: 240, height: 360, gap: 30 },
  shelf: { heading: 74, after: 84, openGroup: 300 },
  grid: { columns: 9, width: 225, height: 337, pitch: 253, below: 91 },
  title: 114, filter: 76, filters: [560, 480], caption: 62,
  row: 84, rows: 1240, panel: 900,
  board: { columns: 5, least: 178, twoLines: 222 }, buttons: [300, 300, 200], editing: [250, 220, 130, 130, 250], find: 640, key: 84,
  page: { width: 1120, logo: [330, 300] }, start: 440,
  pick: [460, 290, 320, 560],
  chart: 360, figures: 120, line: 66, year: { logo: 330, room: 450 },
};

const COUCH = {
  name: "couch",
  width: 1920, leastHeight: 960, content: 1728,
  top: 54, bar: 118, gap: 24,
  continueWidth: 800, continueHeight: [450, 450],
  actions: [204, 222, 222, 184],
  cover: { width: 212, height: 318, gap: 28 },
  shelf: { heading: 64, after: 84, openGroup: 260 },
  grid: { columns: 7, width: 208, height: 312, pitch: 234, below: 92 },
  title: 104, filter: 76, filters: [520, 480], caption: 62,
  row: 80, rows: 1040, panel: 820,
  board: { columns: 4, least: 172, twoLines: 212 }, buttons: [290, 300, 190], editing: [220, 190, 110, 110, 230], find: 620, key: 76,
  page: { width: 900, logo: [270, 200] }, start: 400,
  pick: [400, 260, 290, 520],
  chart: 330, figures: 110, line: 62, year: { logo: 250, room: 420 },
};

// -- tile and text size -----------------------------------------------------

export const SCREENS = [["auto", "Automatic"], ["desk", "Desk"], ["couch", "Couch"]];
export const TILES = [["small", "Small"], ["normal", "Normal"], ["large", "Large"]];
export const TEXTS = [["normal", "Normal"], ["large", "Large"]];

const COLUMNS = { desk: { small: 11, large: 7 }, couch: { small: 9, large: 6 } };
export const LARGE = 1.2;   // --read in style.css says the same

/** More or fewer covers in the same width. Covers on a shelf keep step with those in a grid. */
function withTiles(layout, tiles) {
  const columns = COLUMNS[layout.name][tiles];
  if (!columns) return layout;
  const { grid, cover } = layout;
  const gap = grid.pitch - grid.width;
  const pitch = Math.floor((grid.columns * grid.pitch) / columns);
  const width = pitch - gap;
  const wide = Math.round((cover.width * width) / grid.width);
  return { ...layout,
    grid: { ...grid, columns, pitch, width, height: Math.round(width * 1.5) },
    cover: { ...cover, width: wide, height: Math.round(wide * 1.5) } };
}

/** Room for larger text: higher rows and a higher bar, and wider buttons. */
function withText(layout, text) {
  if (text !== "large") return layout;
  const { grid, shelf, board, bar, row, filter, caption } = layout;
  const wider = (widths, by) => widths.map((width) => Math.round(width * by));
  return { ...layout,
    bar: bar + 12, row: row + 14, filter: filter + 12, caption: caption + 8,
    panel: layout.panel + 140, find: Math.round(layout.find * 1.1),
    grid: { ...grid, below: grid.below + 8 }, shelf: { ...shelf, after: shelf.after + 8 },
    board: { ...board, least: board.least + 12, twoLines: board.twoLines + 12 },
    filters: wider(layout.filters, 1.15), buttons: wider(layout.buttons, LARGE),
    editing: wider(layout.editing, LARGE), start: Math.round(layout.start * 1.15),
    pick: wider(layout.pick, 1.12) };
}

let made = { key: "", layout: null };
function layoutOf(name, tiles, text) {
  const key = `${name} ${tiles} ${text}`;
  if (made.key !== key) {
    made = { key, layout: withText(withTiles(name === "couch" ? COUCH : DESK, tiles), text) };
    made.layout = { ...made.layout, sizes: key };
  }
  return made.layout;
}

/** The current fit, in layout pixels. `height` stops at the bottom bar. */
export const size = { layout: DESK, width: 2560, height: 1348, margin: 96, scale: 1 };

export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/** This screen's width in real pixels. Display scaling can put it a pixel or two out. */
export const screenWidth = () => Math.round((screen.width * devicePixelRatio) / 20) * 20;

/** What was chosen for this screen size: its view, tiles and text. */
export const chosen = () => (
  { view: "auto", tiles: "normal", text: "normal", ...choices.screens[screenWidth()] });

export function choose(change) {
  choices.screens = { ...choices.screens, [screenWidth()]: { ...chosen(), ...change } };
}

/** Fit the layout to the window. Returns whether anything changed. */
export function fit(stage) {
  const before = geometry();
  const real = screenWidth();
  // 1080p and 4K are taken for a TV. A 4K monitor looks the same from here, hence the choice.
  const automatic = real <= 1920 || real >= 3840 ? "couch" : "desk";
  const { view, tiles, text } = chosen();
  const layout = layoutOf(view === "auto" ? automatic : view, tiles, text);
  const scale = Math.min(innerWidth / layout.width, innerHeight / layout.leastHeight);
  const width = Math.round(innerWidth / scale);
  const full = Math.round(innerHeight / scale);
  const margin = Math.round((width - layout.content) / 2);
  Object.assign(size, { layout, scale, width, height: full - layout.bar, margin });

  stage.style.width = `${width}px`;
  stage.style.height = `${full}px`;
  stage.style.transform = `scale(${scale})`;
  stage.style.setProperty("--margin", `${margin}px`);
  stage.style.setProperty("--bar", `${layout.bar}px`);
  stage.style.setProperty("--filter", `${layout.filter}px`);
  stage.dataset.view = layout.name;
  Object.assign(stage.dataset, { text, tiles });
  return geometry() !== before;
}

/** Changes whenever everything has to be laid out again. */
export const geometry = () => `${size.layout.sizes} ${size.width} ${size.height}`;
