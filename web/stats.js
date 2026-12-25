// Stats: what was played most, how much over time and when, and what lies around. The server
// adds everything up (playstats.py). This file only draws it, and says what is not known.

import { ask, sentence } from "./ask.js";
import { message } from "./bar.js";
import { View } from "./engine.js";
import { escaped } from "./html.js";
import { CLOCK, NEXT } from "./icons.js";
import { LYING, countOf, duration, gameOf, gamesOf, hours, library, playedLine } from "./library.js";
import { openMenu } from "./menus.js";
import { back, drawAgain, open, openGame, openList } from "./navigate.js";
import { cover, heading, title } from "./screens.js";
import { LARGE, chosen, size } from "./sizes.js";
import { play } from "./sounds.js";
import { openYear } from "./year.js";

const TOP = 5;          // games in the ranking before "Show all"
const SHELF = 20;       // covers that lie around, before "Open all"
const HALVES_APART = 60;
const LEAST_FOR_A_YEAR = 3600;   // seconds. Less is not worth a summary

/** The last answer of /api/stats, or null before the first one. */
export let known = null;
let shownBefore = "";
let asking = null;

/** Called when there is time and when a screen of numbers opens, so opening only draws. */
export function askStats() {
  asking ||= ask("/api/stats").then(({ said, problem }) => {
    asking = null;
    if (problem) {
      if (!known) message(sentence(problem));
      return;
    }
    const text = JSON.stringify(said);
    if (text === shownBefore) return;
    shownBefore = text;
    known = said;
    drawAgain(["stats", "year"]);
  });
  return asking;
}

// -- words ----------------------------------------------------------------

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December"];
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const dateOf = (day) => {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
};
const yearNow = () => known.today.slice(0, 4);

/** "2026-09-08" as "8 September", with the year when it is another one or was asked for. */
export function dayName(day, withYear = false) {
  const date = dateOf(day);
  const year = withYear || !day.startsWith(yearNow()) ? ` ${date.getFullYear()}` : "";
  return `${date.getDate()} ${MONTHS[date.getMonth()]}${year}`;
}
export const weekday = (day) => WEEKDAYS[(dateOf(day).getDay() + 6) % 7];

const monthName = (key) => `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`;

/** "18 August to 5 January 2027", with as little said twice as possible. */
export function range({ from, to }) {
  if (from === to) return dayName(from, true);
  const first = from.slice(0, 7) === to.slice(0, 7) ? dateOf(from).getDate()
    : from.slice(0, 4) === to.slice(0, 4) ? dayName(from, true).slice(0, -5) : dayName(from, true);
  return `${first} to ${dayName(to, true)}`;
}

const periodName = (key) => ({ 7: "Last 7 days", 30: "Last 30 days", all: "All time" }[key]
  || (key.includes("-") ? monthName(key) : key));

/** The last day on which not every game was counted. */
function lastPartlyDay() {
  const day = dateOf(known.everyGameSince);
  day.setDate(day.getDate() - 1);
  return `${day.getDate()} ${MONTHS[day.getMonth()]} ${day.getFullYear()}`;
}
export const partlyLine = () => (
  `Until ${lastPartlyDay()} only games started from the dashboard were counted.`);

/** Hours in words, also for very little. */
export const played = (seconds) => hours({ seconds }) || (seconds ? "Under 6 minutes" : "Nothing");

/** The number on a bar. */
const short = (seconds) => {
  const value = seconds / 3600;
  if (!seconds) return "0";
  return value < 0.05 ? "<0.1" : value.toLocaleString("en", { maximumFractionDigits: value < 100 ? 1 : 0 });
};

/** What a game in an answer is called. One that is gone may have left no name. */
export const nameOf = (id) => gameOf(id)?.name || known.gone[id] || "Removed game";

/** Its page, or a word on why there is none. */
export function openPlayed(id) {
  const game = gameOf(id);
  if (game) openGame(game);
  else message("This game is not in the library any more.");
}

// -- bars -------------------------------------------------------------------

export const PARTS = Array.from({ length: 8 }, (_, i) => `${i * 3}\u2013${i * 3 + 3}`);

export const LEGEND = `<div class="legend"><span><i class="full"></i>Every game</span>
  <span><i class="partly"></i>Only started from the dashboard</span></div>`;

/** Whether a chart has both kinds of counting in it, so that its two colours need a word. */
export const isMixed = (bars) => bars.some((b) => b.partly > 0) && bars.some((b) => b.seconds > (b.partly || 0));

/** What the bars of a period are called: short below them, and in full. */
export function named(bars) {
  return bars.map((bar) => (bar.key.length === 7
    ? { ...bar, label: MONTHS[Number(bar.key.slice(5)) - 1].slice(0, 3), full: monthName(bar.key) }
    : { ...bar, label: bars.length > 7 ? String(Number(bar.key.slice(8)))
      : `${weekday(bar.key).slice(0, 3)} ${Number(bar.key.slice(8))}`,
    full: `${weekday(bar.key)} ${dayName(bar.key).replace(/ \d{4}$/, "")}` }));
}

/** Bars side by side from x on, over a width. They share one scale. */
export function addBars(view, band, prefix, bars, x, width, press) {
  const most = Math.max(...bars.map((bar) => bar.seconds || 0), 1);
  const slot = width / bars.length;
  const gap = Math.min(24, slot * 0.16);
  const read = chosen().text === "large" ? LARGE : 1;
  bars.forEach((bar, i) => {
    const { seconds = 0, partly = 0 } = bar;
    view.add(band, `${prefix}:${bar.key}`, "bar", x + i * slot + gap / 2, slot - gap, {
      label: bar.label, value: bar.is === "counted" ? short(seconds) : "",
      name: `${bar.full}: ${sayBar(bar)}`, says: `${bar.full}: ${sayBar(bar)}`,
      share: seconds / most, partly: seconds ? partly / seconds : 0,
      narrow: slot < 68 * read, look: `${bar.label} ${bar.is} ${seconds} ${partly} ${most} ${slot}`,
      press: () => press(bar),
    });
  });
}

const sayBar = ({ is, seconds }) => (
  { before: "not counted yet", after: "still to come" }[is] || played(seconds).toLowerCase());

/** A heading says what the selected bar stands for. Without one it says `note`. */
function chartHeading(text, note, mixed = false) {
  return heading(text, note || " ", null, "section").replace("<small>", '<small class="says">')
    + (mixed ? LEGEND : "");
}

function saySelected(view, tile) {
  for (const band of view.bands) {
    if (!band.notes || !band.extra) continue;
    band.extra.querySelectorAll(".says").forEach((el, i) => {
      const says = tile?.band === band && tile.half === i ? tile.says : band.notes[i];
      if (el.textContent !== says) el.textContent = says;
    });
  }
}

// -- the screen -----------------------------------------------------------------

/** The largest numbers. They are only words, and they stand where the screen opens. */
function figures(period, key) {
  const { longest, busiest } = period;
  const list = key === "all" ? [
    [played(period.seconds), `in ${countOf(period.games.length)}`],
  ] : [
    [played(period.seconds), `in ${countOf(period.games.length)}`],
    [countOf(period.days, "day"), "with a game"],
    longest && [duration(longest.end - longest.start).replace(/ 0 min$/, ""), `longest session, ${nameOf(longest.id)}`],
    period.days > 1 && [played(busiest.seconds), `busiest day, ${dayName(busiest.day)}`],
  ].filter(Boolean);
  return `<dl class="figures">${list.map(([value, about]) => (
    `<div><dd>${escaped(value)}</dd><dt>${escaped(about)}</dt></div>`)).join("")}</dl>`;
}

export const plural = (n) => `${n} ${n === 1 ? "session" : "sessions"}`;

/** Rows with a cover, a bar and the hours. */
function ranking(view, period, y, isAll) {
  const { layout, margin } = size;
  const { games } = period;
  const shown = view.showAll ? games : games.slice(0, TOP);
  shown.forEach(({ id, seconds, partly = 0, sessions }, i) => {
    const game = gameOf(id);
    const band = view.band(y, layout.row, {
      key: `score ${i}`, roomAbove: i ? 60 : layout.shelf.heading + 26, roomBelow: 40,
      html: i ? "" : heading("Most played", isAll ? "with the hours Steam knows about" : "", null, "section")
        + (isMixed(shown) ? LEGEND : ""),
    });
    const about = sessions ? plural(sessions) : "";
    view.add(band, `score:${id}`, "score", margin, layout.content, {
      game, title: nameOf(id), value: played(seconds), about, undated: isAll,
      share: seconds / games[0].seconds, partly: partly / seconds,
      look: `${game?.look} ${nameOf(id)} ${seconds} ${partly} ${about} ${games[0].seconds}`,
      press: () => openPlayed(id),
    });
    y += layout.row + 12;
  });
  if (games.length > TOP) {
    const band = view.band(y, layout.row, { key: "more", roomAbove: 60, roomBelow: 40 });
    const text = view.showAll ? "Show fewer" : `Show all ${games.length}`;
    view.add(band, "stats:more", "button", margin, layout.start, { title: text, look: text,
      press: () => {
        view.showAll = !view.showAll;
        play("open");
        view.layOut();
      } });
    y += layout.row + 12;
  }
  return y - 12 + layout.shelf.after;
}

/** Hours for each day or month, and what a press on one opens. */
function overTime(view, period, key, y) {
  const { layout, margin } = size;
  const bars = named(period.bars);
  const isYear = bars[0].key.length === 7;
  const note = bars[0].is === "before" ? `Counted since ${dayName(known.since, true)}` : "";
  const band = view.band(y, layout.chart, {
    key: `bars ${key}`, roomAbove: layout.shelf.heading + 26, roomBelow: 40, notes: [note],
    html: chartHeading(isYear ? "Hours per month" : "Hours per day", note, isMixed(bars)),
  });
  addBars(view, band, "bar", bars, margin, layout.content, (bar) => {
    if (!bar.seconds) message(`${bar.full}: ${sayBar(bar)}.`);
    else if (isYear) openStats(bar.key);
    else openDay(bar);
  });
  band.tiles.forEach((tile) => { tile.half = 0; });
  return y + layout.chart + layout.shelf.after;
}

function openDay({ key, full }) {
  openMenu(full, () => (known.days[key] || []).map(([id, seconds]) => ({
    key: id, title: nameOf(id), value: played(seconds), press: () => { back(); openPlayed(id); },
  })));
}

/** Weekdays on the left and the times of day on the right. */
function whenPlayed(view, period, key, y) {
  const { layout, margin } = size;
  const half = (layout.content - HALVES_APART) / 2;
  const right = margin + half + HALVES_APART;
  const counted = (list, label, full) => list.map((sum, i) => (
    { ...sum, is: "counted", key: String(i), label: label[i], full: full(label[i], i) }));
  const days = counted(period.weekdays, WEEKDAYS.map((d) => d.slice(0, 3)), (_, i) => `${WEEKDAYS[i]}s`);
  const parts = counted(period.parts, PARTS, (label) => `${label.replace("\u2013", ":00 to ")}:00`);
  const band = view.band(y, layout.chart, {
    key: `when ${key}`, roomAbove: layout.shelf.heading + 26, roomBelow: 40, notes: [" ", " "],
    html: chartHeading("Weekdays", "")
      + `<div class="half" style="left:${right}px">${chartHeading("Time of day", "")}</div>`,
  });
  const say = ({ full, seconds }) => message(
    `${full}: ${played(seconds).toLowerCase()}, ${Math.round((100 * seconds) / period.seconds)}% of these hours.`);
  addBars(view, band, "weekday", days, margin, half, say);
  addBars(view, band, "part", parts, right, half, say);
  band.tiles.forEach((tile) => { tile.half = tile.key.startsWith("part") ? 1 : 0; });
  return y + layout.chart + layout.shelf.after;
}

/** Installed games nobody has touched for a while. This is about now, not about the period. */
function lyingAround(view, y) {
  const { layout, margin } = size;
  const games = gamesOf(LYING);
  if (!games.length) return;
  const { cover: tile, shelf } = layout;
  const band = view.band(y, tile.height, { key: "lying", roomAbove: shelf.heading + 26,
    html: heading("Left lying around",
      `${countOf(games.length)} not played for three months, as far as this PC knows`, null, "section apart") });
  let x = margin;
  for (const game of games.slice(0, SHELF)) {
    cover(view, band, "lying", game, x, tile.width);
    x += tile.width + tile.gap;
  }
  view.add(band, "lying:all", "group", x, shelf.openGroup, { icon: NEXT, tall: true, title: "Open all",
    line: countOf(games.length), look: `${games.length}`, press: () => openList(LYING) });
}

/** The year whose summary is offered here. In January that is the one that has just ended. */
function yearFor(period) {
  const now = Number(yearNow());
  const own = /^\d{4}/.test(period) ? Number(period.slice(0, 4)) : 0;
  const isJanuary = known.today.slice(5, 7) === "01";
  const order = own && !(own === now && isJanuary) ? [own] : isJanuary ? [now - 1, now] : [now, now - 1];
  return order.find((year) => known.periods[year]?.seconds >= LEAST_FOR_A_YEAR);
}

const isThere = (period) => Boolean(period && known.periods[period]);

function stats(view) {
  const { layout, margin } = size;
  view.first = null;
  if (!known) {
    title(view, "Stats", "Loading");
    return;
  }
  if (!isThere(view.period)) {   // none was asked for, or it is gone. A new year says little yet
    const first = known.today.slice(5, 7) === "01" ? "30" : yearNow();
    view.period = isThere(first) ? first : known.choices[0];
  }
  const key = view.period;
  let y = layout.top + layout.title;
  if (!key) {
    title(view, "Stats", "Nothing counted yet");
    view.band(y, 0, { key: "words", html: `<p class="words">Play a game, however you start it, and it is
      counted while the dashboard is running. A session shows up here once it has ended.</p>` });
    lyingAround(view, y + 190);
    return;
  }
  const period = known.periods[key];
  const isAll = key === "all";
  title(view, "Stats", isAll ? "All time" : range(period));

  const filters = view.band(y, layout.filter, { key: "filters", toTop: true, after: 40 });
  view.add(filters, "stats:period", "filter", margin, layout.filters[0], {
    title: "Period", value: periodName(key), look: key, press: () => choosePeriod(view) });
  view.first = "stats:period";
  const year = yearFor(key);
  if (year) {
    view.add(filters, "stats:year", "filter", margin + layout.filters[0] + layout.gap, layout.buttons[0], {
      value: `Your ${year}`, look: `${year}`, press: () => openYear(year) });
  }
  y += layout.filter + 30;
  const line = isAll ? "Steam's total for a game has no dates, so it is only here and there are no charts for it."
    : period.partly ? partlyLine() : "";
  if (line) {
    view.band(y, 0, { key: "words", html: `<div class="words line">${escaped(line)}</div>` });
    y += layout.line;
  }
  view.band(y, 0, { key: "figures", html: figures(period, key) });
  y += layout.figures + layout.shelf.heading;

  y = ranking(view, period, y, isAll);
  if (!isAll) {
    y = overTime(view, period, key, y);
    if (key !== "7") y = whenPlayed(view, period, key, y);   // a week has each weekday once
  }
  lyingAround(view, y);
}

function choosePeriod(view) {
  openMenu("Period", () => known.choices.map((key) => ({
    key, title: periodName(key), ticked: key === view.period, icon: CLOCK,
    value: hours(known.periods[key]),
    press: () => {
      view.period = key;
      view.showAll = false;
      view.restart();
      play("open");
      back();
    },
  })));
}

let rehearsed = false;

/** Draw it once where nobody sees it. The first time costs the browser three times as much as
    later ones, and this way that is not the first press. It loads the covers, too. */
export function rehearseStats() {
  if (rehearsed || !known) return;
  rehearsed = true;
  const view = new View("stats", stats);
  view.el.style.visibility = "hidden";
  view.el.classList.add("under");   // it is not the screen a screen reader should read
  document.getElementById("views").prepend(view.el);
  view.refresh();
  view.el.getBoundingClientRect();
  setTimeout(() => {
    clearTimeout(view.trimming);
    view.el.remove();
  }, 0);
}

/** On this year, or on the period that is given: a month is opened from its year. */
export function openStats(period = null) {
  const view = new View("stats", stats);
  view.period = period;
  view.onSelect = (tile) => saySelected(view, tile);
  open(view);
  askStats();
}

