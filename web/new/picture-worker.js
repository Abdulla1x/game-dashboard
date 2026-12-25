// Turns one original at a time into the pictures the page draws, away from the page's own
// thread, and sends each result to the server, which checks and keeps it.
//
// Every canvas here is read back, so it is asked to stay in ordinary memory
// (willReadFrequently). That also keeps this work off the graphics card, which the page
// needs for its own movement.

const COVER = [480, 720];
const SCENE = [1152, 648];
const LOGO = [1280, 720];          // at most; a logo keeps its shape
const MAX_BYTES = 650_000;
const ORDER = ["cover", "logo", "scene"];   // covers first: every screen needs them
const FONT = '"Archivo", "Segoe UI", sans-serif';

// -- the queue ------------------------------------------------------------

let jobs = [];
let doing = null;                  // key of the job being worked on
let wake = null;                   // set while the page asks us to wait

onmessage = ({ data }) => {
  if (data.hold === true && !wake) {
    let release;
    wake = { until: new Promise((done) => { release = done; }), release };
  } else if (data.hold === false && wake) {
    wake.release();
    wake = null;
  }
  if (data.jobs) {
    const known = new Set([doing, ...jobs.map((j) => j.kind + j.id)]);
    jobs.push(...data.jobs.filter((j) => !known.has(j.kind + j.id)));
    jobs.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
    if (!doing) run();
  }
};

const pause = async () => { while (wake) await wake.until; };

async function run() {
  while (jobs.length) {
    const job = jobs.shift();
    doing = job.kind + job.id;
    await pause();
    try {
      const pictures = await prepare(job);
      postMessage({ ...job, pictures, left: jobs.length });
    } catch (err) {
      postMessage({ ...job, error: String(err?.message || err), left: jobs.length });
    }
  }
  doing = null;
}

async function prepare({ id, name, kind }) {
  const answer = await fetch(`/api/picture/source?id=${encodeURIComponent(id)}&kind=${kind}`);
  if (!answer.ok) throw Error(`no original (${answer.status})`);
  const via = answer.headers.get("X-Picture-Via");
  const from = answer.headers.get("X-Picture-From");
  const blob = await answer.blob();
  if (kind === "logo" && !blob.size) return null;   // the server has noted that itself

  await pause();
  const image = blob.size ? await createImageBitmap(blob) : null;
  await pause();
  const { picture, facts } = MAKE[kind](image, via, name);
  image?.close();
  await pause();
  const data = picture && await encode(picture);
  await pause();
  return store({ id, kind, from, via, data, facts });
}

async function encode(canvas) {
  for (const quality of [0.88, 0.75, 0.6, 0.4]) {
    const blob = await canvas.convertToBlob({ type: "image/webp", quality });
    if (blob.type !== "image/webp") throw Error("this browser cannot write WebP");
    if (blob.size <= MAX_BYTES) {
      return new FileReaderSync().readAsDataURL(blob).split(",")[1];
    }
  }
  throw Error("the picture stays too large");
}

async function store(body) {
  const answer = await fetch("/api/picture", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const reply = await answer.json();
  if (!answer.ok) throw Error(reply.error);
  return reply.pictures;
}

// -- drawing and colour helpers -------------------------------------------

function canvas(width, height) {
  const c = new OffscreenCanvas(width, height);
  const x = c.getContext("2d", { willReadFrequently: true });
  x.imageSmoothingQuality = "high";
  return [c, x];
}

/** Fill the whole area, cropping what does not fit. px and py say which part to keep. */
function fill(x, image, width, height, px = 0.5, py = 0.5) {
  const s = Math.max(width / image.width, height / image.height);
  x.drawImage(image, (width - image.width * s) * px, (height - image.height * s) * py,
    image.width * s, image.height * s);
}

function pixels(image, width, height) {
  const [, x] = canvas(width, height);
  x.drawImage(image, 0, 0, width, height);
  return x.getImageData(0, 0, width, height).data;
}

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

/** Brightness as contrast is measured, 0 to 1. */
const luminance = (r, g, b) => 0.2126 * LINEAR[r] + 0.7152 * LINEAR[g] + 0.0722 * LINEAR[b];

/** OKLab, where equal steps look equal: [lightness, a, b]. */
function lab(r, g, b) {
  r = LINEAR[r]; g = LINEAR[g]; b = LINEAR[b];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** The strongest hue, how colourful the picture is overall, and its plain average. */
function colours(image) {
  const d = pixels(image, 48, 72);
  const bins = Array.from({ length: 24 }, () => [0, 0, 0]);
  const sum = [0, 0, 0];
  let total = 0;
  let count = 0;
  for (let k = 0; k < d.length; k += 4) {
    if (d[k + 3] < 128) continue;              // outside an icon
    count++;
    for (let j = 0; j < 3; j++) sum[j] += d[k + j];
    const [light, a, b] = lab(d[k], d[k + 1], d[k + 2]);
    const chroma = Math.hypot(a, b);
    total += chroma;
    if (light < 0.15) continue;                // too dark to be seen as a colour
    const bin = bins[Math.floor(degrees(a, b) / 15) % 24];
    bin[0] += chroma * chroma;                 // squared, so a vivid accent beats a dull field
    bin[1] += a * chroma;
    bin[2] += b * chroma;
  }
  const best = bins.reduce((x, y) => (x[0] >= y[0] ? x : y));
  const [red, green, blue] = sum.map((v) => Math.round(v / Math.max(1, count)));
  return {
    red, green, blue,
    hue: Math.round(degrees(best[1], best[2])),
    strength: +Math.min(0.09, (total / Math.max(1, count)) * 1.1).toFixed(3),
  };
}

const degrees = (a, b) => ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;

// -- cover ----------------------------------------------------------------

function drawCover(image, width, height) {
  const [c, x] = canvas(width, height);
  x.fillStyle = "#1d1d1d";
  x.fillRect(0, 0, width, height);
  fill(x, image, width, height);
  return c;
}

/** An icon glowing on its own colour, centred at (across, down). Icons are 256 pixels at best. */
function iconGround(icon, width, height, across, down) {
  const [c, x] = canvas(width, height);
  const { hue, strength } = icon ? colours(icon) : { hue: 262, strength: 0.018 };
  const reach = Math.max(width, height) * 0.75;
  const ground = x.createRadialGradient(across, down, 0, across, down, reach);
  ground.addColorStop(0, `oklch(.42 ${strength} ${hue})`);
  ground.addColorStop(1, `oklch(.17 ${strength * 0.6} ${hue})`);
  x.fillStyle = ground;
  x.fillRect(0, 0, width, height);
  if (icon) {
    const s = 288 / Math.max(icon.width, icon.height);
    x.drawImage(icon, across - (icon.width * s) / 2, down - (icon.height * s) / 2,
      icon.width * s, icon.height * s);
  }
  return [c, x];
}

/** The game's icon and name, for a game that has no cover. */
function card(icon, name, width, height) {
  const [c, x] = iconGround(icon, width, height, width / 2, height * 0.38);

  const room = width * 0.86;
  let size = width * 0.125;
  let lines;
  for (;; size *= 0.92) {
    x.font = `800 ${size}px ${FONT}`;
    lines = wrap(x, name, room);
    const fits = lines.length <= 3 && lines.every((l) => x.measureText(l).width <= room);
    if (fits || size < width * 0.05) break;
  }
  const step = size * 1.22;
  x.fillStyle = "#fff";
  x.textAlign = "center";
  x.textBaseline = "middle";
  const middle = height * (icon ? 0.8 : 0.5);
  lines.forEach((line, i) => x.fillText(line, width / 2,
    middle + (i - (lines.length - 1) / 2) * step));
  return c;
}

function wrap(x, text, width) {
  const lines = [];
  for (const word of text.split(/\s+/)) {
    const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && x.measureText(longer).width <= width) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

// -- scene ----------------------------------------------------------------

/** A wide picture made from a cover: soft all over, with the sharp cover melting in on the right. */
function sceneFromCover(image) {
  const [width, height] = SCENE;
  const across = Math.round(width * 0.547);
  const cover = drawCover(image, across, Math.round(across * 1.5));
  const { red, green, blue } = colours(cover);

  const [c, x] = canvas(width, height);
  x.fillStyle = `rgb(${red} ${green} ${blue})`;
  x.fillRect(0, 0, width, height);
  x.filter = "blur(45px)";
  // Well past the edges, or the blur would fade out inside the picture.
  x.drawImage(cover, width * 0.3, -height * 0.6, width * 0.9, height * 2.2);
  x.filter = "none";

  const [sharp, y] = canvas(across, height);
  y.drawImage(cover, 0, 0);
  y.globalCompositeOperation = "destination-in";
  const edge = y.createLinearGradient(0, 0, across, 0);
  for (const [at, colour] of [[0, "#0000"], [0.25, "#000"], [0.85, "#000"], [1, "#0000"]]) {
    edge.addColorStop(at, colour);
  }
  y.fillStyle = edge;
  y.fillRect(0, 0, across, height);
  x.drawImage(sharp, width * 0.42, 0);
  return c;
}

/**
 * Where the detail sits, and whether the scene works on a group tile. There the text covers
 * the left, so the subject has to be on the right, and it may be neither empty nor glaring.
 */
function judgeScene(image) {
  const W = 64;
  const H = 36;
  const d = pixels(image, W, H);
  const light = Float32Array.from({ length: W * H }, (_, i) =>
    lab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])[0]);
  const columns = new Float32Array(W);
  let all = 0;
  let right = 0;
  let glare = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let q = 1; q < W - 1; q++) {
      const i = y * W + q;
      const detail = Math.abs(light[i + 1] - light[i - 1]) + Math.abs(light[i + W] - light[i - W]);
      all += detail;
      columns[q] += detail;
      if (q > 27) { right += detail; glare += light[i]; }
    }
  }
  let focus = 0;
  let most = 0;
  for (let q = 0; q < W - 20; q++) {   // the busiest strip, 20 columns wide
    let strip = 0;
    for (let k = 0; k < 20; k++) strip += columns[q + k];
    if (strip > most) { most = strip; focus = q; }
  }
  const detail = all / ((H - 2) * (W - 2));
  return {
    focus: Math.round((focus / (W - 20)) * 100),
    tile: right / (all || 1) >= 0.41 && detail > 0.035 && glare / ((H - 2) * (W - 29)) < 0.8,
    dull: detail <= 0.035,
  };
}

// -- logo -----------------------------------------------------------------

/**
 * Trim a logo to what can be seen, and decide whether it can be read on the dark page.
 *
 * Counting dark pixels does not work: the soft shadow around a good logo is dark as well.
 * What separates them is how far across the logo something readable reaches ("spread"), and
 * how bright its brightest quarter is ("light"). A logo that is really a photo is refused too.
 */
function judgeLogo(image) {
  const s = Math.min(1, 900 / image.width);
  const w = Math.max(1, Math.round(image.width * s));
  const h = Math.max(1, Math.round(image.height * s));
  const d = pixels(image, w, h);
  const PAGE = 0.0065;             // luminance of the background
  const ink = new Uint32Array(w);
  const clear = new Uint32Array(w);
  const contrasts = [];
  let [x0, x1, y0, y1] = [w, -1, h, -1];
  for (let y = 0; y < h; y++) {
    for (let q = 0; q < w; q++) {
      const k = (y * w + q) * 4;
      const alpha = d[k + 3] / 255;
      if (d[k + 3] <= 60) continue;
      x0 = Math.min(x0, q); x1 = Math.max(x1, q);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      const seen = luminance(d[k], d[k + 1], d[k + 2]) * alpha + PAGE * (1 - alpha);
      const contrast = (seen + 0.05) / (PAGE + 0.05);
      contrasts.push(contrast);
      ink[q]++;
      if (contrast >= 3) clear[q]++;
    }
  }
  if (x1 < 0) return { readable: false, spread: 0, light: 1 };

  let inked = 0;
  let read = 0;
  let last = -Infinity;            // the last readable column
  let gap = 0;                     // inked columns since then
  for (let q = 0; q < w; q++) {
    if (ink[q] <= h * 0.02) continue;          // only a wisp of shadow in this column
    inked++;
    if (clear[q] >= Math.max(2, ink[q] * 0.12)) {
      // Shadow between two readable letters is not a missing letter.
      read += 1 + (q - last <= w * 0.06 ? gap : 0);
      last = q;
      gap = 0;
    } else gap++;
  }
  contrasts.sort((a, b) => a - b);
  const light = contrasts[Math.floor(contrasts.length * 0.75)];
  const spread = inked ? read / inked : 0;
  const width = x1 - x0 + 1;
  const height = y1 - y0 + 1;
  const photo = contrasts.length > width * height * 0.97
    && width > w * 0.98 && height > h * 0.98 && width / height < 2.2;
  return {
    readable: spread >= 0.8 && light >= 4 && !photo,
    spread: +spread.toFixed(2),
    light: +Math.min(21, Math.max(1, light)).toFixed(1),
    box: [x0 / s, y0 / s, Math.min(width / s, image.width), Math.min(height / s, image.height)],
  };
}

// -- one function per kind ------------------------------------------------

const MAKE = {
  cover(image, via, name) {
    const bare = via === "icon" || via === "none";
    const picture = bare ? card(image, name, ...COVER) : drawCover(image, ...COVER);
    return { picture, facts: colours(picture) };
  },
  scene(image, via) {
    if (via === "steam" || via === "store") {
      const [picture, x] = canvas(...SCENE);
      fill(x, image, ...SCENE, 0.7, 0.25);
      return { picture, facts: judgeScene(picture) };
    }
    // The page writes the name over a scene, so here an icon stands alone.
    const picture = via === "cover" ? sceneFromCover(image)
      : iconGround(image, ...SCENE, SCENE[0] * 0.72, SCENE[1] * 0.45)[0];
    // A group tile never shows a cover, not even a softened one.
    return { picture, facts: { ...judgeScene(picture), tile: false } };
  },
  logo(image) {
    const { readable, spread, light, box } = judgeLogo(image);
    if (!readable) return { picture: null, facts: { spread, light } };
    const [left, top, width, height] = box;
    const s = Math.min(1, LOGO[0] / width, LOGO[1] / height);
    const [picture, x] = canvas(Math.max(1, Math.round(width * s)),
      Math.max(1, Math.round(height * s)));
    x.drawImage(image, left, top, width, height, 0, 0, picture.width, picture.height);
    return { picture, facts: { spread, light } };
  },
};
