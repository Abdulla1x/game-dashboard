// The screen to choose the rules of a group on, and the ways to make a group that fills itself.

import { forgetByHand, makeGroup, setRules, stopFilling } from "./changes.js";
import { View } from "./engine.js";
import { CHECK } from "./icons.js";
import { countOf, detailsOf, gamesOf, groupName, library } from "./library.js";
import { choice, openMenu } from "./menus.js";
import { back, open, openGroup } from "./navigate.js";
import { RULES } from "./rules.js";
import { grid, title } from "./screens.js";
import { size } from "./sizes.js";
import { play } from "./sounds.js";
import { askName } from "./typing.js";

const ANY = ["", "Any"];

/** Whether `name` takes games from `goal`, directly or through others. */
const leadsTo = (name, goal) => name === goal
  || (detailsOf(name)?.rules?.groups || []).some((from) => leadsTo(from, goal));

/** The rules in the server's order, without the ones that take any game. */
function changed(rules, kind, answer) {
  const next = { ...rules, [kind]: answer };
  return Object.fromEntries(["groups", ...RULES.map(([name]) => name)]
    .filter((name) => next[name]).map((name) => [name, next[name]]));
}

function sources(rules) {
  const { groups } = rules;
  if (!groups) return "Any";
  if (!groups.length) return "Deleted, so none fit";
  return groups.length > 2 ? `${groups.length} groups` : groups.join(", ");
}

function chooseSources(group) {
  const rules = () => detailsOf(group)?.rules || {};
  openMenu("From groups", () => {
    const from = rules().groups || [];
    const set = (groups) => {
      play(groups.length > from.length ? "add" : "remove");
      setRules(group, changed(rules(), "groups", groups.length ? groups : null));
    };
    return [
      { key: "\tany", title: "Any game", ticked: !rules().groups, press: () => set([]) },
      ...library.groups.filter(({ name }) => !leadsTo(name, group)).map(({ name }) => ({
        key: name, group: name, title: name, ticked: from.includes(name),
        press: () => set(from.includes(name) ? from.filter((other) => other !== name) : [...from, name]),
      })),
    ];
  });
}

/** How many games were added and taken out by hand, in words. */
function byHand(group) {
  const all = [...library.games, ...library.hidden];
  const added = all.filter((g) => g.chosen.includes(group)).length;
  const out = all.filter((g) => g.leftOut.includes(group)).length;
  return [added && `${added} added`, out && `${out} taken out`].filter(Boolean).join(", ");
}

function rulesScreen(view) {
  const { group } = view;
  const { layout, margin } = size;
  const { rules } = detailsOf(group) || {};
  const games = gamesOf(group);
  title(view, `Rules for ${groupName(group)}`,
    games.length || Object.keys(rules || {}).length ? countOf(games.length) : "Choose a rule", group);

  const askOnce = (key, act) => () => {
    if (view.sure !== key) {
      view.sure = key;
      view.layOut();
      return;
    }
    view.sure = null;
    play("remove");
    act();
  };
  const hand = byHand(group);
  const rows = [
    ["groups", "From groups", { value: sources(rules || {}), press: () => chooseSources(group) }],
    ...RULES.map(([kind, name, answers]) => [kind, name, choice([ANY, ...answers], rules?.[kind] || "",
      (answer) => {
        play("open");
        setRules(group, changed(rules, kind, answer));
      })]),
    rules && hand && ["hand", view.sure === "hand" ? "Sure? Forget these" : "By hand", {
      value: hand, press: askOnce("hand", () => forgetByHand(group)) }],
    rules && ["stop", view.sure === "stop" ? "Sure? Stop filling" : "Stop filling by itself", {
      value: `Keeps ${countOf(games.length)}`, press: askOnce("stop", () => {
        stopFilling(group);
        back();
      }) }],
  ].filter(Boolean);
  let y = layout.top + layout.title;
  rows.forEach(([key, name, row], i) => {
    const band = view.band(y, layout.row, { key: `rule ${key}`, toTop: i < 3, roomAbove: 180, roomBelow: 60, after: 60 });
    view.add(band, `rule:${key}`, "row", margin, layout.rows,
      { title: name, look: `${name}${row.value}`, ...row });
    y += layout.row + 8;
  });
  view.first = "rule:groups";
  grid(view, games, y + 40);
}

export function openRules(group) {
  const view = new View("rules", rulesScreen);
  view.group = group;
  view.onSelect = (tile) => {
    if (!view.sure || tile.key === `rule:${view.sure}`) return;
    view.sure = null;
    queueMicrotask(() => view.layOut());   // not in the middle of selecting
  };
  open(view);
}

// -- making one ---------------------------------------------------------------

const LONGEST = 40;   // the server's limit for a name

/** "Story + Survival", or nothing when that is too long for a name. */
function joined(names) {
  const name = names.join(" + ");
  return name.length > LONGEST ? "" : name;
}

/** One group that shows the games of several, also the ones they get later. */
export function combineGroups() {
  let from = [];
  const view = openMenu("Combine groups", () => [
    { key: "\tdone", icon: CHECK, dim: from.length < 2,
      title: from.length < 2 ? "Tick two or more" : `Combine ${from.length} groups`,
      press: () => {
        if (from.length < 2) return;
        back();
        askName("Name the new group", joined(from), async (typed) => {
          const name = await makeGroup(typed, { groups: from });
          return name && (() => openGroup(name));
        });
      } },
    ...library.groups.map(({ name }, i) => ({
      key: name, group: name, title: name, start: i === 0, ticked: from.includes(name),
      press: () => {
        const on = !from.includes(name);
        play(on ? "add" : "remove");
        from = on ? [...from, name] : from.filter((other) => other !== name);
        view.layOut();
      },
    })),
  ]);
}

export const groupByRules = () => askName("Name the new group", "", async (typed) => {
  const name = await makeGroup(typed, {});
  return name && (() => openRules(name));
});
