// The themes: chosen in Settings, saved, there from the first drawing, and readable.

import { choices } from "/choices.js";
import { makeGroup } from "/changes.js";
import { goHome, openBoard, openGroup, openSettings, topView } from "/navigate.js";
import { askStats, openStats } from "/stats.js";
import { THEMES, showTheme } from "/themes.js";
import { frames, press, saved, wait } from "./tools.js";

const stage = document.getElementById("stage");
const kept = async () => (await (await fetch("/api/view")).json()).view.theme;
const styleOf = (selector) => getComputedStyle(document.querySelector(selector));

function pick(theme) {
  choices.theme = theme;
  showTheme();
}

/** [red, green, blue, alpha] of any colour the browser gives back. */
function parts(colour) {
  const [r, g, b, a = 1] = colour.match(/[\d.]+/g).map(Number);
  return [r, g, b, a];
}

/** A colour written in a variable of the stage. */
function variable(name) {
  const probe = document.createElement("i");
  probe.style.color = `var(${name})`;
  stage.append(probe);
  const colour = parts(getComputedStyle(probe).color);
  probe.remove();
  return colour;
}

const over = (top, under) => under.map((v, i) => (i > 2 ? 1 : top[i] * top[3] + v * (1 - top[3])));

function light([r, g, b]) {
  const [x, y, z] = [r, g, b].map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * x + 0.7152 * y + 0.0722 * z;
}

function contrast(a, b) {
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/** Left and right on the row in Settings. */
export async function choosingATheme() {
  const out = { first: stage.dataset.theme };
  openSettings();
  topView().goTo("setting:theme");
  const value = () => topView().tiles.get("setting:theme").value;
  out.row = value();
  out.all = THEMES.map(() => {
    press("ArrowRight");
    return [value(), stage.dataset.theme, styleOf("#stage").getPropertyValue("--action").trim()];
  });
  press("ArrowLeft");
  out.back = stage.dataset.theme;
  for (let i = 0; i < 40 && await kept() !== "ember"; i += 1) await wait(100);
  out.kept = await kept();
  out.stays = topView().selected.key;
  return out;
}

/** The lowest contrast of everything a theme can change, in every theme. The background is a mix
 *  of three colours, and a mix is never lighter than the lightest of them. So those three are
 *  the worst places there are. */
export async function themesCanBeRead() {
  await makeGroup("Mine", { hours: "under2" });
  await saved.quiet();
  await askStats();
  const faces = { button: () => openGroup("Mine"), row: () => openStats("2026"), plain: () => openBoard() };
  const where = { button: ".view-group .filter .face", row: ".view-stats .score .face", plain: ".group.plain .face" };
  const fills = {};
  for (const [name, open] of Object.entries(faces)) {
    goHome();
    open();
    await frames(3);
    fills[name] = parts(styleOf(where[name]).backgroundColor);
  }
  const out = {};
  for (const [theme] of THEMES) {
    pick(theme);
    const grounds = ["--glow-1", "--glow-2", "--ground"].map(variable);
    const worst = (colour, fill) => Math.min(...grounds.map((under) =>
      contrast(colour, fill ? over(fill, under) : under)));
    const quiet = variable("--quiet");
    out[theme] = {
      quiet: worst(quiet),
      quietOnFills: Math.min(...Object.values(fills).map((fill) => worst(quiet, fill))),
      full: worst(variable("--full")),
      partly: worst(variable("--partly")),
      fullOnARow: worst(variable("--full"), fills.row),
      partlyOnARow: worst(variable("--partly"), fills.row),
      play: contrast(variable("--action"), [17, 17, 17]),
      action: worst(variable("--action")),
    };
  }
  return { fills: Object.values(fills).every((fill) => fill[3] > 0 && fill[3] < 0.2), themes: out };
}
