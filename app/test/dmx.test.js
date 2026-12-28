import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine/engine.js';
import { demoShow } from '../src/engine/demo.js';
import { dmxOf, levelsOf } from '../src/engine/dmx.js';

const type = (channels, more = {}) => ({ channels: channels.map((c) => (Array.isArray(c) ? [c[0], ...c] : [c, c])), ...more });
const light = { dim: 100, level: 100, r: 255, g: 255, b: 255, strobe: 0, pan: 0, tilt: 0, gobo: 0, zoom: 20 };
const levels = (channels, o, fixture = {}, more) => levelsOf(type(channels, more), fixture, { ...light, ...o });

test('LEDs with and without a dimmer', () => {
  assert.deepEqual(levels(['dim', 'r', 'g', 'b'], { level: 50, g: 100, b: 0 }), [128, 255, 100, 0]);
  assert.deepEqual(levels(['r', 'g', 'b'], { level: 50, g: 100, b: 0 }), [128, 50, 0]);
  assert.deepEqual(levels(['r', 'g', 'b', 'w', 'a', 'uv'], {}), [255, 255, 255, 255, 0, 0]);
  assert.deepEqual(levels(['r', 'g', 'b', 'w', 'a'], { g: 120, b: 0 }), [255, 120, 0, 0, 240]);
  assert.deepEqual(levels(['w', 'a'], { level: 20 }), [51, 51]); // no mixing, so all of it is light
  assert.deepEqual(levels(['dim', 'dimFine'], { level: 50 }), [128, 0]);
  assert.deepEqual(levels([['dim', [10, 200]]], { level: 100 }), [200]);
  assert.deepEqual(levels([['dim', [10, 200]]], { level: 0 }), [0]);
});

test('moving heads', () => {
  const head = ['pan', 'panFine', 'tilt'];
  assert.deepEqual(levels(head, {}, {}, { range: [540, 270, 0, 0] }), [128, 0, 128]);
  assert.deepEqual(levels(head, { pan: 270, tilt: -135 }), [255, 255, 0]);
  assert.deepEqual(levels(head, { pan: 90, tilt: 45 }, { panInvert: true, tiltInvert: true }), levels(head, { pan: -90, tilt: -45 }));
  // turned past the end of the movement it goes round the other way
  assert.deepEqual(levels(head, { pan: 200 }, { turn: 180 }), levels(head, { pan: 20 }));
  assert.deepEqual(levels(['c', 'm', 'y', 'dim'], { r: 255, g: 0, b: 55 }), [0, 255, 200, 255]);
  assert.deepEqual(levels([['gobo', [0, 7, 12]], ['gobo', [3]], ['zoom', -1], ['', 128]], { gobo: 2, zoom: 12 }, {}, { range: [0, 0, 12, 36] }), [12, 3, 255, 128]);
  assert.deepEqual(levels([['gobo', [0, 7]]], { gobo: 5 }), [0]); // it has no such gobo
});

test('a shutter is open, and strobes from slow to fast', () => {
  const how = [['strobe', [34, 50, 200]]];
  assert.deepEqual(levels(how, {}), [34]);
  assert.deepEqual(levels(how, { strobe: 20 }), [200]);
  assert.deepEqual(levels(how, { strobe: 10 }), [125]);
  assert.deepEqual(levels([['strobe', [255]]], { strobe: 10 }), [255]);
});

test('pixels share a dimmer or have their own', () => {
  const pixels = [{ ...light, level: 40, g: 0, b: 0 }, { ...light, level: 80 }];
  const rgb = ['r', 'g', 'b', 'r', 'g', 'b'];
  assert.deepEqual(levels(['dim', ...rgb], { level: 60, pixels }), [204, 128, 0, 0, 255, 255, 255]);
  assert.deepEqual(levels(rgb, { level: 60, pixels }), [102, 0, 0, 204, 204, 204]);
  assert.deepEqual(levels(['dim', 'dim', ...rgb], { level: 60, pixels }), [102, 204, 255, 0, 0, 255, 255, 255]);
  assert.deepEqual(levels(['dim', 'dim', 'dim'], { level: 60, pixels }, {}, { pixels: 2 }), [255, 102, 204]);
  assert.deepEqual(levels(['dim', ...rgb], { level: 0, pixels: pixels.map((p) => ({ ...p, level: 0 })) }), [0, 255, 0, 0, 255, 255, 255]);
});

test('the demo rig goes out on its addresses', () => {
  const { run, output, state } = createEngine(demoShow(), { now: () => 0 });
  run('select', { ids: [2, 101], mode: 'only' });
  run('set', { attr: 'dim', value: 100 });
  run('set', { attr: 'b', value: 0 });
  const dmx = dmxOf(state.show, output().out);
  assert.deepEqual([...dmx.keys()].sort(), [1, 2, 3]);
  assert.deepEqual([...dmx.get(1).slice(0, 12)], [0, 255, 255, 255, 0, 0, 255, 255, 255, 0, 255, 0]);
  assert.deepEqual([...dmx.get(2).slice(0, 5)], [34, 255, 0, 0, 255]);
  run('patchAddress', { ids: [2], address: null });
  assert.equal(dmxOf(state.show, output().out).get(1)[6], 0);
  run('blackout');
  assert.ok([...dmxOf(state.show, output().out).get(2)].every((v, i) => i % 19 !== 1 || v === 0));
});
