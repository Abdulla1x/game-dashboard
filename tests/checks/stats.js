// Stats: the numbers are the server's, every one can be reached, and what is not known is said.

import { LYING, gameOf, gamesOf } from "/library.js";
import { goHome, topView } from "/navigate.js";
import { askStats, known, openStats } from "/stats.js";
import { change, DUALSENSE, frames, keyDown, keyUp, plugIn, press, push, STATS_SCREENS, until, wait, YEAR_SCREENS } from "./tools.js";
import { everySize } from "./moving.js";
import { openYear } from "/year.js";

const said = () => document.getElementById("message").textContent;
const part = (selector) => topView().el.querySelector(selector)?.textContent.replace(/\s+/g, " ").trim() ?? null;
const tile = (key) => topView().tiles.get(key);
const keys = (prefix) => [...topView().tiles.keys()].filter((key) => key.startsWith(prefix));
const bandOf = (key) => tile(key).band;
const says = (key) => bandOf(key).extra.querySelectorAll(".says")[tile(key).half].textContent;

export const statsEverySize = () => everySize(STATS_SCREENS);

/** What stands on the page of a year, a month, a day and all time. */
export async function statsNumbers() {
  await askStats();
  goHome();
  topView().goTo("action:stats");
  press("Enter");
  const out = { opens: [topView().name, topView().period, topView().selected.key] };
  out.choices = known.choices;

  // From the period to a year, with the keys.
  press("Enter");
  topView().goTo("menu:2026");
  press("Enter");
  await frames(2);
  const year = known.periods["2026"];
  out.year = [topView().name, part(".heading.large"), part(".words"), part(".figures"), tile("stats:year").value];
  const games = keys("score:").map((key) => tile(key));
  out.ranking = [games.length, games[0].title, games[0].value, games[0].about, tile("stats:more").title];
  out.sameHours = games.every((t, i) => t.game === gameOf(year.games[i].id));
  topView().goTo("stats:more");
  press("Enter");
  out.all = [keys("score:").length === year.games.length, tile("stats:more").title];
  topView().goTo("score:folder:T--gone");
  await frames(2);
  out.gone = [tile("score:folder:T--gone").title, topView().selected.el.querySelector("img").style.visibility];
  press("Enter");
  out.gone.push(topView().name, said());
  topView().goTo("score:folder:A--600");
  out.launcher = topView().selected.key !== "score:folder:A--600";

  // Bars: months that were not counted, one with both kinds of counting, and what is said of them.
  topView().goTo("bar:2026-02");
  await frames(2);
  out.before = [says("bar:2026-02"), tile("bar:2026-02").value];
  press("Enter");
  out.before.push(topView().name, said());
  topView().goTo("bar:2026-12");
  await frames(2);
  const december = topView().selected;
  out.december = [says("bar:2026-12"), december.partly > 0 && december.partly < 1,
    ...["full", "partly"].map((name) => december.el.querySelector(`.${name}`).hidden),
    Boolean(bandOf("bar:2026-12").extra.querySelector(".legend"))];
  topView().goTo("weekday:0");
  await frames(2);
  out.forgets = [says("bar:2026-12"), says("weekday:0").startsWith("Mondays: "), says("part:0").trim()];
  press("Enter");
  out.share = /^Mondays: [\d.]+ hours, \d+% of these hours\.$/.test(said());

  // A month, a day in it, and back to where it was opened.
  topView().goTo("bar:2026-12");
  press("Enter");
  await frames(2);
  out.month = [topView().period, keys("bar:").length, part(".heading.large"), tile("bar:2026-12-30").value];
  topView().goTo("bar:2026-12-30");
  press("Enter");
  await frames(2);
  out.day = [topView().name, part("h2"), topView().tiles.size,
    topView().tiles.get("menu:folder:T--gone").value];
  press("Escape");
  press("Escape");
  out.back = [topView().period, topView().selected.key];

  // A game's page, and back to the same row.
  topView().goTo(`score:${year.games[1].id}`);
  press("Enter");
  out.game = [topView().name, topView().gameId === year.games[1].id];
  press("Escape");
  await until(() => topView().name === "stats");
  out.game.push(topView().selected.key === `score:${year.games[1].id}`);

  topView().goTo("stats:period");
  press("Enter");
  topView().goTo("menu:all");
  press("Enter");
  await frames(2);
  out.allTime = [part(".heading.large"), part(".words"), keys("bar:").length, keys("weekday:").length,
    topView().selected.key];
  goHome();
  openStats("7");
  await frames(2);
  out.week = [keys("bar:").length, tile("bar:2027-01-03").label, keys("weekday:").length, part(".words"),
    Boolean(topView().el.querySelector(".legend"))];

  // What lies around, on the shelf and as a list of its own.
  const lying = gamesOf(LYING);
  const quarter = Date.now() / 1000 - 91 * 86_400;
  out.lying = [lying.every((g) => g.last < quarter), lying.length > 0,
    keys("lying:").length === Math.min(lying.length, 20) + 1];
  topView().goTo("lying:all");
  press("Enter");
  out.lying.push(topView().name, tile("filter:show").value, keys("grid:").length === lying.length);
  press("Escape");
  out.lying.push(topView().name);
  return out;
}

/** With a controller, from Home to a bar. Then the numbers change while the screen is open. */
export async function statsWithAController() {
  await askStats();
  goHome();
  const pad = plugIn(DUALSENSE);
  await push(pad, 0);          // wakes it, and opens the game to continue
  await push(pad, 1);
  await until(() => topView().name === "home");
  topView().goTo("action:pick");
  await push(pad, 15);
  await push(pad, 0);
  const out = { opens: topView().name, seen: [] };
  for (let i = 0; i < 40 && !topView().selected.key.startsWith("bar:"); i += 1) await push(pad, 13);
  out.seen.push(says(topView().selected.key) !== " ");
  const { key, el } = topView().selected;
  const covers = [...topView().tiles.values()].filter((t) => t.type === "score" && t.el).map((t) => t.el);

  const real = window.fetch;
  const next = structuredClone(known);
  const top = next.periods[topView().period].games.find(({ id }) => gameOf(id));
  top.seconds += 36_000;
  window.fetch = (address, options) => (address === "/api/stats"
    ? Promise.resolve(new Response(JSON.stringify(next))) : real(address, options));
  const before = tile(`score:${top.id}`).value;
  await change((games) => { games.find((g) => g.id === top.id).name = "Another name"; });
  await until(() => tile(`score:${top.id}`).value !== before);
  await frames(2);
  out.kept = [topView().selected.key === key, topView().selected.el === el,
    covers.every((row) => row.isConnected)];
  out.renamed = tile(`score:${top.id}`).el.querySelector("b").textContent;
  return out;
}

/** Nothing was ever counted. */
export async function statsOfNothing() {
  await askStats();
  goHome();
  openStats();
  await frames(2);
  return { title: part(".heading.large"), words: part(".words").slice(0, 40), bars: keys("bar:").length,
    choices: known.choices, first: topView().selected?.key.split(":")[0] };
}

// -- your year --------------------------------------------------------------

export const yearEverySize = () => everySize(YEAR_SCREENS);

const leaf = () => topView().el.querySelector(".leaf").innerText.replace(/\s+/g, " ").trim();
const button = () => tile("year:button").title;
const art = () => [...topView().el.querySelectorAll(".scenes img.on")].length;

/** Through all pages with the keys, back with the mouse, and what the button of each one does. */
export async function yearPages() {
  await askStats();
  goHome();
  openStats("2027");                       // in January it is the year before that is offered
  topView().goTo("stats:year");
  press("Enter");
  const view = topView();
  const out = { pages: {}, order: view.pages };
  for (const page of view.pages) {
    await frames(2);
    out.pages[page] = [view.page === page, leaf().slice(0, 150), button(), art()];
    press("ArrowRight");
  }
  out.end = view.page;                     // nothing after the last one

  // One page for each press, however long it is held.
  view.goToPage(1);
  keyDown("ArrowRight");
  await wait(700);
  keyUp("ArrowRight");
  out.held = view.page;
  press("PageDown");
  press("PageDown");
  press("PageUp");
  out.jump = view.page;
  out.sameTile = view.selected.key;

  const click = (selector) => view.el.querySelector(selector).click();
  click("[data-turn='-1']");
  out.mouse = [view.page];
  click("[data-page='6']");
  out.mouse.push(view.page, view.el.querySelector("[data-turn='1']").disabled);
  click("[data-page='0']");
  click("[data-turn='-1']");
  out.mouse.push(view.page);

  // A page of a game or Stats, and back to the same page of the summary.
  view.goToPage(1);
  press("Enter");
  out.game = [topView().name, topView().gameId === known.periods["2026"].games[0].id];
  press("Escape");
  await until(() => topView() === view);
  out.game.push(view.page);
  view.goToPage(3);
  press("Enter");
  out.stats = [topView().name, topView().period];
  press("Escape");
  out.stats.push(topView().name, view.page);
  view.goToPage(6);
  press("Enter");
  out.done = topView().name;
  return out;
}

/** With a controller, with less and with normal motion, and while the numbers change. */
export async function yearWithAController() {
  await askStats();
  goHome();
  const pad = plugIn(DUALSENSE);
  await push(pad, 0);
  await push(pad, 1);
  await until(() => topView().name === "home");
  openYear("2026");
  const view = topView();
  const out = { seen: [view.page] };
  for (const pressed of [5, 5, 15, 4, 14]) {
    await push(pad, pressed);
    out.seen.push(view.page);
  }
  view.turn(1);
  const [animation] = view.el.querySelector(".leaf").getAnimations();
  out.motion = [animation.effect.getTiming().duration, animation.effect.getKeyframes()[0].transform ?? "none"];
  view.turn(-1);
  out.one = view.el.querySelector(".leaf").getAnimations().length;   // the one before it has ended

  const image = view.el.querySelector(".scenes img.on");
  const next = structuredClone(known);
  next.periods["2026"].games[0].seconds += 36_000;
  const real = window.fetch;
  window.fetch = (address, options) => (address === "/api/stats"
    ? Promise.resolve(new Response(JSON.stringify(next))) : real(address, options));
  const before = leaf();
  await askStats();
  await frames(2);
  out.update = [leaf() !== before, view.page, image === view.el.querySelector(".scenes img.on")];
  await push(pad, 1);
  out.back = topView().name;
  return out;
}

/** What there is too little of is left out, and a game that is gone has only its name. */
export async function yearWithLittle() {
  await askStats();
  const next = structuredClone(known);
  const year = next.periods["2026"];
  year.games = [{ id: "folder:T--gone", seconds: 7200, partly: 0, days: 1, sessions: 1 }];
  year.bars.forEach((bar, i) => { Object.assign(bar, { seconds: i === 11 ? 7200 : 0, partly: 0 }); });
  Object.assign(year, { seconds: 7200, days: 1, sessions: 1, partly: false, longest: { ...year.longest, id: "folder:T--gone" } });
  const real = window.fetch;
  let said = next;
  window.fetch = (address, options) => (address === "/api/stats"
    ? Promise.resolve(new Response(JSON.stringify(said))) : real(address, options));
  await askStats();
  goHome();
  openYear("2026");
  const view = topView();
  const out = { pages: view.pages, start: leaf() };
  view.goToPage(1);
  out.gone = [leaf(), button(), art()];
  press("Enter");
  out.then = view.page;

  // The year goes away under it, as when its only game is hidden.
  said = structuredClone(next);
  delete said.periods["2026"];
  await askStats();
  out.nothing = [leaf(), button()];
  press("Enter");
  out.closed = topView().name;
  openYear("2026");
  out.refused = [topView().name, document.getElementById("message").textContent];

  said = structuredClone(next);
  Object.assign(said.periods["2026"], { seconds: 3000 });
  await askStats();
  openStats("2027");
  out.offered = tile("stats:year").value;
  return out;
}

/** The text of a page only fades then. */
export async function yearLessMotion() {
  await askStats();
  openYear("2026");
  topView().turn(1);
  const [animation] = topView().el.querySelector(".leaf").getAnimations();
  const steps = animation.effect.getKeyframes();
  return { asked: matchMedia("(prefers-reduced-motion: reduce)").matches,
    moves: steps.map((step) => step.transform ?? "none"), fades: steps.map((step) => step.opacity) };
}
