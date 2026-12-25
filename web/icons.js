// Small drawings, as SVG text. `solid` ones are filled, the rest are lines.

import { groupKind } from "./library.js";

const draw = (paths, attributes) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" ${attributes}>${paths}</svg>`;
const line = (paths, width = 2.4) => draw(paths,
  `fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`);
export const solid = (paths) => draw(paths, 'fill="currentColor"');

export const PREVIOUS = line('<path d="M15 5l-7 7 7 7"/>');
export const NEXT = line('<path d="M9 5l7 7-7 7"/>');
export const UP = line('<path d="M5 15l7-7 7 7"/>');
export const DOWN = line('<path d="M5 9l7 7 7-7"/>');
export const CHECK = line('<path d="M4 12.5l5.5 5.5L20 7"/>');

const HEART_SHAPE = '<path d="M12 20.5S3 15 3 8.8A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 9 2.2c0 6.2-9 11.7-9 11.7z"/>';
export const HEART = line(HEART_SHAPE);
export const HEART_FILLED = solid(HEART_SHAPE);
export const PLAY = solid('<path d="M6 3.5v17a1 1 0 0 0 1.5.9l14-8.5a1 1 0 0 0 0-1.8l-14-8.5A1 1 0 0 0 6 3.5z"/>');
export const STATUS_ICONS = {
  "": line('<path d="M5 12h14"/>', 1.9),
  want: line('<path d="M6.5 3.5h11V20.5L12 16l-5.5 4.5z"/>', 1.9),
  playing: line('<path d="M7 4.5v15l12-7.5z"/>', 1.9),
  finished: line('<path d="M5.5 21V4c4-2 8 2 13 0v10c-5 2-9-2-13 0"/>', 1.9),
  dropped: line('<path d="M6 6l12 12M18 6L6 18"/>', 1.9),
};

export const CIRCLE = line('<circle cx="12" cy="12" r="8"/>', 1.9);
const RING = '<circle cx="12" cy="12" r="9"/>';
const GROUPS = {
  all: '<path d="M4 4h6v7H4zM14 4h6v7h-6zM4 15h6v5H4zM14 15h6v5h-6z"/>',
  favourites: HEART_SHAPE,
  pick: '<path d="M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3"/>',
  stats: '<path d="M4 20.5h16M6.5 16.5v-5M12 16.5v-12M17.5 16.5v-8"/>',
  Story: '<path d="M12 6.5C10 4.8 7 4.2 3 4.5V18c4-.3 7 .3 9 2 2-1.7 5-2.3 9-2V4.5c-4-.3-7 .3-9 2zM12 6.5V20"/>',
  Competitive: '<path d="M7 4h10v6a5 5 0 0 1-10 0zM7 5.5H3.5V7A3.5 3.5 0 0 0 7 10.5M17 5.5h3.5V7a3.5 3.5 0 0 1-3.5 3.5M12 15v5M8 20.5h8"/>',
  Multiplayer: `${RING}<path d="M3 12h18M12 3c2.8 2.6 3.9 5.7 3.9 9s-1.1 6.4-3.9 9c-2.8-2.6-3.9-5.7-3.9-9S9.2 5.6 12 3z"/>`,
  Friendslop: `${RING}<path d="M7.5 13.5h9a4.5 4.5 0 0 1-9 0zM8.8 8.5v1M15.2 8.5v1"/>`,
  "Racing & driving": `${RING}<circle cx="12" cy="13" r="2.4"/><path d="M12 15.4V21M9.7 12.3L3.3 10.5M14.3 12.3l6.4-1.8"/>`,
  "Chill & building": '<path d="M3 11.5L12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5.5h4V20"/>',
  Survival: '<path d="M12.5 3c.3 3.6 5.5 5.6 5.5 11a6 6 0 0 1-12 0c0-2.2 1-3.9 2.3-5 .1 1.7.8 2.6 1.7 2.9C9.8 8.8 10.6 5.4 12.5 3z"/>',
  "Souls games": '<path d="M14.5 4H20v5.5L11 18.5 5.5 13zM4 12.5L11.5 20M7.3 16.7L4 20M20 4L9 15"/>',
  "Rhythm & aim": '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5M12 12v.01"/>',
  own: '<path d="M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9L6.7 20l1.1-6-4.4-4.2 6-.8z"/>',
};
export const groupIcon = (group) => line(GROUPS[groupKind(group)], 1.9);
export const CLOCK = line('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>', 1.9);
export const DOWNLOAD = line('<path d="M12 4v11M7 10.5l5 5 5-5M4.5 20h15"/>', 1.9);
export const WINDOW = line('<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 9.5h17"/>', 1.9);
export const ADD = line('<path d="M12 4.5v15M4.5 12h15"/>', 1.9);
export const COMBINE = line('<circle cx="9" cy="12" r="5.8"/><circle cx="15" cy="12" r="5.8"/>', 1.9);
export const RULES = line('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', 1.9);
export const EDIT = line('<path d="M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19zM14 6.5l3.5 3.5"/>', 1.9);

/** Cross, Circle, Square, Triangle. */
export const PLAYSTATION = [
  '<path d="M6 6l12 12M18 6L6 18"/>',
  '<circle cx="12" cy="12" r="7"/>',
  '<rect x="5.5" y="5.5" width="13" height="13"/>',
  '<path d="M12 5l8 13.5H4z"/>',
].map((path) => line(path));

/** The four buttons of any controller with one marked: bottom, right, left, top. */
export const FOUR_BUTTONS = [0, 1, 2, 3].map((marked) => solid(
  [[12, 19], [19, 12], [5, 12], [12, 5]].map(([x, y], i) =>
    `<circle cx="${x}" cy="${y}" r="${i === marked ? 4.2 : 1.8}"/>`).join("")));
