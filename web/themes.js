// Themes: the background and the accent colour. The colours are in style.css, the list is in
// view.py too. What a group, a game or a chart is coloured by has a meaning, so it stays.

import { choices } from "./choices.js";

export const THEMES = [["midnight", "Midnight"], ["forest", "Forest"], ["ember", "Ember"],
  ["ocean", "Ocean"], ["black", "Black"]];

export function showTheme() {
  document.getElementById("stage").dataset.theme = choices.theme;
}
