// From the values an operator reads to the DMX levels of a fixture. A channel is [name, role, how];
// `how` says what its values mean, see how() in engine/make_library.py.

import { ATTRS } from './rig.js';
import { pixelsOf, UNIVERSE } from './patch.js';

const PAN = 540; // degrees, when the library does not know
const TILT = 270;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// What the other colours of an LED add to red, green and blue. White follows what the three have in
// common, amber and lime what is left between red and green. UV and indigo wait for a control of their own.
const EXTRA = {
  w: ({ r, g, b }) => Math.min(r, g, b),
  a: ({ r, g, b }) => Math.max(0, Math.min(r, g * 2) - b),
  lime: ({ r, g, b }) => Math.max(0, Math.min(r, g) - b),
  uv: () => 0,
  indigo: () => 0,
};
const INK = { c: 'r', m: 'g', y: 'b' };
const LEDS = ['r', 'g', 'b', ...Object.keys(EXTRA)];

// What is the same for every frame of a type
const known = new WeakMap();
function about(type) {
  if (known.has(type)) return known.get(type);
  const seen = {};
  const list = type.channels.map(([, role, how]) => {
    const nth = seen[role] ?? 0;
    seen[role] = nth + 1;
    return { role, how, nth };
  });
  const pixels = pixelsOf(type);
  const count = (role) => seen[role] ?? 0;
  const mixes = ['r', 'g', 'b'].every(count) || ['c', 'm', 'y'].every(count);
  // One dimmer for each pixel, sometimes with one for all of them in front
  const own = pixels > 1 && count('dim') >= pixels ? count('dim') - pixels : -1;
  const found = { list, pixels, mixes, own, count };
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
  const { list, pixels, mixes, own, count } = about(type);
  const parts = o.pixels ?? Array(pixels).fill(o);
  const brightest = pixels > 1 && o.pixels ? Math.max(...parts.map((p) => p.level)) : o.level;
  const [pan, tilt, zoomFrom, zoomTo] = type.range ?? [0, 0, 0, 0];
  const whole = (v) => clamp(Math.round(v), 0, 255);
  // Which pixel a channel belongs to. Channels past the last pixel are for the fixture as a whole.
  const partOf = (nth, role) => (count(role) >= pixels ? parts[nth] ?? { ...o, level: brightest } : { ...o, level: brightest });
  // What a colour channel has to do itself, because no dimmer does it
  const left = (part) => {
    if (own >= 0) return 1;
    if (!count('dim')) return part.level / 100;
    return brightest > 0 ? part.level / brightest : 1; // a dark fixture has its colour ready
  };
  const dimmer = (nth) => {
    if (own < 0) return brightest / 100;
    return nth < own ? 1 : parts[nth - own].level / 100;
  };
  const half = (value, fine) => {
    const steps = Math.round(value * 65535);
    return fine ? steps & 255 : steps >> 8;
  };

  return list.map(({ role, how, nth }) => {
    if (role === 'dim') {
      const [low, high] = how ?? [0, 255];
      const level = dimmer(nth);
      if (count('dimFine') && !how) return half(level, false);
      return level > 0 ? whole(low + (high - low) * level) : 0;
    }
    if (role === 'dimFine') return half(dimmer(nth), true);
    if (LEDS.includes(role)) {
      const part = partOf(nth, role);
      return whole((mixes ? EXTRA[role]?.(part) ?? part[role] : 255) * left(part));
    }
    if (role in INK) return whole(255 - (o[INK[role]] ?? 255));
    if (role === 'pan' || role === 'panFine') return half(movement(o.pan ?? 0, pan || PAN, fixture.panInvert, fixture.turn), role === 'panFine');
    if (role === 'tilt' || role === 'tiltFine') return half(movement(o.tilt ?? 0, tilt || TILT, fixture.tiltInvert), role === 'tiltFine');
    if (role === 'strobe') {
      const [open, slow, fast] = how ?? [0, 10, 255];
      return o.strobe > 0 && slow !== undefined ? whole(slow + ((fast - slow) * o.strobe) / ATTRS.strobe.max) : open;
    }
    if (role === 'gobo') return nth ? how?.[0] ?? 0 : how?.[o.gobo ?? 0] ?? how?.[0] ?? 0;
    if (role === 'zoom') {
      const [from, to] = zoomTo ? [zoomFrom, zoomTo] : [ATTRS.zoom.min, ATTRS.zoom.max];
      const wide = clamp(((o.zoom ?? ATTRS.zoom.def) - from) / (to - from), 0, 1);
      return whole(255 * (how === -1 ? 1 - wide : wide));
    }
    return how ?? 0;
  });
}

// Universe number -> its 512 levels, for everything that is patched. Where two fixtures share a
// channel the highest one wins, so two that are meant to do the same can.
export function dmxOf(show, out) {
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
  return universes;
}
