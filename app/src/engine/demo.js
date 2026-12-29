// A made-up rig and show, shaped like what StageWire's API gives, so the screen opens in use.

import { aim } from './rig.js';
import { attrsOf, inARow, kindOf, pixelsOf, PLACES, standardStage } from './patch.js';
import { placesOf } from './effects.js';
import { emptyShow, noExecutors, standardPresets } from './show.js';

// Real fixtures from QLC+'s library, so the patch looks like one
const TYPES = [
  { id: 1, maker: 'Chauvet', model: 'COLORdash Par-Quad 7', mode: '6-channel', own: false, pixels: 1, channels: [['Dimmer', 'dim'], ['Red', 'r'], ['Green', 'g'], ['Blue', 'b'], ['Amber', 'a'], ['Strobe', 'strobe', [0, 11, 255]]] },
  { id: 2, maker: 'Martin', model: 'Mac Quantum Profile', mode: 'Basic', own: false, pixels: 1, range: [540, 268, 12, 36], channels: [['Strobe/shutter effect', 'strobe', [34, 50, 200]], ['Dimmer', 'dim'], ['Cyan', 'c'], ['Magenta', 'm'], ['Yellow', 'y'], ['Color wheel', 'wheel'], ['Gobo selection', 'gobo', [0, 7, 12, 17, 22, 27, 32, 37, 42, 47, 52, 57, 62]], ['Gobo indexing', 'gobo', [0]], ['Gobo rotation speed', ''], ['Static gobo wheel gobo selection, wheel rotation, random gobo', ''], ['Prism rotation', 'prism'], ['Iris', ''], ['Zoom', 'zoom', -1], ['Focus', 'focus'], ['Pan', 'pan'], ['Pan fine', 'panFine'], ['Tilt', 'tilt'], ['Tilt fine', 'tiltFine'], ['Control/Settings', '']] },
  { id: 3, maker: 'Generic', model: 'Generic RGB', mode: 'RGB Dimmer', own: false, pixels: 1, channels: [['Red', 'r'], ['Green', 'g'], ['Blue', 'b'], ['Dimmer', 'dim']] },
  { id: 4, maker: 'Showtec', model: 'LED Light Bar 8', mode: 'd-P4', own: false, pixels: 8, channels: [['Red S1', 'r'], ['Green S1', 'g'], ['Blue S1', 'b'], ['Red S2', 'r'], ['Green S2', 'g'], ['Blue S2', 'b'], ['Red S3', 'r'], ['Green S3', 'g'], ['Blue S3', 'b'], ['Red S4', 'r'], ['Green S4', 'g'], ['Blue S4', 'b'], ['Red S5', 'r'], ['Green S5', 'g'], ['Blue S5', 'b'], ['Red S6', 'r'], ['Green S6', 'g'], ['Blue S6', 'b'], ['Red S7', 'r'], ['Green S7', 'g'], ['Blue S7', 'b'], ['Red S8', 'r'], ['Green S8', 'g'], ['Blue S8', 'b'], ['Strobe', 'strobe', [0, 11, 255]], ['Master Dimmer', 'dim']] },
];

const at = (from, to, count, i) => (count < 2 ? from : from + ((to - from) * i) / (count - 1));

export function demoShow() {
  const fixtures = [];
  const add = (first, count, type, address, make) => {
    const { channels } = TYPES[type - 1];
    const patched = inARow(address, Array(count).fill(channels.length));
    for (let i = 0; i < count; i++) {
      const fixture = { id: first + i, ...make(i), type, attrs: attrsOf(channels), pixels: pixelsOf(TYPES[type - 1]), ...patched[i] };
      fixtures.push({ ...fixture, kind: kindOf(fixture.attrs, fixture.pos) });
    }
  };
  add(1, 4, 1, { universe: 1, address: 1 }, (i) => ({ name: `Truss par ${i + 1}`, place: 'Middle truss', pos: [at(-3.6, 3.6, 4, i), -1.5, 3.3] }));
  add(5, 4, 1, { universe: 1, address: 25 }, (i) => ({ name: `Floor par ${i + 1}`, place: 'Floor', pos: [at(-4.2, 4.2, 4, i), -2.4, 0.2] }));
  add(101, 6, 2, { universe: 2, address: 1 }, (i) => ({ name: `Spot ${i + 1}`, place: 'Back truss', pos: [at(-4.6, 4.6, 6, i), -2, 4.6] }));
  add(201, 2, 3, { universe: 1, address: 101 }, (i) => ({ name: `Front wash ${i + 1}`, place: 'Front truss', pos: [at(-2.6, 2.6, 2, i), 4, 5.8] }));

  add(301, 4, 4, { universe: 3, address: 1 }, (i) => ({ name: `LED bar ${i + 1}`, place: 'Low truss', pos: [at(-3.9, 3.9, 4, i), -2.2, 2.1] }));

  const ids = (test) => fixtures.filter(test).map((f) => f.id);
  const heads = fixtures.filter((f) => f.kind === 'head');
  const groups = [
    { id: 1, name: 'All spots', fixtures: heads.map((f) => f.id) },
    { id: 2, name: 'Spots odd', fixtures: [101, 103, 105] },
    { id: 3, name: 'Spots even', fixtures: [102, 104, 106] },
    { id: 4, name: 'Truss pars', fixtures: ids((f) => f.type === 1 && f.kind === 'par') },
    { id: 5, name: 'Floor pars', fixtures: ids((f) => f.kind === 'floor') },
    { id: 6, name: 'All pars', fixtures: ids((f) => f.type === 1) },
    { id: 7, name: 'Front', fixtures: ids((f) => f.kind === 'front') },
    { id: 8, name: 'LED bars', fixtures: ids((f) => f.pixels > 1) },
  ];

  const presets = standardPresets();
  const preset = (type, name, any, values = {}) => presets.push({ id: presets.length + 1, type, name, values, ...(any ? { any } : {}) });
  const point = (name, target) => preset('position', name, null, Object.fromEntries(heads.map((f, i) => [f.id, aim(f, target(f, i))])));
  point('Singer', () => [0, 1.6, 1.4]);
  point('Stage wide', (f) => [f.pos[0], 0.5, 0]);
  point('Fan out', (f) => [f.pos[0] * 2, 2, 0]);
  point('Cross', (f) => [-f.pos[0], 1.5, 0]);
  point('Audience', (f) => [f.pos[0] * 1.3, 9, 1.5]);
  point('Straight down', (f) => [f.pos[0], f.pos[1], 0]);
  ['Dots', 'Bars', 'Breakup', 'Star', 'Rings'].forEach((name, i) => preset('gobo', name, { gobo: i + 1 }));

  const id = (type, name) => presets.find((p) => p.type === type && p.name === name).id;
  const use = (fixtureIds, ...links) => Object.fromEntries(fixtureIds.map((f) => [f, Object.fromEntries(
    links.flatMap(([type, name]) => {
      const found = presets.find((p) => p.type === type && p.name === name);
      return Object.keys(found.any ?? found.values[f]).map((attr) => [attr, { p: id(type, name) }]);
    }),
  )]));
  const effect = (fixtureIds, attr, name) => {
    const places = placesOf(fixtureIds.map((one) => fixtures.find((f) => f.id === one)));
    return Object.fromEntries(fixtureIds.map((f, i) => [f, { [attr]: { p: id('effect', name), ...places[i] } }]));
  };
  const join = (...maps) => {
    const out = {};
    for (const map of maps) for (const [f, entries] of Object.entries(map)) out[f] = { ...out[f], ...entries };
    return out;
  };
  const cue = (no, name, fade, ...maps) => ({ no, name, fade, values: join(...maps) });
  const [spots, back, floor, pars, front, bars] = [1, 4, 5, 6, 7, 8].map((g) => groups[g - 1].fixtures);
  const colour = (name) => ['colour', name];
  const full = ['dimmer', 'Full'];

  const look = (name, ...maps) => presets.push({ id: presets.length + 1, type: 'look', name, values: join(...maps) });
  look('Blue wave', use(pars, colour('Blue')), effect(pars, 'fxDim', 'Wave'), use(spots, full, colour('Cyan'), ['position', 'Fan out']), effect(spots, 'fxPos', 'Circle'));
  look('Fire', use(back, colour('Amber')), use(floor, colour('Red')), effect(pars, 'fxDim', 'Sparkle'), use(spots, full, colour('Warm'), ['position', 'Straight down']));
  look('Rainbow spots', use(spots, full, ['position', 'Cross'], ['beam', 'Narrow']), effect(spots, 'fxCol', 'Rainbow'), effect(spots, 'fxPos', 'Side to side'));

  look('Pixel run', use(bars, full), effect(bars, 'fxCol', 'Rainbow'), effect(bars, 'fxDim', 'Runner'));

  const filled = [
    ['Front wash', 80, [cue(1, 'Warm', 2, use(front, full, colour('Warm')))]],
    ['Par colours', 100, [
      cue(1, 'Blue and pink', 2, use(back, full, colour('Blue')), use(floor, full, colour('Pink'))),
      cue(2, 'Amber', 2, use(back, colour('Amber')), use(floor, colour('Red'))),
      cue(3, 'Cyan and purple', 2, use(back, colour('Cyan')), use(floor, colour('Purple'))),
      cue(4, 'White hit', 0, use(pars, colour('White'))),
    ]],
    ['Spot looks', 90, [
      cue(1, 'Fan, cyan', 2, use(spots, full, colour('Cyan'), ['position', 'Fan out'], ['beam', 'Narrow'])),
      cue(2, 'Cross, magenta', 2, use(spots, colour('Magenta'), ['position', 'Cross'])),
      cue(3, 'Singer, warm', 3, use(spots, colour('Warm'), ['position', 'Singer'], ['beam', 'Medium'])),
      cue(4, 'Audience, white', 2, use(spots, colour('White'), ['position', 'Audience'], ['gobo', 'Breakup'])),
    ]],
    ['Spot circle', 100, [cue(1, 'Circle', 1, effect(spots, 'fxPos', 'Circle'))]],
    ['Par chase', 100, [cue(1, 'Chase', 0, effect(pars, 'fxDim', 'Chase'))]],
    ['Blinder', 100, [cue(1, 'All white', 0, use([...pars, ...front], full, colour('White')))]],
    ['Strobe', 100, [cue(1, 'Strobe', 0, use([...pars, ...spots], ['dimmer', 'Strobe']))]],
  ];
  const executors = noExecutors();
  filled.forEach(([name, level, cues], i) => Object.assign(executors[i], { name, level, cues }));
  executors[0].yields = false; // the front light is there again when a blinder goes
  // The first ones on page 2 show what else a fader can be
  Object.assign(executors[8], { kind: 'fade', of: 'colour' });
  Object.assign(executors[9], { kind: 'speed' });
  Object.assign(executors[10], { kind: 'size' });

  // and the ones that are only a button
  [
    ['Spots only', 'swap', [cue(1, 'White', 0, use(spots, full, colour('White'), ['position', 'Audience']))]],
    ['White hit', 'flash', [cue(1, 'White', 0, use([...pars, ...bars], full, colour('White')))]],
    ['Bars red', 'toggle', [cue(1, 'Red', 1, use(bars, full, colour('Red')))]],
    ['Bar runner', 'temp', [cue(1, 'Runner', 1, use(bars, full, colour('Cyan')), effect(bars, 'fxDim', 'Runner'))]],
  ].forEach(([name, button, cues], i) => Object.assign(executors[16 + i], { name, cues, buttons: [button] }));

  return { ...emptyShow('Demo show'), stage: standardStage(PLACES.map((p) => p.name)), types: structuredClone(TYPES), fixtures, groups, presets, executors };
}
