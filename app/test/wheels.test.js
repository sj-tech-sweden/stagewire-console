import assert from 'node:assert/strict';
import test from 'node:test';
import { createEngine } from '../src/engine/engine.js';
import { emptyShow } from '../src/engine/show.js';
import { attrsOf, readType } from '../src/engine/patch.js';
import { levelsOf } from '../src/engine/dmx.js';
import { rangeOf, wheelAt } from '../src/engine/channels.js';
import { newerTypes } from '../src/library.js';
import { colourFrom } from '../src/colours.js';
import { typesFrom, writeFixture } from '../src/qxf.js';
import { readList, typeOfMode } from '../src/typeDraft.js';

const WHEEL = { ranges: [[0, 9, 'Open', '#ffffff'], [10, 19, 'Red', '#ff0000'], [20, 29, 'Blue', '#0000ff'], [30, 39, 'Red and blue', '#ff0000/#0000ff'], [40, 255, 'Rainbow']] };
const SPOT = {
  maker: 'A', model: 'Spot', mode: '8', channels: [['Dimmer', 'dim'], ['Pan', 'pan'], ['Tilt', 'tilt'], ['Colour', 'wheel', WHEEL],
    ['Prism', 'prism', { ranges: [[0, 127, 'Out'], [128, 255, 'In']] }], ['Focus', 'focus'], ['Frost', '', { ranges: [[0, 9, 'Out'], [10, 255, 'More and more']] }], ['Iris', '', 255]],
};
const PAR = { maker: 'A', model: 'Par', mode: '4', channels: [['Red', 'r'], ['Green', 'g'], ['Blue', 'b'], ['UV', 'uv']] };

function rig(...types) {
  let time = 0;
  const engine = createEngine(emptyShow(), { now: () => time });
  types.forEach((type, i) => assert.equal(engine.run('patchAdd', { type, first: i * 10 + 1, count: 2, universe: 1, address: i * 50 + 1 }) ?? '', ''));
  const levels = (id) => {
    const f = engine.state.show.fixtures.find((one) => one.id === id);
    return levelsOf(engine.state.show.types.find((t) => t.id === f.type), f, engine.output().out[id]);
  };
  return { engine, levels, wait: (seconds) => { time += seconds; engine.tick(); }, pick: (...ids) => engine.run('select', { ids, mode: 'only' }) };
}
const preset = (engine, name) => engine.state.show.presets.find((p) => p.name === name).id;

test('a colour preset turns the wheel to the nearest colour, at once, and the picture shows what is there', () => {
  const { engine, levels, wait, pick } = rig(SPOT, PAR);
  engine.run('setFade', { of: 'colour', time: 2 });
  pick(1, 11);
  engine.run('preset', { id: preset(engine, 'Red') });
  assert.equal(levels(1)[3], 14);
  wait(3);
  engine.run('preset', { id: preset(engine, 'Purple') });
  wait(1); // the par is halfway, the wheel never passes another colour
  assert.equal(levels(1)[3], 24);
  const { out } = engine.output();
  assert.deepEqual([out[1].r, out[1].g, out[1].b], [0, 0, 255]);
  assert.ok(out[11].r > 130 && out[11].r < 255);
});

test('black is dark on a fixture with only a wheel', () => {
  const { engine, pick } = rig(SPOT);
  pick(1);
  engine.run('set', { attr: 'dim', value: 100 });
  for (const attr of ['r', 'g', 'b']) engine.run('set', { attr, value: 0 });
  assert.equal(engine.output().out[1].level, 0);
});

test('the wheel can be put anywhere by hand until a colour takes it back', () => {
  const { engine, levels, pick } = rig(SPOT);
  pick(1);
  engine.run('set', { attr: 'wheel', value: 35 });
  assert.equal(levels(1)[3], 35);
  assert.deepEqual([engine.output().out[1].r, engine.output().out[1].b], [128, 128]);
  engine.run('preset', { id: preset(engine, 'Blue') });
  assert.equal(levels(1)[3], 24);
  engine.run('set', { attr: 'wheel', value: 200 });
  engine.run('nudge', { attr: 'r', by: 1 });
  assert.equal(engine.output().out[1].base.wheel, -1);
});

test('a wheel on a fixture that mixes colours stays open and can filter the light', () => {
  const { engine, levels, pick } = rig({ ...SPOT, channels: [['C', 'c'], ['M', 'm'], ['Y', 'y'], ['Wheel', 'wheel', { ...WHEEL, rest: 5 }]] });
  pick(1);
  engine.run('preset', { id: preset(engine, 'Red') });
  assert.deepEqual(levels(1), [0, 255, 255, 5]);
  engine.run('set', { attr: 'wheel', value: 25 });
  assert.deepEqual(levels(1), [0, 255, 255, 25]);
  assert.deepEqual(engine.output().out[1].tint, [0, 0, 1]);
});

test('prism, focus and channels without a role are turned, and rest where the type says', () => {
  const { engine, levels, pick } = rig(SPOT);
  assert.deepEqual(levels(1).slice(4), [0, 128, 0, 255]);
  pick(1);
  engine.run('set', { attr: 'prism', value: 200 });
  engine.run('set', { attr: 'focus', value: 100 });
  engine.run('set', { attr: 'x1', value: 40 });
  engine.run('nudge', { attr: 'x2', by: -5 });
  assert.deepEqual(levels(1).slice(4), [200, 255, 40, 250]);
  const { channels } = engine.state.show.types[0];
  assert.equal(rangeOf(channels, 'prism', 200)[2], 'In');
  assert.equal(rangeOf(channels, 'x1', 40)[2], 'More and more');
});

test('a plain value stays with the type it was made for', () => {
  const other = { maker: 'B', model: 'Other', mode: '', channels: [['Dimmer', 'dim'], ['Reset', ''], ['Prism', 'prism']] };
  const { engine, levels, pick } = rig(SPOT, other);
  pick(1, 2, 11);
  engine.run('set', { attr: 'x1', value: 200 });
  engine.run('set', { attr: 'prism', value: 200 });
  assert.equal(levels(2)[6], 200);
  assert.deepEqual(levels(11), [0, 0, 0]);
  engine.run('storePreset', { type: 'beam', name: 'Soft' });
  engine.run('clear');
  engine.run('clear');
  pick(1, 11);
  engine.run('preset', { id: preset(engine, 'Soft') });
  assert.equal(levels(1)[6], 200);
  assert.deepEqual(levels(11), [0, 0, 0]);
  // and does not come along to another type
  engine.run('patchType', { ids: [1], type: other });
  assert.deepEqual(levels(1), [0, 0, 0]);
});

test('a channel that can reset the fixture is only set by choosing a range', () => {
  const { engine, levels, pick } = rig({ ...SPOT, channels: [['Dimmer', 'dim'], ['Control', '', { ranges: [[0, 9, 'No function'], [10, 19, 'Reset all'], [20, 255, 'Fans off']] }]] });
  pick(1);
  engine.run('nudge', { attr: 'x1', by: 15 });
  engine.run('set', { attr: 'x1', value: 15, quiet: true });
  assert.equal(levels(1)[1], 0);
  engine.run('set', { attr: 'x1', value: 14 });
  assert.equal(levels(1)[1], 14);
});

test('pale colours on a wheel are found by their hue', () => {
  const pale = ['#ffffff', '#546fa5', '#61b35a', '#f4d0a8', '#ad6097', '#bc4c4d'];
  const channels = [['Wheel', 'wheel', { ranges: pale.map((colour, i) => [i * 10, i * 10 + 9, '', colour]) }]];
  const near = (r, g, b) => pale[Math.floor(wheelAt(channels, { r, g, b }).value / 10)];
  assert.deepEqual([near(255, 255, 255), near(0, 40, 255), near(0, 255, 40), near(255, 176, 92), near(255, 0, 230), near(255, 0, 0), near(255, 215, 0), near(0, 210, 255)],
    ['#ffffff', '#546fa5', '#61b35a', '#f4d0a8', '#ad6097', '#bc4c4d', '#f4d0a8', '#546fa5']);
});

test('values follow their channel when the type is changed', () => {
  const { engine, levels, pick } = rig(SPOT);
  pick(1);
  engine.run('set', { attr: 'x1', value: 77 });
  const { id } = engine.state.show.types[0];
  engine.run('typesSave', { types: [{ ...SPOT, id, channels: [['Dimmer', 'dim'], ['Iris', '', 255], ['New', ''], ['Frost', '']] }] });
  assert.deepEqual(levels(1), [0, 255, 0, 77]);
  engine.run('typesSave', { types: [{ ...SPOT, id, channels: [['Dimmer', 'dim'], ['New', '']] }] });
  assert.deepEqual(levels(1), [0, 0]);
});

test('a colour preset turns UV off, and one with UV keeps it', () => {
  const { engine, levels, pick } = rig(PAR);
  pick(1);
  engine.run('set', { attr: 'dim', value: 100 });
  engine.run('set', { attr: 'uv', value: 200 });
  assert.equal(levels(1)[3], 200);
  engine.run('storePreset', { type: 'colour', name: 'White and UV' });
  engine.run('preset', { id: preset(engine, 'Red') });
  assert.deepEqual(levels(1), [255, 0, 0, 0]);
  engine.run('preset', { id: preset(engine, 'White and UV') });
  assert.deepEqual(levels(1), [255, 255, 255, 200]);
});

test('fine channels of colours, zoom and focus get the other half of 16 bits', () => {
  const type = { maker: 'A', model: 'Fine', mode: '', channels: [['Red', 'r'], ['Red fine', 'rFine'], ['Green', 'g'], ['Green fine', 'gFine'], ['Blue', 'b'], ['Blue fine', 'bFine'], ['Focus', 'focus'], ['Focus fine', 'focusFine']] };
  const o = { r: 255, g: 100.5, b: 0, level: 50, dim: 50, focus: 50 };
  const levels = levelsOf(readType(type), {}, o);
  const both = (i) => levels[i] * 256 + levels[i + 1];
  assert.ok(Math.abs(both(0) - 32768) <= 1);
  assert.ok(Math.abs(both(2) - (65535 * 100.5) / 510) <= 1);
  assert.equal(both(4), 0);
  assert.ok(Math.abs(both(6) - 32768) <= 1);
  // and with cells every cell has its own
  const cells = readType({ ...type, channels: [1, 2].flatMap((n) => ['r', 'rFine', 'g', 'gFine', 'b', 'bFine'].map((role) => [`${role} ${n}`, role])) });
  assert.equal(cells.pixels, 2);
  assert.equal(cells.cells, undefined);
  const dark = levelsOf(cells, {}, { ...o, pixels: [{ r: 255, g: 255, b: 255, level: 100 }, { r: 255, g: 255, b: 255, level: 0 }] });
  assert.deepEqual(dark, [...Array(6).fill(255), ...Array(6).fill(0)]);
});

test('ranges and their colours come through a file and a list from a manual', () => {
  const type = readType({ ...SPOT, own: true, channels: SPOT.channels.map((c) => (c[1] === 'focus' ? ['Lens', 'focus', { rest: 20, ranges: [[0, 200, 'Near to far'], [201, 255, 'By itself']] }] : c)) });
  const { types, notes } = typesFrom(writeFixture([type]).text);
  assert.deepEqual(notes, []);
  assert.deepEqual(types[0].channels.map((c) => c.slice(1)), type.channels.map((c) => c.slice(1)));
  const { rows } = readList('1 Dimmer\n2 Colour wheel\n0-9 Open\n10-19 Deep red\n20-29 Red + Blue\n30-255 Rainbow\n3 Frost\n0-10 Out\n11-255 In');
  assert.deepEqual(rows[1].how, { ranges: [[0, 9, 'Open', '#ffffff'], [10, 19, 'Deep red', '#cc0000'], [20, 29, 'Red + Blue', '#ff00ff'], [30, 255, 'Rainbow']] });
  assert.deepEqual(rows[2].how, { ranges: [[0, 10, 'Out'], [11, 255, 'In']] });
  assert.ok(attrsOf(typeOfMode({ maker: '', model: 'x' }, { mode: '', grid: { cols: 1, rows: 1 }, rows }).channels).includes('r'));
  assert.equal(colourFrom('Colour 7'), null);
});

test('ranges from somewhere else are put right', () => {
  const type = readType({ ...SPOT, channels: [['W', 'wheel', { rest: 999, ranges: [[30, 20, ' B ', 'red'], [0, 19, 'A', '#FF0000'], 'x'] }], ['P', 'prism', { ranges: 7 }]] });
  assert.deepEqual(type.channels, [['W', 'wheel', { rest: 255, ranges: [[0, 19, 'A', '#ff0000'], [20, 30, 'B']] }], ['P', 'prism']]);
});

test('a show from before gets the ranges that the library knows now', () => {
  const { engine, levels, pick } = rig({ maker: 'Martin', model: 'Mac Quantum Profile', mode: 'Basic', channels: [['Dimmer', 'dim']] });
  const old = engine.state.show.types[0];
  assert.deepEqual(newerTypes([old]), []); // not the channels of that mode
  const [demo] = newerTypes([{ id: 7, maker: 'Chauvet', model: 'COLORdash Par-Quad 7', mode: '6-channel', own: false, pixels: 1, channels: [['Dimmer', 'dim'], ['Red', 'r'], ['Green', 'g'], ['Blue', 'b'], ['Amber', 'a'], ['Strobe', '']] }]);
  assert.equal(demo.id, 7);
  assert.equal(demo.channels[5][1], 'strobe');
  pick(1);
  engine.run('typesKnow', { types: [{ ...demo, id: old.id }] }); // another number of channels
  assert.equal(levels(1).length, 1);
  assert.equal(engine.state.canUndo, true);
});

test('highlight opens the wheel, the gobo and the prism, and leaves the focus', () => {
  const { engine, levels, pick } = rig(SPOT);
  pick(1);
  engine.run('preset', { id: preset(engine, 'Red') });
  engine.run('set', { attr: 'prism', value: 200 });
  engine.run('set', { attr: 'focus', value: 80 });
  engine.run('set', { attr: 'pan', value: 45 });
  const was = levels(1);
  engine.run('highlight');
  const now = levels(1);
  assert.equal(now[0], 255);
  assert.ok(now[3] < 10, 'open');
  assert.ok(now[4] < 128, 'out');
  assert.deepEqual([now[1], now[5]], [was[1], was[5]]);
  engine.run('highlight', { on: false });
  assert.deepEqual(levels(1), was);
});
