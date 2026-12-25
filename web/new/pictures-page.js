// Test page for build session 1: every installed game with the pictures made for it.

import { preparePictures } from "./pictures.js";

const list = document.getElementById("games");
const template = document.getElementById("game");
const progress = document.getElementById("progress");
const cards = new Map();
const problems = [];

const address = (id, kind, v) => `/api/picture?id=${encodeURIComponent(id)}&kind=${kind}&v=${v}`;

/** The game page colour. Dark yellow looks like mud, so its strength is capped. */
function pageColour({ hue, strength }) {
  const c = hue > 40 && hue < 128 ? Math.min(0.028, strength) : strength;
  return `oklch(.225 ${c} ${hue})`;
}

const VIA = {
  own: "your own picture", steam: "Steam", store: "Microsoft Store", saved: "the saved cover",
  icon: "made from the icon", cover: "made from the cover", none: "made from the name",
};

function show(img, src) {
  if (img.getAttribute("src") !== src) img.src = src;
}

function draw(game) {
  const el = cards.get(game.id);
  const { cover, scene, logo, wide, todo = [] } = game.pictures;
  const [coverImg, sceneImg] = [el.querySelector(".cover"), el.querySelector(".scene > img")];
  show(coverImg, cover ? address(game.id, "cover", cover.v)
    : `/api/art?id=${encodeURIComponent(game.id)}&v=${encodeURIComponent(game.art_version)}`);
  if (scene) show(sceneImg, address(game.id, "scene", scene.v));
  sceneImg.hidden = !scene;
  if (cover) {
    el.style.setProperty("--page", pageColour(cover));
    el.style.setProperty("--average", `rgb(${cover.red} ${cover.green} ${cover.blue})`);
  }

  const title = el.querySelector(".title");
  if (logo) {
    const [w, h] = logo.size;
    // The same area for every shape, inside 300 x 105.
    const s = Math.min(300 / w, 105 / h, Math.sqrt((300 * 105 * 0.42) / (w * h)));
    const img = title.querySelector("img") || new Image();
    img.alt = game.name;
    img.width = Math.round(w * s);
    img.height = Math.round(h * s);
    show(img, address(game.id, "logo", logo.v));
    title.replaceChildren(img);
  } else {
    const b = document.createElement("b");
    b.textContent = game.name;
    title.replaceChildren(b);
  }

  el.querySelector("h2").textContent = game.name;
  const facts = [
    ["Cover", cover && VIA[cover.via]],
    ["Scene", scene && VIA[scene.via]],
    ["Wide art", wide ? VIA[wide.via] : "none"],
    ["Title", logo ? `logo, ${logo.size.join(" x ")}` : "text"],
    ["Group tile", scene && (scene.tile ? "yes" : "no")],
    ["Subject at", scene && `${scene.focus}%${scene.dull ? ", dull" : ""}`],
    ["Colour", cover && `${cover.hue}, ${cover.strength}`],
    ["To do", todo.join(", ") || "nothing"],
  ];
  el.querySelector("dl").replaceChildren(...facts.flatMap(([name, value]) => {
    const [dt, dd] = [document.createElement("dt"), document.createElement("dd")];
    dt.textContent = name;
    dd.textContent = value || "waiting";
    return [dt, dd];
  }));
}

function report(left) {
  const failed = problems.length ? ` ${problems.length} could not be made: ${problems.join("; ")}.` : "";
  progress.textContent = left
    ? `Preparing pictures, ${left} to go.${failed}`
    : `${cards.size} games. Every picture is ready.${failed}`;
}

const { games } = await (await fetch("/api/games")).json();
const shown = games.filter((g) => g.pictures && !g.hidden);
const byId = new Map(shown.map((g) => [g.id, g]));
for (const game of shown) {
  cards.set(game.id, template.content.firstElementChild.cloneNode(true));
  draw(game);
}
list.append(...cards.values());

const work = preparePictures({
  onChange(id, pictures, left) {
    const game = byId.get(id);
    // Null only happens for a logo that does not exist.
    if (pictures) game.pictures = pictures;
    else game.pictures.todo = game.pictures.todo.filter((kind) => kind !== "logo");
    draw(game);
    report(left);
  },
  onProblem(id, kind, message, left) {
    problems.push(`${byId.get(id).name} (${kind}): ${message}`);
    report(left);
  },
});
const count = work.add(shown);
report(count);
window.PREPARED = count;   // how many this start had to make, for the checks
