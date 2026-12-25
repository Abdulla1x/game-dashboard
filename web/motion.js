// The larger movements: opening a game from its cover, turning that round, and the start
// screen. They are the browser's own animations, so they can be reversed from half-way.

import { size } from "./sizes.js";

const EASE_OUT = "cubic-bezier(.23, 1, .32, 1)";
const EASE_WIDE = "cubic-bezier(.32, .72, 0, 1)";
const LONGEST_WAIT = 600;   // for the large art, before the cover fades anyway

const lessMotion = matchMedia("(prefers-reduced-motion: reduce)");
const leaving = new WeakSet();

/** Whether an element is on its way out. It is removed when it is done. */
export const isLeaving = (el) => leaving.has(el);

export function slideIn(panel) {
  if (lessMotion.matches) return;
  panel.animate([{ transform: "translateX(60px)", opacity: 0 }, { transform: "none", opacity: 1 }],
    { duration: 150, easing: EASE_OUT });
}

/** Start one movement of a view, and remember where it came from. */
function move(view, el, from, to, options) {
  const animation = el.animate([from, to], { easing: "ease-out", fill: "both", ...options });
  view.moves.push({ el, from, animation });
  return animation.finished;
}

const HIDDEN = { opacity: 0 };
const SHOWN = { opacity: 1 };

/**
 * The cover grows into the art while the panel slides in. `place` is where the cover is, in
 * layout pixels; without one the page only fades in. The promise ends when nothing moves.
 */
export function openFrom(view, place) {
  const part = (name) => view.el.querySelector(name);
  view.moves = [];
  if (!place || lessMotion.matches) return move(view, view.el, HIDDEN, SHOWN, { duration: 120 });

  const left = size.layout.page.width;
  const [width, height] = [size.width - left, size.height + size.layout.bar];
  const scale = Math.max(place.width / width, place.height / height);
  const [cutX, cutY] = [(width - place.width / scale) / 2, (height - place.height / scale) / 2];
  const slide = { duration: 260, easing: EASE_OUT };
  fadeCover(view, part(".art .cover-art"), part(".art .wide-art"));
  return Promise.all([
    move(view, part(".art"), {
      transform: `translate(${place.x - left - cutX * scale}px, ${place.y - cutY * scale}px) scale(${scale})`,
      clipPath: `inset(${cutY}px ${cutX}px)`,
    }, { transform: "translate(0px, 0px) scale(1)", clipPath: "inset(0px 0px)" }, slide),
    move(view, part(".panel"), { transform: "translateX(-100%)" }, { transform: "translateX(0)" }, slide),
    move(view, part(".behind"), HIDDEN, SHOWN, { duration: 140 }),
    move(view, part(".art .fade"), HIDDEN, SHOWN, { duration: 200 }),
  ]);
}

/** The cover lies over the art until the art can be drawn, so there is never an empty moment. */
async function fadeCover(view, cover, art) {
  cover.style.opacity = 1;
  await Promise.race([
    art.decode().catch(() => {}),
    new Promise((done) => { setTimeout(done, LONGEST_WAIT); }),
  ]);
  if (leaving.has(view.el)) return;
  move(view, cover, SHOWN, HIDDEN, { duration: 170, delay: 50 }).catch(() => {});
}

/** Back to where it came from, from wherever it has got to. Then the element is removed. */
export function closeBack(view) {
  const { el, moves } = view;
  leaving.add(el);
  el.style.pointerEvents = "none";
  const back = moves.length ? moves.map(({ el: part, from, animation }) => {
    animation.pause();
    return part.animate([from],
      { duration: from.transform ? 170 : 120, easing: EASE_OUT, fill: "both" });
  }) : [el.animate([HIDDEN], { duration: 120, easing: "ease-out", fill: "both" })];
  Promise.all(back.map((a) => a.finished)).catch(() => {}).then(() => el.remove());
}

/** The window has another size now, so the way back would lead to the wrong place. */
export function forgetPlace(view) {
  view.moves.forEach(({ animation }) => animation.cancel());
  view.moves = [];
  const cover = view.el.querySelector(".cover-art");
  if (cover) cover.style.opacity = "";
}

// Pick for me: 820 ms, slowing down on the choice.
const RUN = 820;
const RUN_CURVE = [0.16, 0.84, 0.3, 1];

/** Where the curve has got to, along time (from RUN_CURVE's 1st and 3rd number) or distance. */
const bezier = (t, first, second) => (
  3 * (1 - t) ** 2 * t * first + 3 * (1 - t) * t ** 2 * second + t ** 3);

/** When each of the covers before the last one is in the middle, in seconds. */
export function passingTimes(count) {
  const [x1, y1, x2, y2] = RUN_CURVE;
  const times = [];
  let t = 0;
  for (let i = 1; i < count; i += 1) {
    while (t < 1 && bezier(t, y1, y2) < i / count) t += 0.004;
    times.push((bezier(t, x1, x2) * RUN) / 1000);
  }
  return times;
}

/** Covers run past from `distance` away. Null when somebody wants less motion. */
export function runPast(strip, distance) {
  if (lessMotion.matches) return null;
  strip.parentNode.animate([HIDDEN, SHOWN], { duration: 100, easing: "ease-out" });
  return strip.animate([{ transform: `translateX(${distance}px)` }, { transform: "translateX(0px)" }],
    { duration: RUN, easing: `cubic-bezier(${RUN_CURVE})` });
}

export const fadeIn = (el) => el.animate([HIDDEN, SHOWN], { duration: 120, easing: "ease-out" });
export const fadeOut = (el) => el.animate([SHOWN, HIDDEN],
  { duration: 90, easing: "ease-out", fill: "both" }).finished;

/**
 * The start screen: the art widens over the panel, and the text follows. `place` is where a
 * cover is that it should grow out of instead.
 */
export function widen(view, place) {
  view.moves = [];
  const part = (name) => view.el.querySelector(name);
  if (lessMotion.matches) return move(view, view.el, HIDDEN, SHOWN, { duration: 120 });
  part("img").animate([{ transform: "scale(1.08)" }, { transform: "scale(1)" }],
    { duration: 900, easing: EASE_OUT });
  part(".text").animate([{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }],
    { duration: 280, delay: 140, easing: EASE_OUT, fill: "backwards" });
  const from = place ? [place.y, size.width - place.x - place.width,
    size.height + size.layout.bar - place.y - place.height, place.x] : [0, 0, 0, size.layout.page.width];
  view.el.animate([{ clipPath: `inset(${from.map((side) => `${side}px`).join(" ")})` },
    { clipPath: "inset(0px 0px 0px 0px)" }], { duration: 400, easing: EASE_WIDE });
  return undefined;
}

/** The text of the next page comes from the side it lies on. The one before it is gone at once. */
export function turnIn(view, leaf, step) {
  view.turning?.cancel();
  const from = lessMotion.matches ? HIDDEN : { opacity: 0, transform: `translateX(${step * 40}px)` };
  view.turning = leaf.animate([from, lessMotion.matches ? SHOWN : { opacity: 1, transform: "none" }],
    { duration: 200, easing: EASE_OUT });
}
