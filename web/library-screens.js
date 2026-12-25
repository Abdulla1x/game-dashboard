// What is in the library: adding a game or app, editing one, and a list of what may be wrong.

import { message } from "./bar.js";
import { changeGame, saveApp } from "./changes.js";
import { countOf, toCheck } from "./library.js";
import { openMenu } from "./menus.js";
import { back, openGame, topView } from "./navigate.js";
import { title } from "./screens.js";
import { size } from "./sizes.js";
import { play } from "./sounds.js";
import { askName } from "./typing.js";

// -- adding and editing -----------------------------------------------------

const isPath = (target) => /^([a-z]:|[\\/])/i.test(target);
const fileOf = (path) => path.split(/[\\/]/).at(-1);
const nameFrom = (target) => (isPath(target) ? fileOf(target).replace(/\.\w+$/, "") : "");
const asText = (args) => args.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)).join(" ");

/** A game or app the scan cannot find. `game` is one that was added before. */
export function openAddApp(game = null) {
  const app = game
    ? { id: game.id, target: game.target, name: game.name, args: asText(game.args), visible: !game.hidden }
    : { target: "", name: "", args: "", visible: true };
  let saving = false;
  const set = (field, value) => () => {
    app[field] = value;
    view.layOut();
  };
  const askTarget = () => askName("Path or link", app.target, async (target) => () => {
    if (!app.name || app.name === nameFrom(app.target)) app.name = nameFrom(target);
    set("target", target)();
    if (target) view.goTo(`menu:${app.name ? "save" : "name"}`);
  }, { longest: 512,
    note: "In File Explorer, use Copy as path on the program or a shortcut. Then press Ctrl+V here." });
  const save = async () => {
    if (!app.target || !app.name) {
      message(app.target ? "Give it a name first." : "Choose the path or link first.");
      return;
    }
    if (saving) return;
    saving = true;
    const said = await saveApp(app);
    saving = false;
    if (!said) return;
    play("add");
    if (topView() === view) back();
    const place = said.game?.type === "game" || !said.game ? "" : ", under Launchers and tools";
    message(game ? "Saved" : `${app.name} is in All games${place}`);
  };
  const view = openMenu(game ? "Edit" : "Add a game or app", () => [
    { key: "target", title: "Path or link", start: true, press: askTarget,
      value: isPath(app.target) ? fileOf(app.target) : app.target || "Choose" },
    { key: "name", title: "Name", value: app.name || "Choose",
      press: () => askName("Name", app.name, async (name) => set("name", name), { longest: 120 }) },
    { key: "args", title: "Arguments", value: app.args || "None",
      press: () => askName("Arguments", app.args, async (args) => set("args", args),
        { longest: 1024, note: "Only when the program needs them. Leave it empty otherwise." }) },
    { key: "visible", title: "Show in the library", ticked: app.visible,
      press: () => {
        play(app.visible ? "remove" : "add");
        set("visible", !app.visible)();
      } },
    { key: "save", title: "Save", dim: !app.target || !app.name, press: save },
  ]);
}

// -- checking the library -----------------------------------------------------

/** One line for each thing that is not sure. The name opens the game's page. */
export function checkLibrary(view) {
  const { layout, margin } = size;
  const list = toCheck();
  const games = new Set(list.map(({ game }) => game.id)).size;
  title(view, "Check the library", games ? countOf(games) : "All fine. Nothing needs a look.");
  let y = layout.top + layout.title;
  const width = layout.start;
  for (const { game, what, text } of list) {
    const key = `${what}:${game.id}`;
    const band = view.band(y, layout.row, { key, roomAbove: 120, roomBelow: 40, after: 60 });
    view.add(band, `check:${key}`, "row", margin, layout.content - width - 12, {
      title: game.name, value: text, look: `${game.name}${text}`, press: () => openGame(game),
    });
    const isMatch = what === "match";
    view.add(band, `settle:${key}`, "button", margin + layout.content - width, width, {
      title: isMatch ? "That's right" : "Leave it", look: what,
      press: () => {
        play("add");
        // Sending the match back is what makes it certain.
        if (isMatch) changeGame(game.id, { steam_appid: game.appid });
        else {
          const checked = [...game.checked, what];
          changeGame(game.id, { checked }, { checked });
        }
      },
    });
    y += layout.row + 12;
  }
  view.first = view.tiles.keys().next().value;
}
