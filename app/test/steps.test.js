import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine/engine.js';
import { demoShow } from '../src/engine/demo.js';
import { stepText } from '../src/engine/desk.js';
import { applyEffects, FX, newEffect } from '../src/engine/effects.js';

function setup() {
  let time = 100;
  const engine = createEngine(demoShow(), { now: () => time });
  const { run, state } = engine;
  const preset = (type, name) => state.show.presets.find((p) => p.type === type && p.name === name).id;
  return {
    engine, run, state, preset,
    wait: (s) => { for (let left = s; left > 0.0001; left -= 0.05) { time += Math.min(0.05, left); engine.tick(); engine.output(); } },
    look: (id) => engine.output().out[id],
    only: (...ids) => run('select', { ids, mode: 'only' }),
    make: (shape, more = {}) => {
      run('newEffect', { shape });
      const { id } = state.show.presets.at(-1);
      run('setEffect', { id, ...more });
      return id;
    },
    stepsOf: (id) => Object.values(state.show.presets.find((p) => p.id === id).any)[0].steps,
  };
}
const rgb = (o) => [o.r, o.g, o.b].map(Math.round);
const RED = [255, 0, 0];
const BLUE = [0, 40, 255];
const WHITE = [255, 255, 255];

test('an effect goes through colours that were picked, and a changed preset changes it', () => {
  const { run, wait, look, preset, only, make } = setup();
  const fx = make('stepsCol', { time: 3 });
  for (const name of ['Red', 'Blue', 'White']) assert.equal(run('storeStep', { id: fx, p: preset('colour', name) }), undefined);
  assert.match(run('storeStep', { id: fx, p: preset('dimmer', 'Full') }), /colour preset/);
  only(1, 2, 3);
  run('pressPreset', { id: fx });
  wait(0.5);
  assert.deepEqual([1, 2, 3].map((id) => rgb(look(id))), [RED, RED, RED]);
  wait(1);
  assert.deepEqual(rgb(look(1)), BLUE);
  wait(1);
  assert.deepEqual(rgb(look(1)), WHITE);
  // spread over the fixtures they each have another one, and in the other direction it goes the other way
  run('setEffect', { id: fx, spread: 1 });
  assert.deepEqual([1, 2, 3].map((id) => rgb(look(id))), [WHITE, BLUE, RED]);
  wait(1);
  assert.deepEqual([1, 2, 3].map((id) => rgb(look(id))), [RED, WHITE, BLUE]);
  run('setPreset', { id: preset('colour', 'Red'), any: { r: 200, g: 10, b: 10 } });
  assert.deepEqual(rgb(look(1)), [200, 10, 10]);
  // half the size is half way there
  run('setEffect', { id: fx, size: 50 });
  assert.deepEqual(rgb(look(3)), [128, 148, 255]);
});

test('a step can fade, and be longer than the others', () => {
  const { run, wait, look, preset, only, make, stepsOf } = setup();
  const fx = make('stepsCol', { time: 4 });
  run('storeStep', { id: fx, p: preset('colour', 'Red') });
  run('storeStep', { id: fx, p: preset('colour', 'White') });
  run('setStep', { id: fx, at: 1, len: 3, fade: 50 });
  only(1);
  run('pressPreset', { id: fx });
  wait(0.5);
  assert.deepEqual(rgb(look(1)), RED);
  wait(1.3); // half of the fade of 1.5 seconds
  assert.deepEqual(rgb(look(1)), [255, 128, 128]);
  wait(1);
  assert.deepEqual(rgb(look(1)), WHITE);
  // in another order, and one less
  run('setStep', { id: fx, at: 1, to: 0 });
  assert.deepEqual(stepsOf(fx).map((s) => s.len), [3, 1]);
  run('removeStep', { id: fx, at: 0 });
  assert.equal(stepsOf(fx).length, 1);
  assert.deepEqual(rgb(look(1)), RED);
  run('removeStep', { id: fx, at: 0 });
  assert.deepEqual(rgb(look(1)), WHITE); // what is underneath
  assert.match(run('removeStep', { id: fx, at: 0 }), /not there/);
});

test('steps are made from what is on stage', () => {
  const { run, state, wait, look, preset, only, make, stepsOf } = setup();
  const fx = make('stepsDim', { time: 2 });
  assert.match(run('storeStep', { id: fx }), /dimmer/);
  // one half and then the other
  only(1, 2);
  run('pressPreset', { id: preset('dimmer', 'Full') });
  only(3, 4);
  run('pressPreset', { id: preset('dimmer', 'Zero') });
  run('select', { ids: [] , mode: 'only' });
  run('storeStep', { id: fx });
  only(1, 2);
  run('set', { attr: 'dim', value: 20 });
  only(3, 4);
  run('pressPreset', { id: preset('dimmer', 'Full') });
  only(1, 2, 3, 4);
  run('storeStep', { id: fx });
  assert.deepEqual(stepsOf(fx)[0].values[3], { dim: { p: preset('dimmer', 'Zero') } });
  assert.equal(stepsOf(fx)[0].any, undefined);
  assert.deepEqual(stepsOf(fx).map((s) => stepText(state.show, 'fxDim', s)), ['Full, Zero', '20 %, Full']);
  run('clearAll');
  only(1, 2, 3, 4, 5);
  run('pressPreset', { id: fx });
  wait(0.5);
  assert.deepEqual([1, 2, 3, 4, 5].map((id) => look(id).dim), [100, 100, 0, 0, 0]);
  wait(1);
  assert.deepEqual([1, 2, 3, 4, 5].map((id) => look(id).dim), [20, 20, 100, 100, 0]);
  // one that was not in any step keeps what is underneath, and a step can be made again
  only(1, 2, 3, 4);
  run('pressPreset', { id: preset('dimmer', 'Half') });
  run('setStep', { id: fx, at: 0, len: 2 });
  run('storeStep', { id: fx, at: 0 });
  assert.equal(stepsOf(fx)[0].len, 2);
  assert.deepEqual(stepsOf(fx)[0].any, { dim: { p: preset('dimmer', 'Half') } });
});

test('steps with one value for all go to other fixtures too, but halves stay halves', () => {
  const { run, wait, look, preset, only, make } = setup();
  const all = make('stepsCol', { time: 2 });
  only(1, 2);
  for (const name of ['Red', 'Blue']) {
    run('pressPreset', { id: preset('colour', name) });
    run('storeStep', { id: all });
  }
  const halves = make('stepsDim', { time: 2 });
  run('clearAll');
  for (const ids of [[1, 2], [3, 4]]) {
    only(...ids);
    run('pressPreset', { id: preset('dimmer', 'Full') });
    run('storeStep', { id: halves });
    run('clearAll');
  }
  only(1, 2, 3, 4);
  run('pressPreset', { id: all });
  run('pressPreset', { id: halves });
  wait(0.5);
  assert.deepEqual(rgb(look(4)), RED);
  assert.deepEqual([1, 2, 3, 4].map((id) => look(id).dim), [100, 100, 0, 0]);
  wait(1);
  assert.deepEqual(rgb(look(4)), BLUE);
  assert.deepEqual([1, 2, 3, 4].map((id) => look(id).dim), [0, 0, 100, 100]);
});

test('positions go over what is underneath or around it', () => {
  const { run, wait, look, only, make, stepsOf } = setup();
  const fx = make('stepsPos', { time: 2 });
  assert.equal(stepsOf(fx).length, 0);
  only(101);
  for (const pan of [10, 50]) {
    run('set', { attr: 'pan', value: pan });
    run('set', { attr: 'tilt', value: 20 });
    run('storeStep', { id: fx });
  }
  for (const at of [0, 1]) run('setStep', { id: fx, at, fade: 0 });
  run('set', { attr: 'pan', value: -90 });
  run('pressPreset', { id: fx });
  wait(0.5);
  assert.deepEqual([look(101).pan, look(101).tilt], [10, 20]);
  wait(1);
  assert.equal(look(101).pan, 50);
  run('setEffect', { id: fx, around: true });
  assert.deepEqual([look(101).pan, look(101).tilt], [-50, 20]);
  wait(1);
  assert.equal(look(101).pan, -90);
  // softly from one to the next
  run('setStep', { id: fx, at: 1, fade: 100 });
  wait(1.05);
  assert.ok(Math.abs(look(101).pan + 70) < 0.5, look(101).pan);
  // the size of all effects counts
  run('effectSize', { value: 50 });
  assert.ok(Math.abs(look(101).pan + 80) < 0.5);
  run('effectSize', { value: 0 });
  assert.equal(look(101).pan, -90);
});

test('gobos jump', () => {
  const { run, wait, look, only, make } = setup();
  const fx = make('stepsGobo', { time: 2 });
  only(101);
  for (const gobo of [1, 3]) {
    run('set', { attr: 'gobo', value: gobo });
    run('storeStep', { id: fx });
  }
  run('setStep', { id: fx, at: 1, fade: 100 });
  run('clearAll');
  only(101, 1);
  run('pressPreset', { id: fx });
  wait(0.5);
  assert.equal(look(101).gobo, 1);
  wait(1);
  assert.equal(look(101).gobo, 3);
  run('highlight', { on: true });
  assert.equal(look(101).gobo, 0);
});

test('steps run over pixels, in cues and in looks', () => {
  const { run, wait, look, preset, only, make } = setup();
  const fx = make('stepsCol', { time: 8, spread: 1 });
  for (const name of ['Red', 'Blue']) run('storeStep', { id: fx, p: preset('colour', name) });
  only(301);
  run('pressPreset', { id: fx });
  wait(0.5);
  assert.deepEqual(look(301).pixels.map((p) => (p.r > 0 ? 'r' : 'b')).join(''), 'rbbbbrrr');
  run('storeCue', { exec: 12, name: 'Steps' });
  run('storeLook', { name: 'Steps' });
  run('togglesOff');
  run('go', { exec: 12 });
  wait(3);
  const two = (id) => new Set(look(id).pixels.map((p) => rgb(p).join())).size;
  assert.equal(two(301), 2);
  // a deleted preset leaves its colour, and a deleted effect goes on in the cue
  run('remove', { kind: 'presets', id: preset('colour', 'Blue') });
  assert.equal(two(301), 2);
  run('remove', { kind: 'presets', id: fx });
  wait(0.1);
  assert.equal(two(301), 2);
  assert.ok(look(301).pixels.some((p) => rgb(p).join() === BLUE.join()));
});

test('steps follow a group, a new number and a deleted preset with a value per fixture', () => {
  const { run, state, wait, look, only, make, stepsOf } = setup();
  const fx = make('stepsPos', { time: 2 });
  only(101, 102);
  run('set', { attr: 'pan', value: 30 });
  only(102);
  run('set', { attr: 'pan', value: 60 });
  only(101, 102);
  run('storePreset', { type: 'position', name: 'Out' });
  const { id } = state.show.presets.at(-1);
  run('storeStep', { id: fx, p: id });
  run('remove', { kind: 'presets', id });
  assert.deepEqual([101, 102].map((f) => stepsOf(fx)[0].values[f].pan), [{ v: 30 }, { v: 60 }]);
  assert.equal(stepsOf(fx)[0].any, undefined);
  run('patchNumber', { id: 102, to: 150 });
  assert.deepEqual(stepsOf(fx)[0].values[150].pan, { v: 60 });
  run('clearAll');
  only(101, 150);
  run('pressPreset', { id: fx });
  wait(0.1);
  assert.deepEqual([look(101).pan, look(150).pan], [30, 60]);

  run('clearAll');
  const colours = make('stepsCol');
  run('storeGroup', { name: 'New' }); // needs a selection
  only(1, 2);
  run('storeGroup', { name: 'Two' });
  const group = state.show.groups.at(-1).id;
  run('select', { ids: [1, 2], mode: 'only', group });
  run('set', { attr: 'r', value: 7 });
  run('storeStep', { id: colours });
  run('setGroup', { id: group, fixtures: [1, 2, 3] });
  assert.equal(stepsOf(colours)[0].values[3].r.v, 7);
});

test('a colour that comes from a wheel jumps', () => {
  const steps = [{ v: { r: 255, g: 0, b: 0 }, len: 1, fade: 100 }, { v: { r: 0, g: 0, b: 255 }, len: 1, fade: 100 }];
  const at = (jumps) => {
    const o = { dim: 100, r: 0, g: 0, b: 0, fxCol: { ...newEffect('stepsCol'), steps, i: 0, n: 1 } };
    applyEffects(o, () => 0.25, {}, jumps);
    return rgb(o);
  };
  assert.deepEqual(at(false), [128, 0, 127]);
  assert.deepEqual(at(true), RED);
});

test('steps stay between their values in every direction, and back and forth has no jump at the ends', () => {
  const steps = [0, 100, 40].map((dim) => ({ v: { dim }, len: 1, fade: 100 }));
  for (const dir of ['forward', 'back', 'bounce']) {
    let last;
    for (let k = 0; k <= 400; k++) {
      for (const i of [0, 3]) {
        const o = { dim: 0, r: 0, g: 0, b: 0, fxDim: { ...newEffect('stepsDim'), steps, dir, spread: 1, i, n: 5 } };
        applyEffects(o, () => k / 200);
        assert.ok(o.dim >= 0 && o.dim <= 100);
        if (i) continue;
        if (last !== undefined) assert.ok(Math.abs(o.dim - last) < 4, `${dir} ${k}: ${last} to ${o.dim}`);
        last = o.dim;
      }
    }
  }
});

test('a shape can become steps of the same kind and back', () => {
  const { run, state, make, stepsOf } = setup();
  const id = make('circle');
  run('setEffect', { id, shape: 'stepsPos' });
  assert.deepEqual([stepsOf(id), Object.values(state.show.presets.at(-1).any)[0].size], [[], 100]);
  run('setEffect', { id, shape: 'eight' });
  assert.equal(Object.values(state.show.presets.at(-1).any)[0].size, 25);
  assert.match(run('storeStep', { id }), /no steps/);
  assert.ok(FX.stepsPos.steps);
});
