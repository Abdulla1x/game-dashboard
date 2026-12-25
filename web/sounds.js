// The menu sounds, made in code from one chord (D major). DESIGN.md says what each one is.
// Nothing is heard before the first press, and a sound is never the only sign of anything.

import { choices } from "./choices.js";

const TOO_LATE = 200;   // ms after which a sound that had to wait is not played any more
const FADE = 0.003;     // seconds. Cutting a tone off without a fade makes a click

let context = null;
let output = null;
let pressed = false;    // whether there was a first press
let waiting = [];       // asked for before the audio was running
let last = { name: "", at: 0 };
let resting = 0;
const live = new Set(); // sounds that are playing or planned

const level = () => (choices.sound ? (choices.volume / 100) ** 1.6 * 2 : 0);

// -- what a sound is made of ----------------------------------------------

/** One tone that starts at once and dies away. `to`: the pitch it slides to. */
function note(voice, at, pitch, loud, length,
  { type = "sine", to = pitch, cut = 2600, rise = 0.006 } = {}) {
  const { context: audio } = voice;
  const tone = audio.createOscillator();
  tone.type = type;
  tone.frequency.setValueAtTime(pitch, at);
  if (to !== pitch) tone.frequency.exponentialRampToValueAtTime(to, at + length * 0.6);
  const filter = new BiquadFilterNode(audio, { type: "lowpass", frequency: cut });
  const volume = audio.createGain();
  volume.gain.setValueAtTime(0.0001, at);
  volume.gain.exponentialRampToValueAtTime(loud, at + rise);
  volume.gain.exponentialRampToValueAtTime(0.0001, at + length);
  tone.connect(filter).connect(volume);
  voice.add(tone, volume, at, length + 0.02);
}

/** A very short bit of noise, like a fingertip on a table. */
function tap(voice, at, loud, pitch = 1500, length = 0.022) {
  const { context: audio } = voice;
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * (length + 0.01)), audio.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
  const noise = new AudioBufferSourceNode(audio, { buffer });
  const filter = new BiquadFilterNode(audio, { type: "bandpass", frequency: pitch, Q: 1.4 });
  const volume = audio.createGain();
  volume.gain.setValueAtTime(loud, at);
  volume.gain.exponentialRampToValueAtTime(0.0001, at + length);
  noise.connect(filter).connect(volume);
  voice.add(noise, volume, at, length + 0.01);
}

const [D3, D4, A4, D5, F5, A5, D6, A6] = [146.8, 293.7, 440, 587.3, 740, 880, 1174.7, 1760];

/** Each gets a voice to play on and the time it starts. */
export const SOUNDS = {
  open(voice, at) {
    tap(voice, at, 0.05);
    note(voice, at, A4, 0.16, 0.16, { type: "triangle" });
    note(voice, at + 0.045, D5, 0.15, 0.22);
  },
  back(voice, at) {
    note(voice, at, D5, 0.12, 0.12, { type: "triangle", cut: 1800 });
    note(voice, at + 0.045, A4, 0.12, 0.18, { cut: 1800 });
  },
  add(voice, at) {
    note(voice, at, F5, 0.13, 0.16);
    note(voice, at + 0.07, A5, 0.14, 0.32);
    note(voice, at + 0.07, A6, 0.025, 0.2);
  },
  remove(voice, at) {
    note(voice, at, D5, 0.17, 0.18, { to: A4, cut: 1600 });
  },
  start(voice, at) {
    note(voice, at, D3, 0.22, 0.9, { type: "triangle", cut: 900, rise: 0.05 });
    [D4, A4, D5, F5].forEach((pitch, i) => note(voice, at + 0.06 + i * 0.085, pitch, 0.12,
      0.75 - i * 0.05, { type: i ? "sine" : "triangle", rise: 0.012 }));
    note(voice, at + 0.42, D6, 0.04, 0.7, { rise: 0.03 });
  },
  passing(voice, at) {
    tap(voice, at, 0.12, 1900, 0.02);
    note(voice, at, 520, 0.1, 0.045, { cut: 1500 });
  },
  chosen(voice, at) {
    [D5, F5, A5].forEach((pitch, i) => note(voice, at + i * 0.03, pitch, 0.11, 0.5));
    tap(voice, at, 0.06, 2200);
  },
};

/** Everything one sound consists of, so that it can be silenced as a whole. */
export function makeVoice(audio, into) {
  const gain = audio.createGain();
  gain.connect(into);
  const sources = new Set();
  const voice = {
    context: audio,
    add(source, end, at, length) {
      end.connect(gain);
      sources.add(source);
      source.onended = () => {
        sources.delete(source);
        end.disconnect();
        if (!sources.size) voice.finish();
      };
      source.start(at);
      source.stop(at + length);
    },
    silence() {
      gain.gain.setTargetAtTime(0, audio.currentTime, FADE);
      setTimeout(voice.finish, 40);
    },
    finish() {
      gain.disconnect();
      live.delete(voice);
      sources.forEach((source) => { source.onended = null; source.stop(); });
      sources.clear();
    },
  };
  return voice;
}

/** Volume, and a compressor that keeps sounds even when they overlap. */
export function makeOutput(audio) {
  const volume = new GainNode(audio, { gain: level() });
  volume.connect(new DynamicsCompressorNode(audio, { threshold: -14, ratio: 6 }))
    .connect(audio.destination);
  return volume;
}

// -- playing --------------------------------------------------------------

function playNow(name, after) {
  const voice = makeVoice(context, output);
  live.add(voice);
  SOUNDS[name](voice, context.currentTime + 0.002 + after);
}

function playWaiting() {
  const now = performance.now();
  for (const { name, asked, after } of waiting.splice(0)) {
    const left = after - (now - asked) / 1000;
    if (now - asked < TOO_LATE && (left >= 0 || !after)) playNow(name, Math.max(0, left));
  }
}

function make() {
  context = new AudioContext({ latencyHint: "interactive" });
  output = makeOutput(context);
  context.onstatechange = () => { if (context.state === "running") playWaiting(); };
}

/** For a quiet moment: making the audio holds everything up for 30 to 50 ms, and for longer when
    Windows' audio has to wake up. It stays off until the first press. */
export function makeAhead() {
  if (context || !choices.sound) return;
  make();
  if (!pressed && context.state === "running") context.suspend();
}

function resume() {
  if (!choices.sound || !pressed) return;
  if (!context) make();
  if (context.state !== "running") context.resume().catch(() => {});
}

/** Call this on every press. If one comes before `makeAhead`, the audio is made once the press can
    be seen. */
export function wake() {
  clearTimeout(resting);
  if (context?.state === "running") return;
  pressed = true;
  if (context) resume();
  else requestAnimationFrame(() => setTimeout(resume));
}

/** `after`: seconds from now. Two of the same in one moment are one. */
export function play(name, after = 0) {
  if (!pressed || !choices.sound) return;
  const now = performance.now();
  if (!after && last.name === name && now - last.at < 30) return;
  if (!after) last = { name, at: now };
  if (context?.state === "running") playNow(name, after);
  else waiting.push({ name, after, asked: now });
}

/** Silence what is playing and what was planned. */
export function hush() {
  waiting = [];
  for (const voice of live) voice.silence();
  live.clear();
}

/** How many sounds are playing or planned, for the checks. */
export const planned = () => live.size + waiting.length;

/** After the volume or the switch was changed in Settings. */
export function volumeChanged() {
  if (!choices.sound) hush();
  output?.gain.setTargetAtTime(level(), context.currentTime, 0.01);
  resume();
}

// A game in front needs the sound card more than this page does.
addEventListener("blur", () => {
  hush();
  clearTimeout(resting);
  resting = setTimeout(() => { if (context?.state === "running") context.suspend(); }, 100);
});
