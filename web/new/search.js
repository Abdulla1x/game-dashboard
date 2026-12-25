// Finding games by name. The order is from DESIGN.md: names that start with the text, then
// the first letters of the words ("rdr"), then any word that starts with it, then names
// containing it. Within each, the most recent game comes first.

import { ABSENT, TOOLS, gamesOf, library, recentGames } from "./library.js";

/** Only letters and digits, without accents: what two texts are compared by. */
export const plain = (text) =>
  text.toLowerCase().normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "");

const prepared = new Map();   // name -> its parts, worked out once

function partsOf(name) {
  let parts = prepared.get(name);
  if (!parts) {
    const words = name.replace(/['’]/g, "").split(/[^\p{L}\p{N}\p{M}]+/u).map(plain).filter(Boolean);
    parts = {
      full: plain(name), words,
      initials: words.map((word) => (/^\d+$/.test(word) ? word : word[0])).join(""),
    };
    prepared.set(name, parts);
  }
  return parts;
}

function rank({ full, words, initials }, text) {
  if (full.startsWith(text)) return 0;
  if (initials.startsWith(text)) return 1;
  if (words.some((word) => word.startsWith(text))) return 2;
  return full.includes(text) ? 3 : 4;
}

export function findGames(typed) {
  const text = plain(typed);
  if (!text) return typed.trim() ? [] : recentGames();
  // Installed games first, whatever the others are called.
  return ["all", ABSENT, TOOLS].flatMap((list) => {
    const found = [[], [], [], [], []];
    for (const game of gamesOf(list)) found[rank(partsOf(game.name), text)].push(game);
    return found.slice(0, 4).flat();
  });
}

/** Groups whose name has the text in it, hidden ones too. One letter is too little to go on. */
export function findGroups(typed) {
  const text = plain(typed);
  if (text.length < 2) return [];
  return library.groups.map((g) => g.name).filter((name) => plain(name).includes(text));
}
