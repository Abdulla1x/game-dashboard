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
  actions: [450, 331, 332],
  cover: { width: 240, height: 360, gap: 30 },
  shelf: { heading: 74, after: 84, openGroup: 300 },
  grid: { columns: 9, width: 225, height: 337, pitch: 253, below: 91 },
  title: 114, filter: 76, filters: [560, 480], caption: 62,
  row: 84, rows: 1240, panel: 900,
  board: { columns: 5, least: 178, twoLines: 222 }, buttons: [300, 300], editing: [250, 220, 130, 130, 250], find: 640, key: 84,
  page: { width: 1120, logo: [330, 300] }, start: 440,
  pick: [460, 290, 320, 560],
};

const COUCH = {
  name: "couch",
  width: 1920, leastHeight: 960, content: 1728,
  top: 54, bar: 118, gap: 24,
  continueWidth: 800, continueHeight: [450, 450],
  actions: null,                                   // three of the same width
  cover: { width: 212, height: 318, gap: 28 },
  shelf: { heading: 64, after: 84, openGroup: 260 },
  grid: { columns: 7, width: 208, height: 312, pitch: 234, below: 92 },
  title: 104, filter: 76, filters: [520, 480], caption: 62,
  row: 80, rows: 1040, panel: 820,
  board: { columns: 4, least: 172, twoLines: 212 }, buttons: [290, 300], editing: [220, 190, 110, 110, 230], find: 620, key: 76,
  page: { width: 900, logo: [270, 200] }, start: 400,
  pick: [400, 260, 290, 520],
};

/** The current fit, in layout pixels. `height` stops at the bottom bar. */
export const size = { layout: DESK, width: 2560, height: 1348, margin: 96, scale: 1 };

export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/** This screen's width in real pixels. Display scaling can put it a pixel or two out. */
export const screenWidth = () => Math.round((screen.width * devicePixelRatio) / 20) * 20;

/** "auto" until something was chosen for this screen size. */
export const chosenView = () => choices.screens[screenWidth()] || "auto";

export function chooseView(name) {
  if (name === "auto") delete choices.screens[screenWidth()];
  else choices.screens[screenWidth()] = name;
}

/** Fit the layout to the window. Returns whether anything changed. */
export function fit(stage) {
  const before = geometry();
  const real = screenWidth();
  // 1080p and 4K are taken for a TV. A 4K monitor looks the same from here, hence the choice.
  const automatic = real <= 1920 || real >= 3840 ? "couch" : "desk";
  const view = chosenView() === "auto" ? automatic : chosenView();

  const layout = view === "couch" ? COUCH : DESK;
  const scale = Math.min(innerWidth / layout.width, innerHeight / layout.leastHeight);
  const width = Math.round(innerWidth / scale);
  const full = Math.round(innerHeight / scale);
  const margin = Math.round((width - layout.content) / 2);
  Object.assign(size, { layout, scale, width, height: full - layout.bar, margin });

  stage.style.width = `${width}px`;
  stage.style.height = `${full}px`;
  stage.style.transform = `scale(${scale})`;
  stage.style.setProperty("--margin", `${margin}px`);
  stage.dataset.view = layout.name;
  return geometry() !== before;
}

/** Changes whenever everything has to be laid out again. */
export const geometry = () => `${size.layout.name} ${size.width} ${size.height}`;
