// Effects move a value around what is underneath. An effect is
//   { shape, size, time, spread, width, dir, block, mirror, colour, over, along }
// time: how long one round takes. spread: how far apart the fixtures are, 1 is a whole round over all
// of them. width: the lit part of a round, in percent. block: how many neighbours move as one.
// over: what it does on a fixture with pixels, see OVER. along: how it goes over a matrix, see ALONG.
// While it runs it also has i and n, the place of the fixture and how many there are. When some of
// them have pixels it has at and of, the same in pixels, and px, how many this one had then.
//
// One with steps of its own also has { steps, around }. A step is { any, values, len, fade }: `values` has
// entries per fixture as in a cue, `any` has them for every fixture. len: its part of the round, next to the
// others. fade: how much of that it takes to get there, in percent, 0 is a jump. around: the values go around
// what is underneath instead of over it. In here every step has `v`, the values for this fixture (see `stepsFor`).

import { gridOf, spotOf } from './cells.js';
import { ATTRS, FX_ON } from './rig.js';

export const FX = {
  chase: { name: 'Chase', attr: 'fxDim', icon: 'linear_scale', width: true },
  wave: { name: 'Wave', attr: 'fxDim', icon: 'waves' },
  build: { name: 'Build up', attr: 'fxDim', icon: 'trending_up' },
  fall: { name: 'Fade away', attr: 'fxDim', icon: 'trending_down' },
  random: { name: 'Random', attr: 'fxDim', icon: 'grain', width: true },
  circle: { name: 'Circle', attr: 'fxPos', icon: 'trip_origin' },
  eight: { name: 'Figure eight', attr: 'fxPos', icon: 'all_inclusive' },
  sway: { name: 'Side to side', attr: 'fxPos', icon: 'swap_horiz' },
  nod: { name: 'Up and down', attr: 'fxPos', icon: 'swap_vert' },
  rainbow: { name: 'Rainbow', attr: 'fxCol', icon: 'gradient' },
  swap: { name: 'Colour jump', attr: 'fxCol', icon: 'invert_colors', width: true, colour: true },
  blend: { name: 'Colour fade', attr: 'fxCol', icon: 'opacity', colour: true },
  stepsDim: { name: 'Own steps', attr: 'fxDim', icon: 'stairs', steps: true },
  stepsPos: { name: 'Own steps', attr: 'fxPos', icon: 'stairs', steps: true },
  stepsCol: { name: 'Own steps', attr: 'fxCol', icon: 'stairs', steps: true },
  stepsGobo: { name: 'Own steps', attr: 'fxGobo', icon: 'stairs', steps: true },
};
export const FX_KINDS = { fxDim: 'Brightness', fxPos: 'Movement', fxCol: 'Colour', fxGobo: 'Gobo' };
export const DIRECTIONS = { forward: 'Forwards', back: 'Backwards', bounce: 'Back and forth' };
export const OVER = { line: 'One long line of all the pixels', each: 'The same on every fixture', whole: 'Each fixture as one light' };
export const ALONG = { columns: 'From side to side', rows: 'From top to bottom', pixels: 'Pixel by pixel, row by row' };

export function newEffect(shape) {
  const { attr, steps } = FX[shape];
  return {
    shape, size: attr === 'fxPos' && !steps ? 25 : 100, time: { beats: 4 }, spread: steps ? 0 : 1, width: shape === 'chase' ? 0 : 50,
    dir: 'forward', block: 1, mirror: false, over: 'line', along: 'columns', colour: [255, 255, 255],
    ...(steps ? { steps: [], around: false } : {}),
  };
}
export const newStep = (shape) => ({ len: 1, fade: FX[shape].attr === 'fxPos' ? 100 : 0 });
// The steps of all effects in a show, for whoever changes stored values
export const stepsIn = (show) => show.presets.flatMap((p) => (p.type === 'effect' ? Object.values(p.any)[0].steps ?? [] : []));

const part = (x) => ((x % 1) + 1) % 1;
const luck = (a, b) => part(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);

// The places that fixtures in a row get in an effect.
export function placesOf(fixtures) {
  const pixels = fixtures.map((f) => f.pixels ?? 1);
  const of = pixels.reduce((sum, px) => sum + px, 0);
  let at = 0;
  return pixels.map((px, i) => {
    const place = { i, n: pixels.length, ...(of > pixels.length ? { at, of, px } : {}) };
    at += px;
    return place;
  });
}

// The place in the row of pixel k of a fixture that has px of them. On a matrix whole columns or rows
// move as one. A column counts as one step, also next to fixtures that are not a matrix.
// What is from here on runs for every pixel in every frame, so it makes as few new things as it can.
function placeOf(fx, k, px, fixture) {
  const { i, n, of, at } = fx;
  if (fx.over === 'whole') return { i, n };
  const { cols, rows } = gridOf(fixture);
  if (px > 1) {
    const spot = spotOf(fixture, k);
    const col = spot[0];
    const row = spot[1];
    if (cols > 1 && rows > 1 && fx.along !== 'pixels') {
      if (fx.along === 'rows') return { i: row, n: rows };
      if (fx.over === 'each') return { i: col, n: cols };
      if (of && fx.px === px) return { i: at / rows + col, n: of / rows };
      return { i: i * cols + col, n: n * cols };
    }
    k = row * cols + col;
  }
  if (fx.over === 'each') return px > 1 ? { i: k, n: px } : { i, n };
  if (of && fx.px === px) return { i: at + k, n: of };
  return { i: i * px + k, n: n * px };
}

// Where a fixture is in its round. `rounds` counts up for as long as the effect runs. `place` is { i, n }.
function phase(fx, rounds, place) {
  let { i, n } = place;
  if (fx.block > 1) {
    i = Math.floor(i / fx.block);
    n = Math.ceil(n / fx.block);
  }
  if (fx.mirror) {
    i = Math.min(i, n - 1 - i);
    if (n > 1) n = Math.ceil(n / 2);
  }
  const away = (i / n) * fx.spread;
  if (FX[fx.shape].steps) { // backwards is all of it in reverse, the steps too
    if (fx.dir === 'back') return { i, n, p: part(-rounds - away) };
    const p = part(rounds - away);
    return { i, n, p: fx.dir === 'bounce' ? Math.min(1 - 1e-9, 1 - Math.abs(1 - p * 2)) : p };
  }
  if (fx.dir === 'bounce') {
    const there = 1 - Math.abs(1 - part(rounds) * 2);
    return { i, n, p: part(FX[fx.shape].attr === 'fxPos' ? there - away : (there * (n - 1)) / n - away + 1e-9) };
  }
  if (fx.dir === 'back') return { i, n, p: part(FX[fx.shape].attr === 'fxPos' ? away - rounds : rounds + away) };
  return { i, n, p: part(rounds - away) };
}

// Reads the steps at its place in the round. `under` is what counts when a fixture is not in a step.
function stepAt(fx, rounds, place) {
  const { p } = phase(fx, rounds, place);
  const { steps } = fx;
  let at = p * steps.reduce((sum, step) => sum + step.len, 0) + 1e-9;
  let k = 0;
  while (k < steps.length - 1 && at >= steps[k].len) at -= steps[k++].len;
  const to = steps[k];
  // back and forth turns around at the first step, so nothing comes before that one
  const from = steps[k - 1] ?? (fx.dir === 'bounce' ? to : steps[steps.length - 1]);
  const t = to.fade > 0 ? Math.min(1, at / to.len / (to.fade / 100)) : 1;
  return (attr, under, jumps = false) => {
    const [a, b] = [from.v[attr] ?? under, to.v[attr] ?? under];
    if (jumps || ATTRS[attr].snap) return b;
    // heads start and stop softly
    return a + (b - a) * (fx.shape === 'stepsPos' ? 0.5 - 0.5 * Math.cos(t * Math.PI) : t);
  };
}
// `o` is a fixture, or one pixel of it
function steps(o, fx, rounds, place = fx, jumps = false, attrs = FX_ON[FX[fx.shape].attr]) {
  if (!fx.steps.length) return;
  const depth = (fx.size / 100) * (fx.amount ?? 1);
  if (!(depth > 0)) return;
  const at = stepAt(fx, rounds, place);
  for (const attr of attrs) {
    if (!(attr in o)) continue;
    if (fx.around && attr === 'dim') o.dim *= 1 - depth + (depth * at(attr, 100)) / 100;
    else if (fx.around && ['pan', 'tilt'].includes(attr)) {
      const first = fx.steps[0].v[attr] ?? 0;
      o[attr] += (at(attr, first) - first) * depth;
    } else {
      const to = at(attr, o[attr], jumps);
      o[attr] = ATTRS[attr].snap ? to : o[attr] + (to - o[attr]) * depth;
    }
  }
}

// How bright it is at its place in the round, from 0 to 1
function wave(fx, rounds, place) {
  const { i, n, p } = phase(fx, rounds, place);
  switch (fx.shape) {
    case 'chase': return p < Math.max(fx.width / 100, 1 / n) ? 1 : 0;
    case 'wave': return 0.5 + 0.5 * Math.cos(p * 2 * Math.PI);
    case 'build': return p;
    case 'fall': return 1 - p;
    default: return luck(Math.floor(rounds * 8), i) < fx.width / 100 ? 1 : 0; // random
  }
}

function dim(o, fx, rounds, place) {
  if (FX[fx.shape].steps) return steps(o, fx, rounds, place);
  const depth = (fx.size / 100) * (fx.amount ?? 1);
  o.dim *= 1 - depth + depth * wave(fx, rounds, place);
}

const RGB = ['r', 'g', 'b'];
const RAINBOW = [0, 4, 2];
function colour(o, fx, rounds, place, jumps) {
  if (FX[fx.shape].steps) return steps(o, fx, rounds, place, jumps, RGB);
  const { n, p } = phase(fx, rounds, place);
  let much = (fx.size / 100) * (fx.amount ?? 1);
  if (fx.shape === 'swap') much *= p < Math.max(fx.width / 100, 1 / n) ? 1 : 0;
  else if (fx.shape !== 'rainbow') much *= 0.5 + 0.5 * Math.cos(p * 2 * Math.PI);
  for (let k = 0; k < 3; k++) {
    const to = fx.shape === 'rainbow' ? 255 * Math.min(1, Math.max(0, Math.abs(((p * 6 + RAINBOW[k]) % 6) - 3) - 1)) : fx.colour[k];
    o[RGB[k]] = o[RGB[k]] * (1 - much) + to * much;
  }
}

// Changes the values `o` of one fixture. `roundsOf` tells how far an effect has come. A fixture with
// pixels gets o.pixels, each with its own dim, r, g and b; its own values are then their average.
// `jumps`: its colours can't fade, because they are on a wheel.
export function applyEffects(o, roundsOf, fixture = {}, jumps = false) {
  const { pixels = 1 } = fixture;
  if (o.fxGobo) steps(o, o.fxGobo, roundsOf(o.fxGobo));
  if (o.fxPos && FX[o.fxPos.shape].steps) steps(o, o.fxPos, roundsOf(o.fxPos));
  else if (o.fxPos) {
    const fx = o.fxPos;
    const a = phase(fx, roundsOf(fx), fx).p * 2 * Math.PI;
    const size = fx.size * (fx.amount ?? 1);
    if (fx.shape === 'circle') [o.pan, o.tilt] = [o.pan + Math.sin(a) * size * 0.8, o.tilt + Math.cos(a) * size * 0.35];
    else if (fx.shape === 'eight') [o.pan, o.tilt] = [o.pan + Math.sin(a) * size, o.tilt + Math.sin(2 * a) * size * 0.35];
    else if (fx.shape === 'nod') o.tilt += Math.sin(a) * size;
    else o.pan += Math.sin(a) * size;
  }
  const dims = o.fxDim && roundsOf(o.fxDim);
  const colours = o.fxCol && roundsOf(o.fxCol);
  // these are for the fixture as a whole
  if (o.fxCol && FX[o.fxCol.shape].steps) steps(o, o.fxCol, colours, o.fxCol, jumps, ['uv', 'wheel']);
  if (pixels === 1 && !o.fxDim && !o.fxCol) return;
  const parts = [];
  const sum = { dim: 0, r: 0, g: 0, b: 0 };
  for (let k = 0; k < pixels; k++) {
    const one = { dim: o.dim, r: o.r, g: o.g, b: o.b };
    if (o.fxDim) dim(one, o.fxDim, dims, placeOf(o.fxDim, k, pixels, fixture));
    if (o.fxCol) colour(one, o.fxCol, colours, placeOf(o.fxCol, k, pixels, fixture), jumps);
    parts.push(one);
    sum.dim += one.dim;
    sum.r += one.r;
    sum.g += one.g;
    sum.b += one.b;
  }
  if (pixels > 1) o.pixels = parts;
  for (const attr of ['dim', 'r', 'g', 'b']) if (attr in o) o[attr] = sum[attr] / pixels;
}
