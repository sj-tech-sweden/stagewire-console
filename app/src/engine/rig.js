// The attributes the console controls, and geometry for aiming. Values are in the units an operator
// reads (percent, degrees, 0-255), never DMX: the engine turns them into channels per fixture type.

import { AUTO, EXTRAS } from './channels.js';

// `some`: only shown when a selected fixture has it. `raw`: the plain value of a channel, which means something
// else on every type of fixture, so it is never handed from one type to another.
const raw = { min: 0, max: 255, step: 1, unit: '', def: 0, snap: true, some: true, raw: true };
export const ATTRS = {
  dim: { name: 'Dimmer', type: 'dimmer', min: 0, max: 100, step: 1, unit: '%', def: 0 },
  strobe: { name: 'Strobe', type: 'dimmer', min: 0, max: 20, step: 0.5, unit: ' Hz', def: 0 },
  pan: { name: 'Pan', type: 'position', min: -270, max: 270, step: 1, unit: '°', def: 0 },
  tilt: { name: 'Tilt', type: 'position', min: -120, max: 120, step: 1, unit: '°', def: 0 },
  r: { name: 'Red', type: 'colour', min: 0, max: 255, step: 2, unit: '', def: 255 },
  g: { name: 'Green', type: 'colour', min: 0, max: 255, step: 2, unit: '', def: 255 },
  b: { name: 'Blue', type: 'colour', min: 0, max: 255, step: 2, unit: '', def: 255 },
  uv: { name: 'UV', type: 'colour', min: 0, max: 255, step: 2, unit: '', def: 0, some: true },
  wheel: { ...raw, name: 'Colour wheel', type: 'colour', min: AUTO, def: AUTO },
  gobo: { name: 'Gobo', type: 'gobo', min: 0, max: 5, step: 1, unit: '', def: 0, snap: true },
  zoom: { name: 'Zoom', type: 'beam', min: 4, max: 50, step: 1, unit: '°', def: 20 },
  focus: { name: 'Focus', type: 'beam', min: 0, max: 100, step: 0.5, unit: '%', def: 50, some: true },
  prism: { ...raw, name: 'Prism', type: 'beam' },
  ...Object.fromEntries(Array.from({ length: EXTRAS }, (_, i) => [`x${i + 1}`, { ...raw, name: `Other channel ${i + 1}`, type: 'beam' }])),
};

// Effects run on top of the value underneath. Each kind is one more "attribute" that cues can hold.
export const FX_ATTRS = { fxDim: 'dimmer', fxPos: 'position', fxCol: 'colour', fxGobo: 'gobo' };
// What each kind changes. A fixture needs the first one to do it.
export const FX_ON = { fxDim: ['dim'], fxPos: ['pan', 'tilt'], fxCol: ['r', 'g', 'b', 'uv', 'wheel'], fxGobo: ['gobo'] };

export const TYPES = [
  { id: 'look', name: 'Looks', icon: 'auto_awesome' },
  { id: 'dimmer', name: 'Dimmer', icon: 'light_mode' },
  { id: 'colour', name: 'Colour', icon: 'palette' },
  { id: 'position', name: 'Position', icon: 'open_with' },
  { id: 'gobo', name: 'Gobo', icon: 'texture' },
  { id: 'beam', name: 'Beam', icon: 'filter_tilt_shift' },
  { id: 'effect', name: 'Effects', icon: 'autorenew' },
  { id: 'time', name: 'Fades', icon: 'timelapse' },
];

export const typeOf = (attr) => (attr in FX_ATTRS ? 'effect' : ATTRS[attr].type);
export const has = (fixture, attr) => fixture.attrs.includes(attr in FX_ATTRS ? FX_ON[attr][0] : attr);

const deg = 180 / Math.PI;

// Pan and tilt that point a hanging head at a place on stage. x is to the right, y towards the
// audience and z up, in metres. Pan 0 and tilt 0 is straight down.
export function aim(fixture, target) {
  const [dx, dy, dz] = [0, 1, 2].map((i) => target[i] - fixture.pos[i]);
  const flat = Math.hypot(dx, dy);
  return { pan: flat < 0.01 ? 0 : Math.round(Math.atan2(dx, dy) * deg), tilt: Math.round(Math.atan2(flat, -dz) * deg) };
}
