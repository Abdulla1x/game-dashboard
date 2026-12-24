"use strict";

/* One line per installed game, for checking what the scan worked out. Every edit goes
   through /api/override, the same route the library's own menu uses. */

const $ = (id) => document.getElementById(id);
const TYPES = [["game", "Game"], ["launcher", "Launcher"], ["tool", "Tool"]];
const MAX_GROUPS = 2;

let groupNames = [];
let show = "all";
const rows = new Map();   // id -> element; order is fixed on load so rows never jump about

async function api(path, body) {
  const res = await fetch(path, body && {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

let toastTimer;
function toast(message, isError) {
  const el = $("toast");
  el.textContent = message;
  el.className = "toast" + (isError ? " err" : "");
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, isError ? 5200 : 1600);
}

/* Why a game deserves a second look, or "" when everything about it is certain. */
function doubt(game) {
  if (game.type !== "game") return "";
  const why = [];
  if (game.match === "likely") why.push("probably this game, please confirm");
  if (!(game.groups || []).length) why.push("no group");
  if (game.art_kind && game.art_kind !== "cover") why.push("no real cover");
  return why.join(" · ");
}

function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

async function save(game, fields) {
  try {
    await api("/api/override", { id: game.id, ...fields });
    toast("Saved");
  } catch (err) {
    toast(err.message, true);
  }
  await load();
}

function fill(row, game) {
  row.textContent = "";
  row._shown = JSON.stringify(game);

  const img = make("img");
  img.alt = "";
  img.loading = "lazy";
  img.src = `/api/art?id=${encodeURIComponent(game.id)}&v=${encodeURIComponent(game.art_version)}`;

  const about = make("div");
  const name = make("input");
  name.value = game.name;
  name.setAttribute("aria-label", `Name of ${game.name}`);
  name.addEventListener("change", () => save(game, { name: name.value.trim() || null }));
  if (game.user_added) {
    name.disabled = true;
    name.title = "You added this one yourself. Use Edit in the library to rename it.";
  }
  about.appendChild(name);
  if (game.found_name && game.found_name !== game.name) {
    about.appendChild(make("p", "", `Found as: ${game.found_name}`));
  }
  if (game.store_title && game.store_title !== game.name) {
    about.appendChild(make("p", "", `Steam calls it: ${game.store_title}`));
  }
  // Not a problem by itself: plenty of games are simply not sold there.
  if (game.match === "none") about.appendChild(make("p", "", "Not on Steam"));
  const why = doubt(game);
  if (why) about.appendChild(make("p", "why", why));
  if (game.type === "game" && game.source !== "steam") {
    const label = make("label", "appid", "Steam app ID");
    const appid = make("input");
    appid.inputMode = "numeric";
    appid.value = game.steam_appid || "";
    appid.placeholder = "none";
    appid.addEventListener("change", () =>
      save(game, { steam_appid: appid.value.trim() ? Number(appid.value.trim()) : null }));
    label.appendChild(appid);
    about.appendChild(label);
  }

  const type = make("select");
  type.setAttribute("aria-label", `Type of ${game.name}`);
  for (const [value, text] of TYPES) type.add(new Option(text, value));
  type.value = game.type;
  type.addEventListener("change", () => save(game, { type: type.value }));

  const picks = make("div", "picks");
  if (game.type === "game") {
    const chosen = game.groups || [];
    for (const group of groupNames) {
      const on = chosen.includes(group);
      const chip = make("button", "chip" + (on ? " on" : ""), group);
      chip.type = "button";
      chip.setAttribute("aria-pressed", on ? "true" : "false");
      chip.addEventListener("click", () => {
        if (!on && chosen.length >= MAX_GROUPS) {
          return toast("Two groups at most. Take one off first.", true);
        }
        return save(game, { groups: on ? chosen.filter((g) => g !== group)
                                       : [...chosen, group] });
      });
      picks.appendChild(chip);
    }
    const auto = make("button", "auto", "Automatic");
    auto.type = "button";
    auto.title = "Forget your choice and use the groups from Steam's tags";
    auto.addEventListener("click", () => save(game, { groups: null }));
    picks.appendChild(auto);
  }

  row.append(img, about, type, picks);
}

function filter(games) {
  let left = 0;
  let shown = 0;
  for (const game of games) {
    const unsure = !!doubt(game);
    if (unsure) left += 1;
    rows.get(game.id).hidden = show === "check" && !unsure;
    if (!rows.get(game.id).hidden) shown += 1;
  }
  $("count").textContent = `${games.length} installed, ${left} to check`;
  $("empty").hidden = shown > 0;
}

let current = [];

async function load() {
  try {
    const data = await api("/api/games");
    groupNames = data.groups;
    current = data.games.filter((g) => g.installed !== false && !g.hidden);
  } catch (err) {
    return toast(err.message, true);
  }
  if (!rows.size) {
    current.sort((a, b) => (!!doubt(b) - !!doubt(a)) || a.name.localeCompare(b.name));
  }
  for (const game of current) {
    let row = rows.get(game.id);
    if (!row) {
      row = make("div", "review-row");
      rows.set(game.id, row);
      $("rows").appendChild(row);
    }
    if (row._shown !== JSON.stringify(game)) fill(row, game);
  }
  return filter(current);
}

for (const btn of document.querySelectorAll("#show button")) {
  btn.addEventListener("click", () => {
    show = btn.dataset.show;
    for (const b of document.querySelectorAll("#show button")) {
      b.classList.toggle("on", b === btn);
      b.setAttribute("aria-pressed", b === btn ? "true" : "false");
    }
    filter(current);
  });
}

load();
