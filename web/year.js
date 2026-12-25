// Your year: a few pages to step through, with what the sessions of one year say. It uses the
// same numbers as Stats. A page that has too little to go on is left out.

import { message } from "./bar.js";
import { View } from "./engine.js";
import { escaped } from "./html.js";
import { NEXT, PREVIOUS } from "./icons.js";
import { countOf, duration, gameOf } from "./library.js";
import { turnIn } from "./motion.js";
import { goBack, open, openGame } from "./navigate.js";
import { size } from "./sizes.js";
import { play } from "./sounds.js";
import {
  LEGEND, PARTS, WEEKDAYS, addBars, dayName, isMixed, known, nameOf, named, openStats, partlyLine,
  played, plural, range, weekday,
} from "./stats.js";
import { logoBox, makeTile, setImage } from "./tiles.js";

const TOP = 5;
const LEAST_SESSIONS = 10;   // before "when you play" means anything
const BUTTON = 84;
const LONG_NAME = 36;
const NUMBERS = ["", "", "two", "three", "four", "five"];

const FRAME = `<div class="scenes"></div><div class="leaf" role="status"></div>
  <div class="turns"><button data-turn="-1" aria-label="Previous page">${PREVIOUS}</button>
    <i class="dots"></i><button data-turn="1" aria-label="Next page">${NEXT}</button></div>`;

// -- parts of a page --------------------------------------------------------

const label = (text) => `<p class="label">${escaped(text)}</p>`;
const line = (text) => `<p class="line">${escaped(text)}</p>`;
const headline = (text) => `<h2>${escaped(text)}</h2>`;

/** A game's logo, or its name. */
function nameplate(id) {
  const game = gameOf(id);
  const name = nameOf(id);
  if (!game?.logo) return `<h2 class="${name.length > LONG_NAME ? "long" : ""}">${escaped(name)}</h2>`;
  const [w, h] = logoBox(game.logoSize, size.layout.content * 0.45, size.layout.year.logo);
  return `<img class="logo" alt="${escaped(name)}" src="${escaped(game.logo)}"
    style="width:${w}px;height:${h}px" draggable="false">`;
}

/** Bars as in Stats, only to look at: every one of them has its number on it. */
function chart(bars, width) {
  const box = document.createElement("div");
  box.className = "chart";
  box.style.width = `${width}px`;
  const place = { add: (band, key, type, x, wide, options) => {
    const el = makeTile({ type, ...options });
    el.classList.add("tile");
    el.setAttribute("role", "img");
    Object.assign(el.style, { left: `${x}px`, width: `${wide}px` });
    box.append(el);
  } };
  addBars(place, null, "", bars, 0, width);
  return box.outerHTML;
}

const clock = (time) => new Date(time * 1000)
  .toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const dayOf = (time) => {
  const date = new Date(time * 1000);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, "0")).join("-");
};

/** "Sunday 5 July, from 14:03 to 21:02" */
function whenWas({ start, end }) {
  const day = dayOf(start);
  const later = dayOf(end) === day ? "" : " the next day";
  return `${weekday(day)} ${shortDay(day)}, from ${clock(start)} to ${clock(end)}${later}`;
}
const shortDay = (day) => dayName(day, true).slice(0, -5);   // the year is on the first page

/** The largest of a list, or nothing when several are the largest. */
function largest(list) {
  const most = Math.max(...list.map(({ seconds }) => seconds));
  const at = list.findIndex(({ seconds }) => seconds === most);
  return list.filter(({ seconds }) => seconds === most).length === 1 ? at : -1;
}

/** Covers of all these games, as large as they can be in the room there is. */
function wall(games, width, height) {
  const gap = 12;
  let columns = 1;
  let wide = 0;
  for (; columns <= games.length; columns += 1) {
    wide = Math.min(200, (width - (columns - 1) * gap) / columns);
    const rows = Math.ceil(games.length / columns);
    if (rows * (wide * 1.5 + gap) - gap <= height) break;
  }
  return `<div class="wall" style="--wide:${Math.floor(wide)}px;--columns:${columns}">${games.map((game) => (
    `<img alt="${escaped(game.name)}" src="${escaped(game.cover)}" style="background:${game.average}"
      decoding="async" draggable="false">`)).join("")}</div>`;
}

// -- the pages ----------------------------------------------------------------

/** Every page there is enough for: { key, id of a game whose art is behind it, html, button }. */
function pagesOf(year) {
  const period = known.periods[year];
  if (!period) {
    return [{ key: "nothing", html: headline("Nothing is counted in this year any more"), button: DONE }];
  }
  const { games, longest, busiest, sessions } = period;
  const { content, year: { room } } = size.layout;
  const inStats = { title: "Open in Stats", press: () => openStats(year) };
  const pageOf = (id) => (gameOf(id)
    ? { title: "Open its page", press: () => openGame(gameOf(id)) } : NEXT_PAGE);
  const soFar = period.to === known.today && !known.today.endsWith("-12-31") ? ", so far" : "";
  const pages = [];

  pages.push({ key: "start", button: NEXT_PAGE, html: `${label("Your")}
    <h2 class="huge">${year}</h2>${line(range(period) + soFar)}
    <p class="line strong">${escaped(`${played(period.seconds)} in ${countOf(games.length)}, on ${countOf(period.days, "day")}`)}</p>` });

  const [first] = games;
  pages.push({ key: "most", id: first.id, button: pageOf(first.id),
    html: label("Most played") + nameplate(first.id)
      + line(`${played(first.seconds)} in ${plural(first.sessions)}, on ${countOf(first.days, "day")}`) });

  const top = games.slice(0, TOP);
  if (top.length > 1) {
    const wide = Math.floor(Math.min((content - (TOP - 1) * 36) / TOP, (size.height - 460) / 1.5));
    pages.push({ key: "top", button: inStats, html: `${headline(`Your top ${NUMBERS[top.length]}`)}
      <ol class="top" style="--wide:${wide}px">${top.map(({ id, seconds }) => {
    const game = gameOf(id);
    return `<li><img alt="" src="${escaped(game?.cover || "")}" style="${game ? `background:${game.average}` : "visibility:hidden"}"
      draggable="false"><b>${escaped(nameOf(id))}</b><small>${escaped(played(seconds))}</small></li>`;
  }).join("")}</ol>` });
  }

  const months = named(period.bars);
  if (months.filter((bar) => bar.seconds).length > 1) {
    pages.push({ key: "months", button: inStats,
      html: `<div class="above">${headline("Month by month")}${isMixed(months) ? LEGEND : ""}</div>
        ${chart(months, content)}
        ${line(`Busiest day: ${weekday(busiest.day)} ${shortDay(busiest.day)}, ${played(busiest.seconds).toLowerCase()}`)}` });
  }

  if (longest) {
    pages.push({ key: "longest", id: longest.id, button: pageOf(longest.id),
      html: label("Longest session") + nameplate(longest.id)
        + `<p class="line strong">${duration(longest.end - longest.start).replace(/ 0 min$/, "")}</p>`
        + line(whenWas(longest)) });
  }

  const [day, part] = [largest(period.weekdays), largest(period.parts)];
  if (sessions >= LEAST_SESSIONS && day >= 0 && part >= 0) {
    const half = (content - 100) / 2;
    const bars = (list, names) => list.map((sum, i) => (
      { ...sum, is: "counted", key: String(i), label: names[i], full: names[i] }));
    const share = (sum) => `${played(sum.seconds)}, ${Math.round((100 * sum.seconds) / period.seconds)}% of your hours`;
    const [days, parts] = [bars(period.weekdays, WEEKDAYS.map((d) => d.slice(0, 3))), bars(period.parts, PARTS)];
    pages.push({ key: "when", button: inStats, html: `<div class="above">${label("Your busiest weekday and time of day")}
        ${isMixed([...days, ...parts]) ? LEGEND : ""}</div><div class="halves">
      <div>${headline(`${WEEKDAYS[day]}s`)}${line(share(period.weekdays[day]))}${chart(days, half)}</div>
      <div>${headline(PARTS[part].replace("\u2013", ":00 to ").concat(":00"))}${line(share(period.parts[part]))}${chart(parts, half)}</div></div>` });
  }

  const here = games.map(({ id }) => gameOf(id)).filter(Boolean);
  const facts = [
    period.from !== `${year}-01-01` && `Nothing was counted before ${dayName(period.from, true)}.`,
    period.partly && partlyLine(),
    "Steam's own totals have no dates, so they are not in here.",
    "Launchers, tools and hidden games are left out.",
  ].filter(Boolean);
  pages.push({ key: "counted", button: DONE, html: `${headline("What is counted")}
    <ul>${facts.map((fact) => `<li>${escaped(fact)}</li>`).join("")}</ul>
    ${wall(here, content, size.height - room - facts.length * 46)}` });
  return pages;
}

const NEXT_PAGE = { title: "Next", press: (view) => turn(view, 1) };
const DONE = { title: "Done", press: () => goBack() };

// -- the screen -----------------------------------------------------------------

/** The art of the pages that have some. Every picture stays, so turning a page only fades. */
function drawScenes(view, pages, page) {
  const scenes = view.el.querySelector(".scenes");
  for (const id of new Set(pages.map((p) => p.id).filter((id) => gameOf(id)))) {
    let img = view.scenes.get(id);
    if (!img) {
      img = new Image();
      img.alt = "";
      img.draggable = false;
      view.scenes.set(id, img);
      scenes.append(img);
    }
    const game = gameOf(id);
    setImage(img, game.wide || game.scene || game.cover);
    img.style.objectPosition = game.wide ? `${game.focus}% 25%` : "50% 22%";
    img.classList.toggle("only-cover", !game.wide && !game.scene);
  }
  view.scenes.forEach((img, id) => img.classList.toggle("on", id === page.id));
  scenes.classList.toggle("on", view.scenes.has(page.id));
}

function yearPage(view) {
  if (!known) return;
  const { layout, margin } = size;
  const pages = pagesOf(view.year);
  view.pages = pages.map(({ key }) => key);
  if (!view.pages.includes(view.page)) view.page = view.pages[Math.min(view.at, pages.length - 1)];
  view.at = view.pages.indexOf(view.page);
  const page = pages[view.at];

  const leaf = view.el.querySelector(".leaf");
  if (view.shownLeaf !== page.html) {
    view.shownLeaf = page.html;
    leaf.innerHTML = page.html;
    leaf.dataset.page = page.key;
  }
  drawScenes(view, pages, page);

  const dots = pages.map((_, i) => `<button data-page="${i}" class="${i === view.at ? "on" : ""}"
    aria-label="Page ${i + 1} of ${pages.length}"></button>`).join("");
  if (view.shownDots !== dots) {
    view.shownDots = dots;
    view.el.querySelector(".dots").innerHTML = dots;
    const [before, after] = view.el.querySelectorAll("[data-turn]");
    before.disabled = view.at === 0;
    after.disabled = view.at === pages.length - 1;
  }

  const band = view.band(size.height - 56 - BUTTON, BUTTON, { key: "year", toTop: true, after: 0 });
  view.add(band, "year:button", "command", margin, layout.start, {
    title: page.button.title, look: `${page.button.title} ${layout.name}`,
    press: () => page.button.press(view),
    adjust: (step, held) => { if (!held) turn(view, step); } });
  view.first = "year:button";
}

/** The next or previous page. It ends whatever is still moving. */
function turn(view, step) { goToPage(view, view.at + step); }

function goToPage(view, at) {
  if (at === view.at || !view.pages[at]) return;
  const step = Math.sign(at - view.at);
  view.page = view.pages[at];
  view.at = at;
  play("passing");
  view.layOut();
  turnIn(view, view.el.querySelector(".leaf"), step);
}

/** Load the pictures of all pages, so that none of them appears late. */
function loadAhead(view) {
  view.ahead = (known.periods[view.year]?.games || []).map(({ id }) => gameOf(id)).filter(Boolean)
    .map((game, i) => [game.cover, i === 0 && game.logo].filter(Boolean).map((address) => {
      const img = new Image();
      img.decoding = "async";
      img.src = address;
      return img;
    }));
}

export function openYear(year) {
  if (!known?.periods[year]) {
    message(`Nothing was counted in ${year}.`);
    return;
  }
  const view = new View("year", yearPage, { frame: FRAME });
  Object.assign(view, { year: String(year), at: 0, page: "start", scenes: new Map(),
    turn: (step) => turn(view, step), goToPage: (at) => goToPage(view, at) });
  open(view);
  requestIdleCallback(() => loadAhead(view), { timeout: 500 });
}
