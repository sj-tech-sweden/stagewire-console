// From the values an operator reads to the DMX levels of a fixture. A channel is [name, role, how];
// `how` says what its values mean, see ../qxf.js.

import { cellsOf } from './cells.js';
import { about, coarseOf, isFine, restOf, wheelAt } from './channels.js';
import { ATTRS } from './rig.js';
import { pixelsOf, UNIVERSE } from './patch.js';

const PAN = 540; // degrees, when the library does not know
const TILT = 270;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// What the other colours of an LED add to red, green and blue. White follows what the three have in
// common, amber and lime what is left between red and green, and indigo the blue without green. UV has a
// control of its own.
const EXTRA = {
  w: ({ r, g, b }) => Math.min(r, g, b),
  a: ({ r, g, b }) => Math.max(0, Math.min(r, g * 2) - b),
  lime: ({ r, g, b }) => Math.max(0, Math.min(r, g) - b),
  indigo: ({ g, b }) => Math.max(0, b - g),
};
const INK = { c: 'r', m: 'g', y: 'b' };
const LEDS = ['r', 'g', 'b', 'uv', ...Object.keys(EXTRA)];

// What is the same for every frame of a type
const known = new WeakMap();
function layoutOf(type) {
  if (known.has(type)) return known.get(type);
  const seen = {};
  const pixels = pixelsOf(type);
  const cells = cellsOf(type, pixels);
  const { mixes, extras, ...place } = about(type.channels);
  const list = type.channels.map(([, role, how], i) => {
    const nth = seen[role] ?? 0;
    seen[role] = nth + 1;
    const x = extras.indexOf(i);
    // The value that turns this channel as it is
    const raw = x >= 0 ? `x${x + 1}` : role === 'prism' && i === place.prism ? 'prism' : '';
    return { role: coarseOf(role), fine: isFine(role), how, nth, cell: cells[i], raw, wheel: i === place.wheel };
  });
  const count = (role) => seen[role] ?? 0;
  // Which pixels have a dimmer of their own, sometimes with one for all of them besides
  const own = new Set(list.flatMap(({ role, fine, cell }) => (role === 'dim' && !fine && cell !== null ? [cell] : [])));
  const found = { list, pixels, mixes, own, count, rest: about(type.channels).rest };
  known.set(type, found);
  return found;
}

// 0 degrees is the middle of the movement. Turned and mirrored as the fixture hangs.
function movement(degrees, range, invert, turn = 0) {
  const at = (invert ? -degrees : degrees) + turn;
  const inside = Math.abs(at) > range / 2 && Math.abs(at) - 360 >= -range / 2 ? at - Math.sign(at) * 360 : at;
  return clamp(0.5 + inside / range, 0, 1);
}

// The levels of one fixture, in the order of its channels. `o` is what the engine puts out for it.
export function levelsOf(type, fixture, o) {
  const { list, pixels, mixes, own, count, rest } = layoutOf(type);
  const parts = o.pixels ?? Array(pixels).fill(o);
  const brightest = pixels > 1 && o.pixels ? Math.max(...parts.map((p) => p.level)) : o.level;
  const [pan, tilt, zoomFrom, zoomTo] = type.range ?? [0, 0, 0, 0];
  const whole = (v) => clamp(Math.round(v), 0, 255);
  // What a channel has to show: one pixel, or the fixture as a whole
  const all = { ...o, level: brightest };
  const partOf = (cell) => (cell === null ? all : parts[cell] ?? all);
  // What a colour channel has to do itself, because no dimmer does it
  const left = (cell) => {
    const part = partOf(cell);
    if (own.has(cell) || (cell === null && own.size)) return 1;
    if (own.size || !count('dim')) return part.level / 100;
    return brightest > 0 ? part.level / brightest : 1; // a dark fixture has its colour ready
  };
  const dimmer = (cell) => {
    if (!own.size) return brightest / 100;
    return cell === null ? 1 : partOf(cell).level / 100;
  };
  // A share from 0 to 1 over the whole channel. With a fine channel beside it each gets its half of 16 bits.
  const spread = (role, fine, value) => {
    if (!count(`${role}Fine`)) return whole(value * 255);
    const steps = Math.round(clamp(value, 0, 1) * 65535);
    return fine ? steps & 255 : steps >> 8;
  };

  return list.map(({ role, fine, how, nth, cell, raw, wheel }) => {
    if (raw) return whole(o[raw] ?? rest[raw] ?? 0);
    if (wheel) return wheelAt(type.channels, o).value;
    if (role === 'dim') {
      const level = dimmer(cell);
      if (fine || !how) return spread(role, fine, level);
      const [low, high] = how;
      return level > 0 ? whole(low + (high - low) * level) : 0;
    }
    if (LEDS.includes(role)) {
      const part = partOf(cell);
      // UV is for the fixture as a whole
      const value = !mixes ? 255 : role === 'uv' ? o.uv ?? 0 : EXTRA[role]?.(part) ?? part[role];
      return spread(role, fine, (value / 255) * left(cell));
    }
    if (role in INK) return spread(role, fine, 1 - (partOf(cell)[INK[role]] ?? 255) / 255);
    if (role === 'pan') return spread(role, fine, movement(o.pan ?? 0, pan || PAN, fixture.panInvert, fixture.turn));
    if (role === 'tilt') return spread(role, fine, movement(o.tilt ?? 0, tilt || TILT, fixture.tiltInvert));
    if (role === 'strobe') {
      const [open, slow, fast] = how ?? [0, 10, 255];
      return o.strobe > 0 && slow !== undefined ? whole(slow + ((fast - slow) * o.strobe) / ATTRS.strobe.max) : open;
    }
    if (role === 'gobo') return nth ? how?.[0] ?? 0 : how?.[o.gobo ?? 0] ?? how?.[0] ?? 0;
    if (role === 'zoom') {
      const [from, to] = zoomTo ? [zoomFrom, zoomTo] : [ATTRS.zoom.min, ATTRS.zoom.max];
      const wide = clamp(((o.zoom ?? ATTRS.zoom.def) - from) / (to - from), 0, 1);
      return spread(role, fine, how === -1 ? 1 - wide : wide);
    }
    if (role === 'focus') return spread(role, fine, (o.focus ?? rest.focus ?? ATTRS.focus.def) / 100);
    return nth || !Array.isArray(how) ? restOf(how) : how[0] ?? 0;
  });
}

// Universe number -> its 512 levels, for everything that is patched. Where two fixtures share a
// channel the highest one wins, so two that are meant to do the same can. `test` is what the fixture
// editor tries on one of them: { id, levels }, where null leaves a channel as it is.
export function dmxOf(show, out, test) {
  const universes = new Map();
  const types = new Map(show.types.map((t) => [t.id, t]));
  for (const f of show.fixtures) {
    const type = types.get(f.type);
    if (!f.address || !type) continue;
    if (!universes.has(f.universe)) universes.set(f.universe, new Uint8Array(UNIVERSE));
    const levels = universes.get(f.universe);
    levelsOf(type, f, out[f.id]).forEach((level, i) => {
      const at = f.address - 1 + i;
      if (at < UNIVERSE) levels[at] = Math.max(levels[at], level);
    });
  }
  const tried = test && show.fixtures.find((f) => f.id === test.id);
  if (tried?.address) {
    if (!universes.has(tried.universe)) universes.set(tried.universe, new Uint8Array(UNIVERSE));
    test.levels.forEach((level, i) => {
      if (level !== null && tried.address + i <= UNIVERSE) universes.get(tried.universe)[tried.address - 1 + i] = level;
    });
  }
  return universes;
}
