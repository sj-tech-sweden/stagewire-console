// A made-up rig and show, shaped like what StageWire's API gives, so the screen opens in use.

import { aim } from './rig.js';
import { attrsOf, inARow, kindOf } from './patch.js';

// Real fixtures from QLC+'s library, so the patch looks like one
const TYPES = [
  { id: 1, maker: 'Chauvet', model: 'COLORdash Par-Quad 7', mode: '6-channel', own: false, channels: [['Dimmer', 'dim'], ['Red', 'r'], ['Green', 'g'], ['Blue', 'b'], ['Amber', 'a'], ['Strobe', 'strobe']] },
  { id: 2, maker: 'Martin', model: 'Mac Quantum Profile', mode: 'Basic', own: false, channels: [['Strobe/shutter effect', 'strobe'], ['Dimmer', 'dim'], ['Cyan', 'c'], ['Magenta', 'm'], ['Yellow', 'y'], ['Color wheel', 'wheel'], ['Gobo selection', 'gobo'], ['Gobo indexing', 'gobo'], ['Gobo rotation speed', ''], ['Static gobo wheel gobo selection, wheel rotation, random gobo', ''], ['Prism rotation', 'prism'], ['Iris', 'strobe'], ['Zoom', 'zoom'], ['Focus', 'focus'], ['Pan', 'pan'], ['Pan fine', 'panFine'], ['Tilt', 'tilt'], ['Tilt fine', 'tiltFine'], ['Control/Settings', '']] },
  { id: 3, maker: 'Generic', model: 'Generic RGB', mode: 'RGB Dimmer', own: false, channels: [['Red', 'r'], ['Green', 'g'], ['Blue', 'b'], ['Dimmer', 'dim']] },
];

const at = (from, to, count, i) => (count < 2 ? from : from + ((to - from) * i) / (count - 1));

// Presets that suit any fixture, so a new show does not start with empty pools.
export function standardPresets() {
  const presets = [];
  const preset = (type, name, any) => presets.push({ id: presets.length + 1, type, name, values: {}, any });
  for (const [name, dim] of [['Full', 100], ['75 %', 75], ['Half', 50], ['25 %', 25], ['Zero', 0]]) preset('dimmer', name, { dim });
  preset('dimmer', 'Strobe', { dim: 100, strobe: 10 });
  preset('dimmer', 'Strobe off', { strobe: 0 });
  for (const [name, r, g, b] of [
    ['White', 255, 255, 255], ['Warm', 255, 176, 92], ['Amber', 255, 120, 0], ['Red', 255, 0, 0],
    ['Pink', 255, 50, 140], ['Magenta', 255, 0, 230], ['Purple', 130, 20, 255], ['Blue', 0, 40, 255],
    ['Cyan', 0, 210, 255], ['Mint', 60, 255, 170], ['Green', 0, 255, 40], ['Yellow', 255, 215, 0],
  ]) preset('colour', name, { r, g, b });
  for (const [name, zoom] of [['Narrow', 6], ['Medium', 20], ['Wide', 42]]) preset('beam', name, { zoom });
  preset('gobo', 'Open', { gobo: 0 });
  return presets;
}

const EXECUTORS = 16;
const noExecutors = () => Array.from({ length: EXECUTORS }, (_, i) => ({ id: i + 1, name: '', level: 100, cues: [] }));

export function emptyShow(name = 'New show') {
  return { name, fade: 2, types: [], fixtures: [], groups: [], presets: standardPresets(), executors: noExecutors() };
}

export function demoShow() {
  const fixtures = [];
  const add = (first, count, type, address, make) => {
    const { channels } = TYPES[type - 1];
    const patched = inARow(address, Array(count).fill(channels.length));
    for (let i = 0; i < count; i++) {
      const fixture = { id: first + i, ...make(i), type, attrs: attrsOf(channels), ...patched[i] };
      fixtures.push({ ...fixture, kind: kindOf(fixture.attrs, fixture.pos) });
    }
  };
  add(1, 4, 1, { universe: 1, address: 1 }, (i) => ({ name: `Truss par ${i + 1}`, place: 'Middle truss', pos: [at(-3.6, 3.6, 4, i), -1.5, 3.3] }));
  add(5, 4, 1, { universe: 1, address: 25 }, (i) => ({ name: `Floor par ${i + 1}`, place: 'Floor', pos: [at(-4.2, 4.2, 4, i), -2.4, 0.2] }));
  add(101, 6, 2, { universe: 2, address: 1 }, (i) => ({ name: `Spot ${i + 1}`, place: 'Back truss', pos: [at(-4.6, 4.6, 6, i), -2, 4.6] }));
  add(201, 2, 3, { universe: 1, address: 101 }, (i) => ({ name: `Front wash ${i + 1}`, place: 'Front truss', pos: [at(-2.6, 2.6, 2, i), 4, 5.8] }));

  const ids = (test) => fixtures.filter(test).map((f) => f.id);
  const heads = fixtures.filter((f) => f.kind === 'head');
  const groups = [
    { id: 1, name: 'All spots', fixtures: heads.map((f) => f.id) },
    { id: 2, name: 'Spots odd', fixtures: [101, 103, 105] },
    { id: 3, name: 'Spots even', fixtures: [102, 104, 106] },
    { id: 4, name: 'Truss pars', fixtures: ids((f) => f.kind === 'par') },
    { id: 5, name: 'Floor pars', fixtures: ids((f) => f.kind === 'floor') },
    { id: 6, name: 'All pars', fixtures: ids((f) => f.kind === 'par' || f.kind === 'floor') },
    { id: 7, name: 'Front', fixtures: ids((f) => f.kind === 'front') },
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
  const effect = (fixtureIds, attr, fx) => Object.fromEntries(fixtureIds.map((f, i) => [f, { [attr]: { fx: { ...fx, i, n: fixtureIds.length } } }]));
  const join = (...maps) => {
    const out = {};
    for (const map of maps) for (const [f, entries] of Object.entries(map)) out[f] = { ...out[f], ...entries };
    return out;
  };
  const cue = (no, name, fade, ...maps) => ({ no, name, fade, values: join(...maps) });
  const [spots, back, floor, pars, front] = [1, 4, 5, 6, 7].map((g) => groups[g - 1].fixtures);
  const colour = (name) => ['colour', name];
  const full = ['dimmer', 'Full'];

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
    ['Spot circle', 100, [cue(1, 'Circle', 1, effect(spots, 'fxPos', { shape: 'circle', size: 25, rate: 1, spread: 1 }))]],
    ['Par chase', 100, [cue(1, 'Chase', 0, effect(pars, 'fxDim', { shape: 'chase', size: 100, rate: 2, spread: 1 }))]],
    ['Blinder', 100, [cue(1, 'All white', 0, use([...pars, ...front], full, colour('White')))]],
    ['Strobe', 100, [cue(1, 'Strobe', 0, use([...pars, ...spots], ['dimmer', 'Strobe']))]],
  ];
  const executors = noExecutors();
  filled.forEach(([name, level, cues], i) => Object.assign(executors[i], { name, level, cues }));

  return { name: 'Demo show', fade: 2, types: structuredClone(TYPES), fixtures, groups, presets, executors };
}
