// What this page remembers between visits, in the browser. The settings session moves it to
// the server, so that clearing the browser loses nothing.

const KEY = "game-dashboard";

export const choices = {
  screens: {},      // screen width in real pixels -> "desk" or "couch"
  hints: "auto",    // or "xbox", "playstation", "plain"
  sound: true,      // menu sounds
  volume: 50,       // 10 to 100
  pickFrom: "all",  // what Pick for me chooses from, see pickSources in library.js
};

try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  if (saved && typeof saved.screens === "object" && saved.screens) choices.screens = saved.screens;
  if (["xbox", "playstation", "plain"].includes(saved?.hints)) choices.hints = saved.hints;
  if (saved?.sound === false) choices.sound = false;
  if (saved?.volume >= 10 && saved.volume <= 100) choices.volume = saved.volume;
  if (saved?.pickFrom && typeof saved.pickFrom === "string") choices.pickFrom = saved.pickFrom;
} catch { /* nothing saved, or nothing that can be read */ }

export function saveChoices() {
  try { localStorage.setItem(KEY, JSON.stringify(choices)); } catch { /* private window */ }
}
