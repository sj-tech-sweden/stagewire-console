// Effects move a value around what is underneath. An effect is
//   { shape, size, time, spread, width, dir, block, mirror, colour, over, along }
// time: how long one round takes. spread: how far apart the fixtures are, 1 is a whole round over all
// of them. width: the lit part of a round, in percent. block: how many neighbours move as one.
// over: what it does on a fixture with pixels, see OVER. along: how it goes over a matrix, see ALONG.
// While it runs it also has i and n, the place of the fixture and how many there are. When some of
// them have pixels it has at and of, the same in pixels, and px, how many this one had then.

import { gridOf, spotOf } from './cells.js';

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
};
export const FX_KINDS = { fxDim: 'Brightness', fxPos: 'Movement', fxCol: 'Colour' };
export const DIRECTIONS = { forward: 'Forwards', back: 'Backwards', bounce: 'Back and forth' };
export const OVER = { line: 'One long line of all the pixels', each: 'The same on every fixture', whole: 'Each fixture as one light' };
export const ALONG = { columns: 'From side to side', rows: 'From top to bottom', pixels: 'Pixel by pixel, row by row' };

export function newEffect(shape) {
  return {
    shape, size: FX[shape].attr === 'fxPos' ? 25 : 100, time: { beats: 4 }, spread: 1, width: shape === 'chase' ? 0 : 50,
    dir: 'forward', block: 1, mirror: false, over: 'line', along: 'columns', colour: [255, 255, 255],
  };
}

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
function placeOf(fx, k, px, fixture) {
  if (fx.over === 'whole') return fx;
  const { cols, rows } = gridOf(fixture);
  if (px > 1) {
    const [col, row] = spotOf(fixture, k);
    if (cols > 1 && rows > 1 && fx.along !== 'pixels') {
      if (fx.along === 'rows') return { ...fx, i: row, n: rows };
      if (fx.over === 'each') return { ...fx, i: col, n: cols };
      if (fx.of && fx.px === px) return { ...fx, i: fx.at / rows + col, n: fx.of / rows };
      return { ...fx, i: fx.i * cols + col, n: fx.n * cols };
    }
    k = row * cols + col;
  }
  if (fx.over === 'each') return px > 1 ? { ...fx, i: k, n: px } : fx;
  if (fx.of && fx.px === px) return { ...fx, i: fx.at + k, n: fx.of };
  return { ...fx, i: fx.i * px + k, n: fx.n * px };
}

// Where a fixture is in its round. `rounds` counts up for as long as the effect runs.
function phase(fx, rounds) {
  let [i, n] = fx.block > 1 ? [Math.floor(fx.i / fx.block), Math.ceil(fx.n / fx.block)] : [fx.i, fx.n];
  if (fx.mirror) [i, n] = [Math.min(i, n - 1 - i), n > 1 ? Math.ceil(n / 2) : n];
  const away = (i / n) * fx.spread;
  if (fx.dir === 'bounce') {
    const there = 1 - Math.abs(1 - part(rounds) * 2);
    return { i, n, p: part(FX[fx.shape].attr === 'fxPos' ? there - away : (there * (n - 1)) / n - away + 1e-9) };
  }
  if (fx.dir === 'back') return { i, n, p: part(FX[fx.shape].attr === 'fxPos' ? away - rounds : rounds + away) };
  return { i, n, p: part(rounds - away) };
}

function dim(o, fx, rounds) {
  const { i, n, p } = phase(fx, rounds);
  const lit = Math.max(fx.width / 100, 1 / n);
  const wave = {
    chase: () => (p < lit ? 1 : 0),
    wave: () => 0.5 + 0.5 * Math.cos(p * 2 * Math.PI),
    build: () => p,
    fall: () => 1 - p,
    random: () => (luck(Math.floor(rounds * 8), i) < fx.width / 100 ? 1 : 0),
  }[fx.shape]();
  const depth = (fx.size / 100) * (fx.amount ?? 1);
  o.dim *= 1 - depth + depth * wave;
}

function colour(o, fx, rounds) {
  const { n, p } = phase(fx, rounds);
  const depth = (fx.size / 100) * (fx.amount ?? 1);
  ['r', 'g', 'b'].forEach((c, k) => {
    let to = 255 * Math.min(1, Math.max(0, Math.abs(((p * 6 + [0, 4, 2][k]) % 6) - 3) - 1)); // rainbow
    let much = depth;
    if (fx.shape !== 'rainbow') {
      to = fx.colour[k];
      much *= fx.shape === 'swap' ? (p < Math.max(fx.width / 100, 1 / n) ? 1 : 0) : 0.5 + 0.5 * Math.cos(p * 2 * Math.PI);
    }
    o[c] = o[c] * (1 - much) + to * much;
  });
}

// Changes the values `o` of one fixture. `roundsOf` tells how far an effect has come. A fixture with
// pixels gets o.pixels, each with its own dim, r, g and b; its own values are then their average.
export function applyEffects(o, roundsOf, fixture = {}) {
  const { pixels = 1 } = fixture;
  if (o.fxPos) {
    const fx = o.fxPos;
    const a = phase(fx, roundsOf(fx)).p * 2 * Math.PI;
    const size = fx.size * (fx.amount ?? 1);
    if (fx.shape === 'circle') [o.pan, o.tilt] = [o.pan + Math.sin(a) * size * 0.8, o.tilt + Math.cos(a) * size * 0.35];
    else if (fx.shape === 'eight') [o.pan, o.tilt] = [o.pan + Math.sin(a) * size, o.tilt + Math.sin(2 * a) * size * 0.35];
    else if (fx.shape === 'nod') o.tilt += Math.sin(a) * size;
    else o.pan += Math.sin(a) * size;
  }
  const [dims, colours] = [o.fxDim && roundsOf(o.fxDim), o.fxCol && roundsOf(o.fxCol)];
  const parts = Array.from({ length: pixels }, (_, k) => {
    const part = { dim: o.dim, r: o.r, g: o.g, b: o.b };
    if (o.fxDim) dim(part, placeOf(o.fxDim, k, pixels, fixture), dims);
    if (o.fxCol) colour(part, placeOf(o.fxCol, k, pixels, fixture), colours);
    return part;
  });
  if (pixels > 1) o.pixels = parts;
  for (const attr of ['dim', 'r', 'g', 'b']) if (attr in o) o[attr] = parts.reduce((sum, part) => sum + part[attr], 0) / pixels;
}
