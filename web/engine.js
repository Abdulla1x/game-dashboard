// The screen engine. A screen is a list of bands: a shelf, a row of a grid, a line of
// buttons. Each band holds tiles.
//
// Positions are plain numbers worked out once per layout, so a move is arithmetic and never a
// question to the page. Only tiles near the screen exist in the page. Laying out again
// compares the new numbers with the old ones and touches only what differs, so a picture
// that stays never blinks. ARCHITECTURE.md, "The new page", says what has to stay true.

import { element } from "./html.js";
import { glow, library } from "./library.js";
import { clamp, geometry, size } from "./sizes.js";
import { makeTile, updateTile } from "./tiles.js";

const NEAR = 460;          // how far above and below the screen tiles are made
const NEAR_ACROSS = 300;   // the same, sideways
const FAR = 1400;          // beyond this they are taken out again
const GROW = 0.0225;       // a selected cover grows by this much on every side
const RING = 13;           // distance from a tile to its outline

const stage = document.getElementById("stage");
const tiles = new WeakMap();   // element -> tile, for the mouse
let ids = 0;

/** The tile an element belongs to. */
export const tileOf = (element) => tiles.get(element);

/** Draw a band's heading, unless it already says that. */
function setExtra(band) {
  if (band.shownHtml === band.html) return;
  band.shownHtml = band.html;
  band.extra.innerHTML = band.html;
}

export class View {
  /**
   * layout(view) says what is on the screen, with band() and add().
   * frame: the HTML around it, with a .panel when the tiles do not fill the screen.
   */
  constructor(name, layout, { frame = "", overlay = false, kept = false } = {}) {
    Object.assign(this, { name, layout, overlay, kept });
    this.el = element(`<div class="view view-${name}">${frame}</div>`);
    this.world = element('<div class="world"><div class="ring"></div></div>');
    this.ring = this.world.firstElementChild;
    (this.el.querySelector(".panel") || this.el).append(this.world);

    this.bands = [];
    this.tiles = new Map();     // key -> tile
    this.mounted = new Set();   // bands that are in the page
    this.selected = null;
    this.y = 0;                 // how far the page is scrolled
    this.shownY = 0;
    this.columnX = null;        // where up and down aim, kept while moving through rows
    this.first = null;          // key of the tile to start on
    this.laidOut = "";
  }

  // A panel sets its own width, height and margin. A screen follows the window.
  get width() { return this.ownWidth ?? size.width; }
  get height() { return this.ownHeight ?? size.height; }
  get margin() { return this.ownMargin ?? size.margin; }

  // -- laying out ---------------------------------------------------------

  /**
   * options:
   *   key          what this band is, so it can be kept when the layout changes
   *   html         a heading or anything else drawn beside the tiles
   *   free         tiles sit anywhere in the band instead of side by side
   *   roomAbove, roomBelow   how much of the surroundings to keep in view
   *   after        space below the last band
   *   toTop        selecting something here scrolls to the very top
   */
  band(y, height, options = {}) {
    const index = this.bands.length;
    const band = {
      key: `band ${index}`, html: "", roomAbove: 90, roomBelow: size.layout.caption + 30,
      after: size.layout.shelf.after, ...options,
      y, height, index, tiles: [], x: 0, shownX: 0, contentWidth: 0, filled: false,
    };
    this.bands.push(band);
    return band;
  }

  /** `look` is everything that can be seen on the tile, for noticing that it changed. */
  add(band, key, type, x, width, options = {}) {
    const tile = {
      y: 0, height: band.height, ...options,
      key, type, band, x, width, index: band.tiles.length, el: null,
    };
    band.tiles.push(tile);
    this.tiles.set(key, tile);
    band.contentWidth = Math.max(band.contentWidth, x + width + this.margin);
    return tile;
  }

  /** Lay out again if the library or the window changed since the last time. */
  refresh() {
    if (this.laidOut !== `${library.version} ${geometry()}`) this.layOut();
  }

  layOut() {
    const old = { bands: this.bands, tiles: this.tiles, selected: this.selected };
    const anchor = this._anchor();
    this.bands = [];
    this.tiles = new Map();
    this.layout(this);
    this.laidOut = `${library.version} ${geometry()}`;
    const last = this.bands.at(-1);
    this.contentHeight = last ? last.y + last.height + last.after : 0;

    const moved = this._keepBands(old.bands) | this._keepTiles(old.tiles);
    if (moved) this.still();

    const selected = this._sameOrNeighbour(old.selected);
    this.selected = null;
    this.ring.style.visibility = selected ? "" : "hidden";
    if (moved) this._holdPlace(anchor);
    this.y = clamp(this.y, 0, Math.max(0, this.contentHeight - this.height));

    if (!selected) {
      this.place();
      return;
    }
    const isSame = selected.key === old.selected?.key;
    if (moved) this.columnX = null;
    this.select(selected, !isSame);
    if (isSame && anchor?.key === selected.key && !this.isSeen(selected)) this.select(selected);
  }

  /** Lay out from the top, on the first tile. */
  restart() {
    this.selected?.el?.classList.remove("on");
    this.selected = null;
    this.columnX = null;
    this.y = 0;
    this.layOut();
    this.still();
  }

  /** Where a tile is on the screen now, in layout pixels, for growing out of it. */
  placeOf(tile) {
    const grow = tile.type === "cover" ? GROW : 0;
    return {
      x: tile.x - tile.band.x - tile.width * grow, width: tile.width * (1 + 2 * grow),
      y: tile.band.y + tile.y - this.y - tile.height * grow, height: tile.height * (1 + 2 * grow),
    };
  }

  /** Something on screen that should stay where it is: the selected tile, if it can be seen. */
  _anchor() {
    let tile = this.selected;
    if (tile && !this.isSeen(tile)) {
      const band = this.bands.find((b) => b.tiles.length && this._isWhole(b));
      tile = band?.tiles.find((t) => this.isSeen(t)) || null;
    }
    return tile && { key: tile.key, x: tile.x - tile.band.x, y: tile.band.y + tile.y - this.y };
  }

  _holdPlace(anchor) {
    const tile = anchor && this.tiles.get(anchor.key);
    if (!tile || this.y === 0) return;
    this.y = tile.band.y + tile.y - anchor.y;
    if (tile.band.x) tile.band.x = tile.x - anchor.x;
  }

  _sameOrNeighbour(before) {
    const same = before && this.tiles.get(before.key);
    if (same) return same;
    const band = before && this.bands[Math.min(before.band.index, this.bands.length - 1)];
    return band?.tiles[Math.min(before.index, band.tiles.length - 1)]
      || this.tiles.get(this.first)
      || this.bands.find((b) => b.tiles.length)?.tiles[0];
  }

  /** Give each band the element it had. Returns whether any of them moved. */
  _keepBands(before) {
    let moved = 0;
    const old = new Map(before.map((band) => [band.key, band]));
    this.mounted = new Set();
    for (const band of this.bands) {
      const was = old.get(band.key);
      if (!was) { moved = 1; continue; }
      old.delete(band.key);
      band.x = was.x;
      if (was.y !== band.y || was.height !== band.height) moved = 1;
      if (!was.el) continue;
      for (const part of ["el", "track", "extra", "shownX", "shownHtml"]) band[part] = was[part];
      if (was.y !== band.y) band.el.style.top = `${band.y}px`;
      if (was.height !== band.height) band.el.style.height = `${band.height}px`;
      setExtra(band);
      if (band.el.parentNode) this.mounted.add(band);
    }
    for (const gone of old.values()) {
      moved = 1;
      gone.el?.remove();
    }
    return moved;
  }

  /** Give each tile the element it had, changing only what looks different. */
  _keepTiles(before) {
    let moved = 0;
    for (const [key, was] of before) {
      const tile = this.tiles.get(key);
      if (!tile || tile.type !== was.type) {
        moved = 1;
        was.el?.remove();
        continue;
      }
      if (tile.x !== was.x || tile.y !== was.y || tile.width !== was.width
          || tile.height !== was.height || tile.band.key !== was.band.key) moved = 1;
      if (!was.el) continue;
      tile.el = was.el;
      tiles.set(tile.el, tile);
      setBox(tile, was);
      if (tile.look !== was.look) updateTile(tile);
      // Still in the band it left. It goes in the new one now, or when that one is shown.
      if (tile.el.parentNode && tile.el.parentNode !== tile.band.track) {
        if (tile.band.track) tile.band.track.append(tile.el);
        else tile.el.remove();
      }
    }
    return moved | (before.size !== this.tiles.size);
  }

  // -- what exists in the page --------------------------------------------

  _mount(band) {
    if (!band.el) {
      band.el = element(`<div class="band"><div class="extra"></div><div class="track"></div></div>`);
      [band.extra, band.track] = band.el.children;
      band.el.style.top = `${band.y}px`;
      band.el.style.height = `${band.height}px`;
      setExtra(band);
      band.shownX = band.x;
      band.track.style.transform = `translateX(${-band.x}px)`;
    }
    if (!this.mounted.has(band)) {
      this.mounted.add(band);
      this.world.append(band.el);
    }
  }

  _fill(band) {
    const from = Math.min(band.shownX, band.x) - NEAR_ACROSS;
    const to = Math.max(band.shownX, band.x) + this.width + NEAR_ACROSS;
    for (const tile of band.tiles) {
      if (tile.x >= to || tile.x + tile.width <= from) continue;
      if (!tile.el) {
        tile.el = makeTile(tile);
        tile.el.classList.add("tile");
        tile.el.id = `tile${ids++}`;
        tile.el.setAttribute("role", "button");
        tiles.set(tile.el, tile);
        setBox(tile);
      }
      if (tile.el.parentNode !== band.track) band.track.append(tile.el);
    }
    band.filled = true;
  }

  /** Apply the scroll positions, and make sure everything on the way there exists. */
  place() {
    this.y = clamp(this.y, 0, Math.max(0, this.contentHeight - this.height));
    let from = this.shownY;
    if (Math.abs(from - this.y) > this.height) {   // too far to slide past everything
      this.still();
      from = this.y;
    }
    const top = Math.min(from, this.y) - NEAR;
    const bottom = Math.max(from, this.y) + this.height + NEAR;
    for (const band of this.bands) {
      if (band.y > bottom) break;
      if (band.y + band.height < top) continue;
      band.x = clamp(band.x, 0, Math.max(0, band.contentWidth - this.width));
      this._mount(band);
      const slides = band.shownX !== band.x;
      if (slides || !band.filled) this._fill(band);
      if (slides) {
        band.track.style.transform = `translateX(${-band.x}px)`;
        band.shownX = band.x;
      }
    }
    if (this.shownY !== this.y) {
      this.world.style.transform = `translateY(${-this.y}px)`;
      this.shownY = this.y;
    }
    clearTimeout(this.trimming);
    this.trimming = setTimeout(() => this._trim(), 400);
  }

  /** Take out what is far away. The elements are kept, so coming back is cheap. */
  _trim() {
    for (const band of this.mounted) {
      if (band.y + band.height < this.y - FAR || band.y > this.y + this.height + FAR) {
        band.el.remove();
        this.mounted.delete(band);
        continue;
      }
      for (const tile of band.tiles) {
        if (!tile.el?.parentNode || tile === this.selected) continue;
        if (tile.x + tile.width < band.x - this.width || tile.x > band.x + 2 * this.width) {
          tile.el.remove();
          band.filled = false;
        }
      }
    }
  }

  // -- selecting ----------------------------------------------------------

  /** Mark a tile, and scroll to it unless told not to. Returns whether it was another one. */
  select(tile, scroll = true) {
    if (!tile) return false;
    const before = this.selected;
    this.selected = tile;
    if (scroll) this._reveal(tile);
    this.place();
    if (!tile.el?.parentNode) {
      this._mount(tile.band);
      this._fill(tile.band);
    }
    if (before !== tile) {
      before?.el?.classList.remove("on");
      tile.el.classList.add("on");
      if (!this.el.matches(".off, .under")) {
        stage.setAttribute("aria-activedescendant", tile.el.id);
      }
      this.onSelect?.(tile);
    }
    this._outline();
    return before !== tile;
  }

  _reveal(tile) {
    const { band } = tile;
    if (band.contentWidth > this.width) {
      const left = this.margin + (band.free ? 0 : 140);
      const right = this.width - this.margin - 100;
      if (tile.x - band.x < left) band.x = tile.x - left;
      else if (tile.x + tile.width - band.x > right) band.x = tile.x + tile.width - right;
    }
    const top = band.y + tile.y;
    const above = top - band.roomAbove;
    const below = top + tile.height + band.roomBelow;
    if (above < this.y) this.y = above;
    if (below > this.y + this.height) this.y = below - this.height;
    const nearTop = band.index < 2 && top < band.roomAbove + size.layout.top + 60;
    if (band.toTop || nearTop) this.y = 0;
  }

  _outline() {
    const { selected: tile, ring } = this;
    const colour = tile.game ? glow(tile.game) : "#0000";
    if (this.shownGlow !== colour) {
      this.shownGlow = colour;
      ring.style.setProperty("--glow", colour);
    }
    const grow = tile.type === "cover" ? GROW : 0;
    const across = tile.width * grow + RING;
    const down = tile.height * grow + RING;
    const width = Math.round(tile.width + 2 * across);
    const height = Math.round(tile.height + 2 * down);
    const otherSize = this.ringWidth !== width || this.ringHeight !== height;
    ring.style.transition = otherSize ? "none" : "";   // it jumps, it never stretches
    if (otherSize) {
      ring.style.width = `${width}px`;
      ring.style.height = `${height}px`;
      this.ringWidth = width;
      this.ringHeight = height;
    }
    const x = (tile.x - tile.band.x - across).toFixed(1);
    const y = (tile.band.y + tile.y - down).toFixed(1);
    ring.style.transform = `translate(${x}px, ${y}px)`;
  }

  // -- moving -------------------------------------------------------------

  middleOf(tile) { return tile.x - tile.band.x + tile.width / 2; }

  isSeen(tile) {
    const top = tile.band.y + tile.y;
    const left = tile.x - tile.band.x;
    return top + tile.height > this.y + 20 && top < this.y + this.height - 20
      && left + tile.width > 20 && left < this.width - 20;
  }

  _isWhole(band) {
    return band.y >= this.y - 20 && band.y + band.height <= this.y + this.height + 20;
  }

  /** One step. Returns whether there was somewhere to go. */
  move(direction, held = false) {
    const from = this.selected;
    if (!from) return false;
    const sideways = direction === "left" || direction === "right";
    if (from.adjust && sideways) {
      from.adjust(direction === "left" ? -1 : 1, held);
      return true;
    }
    if (this.columnX === null) this.columnX = this.middleOf(from);
    const to = this.next(direction);
    if (!to) {
      if (!held) this.onEdge?.(direction);
      return false;
    }
    this.pace(held);
    this.select(to);
    if (sideways) this.columnX = this.middleOf(to);
    return true;
  }

  /** Where a direction leads: along the band, or to the nearest tile of the next one. */
  next(direction) {
    const from = this.selected;
    const sideways = direction === "left" || direction === "right";
    const step = direction === "left" || direction === "up" ? -1 : 1;
    if (!this.isSeen(from)) {   // the wheel moved the page away: start from what is visible
      const band = this.bands.find((b) => b.tiles.length && this._isWhole(b)) || from.band;
      return this._nearest(band.tiles.filter((t) => this.isSeen(t)), this.columnX ?? this.margin);
    }
    if (from.band.free) {
      const inside = this._inside(from, sideways, step);
      if (inside || sideways) return inside;
    } else if (sideways) {
      return from.band.tiles[from.index + step] || null;
    }
    for (let i = from.band.index + step; i >= 0 && i < this.bands.length; i += step) {
      const band = this.bands[i];
      let within = band.tiles.filter((t) => {
        const middle = this.middleOf(t);
        return middle > 0 && middle < this.width;
      });
      if (!within.length) continue;
      if (band.free) {   // come in at the edge that is being crossed
        const edgeOf = (t) => (step < 0 ? t.y + t.height : t.y);
        const edge = Math[step < 0 ? "max" : "min"](...within.map(edgeOf));
        within = within.filter((t) => Math.abs(edgeOf(t) - edge) < 40);
      }
      return this._nearest(within, this.columnX);
    }
    return null;
  }

  _nearest(candidates, x) {
    let best = null;
    let least = Infinity;
    for (const tile of candidates) {
      const left = tile.x - tile.band.x;
      const outside = Math.max(left - x, x - left - tile.width, 0);
      const distance = outside * 4 + Math.abs(this.middleOf(tile) - x) * 0.01;
      if (distance < least) { least = distance; best = tile; }
    }
    return best;
  }

  /** The neighbour in a band where tiles sit anywhere. */
  _inside(from, sideways, step) {
    let best = null;
    let least = Infinity;
    const [start, length] = sideways ? ["x", "width"] : ["y", "height"];
    const [side, breadth] = sideways ? ["y", "height"] : ["x", "width"];
    for (const tile of from.band.tiles) {
      if (tile === from) continue;
      const gap = step > 0 ? tile[start] - from[start] - from[length]
        : from[start] - tile[start] - tile[length];
      const overlap = Math.min(from[side] + from[breadth], tile[side] + tile[breadth])
        - Math.max(from[side], tile[side]);
      if (gap < 0 || overlap <= 0) continue;
      const off = sideways ? Math.abs(tile.y - from.y)
        : Math.abs(this.middleOf(tile) - (this.columnX ?? this.middleOf(from)));
      const distance = gap * 10 + off;
      if (distance < least) { least = distance; best = tile; }
    }
    return best;
  }

  /** Jump to a tile. `top`: how far below the top of the screen its band should land. */
  goTo(key, { top = null, still = false } = {}) {
    const tile = typeof key === "string" ? this.tiles.get(key) : key;
    if (!tile) return false;
    if (still) this.still();
    else this.pace(false);
    if (top !== null) this.y = tile.band.y - top;
    this.select(tile);
    this.columnX = this.middleOf(tile);
    return true;
  }

  scroll(across, down, band) {
    this.pace(false);
    if (band && across) band.x += across;
    if (down) this.y += down;
    this.place();
    if (this.selected) this._outline();
  }

  // -- pace of the slide --------------------------------------------------

  /** Slower and even while a direction is held, quick for a single step. */
  pace(held) {
    if (this.held === held) return;
    this.held = held;
    this.el.classList.toggle("held", held);
  }

  /** The next changes land at once, without sliding. */
  still() {
    this.el.classList.add("still");
    cancelAnimationFrame(this.stillFrame);
    this.stillFrame = requestAnimationFrame(() => {
      this.stillFrame = requestAnimationFrame(() => this.el.classList.remove("still"));
    });
  }
}

function setBox(tile, was = {}) {
  for (const [side, value] of [["left", "x"], ["top", "y"], ["width", "width"], ["height", "height"]]) {
    if (tile[value] !== was[value]) tile.el.style[side] = `${tile[value]}px`;
  }
}
