// Groups that fill themselves: which rules there are, and which games fit them.
//
// The server only keeps the rules. They are worked out here, because hours, a play status and a
// heart change here first, and the screen can then show at once what a rule does. This file
// imports nothing, because library.js needs it while loading.

const HOUR = 3600;
const DAY = 86_400;
const GB = 2 ** 30;
export const LONG_AGO = 91 * DAY;

export const STATUSES = [["want", "Want to play"], ["playing", "Playing"],
  ["finished", "Finished"], ["dropped", "Dropped"]];

/** Not running, no last time, and less than what is shown as 0.1 hours. */
export const neverPlayed = (game) => !game.since && !game.last && Math.round(game.seconds / 360) < 1;

/** Each rule: its answers as [name for the server, words, whether a game fits]. The names and the
    order of the rules are the same in groups.py. */
export const RULES = [
  ["hours", "Hours played", [
    ["none", "Not played yet", neverPlayed],
    ["under2", "Under 2 hours", (g) => !neverPlayed(g) && g.seconds < 2 * HOUR],
    ["to20", "2 to 20 hours", (g) => g.seconds >= 2 * HOUR && g.seconds < 20 * HOUR],
    ["over20", "Over 20 hours", (g) => g.seconds >= 20 * HOUR],
  ]],
  ["last", "Last played", [
    ["month", "Last 30 days", (g, now) => g.since > 0 || g.last > now - 30 * DAY],
    ["long", "Not for 3 months", (g, now) => !g.since && g.last > 0 && g.last < now - LONG_AGO],
    ["never", "Never, as far as this PC knows", (g) => !g.since && !g.last],
  ]],
  ["size", "Size", [   // what is not measured fits none of them
    ["under5", "Under 5 GB", (g) => g.bytes > 0 && g.bytes < 5 * GB],
    ["to50", "5 to 50 GB", (g) => g.bytes >= 5 * GB && g.bytes < 50 * GB],
    ["over50", "Over 50 GB", (g) => g.bytes >= 50 * GB],
  ]],
  ["status", "Play status", STATUSES.map(([name, words]) => [name, words, (g) => g.status === name])],
];
const TESTS = Object.fromEntries(RULES.map(([kind, , answers]) => (
  [kind, Object.fromEntries(answers.map(([name, , fits]) => [name, fits]))])));

/** Add the groups that fill themselves to `groups` of each game. For installed games only.
    `chosen` is what a game is in without them: its moods, and what it was added to by hand. By
    hand always wins over a rule. */
export function fillGroups(games, groups) {
  const filling = groups.filter((group) => group.rules);
  if (!filling.length) return;
  const rulesOf = new Map(filling.map(({ name, rules }) => [name, rules]));
  const now = Date.now() / 1000;
  for (const game of games) {
    const known = new Map();
    const isIn = (name) => {
      if (!known.has(name)) {
        known.set(name, false);   // the server allows no circles. If there is one, it ends here
        known.set(name, game.chosen.includes(name)
          || (rulesOf.has(name) && !game.leftOut.includes(name) && fits(rulesOf.get(name))));
      }
      return known.get(name);
    };
    const fits = ({ groups: from, ...rules }) => {
      const kinds = Object.entries(rules);
      return Boolean(from || kinds.length) && (!from || from.some(isIn))
        && kinds.every(([kind, answer]) => TESTS[kind][answer](game, now));
    };
    game.groups = [...game.chosen,
      ...filling.map(({ name }) => name).filter((name) => !game.chosen.includes(name) && isIn(name))];
  }
}
