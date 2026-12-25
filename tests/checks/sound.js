// The menu sounds. The browser is muted, so what is checked is which sounds are made and when.

import { choices } from "/choices.js";
import { gameOf } from "/library.js";
import { goHome, openAll, openGame, topView } from "/navigate.js";
import { startGame } from "/start-game.js";
import { SOUNDS, makeOutput, makeVoice, planned } from "/sounds.js";
import { press, shelves, until, wait } from "./tools.js";

const heard = [];
const made = [];

/** Write down each sound, and each time the browser is asked for audio. */
function listen() {
  for (const [name, sound] of Object.entries(SOUNDS)) {
    SOUNDS[name] = (voice, at) => { heard.push(name); sound(voice, at); };
  }
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    constructor(...options) { super(...options); made.push(this); }
  };
}

/** What is heard while something is done. */
async function during(action) {
  heard.length = 0;
  await action();
  await wait(40);
  return heard.join();
}

export async function sounds() {
  const out = {};
  listen();
  for (let i = 0; i < 5; i += 1) {
    document.getElementById("stage").dispatchEvent(
      new MouseEvent("mousemove", { clientX: 200 + i * 90, clientY: 300, bubbles: true }));
  }
  topView().goTo(shelves()[1].tiles[2]);
  out.atFirst = made.length;
  await until(() => made.length);   // in a quiet moment, and it stays off
  await until(() => made[0].state === "suspended");
  await wait(100);
  out.beforeAnyPress = [made.length, made[0].state, heard.length];
  press("End");
  await until(() => heard.length);
  out.firstPress = [made.length, heard.join()];
  await wait(100);
  out.running = made[0].state;

  press("Escape");
  await wait(40);
  topView().goTo(shelves()[1].tiles[2]);
  out.moving = await during(async () => {
    for (const key of ["ArrowRight", "ArrowDown", "PageDown", "PageUp", "ArrowLeft"]) press(key);
  });
  const one = {
    favourite: " ", notAnyMore: " ", board: "Tab", closesTheBoard: "Tab", letter: "s", game: "Enter",
    fromTheGame: "Escape", settings: "F2",
  };
  for (const [name, key] of Object.entries(one)) {
    out[name] = await during(async () => press(key));
  }
  goHome();
  out.nothingToGoBackTo = await during(async () => press("Escape"));
  openGame(gameOf("folder:T--12"));
  await wait(50);
  out.start = await during(() => startGame(gameOf("folder:T--12")));
  await until(() => topView().state !== "asking");
  out.closesItself = await during(() => until(() => topView().name === "game").then(() => wait(1000))
    .then(() => until(() => topView().name === "game")));

  // Pick for me: one light tap for each cover that passes, then the choice.
  goHome();
  out.pick = await during(async () => { press("Home"); await until(() => !topView().running); });
  press("Escape");
  await wait(700);
  press("Home");
  const before = planned();
  await wait(100);
  press("ArrowUp");
  out.skipped = [before > 4, planned()];
  press("ArrowUp");
  await wait(60);
  out.harmless = [planned(), topView().name];
  goHome();
  press("Home");
  goHome();
  out.left = planned();

  // Off is off, and the volume can be heard.
  press("F2");
  topView().goTo("setting:sound");
  out.off = await during(async () => { press("ArrowRight"); press("Escape"); press("Tab"); press(" "); });
  goHome();
  press("F2");
  topView().goTo("setting:sound");
  out.onAgain = await during(async () => press("Enter"));
  topView().goTo("setting:volume");
  out.louder = await during(async () => press("ArrowRight"));
  out.volume = [choices.volume, topView().tiles.get("setting:volume").value,
    await wait(500).then(async () => (await (await fetch("/api/view")).json()).view.volume)];
  for (let i = 0; i < 12; i += 1) press("ArrowLeft");
  out.softest = choices.volume;

  // Another window in front: silent and at rest. Back again, it works.
  dispatchEvent(new Event("blur"));
  await until(() => made[0].state === "suspended");
  out.atRest = made[0].state;
  // A sound that has to wait too long is not played at all.
  const { resume } = made[0];
  made[0].resume = () => Promise.resolve();
  openAll();
  press("ArrowDown");
  await wait(300);
  made[0].resume = resume;
  out.tooLate = await during(async () => { press("ArrowDown"); await until(() => made[0].state === "running"); });
  goHome();
  out.worksAgain = await during(async () => press("End"));
  out.audioMade = made.length;
  return out;
}

/** A press that comes before the quiet moment makes the audio itself, once. */
export async function soundAtOnce() {
  listen();
  press("End");
  const early = made.length;
  await until(() => heard.length);
  const first = [early, made.length, made[0].state];
  await wait(2500);
  press("Escape");
  await until(() => heard.length > 1);
  return { first, later: [made.length, made[0].state, heard.join()] };
}

/** The loudest moment of each sound and how long it can be heard, at the usual volume. */
export async function loudness() {
  const out = {};
  for (const name of Object.keys(SOUNDS)) {
    const audio = new OfflineAudioContext(1, 48000 * 1.5, 48000);
    SOUNDS[name](makeVoice(audio, makeOutput(audio)), 0.002);
    const samples = (await audio.startRendering()).getChannelData(0);
    let loudest = 0;
    let end = 0;
    samples.forEach((value, i) => {
      loudest = Math.max(loudest, Math.abs(value));
      if (Math.abs(value) > 0.002) end = i;
    });
    out[name] = [loudest, Math.round(end / 48)];
  }
  return out;
}
