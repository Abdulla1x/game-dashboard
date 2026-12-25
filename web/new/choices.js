// What this page remembers between visits, in the browser. The settings session moves it to
// the server, so that clearing the browser loses nothing.

const KEY = "game-dashboard";

export const choices = {
  screens: {},      // screen width in real pixels -> "desk" or "couch"
  hints: "auto",    // or "xbox", "playstation", "plain"
};

try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  if (saved && typeof saved.screens === "object" && saved.screens) choices.screens = saved.screens;
  if (["xbox", "playstation", "plain"].includes(saved?.hints)) choices.hints = saved.hints;
} catch { /* nothing saved, or nothing that can be read */ }

export function saveChoices() {
  try { localStorage.setItem(KEY, JSON.stringify(choices)); } catch { /* private window */ }
}
