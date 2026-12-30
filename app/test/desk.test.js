import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, pagesOf } from '../src/engine/engine.js';
import { demoShow } from '../src/engine/demo.js';
import { applyEffects, FX, newEffect } from '../src/engine/effects.js';
import { buttonsOf, contentsOf, faderOf, numbersText } from '../src/engine/desk.js';
import { readShow } from '../src/engine/show.js';
import { inOther, readTime, stepTime, timeAt, timeFader, timeText } from '../src/engine/time.js';

function setup() {
  let time = 100;
  const engine = createEngine(demoShow(), { now: () => time });
  return {
    engine, run: engine.run, state: engine.state,
    wait: (s) => { for (let left = s; left > 0.0001; left -= 0.05) { time += Math.min(0.05, left); engine.tick(); engine.output(); } },
    look: (id) => engine.output().out[id],
    preset: (type, name) => engine.state.show.presets.find((p) => p.type === type && p.name === name),
    exec: (id) => engine.state.show.executors.find((x) => x.id === id),
  };
}

test('a colour fades in the time that is set, and follows the tempo', () => {
  const { run, wait, look, preset, state } = setup();
  run('bpm', { value: 120 });
  run('setFade', { of: 'colour', time: { beats: 4 } }); // 2 seconds
  run('select', { ids: [1], mode: 'only' });
  run('pressPreset', { id: preset('colour', 'Red').id });
  assert.equal(Math.round(look(1).g), 255);
  wait(1);
  assert.ok(Math.abs(look(1).g - 127.5) < 2);
  wait(1);
  assert.equal(Math.round(look(1).g), 0);
  run('bpm', { value: 60 }); // now 4 seconds
  run('pressPreset', { id: preset('colour', 'White').id });
  wait(2);
  assert.ok(Math.abs(look(1).g - 127.5) < 2);
  run('pressPreset', { id: preset('dimmer', 'Full').id }); // has no fade
  assert.equal(look(1).dim, 100);
  // what is stored is where it is going, not where it is
  run('storePreset', { type: 'colour', name: 'Kept' });
  assert.equal(state.show.presets.at(-1).any.g, 255);
});

test('a preset can have its own fade and its own fixtures', () => {
  const { run, wait, look, preset } = setup();
  const red = preset('colour', 'Red').id;
  assert.match(run('pressPreset', { id: red }), /Select fixtures/);
  run('setPreset', { id: red, fixtures: [5, 6], fade: 2 });
  run('select', { ids: [1], mode: 'only' });
  assert.equal(run('pressPreset', { id: red }), undefined);
  wait(1);
  assert.ok(Math.abs(look(5).b - 127.5) < 3);
  assert.equal(look(1).b, 255);
  run('setPreset', { id: red, fade: null, fixtures: null });
  run('clearAll');
  assert.match(run('pressPreset', { id: red }), /Select fixtures/);
});

test('an effect button goes on and off, and a changed effect changes everywhere', () => {
  const { run, wait, look, preset, state } = setup();
  const chase = preset('effect', 'Chase').id;
  run('select', { ids: [1, 2, 3, 4], mode: 'only' });
  run('set', { attr: 'dim', value: 100 });
  run('pressPreset', { id: chase });
  wait(0.05);
  const lit = () => [1, 2, 3, 4].map((id) => Math.round(look(id).dim));
  assert.equal(lit().filter((d) => d === 100).length, 1);
  assert.equal(state.programmer[1].fxDim, undefined); // the button runs by itself
  run('setEffect', { id: chase, size: 50 });
  assert.equal(lit().filter((d) => d === 50).length, 3);
  run('setEffect', { id: chase, block: 2 });
  assert.equal(lit().filter((d) => d === 100).length, 2);
  assert.match(run('setEffect', { id: chase, shape: 'circle' }), /new effect/);
  run('pressPreset', { id: chase });
  wait(0.05);
  assert.deepEqual(lit(), [100, 100, 100, 100]);
  assert.deepEqual(state.toggles, {});
});

test('buttons can be on while held, or set values that can be stored', () => {
  const { run, wait, look, preset, state, exec } = setup();
  const blue = preset('colour', 'Blue').id;
  run('setPreset', { id: blue, button: 'hold', fixtures: [1] });
  run('pressPreset', { id: blue });
  assert.equal(look(1).r, 0);
  run('pressPreset', { id: blue, down: false });
  wait(0.05);
  assert.equal(look(1).r, 255);
  const wave = preset('effect', 'Wave').id;
  run('setPreset', { id: wave, button: 'select' });
  run('select', { ids: [1, 2], mode: 'only' });
  run('pressPreset', { id: wave });
  assert.deepEqual(state.programmer[2].fxDim, { p: wave, i: 1, n: 2 });
  run('storeCue', { exec: 12, name: 'Wave' });
  assert.equal(exec(12).cues[0].values[1].fxDim.p, wave);
  run('pressPreset', { id: wave });
  assert.deepEqual(state.programmer, {});
});

test('a look brings its fixtures, colours and effects with one tap', () => {
  const { run, wait, look, preset, state } = setup();
  run('select', { ids: [1, 2, 3, 4], mode: 'only' });
  run('pressPreset', { id: preset('colour', 'Red').id });
  run('pressPreset', { id: preset('dimmer', 'Full').id });
  run('pressPreset', { id: preset('effect', 'Chase').id });
  run('select', { ids: [101, 102], mode: 'only' });
  run('pressPreset', { id: preset('colour', 'Blue').id });
  run('pressPreset', { id: preset('effect', 'Circle').id });
  assert.equal(run('storeLook', { name: 'Mine' }), undefined);
  run('clearAll');
  run('togglesOff');
  wait(0.1);
  const mine = state.show.presets.at(-1);
  assert.equal(look(1).dim, 0);
  assert.equal(run('pressPreset', { id: mine.id }), undefined); // nothing is selected
  wait(0.3);
  assert.equal([1, 2, 3, 4].filter((id) => look(id).dim === 100).length, 1);
  assert.deepEqual([look(1).g, look(101).r], [0, 0]);
  assert.notEqual(look(101).pan, look(101).base.pan);
  // it is linked, and can go in a cue and outlive its presets
  run('setPreset', { id: preset('colour', 'Red').id, any: { r: 200, g: 10, b: 10 } });
  assert.equal(look(1).r, 200);
  run('storeCue', { exec: 12, name: 'Look' });
  run('remove', { kind: 'presets', id: preset('colour', 'Red').id });
  run('remove', { kind: 'presets', id: mine.id });
  run('go', { exec: 12 });
  wait(2.1);
  assert.equal(look(1).r, 200);
  assert.equal([1, 2, 3, 4].filter((id) => look(id).dim === 100).length, 1);
});

test('a fader can be a fade time or the speed of effects, and its buttons can change', () => {
  const { run, wait, look, state, exec } = setup();
  assert.match(run('setExec', { exec: 1, kind: 'fade' }), /has cues/);
  run('setExec', { exec: 12, kind: 'fade', of: 'position' });
  run('fader', { exec: 12, value: 50 });
  assert.equal(state.show.fades.position, 2.5);
  assert.equal(faderOf(state, exec(12)).text, '2.5 s');
  run('press', { exec: 12, button: 0 }); // to beats
  assert.deepEqual(state.show.fades.position, { beats: 4 });
  run('fader', { exec: 12, value: 100 });
  assert.deepEqual(state.show.fades.position, { beats: 32 });
  run('press', { exec: 12, button: 1 });
  assert.equal(timeText(state.show.fades.position), 'Snap');
  assert.match(run('storeCue', { exec: 12 }) ?? '', /empty/);
  run('setExec', { exec: 1, buttons: ['toggle', 'temp', 'none'] });
  run('press', { exec: 1, button: 0 });
  assert.equal(state.running[1].off, false);
  run('press', { exec: 1, button: 0 });
  wait(1.1);
  assert.equal(state.running[1], undefined);
  run('press', { exec: 1, button: 1 });
  wait(1);
  assert.ok(look(201).dim > 35 && look(201).dim < 45);
  run('press', { exec: 1, button: 1, down: false });
  wait(2.1);
  assert.equal(state.running[1], undefined);
  run('remove', { kind: 'executors', id: 12 });
  assert.deepEqual(buttonsOf(exec(12)), ['go', 'off', 'flash']);
});

test('a change of speed does not make an effect jump', () => {
  const { run, wait, look } = setup();
  run('go', { exec: 4 });
  wait(2.3);
  const before = look(101).pan;
  run('effectSpeed', { value: 100 });
  assert.ok(Math.abs(look(101).pan - before) < 0.01);
  run('setExec', { exec: 4, fader: 'speed' });
  wait(0.05);
  run('fader', { exec: 4, value: 0 });
  assert.equal(faderOf({ ...{ show: {} } }, { fader: 'speed', speed: 0 }).text, '0.25×');
});

test('every shape stays in range, in every direction', () => {
  for (const shape of Object.keys(FX)) {
    for (const dir of ['forward', 'back', 'bounce']) {
      for (const more of [{}, { mirror: true }, { block: 3 }, { spread: 0 }]) {
        for (let k = 0; k < 40; k++) {
          for (let i = 0; i < 7; i++) {
            const o = { dim: 80, pan: 0, tilt: 0, r: 10, g: 20, b: 30, [FX[shape].attr]: { ...newEffect(shape), dir, ...more, i, n: 7 } };
            applyEffects(o, () => k * 0.13);
            assert.ok(o.dim >= 0 && o.dim <= 80 && Math.abs(o.pan) <= 25 && Math.abs(o.tilt) <= 25, shape);
            for (const c of 'rgb') assert.ok(o[c] >= 0 && o[c] <= 255, shape);
          }
        }
      }
    }
  }
});

test('times go from fader to text and between seconds and beats', () => {
  assert.equal(timeText(timeAt(100, false)), '10 s');
  assert.equal(timeText({ beats: 0.5 }), '½ beat');
  for (const time of [0, 0.4, 2.5, { beats: 1 }, { beats: 16 }]) assert.deepEqual(timeAt(timeFader(time), typeof time !== 'number'), time);
  assert.deepEqual(inOther(2, 120), { beats: 4 });
  assert.equal(inOther({ beats: 4 }, 120), 2);
  assert.deepEqual([inOther(0.1, 60), inOther(0, 60)], [{ beats: 0.25 }, { beats: 0 }]);
  assert.deepEqual(stepTime({ beats: 0.25 }, -1, 0.1), { beats: 0.25 });
});

test('a show from before this opens with its effects as they were', () => {
  const old = demoShow();
  delete old.fades;
  old.presets = old.presets.filter((p) => !['effect', 'time', 'look'].includes(p.type));
  old.presets.push({ id: 99, type: 'effect', name: 'Mine', values: { 1: { fxDim: { shape: 'chase', size: 80, rate: 2, spread: 1, i: 0, n: 2 } } } });
  old.executors[3].cues[0].values = { 101: { fxPos: { fx: { shape: 'circle', size: 25, rate: 1, spread: 1, i: 0, n: 1 } } } };
  const show = readShow(JSON.parse(JSON.stringify(old)), demoShow);
  assert.deepEqual(show.executors[3].cues[0].values[101].fxPos.fx.time, { beats: 4 });
  assert.deepEqual(show.presets.find((p) => p.id === 99).any.fxDim.time, { beats: 2 });
  assert.ok(show.presets.some((p) => p.type === 'time'));
  assert.equal(new Set(show.presets.map((p) => p.id)).size, show.presets.length);
  const engine = createEngine(show, { now: () => 5 });
  engine.run('go', { exec: 4 });
  assert.ok(engine.output().out[101].fxPos);
});

test('effects run along the pixels of LED bars', () => {
  const { run, wait, look, preset, state } = setup();
  const runner = preset('effect', 'Runner').id;
  const lit = () => [301, 302, 303, 304].map((id) => look(id).pixels.map((p) => (p.dim > 50 ? 1 : 0)).join(''));
  run('select', { ids: [301, 302, 303, 304], mode: 'only' });
  run('set', { attr: 'dim', value: 100 });
  assert.deepEqual(lit(), Array(4).fill('11111111'));
  run('setEffect', { id: runner, width: 0, time: 32 });
  run('pressPreset', { id: runner });
  wait(0.05);
  assert.deepEqual(lit(), ['10000000', '00000000', '00000000', '00000000']);
  wait(9.4);
  assert.deepEqual(lit(), ['00000000', '01000000', '00000000', '00000000']);
  assert.equal(look(302).dim, 12.5); // the fixture itself shows the average
  run('setEffect', { id: runner, over: 'each' });
  assert.deepEqual(lit(), Array(4).fill('00100000'));
  run('patchHang', { ids: [301], flip: true });
  assert.deepEqual(lit()[0], '00000100');
  run('setEffect', { id: runner, over: 'whole' });
  assert.deepEqual(lit(), ['00000000', '11111111', '00000000', '00000000']);
  // together with fixtures that have no pixels
  run('togglesOff');
  wait(0.1);
  run('setEffect', { id: runner, over: 'line', time: 10 });
  run('select', { ids: [1, 301], mode: 'only' });
  run('set', { attr: 'dim', value: 100 });
  run('pressPreset', { id: runner });
  const count = () => (look(1).dim > 50 ? 1 : 0) + look(301).pixels.filter((p) => p.dim > 50).length;
  for (let i = 0; i < 9; i++) { wait(1.1); assert.equal(count(), 1); }
  // colours per pixel, and a cue that keeps its place in the line when the type changes
  run('pressPreset', { id: preset('effect', 'Rainbow').id });
  assert.equal(new Set(look(301).pixels.map((p) => `${p.r} ${p.g} ${p.b}`)).size, 8);
  run('storeCue', { exec: 12, name: 'Bars' });
  const type = state.show.types.find((t) => t.pixels === 8);
  run('patchType', { ids: [301], type: { model: 'Four', channels: type.channels.slice(0, 12) } });
  assert.equal(state.show.fixtures.find((f) => f.id === 301).pixels, 4);
  assert.equal(look(301).pixels.length, 4);
});

test('a swap takes the light off everything that is not in it, for as long as it is held', () => {
  const { run, look, exec, state, wait } = setup();
  run('go', { exec: 1 }); // the front
  run('go', { exec: 2 }); // the pars
  wait(3);
  run('select', { ids: [301], mode: 'only' });
  run('set', { attr: 'dim', value: 70 });
  run('press', { exec: 101, button: 0 });
  assert.equal(look(101).level, 100);
  assert.deepEqual([1, 201, 301].map((id) => look(id).level), [0, 0, 0]);
  assert.ok(look(301).pixels.every((p) => p.level === 0));
  run('press', { exec: 101, button: 0, down: false });
  assert.equal(state.running[101], undefined);
  assert.equal(look(301).level, 70);
  // one that is kept out of it stays, and one that runs already goes on after it
  run('setExec', { exec: 1, stays: true, buttons: ['go', 'off', 'swap', 'none'] });
  run('go', { exec: 3 });
  run('press', { exec: 101, button: 0 });
  assert.ok(look(201).dim > 0 && look(201).level === look(201).dim);
  run('press', { exec: 101, button: 0, down: false });
  run('press', { exec: 1, button: 2 });
  assert.equal(look(101).level, 0);
  run('press', { exec: 1, button: 2, down: false });
  assert.equal(state.running[1].off, false);
  assert.match(run('setExec', { exec: 1, buttons: [] }), /1 to 4/);
  assert.match(run('setExec', { exec: 110, kind: 'speed' }), /no fader/);
  assert.equal(exec(110).kind, undefined);
});

test('what is in a look can be read, changed and trimmed', () => {
  const { run, look, preset, state, wait } = setup();
  const fire = preset('look', 'Fire');
  assert.deepEqual(contentsOf(state.show, fire.values).map((l) => [numbersText(l.ids), ...l.parts.map((p) => p.text)]), [
    ['1–4', 'Amber', 'Sparkle'], ['5–8', 'Red', 'Sparkle'], ['101–106', 'Full', 'Warm', 'Straight down'],
  ]);
  run('pressPreset', { id: preset('look', 'Pixel run').id }); // another one that is on stays out of it
  run('editLook', { id: fire.id });
  assert.equal(state.selection.length, 14);
  run('select', { ids: [1], mode: 'only' });
  run('set', { attr: 'r', value: 10 });
  assert.equal(run('storeLook', { id: fire.id, only: true }), undefined);
  assert.equal(fire.values[301], undefined);
  assert.match(contentsOf(state.show, fire.values).find((l) => l.ids.includes(1)).parts[0].text, /Own colour/);
  run('clearAll');
  run('pressPreset', { id: fire.id });
  wait(1);
  assert.equal(look(1).r, 10);
  run('trimLook', { id: fire.id, ids: [5, 6], type: 'effect' });
  assert.deepEqual(Object.keys(fire.values[5]), ['r', 'g', 'b']);
  run('trimLook', { id: fire.id, ids: [5, 6] });
  assert.equal(fire.values[5], undefined);
  assert.match(run('trimLook', { id: fire.id, ids: Object.keys(fire.values).map(Number) }), /Delete the look/);
  assert.equal(numbersText([7, 1, 2, 3, 9, 10]), '1–3, 7, 9, 10');
});

test('typed times', () => {
  assert.deepEqual(['2', '0,5', '.75', '', '1,', 'x', '-1', '99'].map((t) => readTime(t, false)), [2, 0.5, 0.75, null, 1, null, null, 60]);
  assert.deepEqual(readTime('3', true), { beats: 3 });
  assert.equal(readTime('0', false, 0.1), 0.1);
});

test('a show from before the stage and the buttons gets both', () => {
  const old = demoShow();
  delete old.stage;
  old.executors = old.executors.slice(0, 16);
  const show = readShow(old, demoShow);
  assert.deepEqual(show.stage.trusses.map((t) => t.name), ['Back truss', 'Middle truss', 'Low truss', 'Front truss']);
  assert.equal(show.executors.length, 48);
  assert.equal(pagesOf(show), 2);
});

test('an executor goes off when later ones have taken over everything it does', () => {
  const { run, state, exec, look, wait } = setup();
  const colour = (r, g, b) => ({ r: { v: r }, g: { v: g }, b: { v: b } });
  const fill = (id, ...cues) => Object.assign(exec(id), { name: `Test ${id}`, level: 100, cues: cues.map((values, i) => ({ no: i + 1, name: `Cue ${i + 1}`, fade: 0, values })) });
  const on = (id) => !!state.running[id] && !state.running[id].off;
  fill(12, { 1: colour(255, 0, 0), 2: colour(255, 0, 0) });
  fill(13, { 1: colour(0, 0, 255) });
  fill(14, { 2: { ...colour(0, 255, 0), dim: { v: 50 } } });

  // a part is not enough, and two together are
  run('go', { exec: 12 });
  run('go', { exec: 13 });
  wait(1);
  assert.ok(on(12));
  exec(14).cues[0].fade = 2;
  run('go', { exec: 14 });
  wait(1);
  assert.ok(on(12), 'the last one is still fading in');
  wait(1.5);
  assert.equal(state.running[12], undefined);
  assert.ok(on(13) && on(14));
  run('off', { exec: 13, fade: 0 });
  wait(0.1);
  assert.equal(look(1).b, look(1).r, 'the red one does not come back');

  // what is held takes nothing over
  run('allOff');
  wait(2);
  fill(15, { 1: colour(0, 0, 255), 2: colour(0, 0, 255) });
  run('go', { exec: 12 });
  for (const button of ['flash', 'swap', 'temp']) {
    run('setExec', { exec: 15, buttons: [button] });
    run('press', { exec: 15, button: 0 });
    wait(1);
    assert.ok(on(12), button);
    assert.equal(look(1).b, 255);
    run('press', { exec: 15, button: 0, down: false });
    wait(1);
    assert.equal(look(1).r, 255);
  }

  // it can be told to stay, and one that lets go of a value has not taken it over
  run('setExec', { exec: 12, yields: false });
  run('go', { exec: 15 });
  wait(1);
  assert.ok(on(12));
  run('setExec', { exec: 12, yields: true });
  exec(15).cues[0].values[2].g = null;
  run('page', { to: state.page }); // only a command makes the engine look at the cues again
  wait(0.1);
  assert.ok(on(12));
  exec(15).cues[0].values[2].g = { v: 0 };
  run('page', { to: state.page }); // only a command makes the engine look at the cues again
  wait(0.1);
  assert.equal(on(12), false);

  // a list keeps its place, unless it is told to go
  run('allOff');
  wait(2);
  fill(12, { 1: colour(255, 0, 0) }, { 1: colour(255, 255, 0) });
  run('setExec', { exec: 12, yields: null });
  run('go', { exec: 12 });
  run('go', { exec: 13 });
  wait(1);
  assert.ok(on(12));
  run('setExec', { exec: 12, yields: true });
  wait(0.1);
  assert.equal(on(12), false);
});

test('highlight finds fixtures, one at a time, and is never stored', () => {
  const { run, state, look, preset, wait, engine } = setup();
  run('go', { exec: 2 });
  wait(3);
  run('select', { ids: [3, 1, 2], mode: 'only' });
  run('pressPreset', { id: preset('effect', 'Chase').id });
  const before = [look(1).r, look(1).g, look(1).b];
  run('highlight');
  assert.deepEqual([3, 1, 2].map((id) => look(id).level), [100, 100, 100]);
  assert.deepEqual([look(1).r, look(1).g, look(1).b], [255, 255, 255]);
  assert.ok(look(5).g < 255, 'the others stay as they are');

  // one by one in the order they were picked, round and round
  run('step', { by: 1 });
  assert.deepEqual(state.selection, [3]);
  run('step', { by: 1 });
  run('lowlight');
  assert.deepEqual([3, 1, 2].map((id) => look(id).level), [20, 100, 20]);
  run('step', { by: -1 });
  run('step', { by: -1 });
  assert.deepEqual(state.selection, [2]);
  run('step', { by: 0 });
  assert.deepEqual(state.selection, [3, 1, 2]);
  run('step', { by: -1 });
  assert.deepEqual(state.selection, [2]);
  // something else is picked, and it starts from there
  run('select', { ids: [1], mode: 'only' });
  assert.match(run('step', { by: 1 }), /more than one/);

  // the values underneath are the ones that count
  run('select', { ids: [1], mode: 'only' });
  assert.deepEqual(['r', 'g', 'b'].map((c) => engine.baseValues()[1][c]), before);
  run('nudge', { attr: 'r', by: 10 });
  run('storePreset', { type: 'colour', name: 'Kept' });
  assert.deepEqual(state.show.presets.at(-1).any, { r: before[0] + 10, g: before[1], b: before[2] });

  // the master and blackout still count
  run('master', { value: 50 });
  assert.equal(look(1).level, 50);
  run('blackout');
  assert.equal(look(1).level, 0);
});

test('an effect is still in step after highlight', () => {
  const [a, b] = [setup(), setup()];
  for (const { run, preset, wait } of [a, b]) {
    run('bpm', { value: 97 });
    run('select', { ids: [1, 2, 3, 4], mode: 'only' });
    run('set', { attr: 'dim', value: 100 });
    run('pressPreset', { id: preset('effect', 'Wave').id });
    wait(1.3);
  }
  a.run('effectSpeed', { value: 70 });
  b.run('effectSpeed', { value: 70 });
  a.run('highlight');
  a.wait(2);
  b.wait(2);
  a.run('highlight');
  assert.ok(Math.abs(a.look(2).dim - b.look(2).dim) < 0.01);
});

test('priorities put executors over and under each other', () => {
  const { run, state, exec, look, wait } = setup();
  const fill = (id, dim, r) => Object.assign(exec(id), { name: `Test ${id}`, level: 100, cues: [{ no: 1, name: 'Cue 1', fade: 0, values: { 1: { dim: { v: dim }, r: { v: r } } } }] });
  fill(12, 80, 10);
  fill(13, 60, 20);
  fill(14, 40, 30);
  run('setExec', { exec: 12, priority: 'high' });
  run('setExec', { exec: 14, priority: 'low' });
  assert.match(run('setExec', { exec: 14, priority: 'top' }), /no such/);
  run('go', { exec: 12 });
  run('go', { exec: 13 });
  run('go', { exec: 14 });
  wait(1);
  assert.deepEqual([look(1).dim, look(1).r], [80, 10]);
  assert.equal(Object.keys(state.running).length, 3, 'another priority does not turn it off');
  run('off', { exec: 12, fade: 0 });
  wait(0.1);
  assert.equal(look(1).dim, 60);
  run('off', { exec: 13, fade: 0 });
  wait(0.1);
  assert.equal(look(1).dim, 40);
  run('setExec', { exec: 14, priority: 'normal' });
  assert.ok(!('priority' in exec(14)));
});

test('the brightest wins on the dimmers of an executor that is set to it', () => {
  const { run, state, exec, look, preset, wait } = setup();
  const fill = (id, dim, r, fade = 0) => Object.assign(exec(id), { name: `Test ${id}`, level: 100, cues: [{ no: 1, name: 'Cue 1', fade, values: { 1: { dim: { v: dim }, r: { v: r } } } }] });
  fill(12, 60, 10, 2);
  fill(13, 20, 20);
  run('setExec', { exec: 12, brightest: true });
  run('go', { exec: 13 });
  run('go', { exec: 12 });
  wait(1);
  assert.ok(Math.abs(look(1).dim - 30) < 1, 'it fades from nothing');
  wait(1.5);
  assert.ok(state.running[13], 'its dimmer has not taken the other one over');
  run('go', { exec: 13 });
  run('off', { exec: 13, fade: 0 });
  wait(0.1);
  run('go', { exec: 13 });
  wait(0.5);
  assert.deepEqual([look(1).dim, look(1).r], [60, 20], 'the colour is still the latest one');
  assert.ok(state.running[12], 'it is not covered');
  run('level', { exec: 12, value: 10 });
  assert.equal(look(1).dim, 20);
  run('level', { exec: 12, value: 100 });

  // an effect of something else does not pull it down
  run('setPreset', { id: preset('effect', 'Pulse').id, fixtures: [1] });
  run('pressPreset', { id: preset('effect', 'Pulse').id });
  for (let i = 0; i < 20; i++) { wait(0.07); assert.ok(look(1).dim >= 60); }
  // not even while something else is highlighted, and highlight itself is brighter
  run('select', { ids: [2], mode: 'only' });
  run('highlight');
  for (let i = 0; i < 20; i++) { wait(0.07); assert.ok(look(1).dim >= 60); }
  run('select', { ids: [1], mode: 'only' });
  assert.equal(look(1).dim, 100);
  run('highlight');
  run('togglesOff');
  wait(1);
  // one of its own does
  exec(12).cues[0].values[1].fxDim = { fx: { ...newEffect('fall'), spread: 0, time: { beats: 1 }, i: 0, n: 1 } };
  run('page', { to: state.page }); // only a command makes the engine look at the cues again
  const seen = Array.from({ length: 20 }, () => { wait(0.07); return look(1).dim; });
  assert.ok(Math.min(...seen) < 20 && Math.max(...seen) > 40);
  delete exec(12).cues[0].values[1].fxDim;

  // a swap, the programmer, the master and blackout do
  fill(15, 5, 40);
  run('flash', { exec: 15, down: true, swap: true });
  assert.equal(look(1).level, 5);
  run('flash', { exec: 15, down: false });
  assert.equal(look(1).level, 60);
  run('master', { value: 50 });
  assert.equal(look(1).level, 30);
  run('select', { ids: [1], mode: 'only' });
  run('set', { attr: 'dim', value: 0 });
  assert.equal(look(1).level, 0);
});

test('one kind of value can be let go of, on the selected fixtures or on all', () => {
  const { run, state, wait, look } = setup();
  run('go', { exec: 2 });
  wait(3);
  const was = look(1).b;
  run('select', { ids: [1, 2], mode: 'only' });
  run('set', { attr: 'dim', value: 30 });
  for (const attr of ['r', 'g', 'b']) run('set', { attr, value: 0 });
  run('select', { ids: [1], mode: 'only' });
  run('letGo', { type: 'colour' });
  assert.deepEqual([look(1).b, look(1).dim, look(2).b], [was, 30, 0]);
  run('undo');
  assert.equal(look(1).b, 0, 'one step to undo');
  run('letGo', { attr: 'b' });
  assert.deepEqual([look(1).b, look(1).r], [was, 0]);
  run('letGo');
  assert.deepEqual(Object.keys(state.programmer), ['2']);
  assert.match(run('letGo'), /nothing/);
  run('clear');
  run('letGo', { type: 'dimmer' });
  assert.deepEqual(Object.keys(state.programmer[2]).sort(), ['b', 'g', 'r']);
  run('letGo', { type: 'colour' });
  assert.deepEqual(state.programmer, {});
});

test('a cue can give a kind of value back to what runs underneath', () => {
  const { run, state, exec, look, wait } = setup();
  run('go', { exec: 2 });
  wait(3);
  const under = look(1).b;
  run('select', { ids: [1], mode: 'only' });
  for (const [attr, value] of [['r', 255], ['g', 0], ['b', 0], ['dim', 40]]) run('set', { attr, value });
  run('storeCue', { exec: 12, name: 'Red' });
  run('clearAll');
  run('select', { ids: [1], mode: 'only' });
  run('giveBack', { type: 'colour' });
  assert.equal(state.programmer[1].r, null);
  assert.ok(!('dim' in state.programmer[1]));
  assert.match(run('storePreset', { type: 'colour', name: 'Nothing' }), /Change something/);
  run('storeCue', { exec: 12 });
  run('clearAll');
  run('go', { exec: 12 });
  wait(3);
  assert.deepEqual([look(1).r, look(1).b, look(1).dim], [255, 0, 40]);
  run('go', { exec: 12 });
  wait(3);
  assert.deepEqual([look(1).b, look(1).dim], [under, 40], 'the dimmer still tracks');
  assert.equal(exec(12).cues.length, 2);
  assert.match(contentsOf(state.show, exec(12).cues[1].values)[0].parts[0].text, /let go/);
  run('select', { ids: [], mode: 'only' });
  assert.match(run('giveBack', { type: 'colour' }), /Select/);
});

test('blind keeps the programmer off the lights, and executors go on', () => {
  const { run, state, look, wait, engine, preset, exec } = setup();
  const lights = (id) => engine.output(undefined, { live: true }).out[id];
  run('go', { exec: 2 });
  wait(3);
  run('select', { ids: [2], mode: 'only' });
  run('set', { attr: 'dim', value: 33 }); // on the lights before it begins
  run('blind');
  assert.equal(lights(2).dim, 33);
  run('select', { ids: [1, 2], mode: 'only' });
  run('set', { attr: 'dim', value: 10 });
  assert.deepEqual([look(1).dim, look(2).dim, lights(1).dim, lights(2).dim], [10, 10, 100, 33]);
  run('blackout');
  assert.deepEqual([look(1).level, lights(1).level], [10, 0]);
  run('blackout');
  // executors reach the lights, pool buttons and highlight don't
  run('go', { exec: 6 });
  assert.equal(Math.round(lights(5).g), 255);
  run('off', { exec: 6, fade: 0 });
  run('pressPreset', { id: preset('effect', 'Chase').id });
  assert.deepEqual(state.toggles, {});
  assert.ok(state.programmer[1].fxDim);
  run('highlight');
  assert.deepEqual([look(1).level, lights(1).level], [100, 100]);
  assert.ok(lights(1).g < 255);
  run('highlight');
  // storing works
  run('storeCue', { exec: 12, name: 'Next song' });
  assert.equal(exec(12).cues[0].values[1].dim.v, 10);

  // leaving with something in it needs an answer
  assert.match(run('blind'), /throw them away/);
  assert.equal(state.blind, true);
  run('blind', { on: false, keep: false });
  assert.deepEqual([look(1).dim, look(2).dim], [100, 33]);
  run('undo');
  assert.equal(state.blind, true);
  assert.equal(look(1).base.dim, 10);
  run('letGo', { type: 'effect' });
  run('blind', { on: false, keep: true, time: 2 });
  assert.equal(state.blind, false);
  assert.ok(Math.abs(look(1).dim - 100) < 1, 'no jump');
  wait(1);
  assert.ok(Math.abs(look(1).dim - 55) < 3);
  wait(1.5);
  assert.deepEqual([look(1).dim, look(2).dim], [10, 10]);
  // empty, it just goes on and off, and undo of the first step leaves it
  run('clearAll');
  run('blind');
  run('undo');
  assert.equal(state.blind, false);
});

test('a cue is changed in blind, shown by itself', () => {
  const { run, state, look, wait, engine, exec } = setup();
  const lights = (id) => engine.output(undefined, { live: true }).out[id];
  run('go', { exec: 1 });
  run('go', { exec: 6 });
  wait(3);
  const was = JSON.stringify(exec(2).cues[1].values);
  run('changeCue', { exec: 2, cue: 1 });
  assert.equal(look(1).dim, 100, 'the dimmer tracks from the cue before');
  assert.equal(look(201).dim, 0, 'nothing else is shown');
  assert.ok(lights(201).dim > 0);
  assert.match(run('removeCue', { exec: 2, cue: 0 }), /being changed/);
  assert.match(run('changeCue', { exec: 3, cue: 0 }), /first/);
  run('select', { ids: [1], mode: 'only' });
  run('set', { attr: 'dim', value: 25 });
  run('cueDone', { keep: false });
  assert.equal(JSON.stringify(exec(2).cues[1].values), was);
  run('changeCue', { exec: 2, cue: 1 });
  run('select', { ids: [1], mode: 'only' });
  run('set', { attr: 'dim', value: 25 });
  run('cueDone', { keep: true });
  assert.equal(exec(2).cues[1].values[1].dim.v, 25);
  assert.equal(exec(2).cues.length, 4);
  assert.deepEqual([state.blind, state.preview, state.programmer], [false, null, {}]);
  run('undo');
  run('undo');
  assert.equal(JSON.stringify(exec(2).cues[1].values), was);
});

test('a locked show plays and takes values, and nothing in it changes', () => {
  const { run, state, look, preset, wait } = setup();
  run('nameShow', { name: 'Friday' });
  run('lock', { on: true });
  assert.equal(state.canUndo, false);
  const before = JSON.stringify(state.show);
  assert.equal(run('select', { ids: [1], mode: 'only' }), undefined);
  assert.equal(run('pressPreset', { id: preset('colour', 'Red').id }), undefined);
  run('set', { attr: 'dim', value: 40 });
  run('go', { exec: 1 });
  run('blind');
  run('blind', { on: false, keep: true, time: 0 });
  wait(1);
  assert.equal(look(1).dim, 40);
  for (const [command, args] of [['storeCue', { exec: 1 }], ['storePreset', { type: 'colour', name: 'X' }], ['remove', { kind: 'groups', id: 1 }], ['patchRemove', { ids: [1] }], ['openShow', { show: {} }], ['changeCue', { exec: 1, cue: 0 }], ['setExec', { exec: 1, name: 'X' }], ['nameShow', { name: 'X' }], ['storeEvent', { at: 1 }]]) {
    assert.match(run(command, args), /locked/, command);
  }
  for (let i = 0; i < 100 && state.canUndo; i++) run('undo');
  run('undo');
  assert.equal(JSON.stringify(state.show), before);
  run('lock', { on: false });
  assert.equal(state.canUndo, true);
  run('undo');
  assert.notEqual(state.show.name, 'Friday');
});

test('one executor can be locked by itself', () => {
  const { run, exec } = setup();
  run('setExec', { exec: 1, locked: true });
  const before = JSON.stringify(exec(1));
  for (const [command, args] of [['storeCue', { exec: 1 }], ['setExec', { exec: 1, name: 'X' }], ['setExec', { exec: 1, name: 'X', locked: false }], ['remove', { kind: 'executors', id: 1 }], ['removeCue', { exec: 1, cue: 0 }]]) {
    assert.equal(run(command, args), 'Executor 1 is locked', command);
  }
  assert.equal(JSON.stringify(exec(1)), before);
  assert.equal(run('go', { exec: 1 }), undefined);
  assert.equal(run('setExec', { exec: 2, name: 'Other' }), undefined);
  run('setExec', { exec: 1, locked: false });
  assert.equal(run('setExec', { exec: 1, name: 'X' }), undefined);
});

test('Clear in blind leaves what the timeline holds on the lights', () => {
  const { run, state } = setup();
  const full = state.show.presets.find((p) => p.type === 'dimmer' && p.any?.dim === 100).id;
  run('hold', { list: [{ id: full, on: true, ids: [1], via: {} }] });
  run('blind', { on: true });
  run('clear');
  assert.equal(state.played[1].dim.p, full);
  run('blind', { on: false });
  run('clear');
  assert.deepEqual(state.played, {});
  // one that is deleted meanwhile stays on, and can still be taken away, also after Undo
  for (const back of [false, true]) {
    run('select', { ids: [1], mode: 'only' });
    run('set', { attr: 'dim', value: 30 });
    run('storePreset', { type: 'dimmer', name: 'Gone' });
    run('clearAll');
    const { id } = state.show.presets.at(-1);
    run('hold', { list: [{ id, on: true, ids: [1], via: {} }] });
    run('remove', { kind: 'presets', id });
    assert.equal(state.played[1].dim.p, undefined);
    assert.ok('v' in state.played[1].dim);
    if (back) run('undo');
    run('hold', { list: [{ id, on: false, ids: [1] }] });
    assert.deepEqual(state.played, {});
  }
});

test('a deleted preset that is in the timeline does not give its number to a new one', () => {
  const { run, state } = setup();
  run('newEffect', { shape: 'chase', name: 'Old' });
  const { id } = state.show.presets.at(-1);
  run('storeEvent', { at: 5, do: 'preset', of: id, on: true, ids: [1] });
  run('remove', { kind: 'presets', id });
  run('newEffect', { shape: 'rainbow', name: 'New' });
  assert.ok(state.show.presets.at(-1).id > id);
});

test('a preset that is updated on some fixtures leaves the others alone', () => {
  const { run, state } = setup();
  const ids = state.show.fixtures.filter((f) => f.attrs.includes('r')).slice(0, 6).map((f) => f.id);
  ids.forEach((id, i) => { run('select', { ids: [id], mode: 'only' }); run('set', { attr: 'r', value: i * 40 }); });
  run('storePreset', { type: 'colour', name: 'Six' });
  const six = () => state.show.presets.find((p) => p.name === 'Six');
  const update = (which, value) => {
    run('clearAll');
    run('select', { ids: which, mode: 'only' });
    run('set', { attr: 'r', value });
    run('storePreset', { id: six().id, type: 'colour' });
  };
  update(ids.slice(0, 2), 10);
  assert.deepEqual(ids.map((id) => six().values[id].r), [10, 10, 80, 120, 160, 200]);
  assert.equal(six().any, undefined);
  update(ids, 33); // all of them the same: any fixture can use it
  assert.deepEqual([six().values, six().any.r], [{}, 33]);
});

test('a cue still follows its group when the preset in it is deleted', () => {
  const { run, state } = setup();
  const group = () => state.show.groups[0];
  const all = [...group().fixtures];
  run('setGroup', { id: group().id, fixtures: all.slice(0, -1) });
  run('select', { ids: group().fixtures, mode: 'only', group: group().id });
  const { id } = state.show.presets.find((p) => p.type === 'colour' && p.any);
  run('pressPreset', { id });
  run('storeCue', { exec: 12, name: 'x' });
  run('remove', { kind: 'presets', id });
  run('setGroup', { id: group().id, fixtures: all });
  const { values } = state.show.executors.find((x) => x.id === 12).cues[0];
  assert.deepEqual(values[all.at(-1)], values[all[0]]);
});

test('a preset whose own fixtures are deleted does not go to others', () => {
  const { run, state } = setup();
  run('select', { ids: [1], mode: 'only' });
  run('set', { attr: 'dim', value: 70 });
  run('storePreset', { type: 'dimmer', name: 'Mine', include: true });
  const { id } = state.show.presets.at(-1);
  run('patchRemove', { ids: [1] });
  run('clearAll');
  run('select', { ids: [2], mode: 'only' });
  for (const button of ['select', 'toggle']) {
    run('setPreset', { id, button });
    assert.match(run('pressPreset', { id }), /not in the patch any more/);
  }
  assert.deepEqual([state.programmer, state.toggles], [{}, {}]);
  run('setPreset', { id, button: 'select', fixtures: [2] });
  assert.equal(run('pressPreset', { id }), undefined);
});

test('a change to a cue that is gone says so and changes nothing', () => {
  const { run, state } = setup();
  const steps = state.past.length;
  for (const [command, args] of [['editCue', { name: 'x' }], ['cueTime', { what: 'delay', time: 1 }], ['trimCue', { ids: [1] }], ['blockCue', {}], ['removeCue', {}], ['changeCue', {}]]) assert.match(run(command, { exec: 1, cue: 99, ...args }), /not there any more/, command);
  assert.equal(state.past.length, steps);
});

test('a preset that brings its own fixtures takes in the ones it is stored from', () => {
  const { run, state } = setup();
  const store = (ids, value, more) => {
    run('clearAll');
    run('select', { ids, mode: 'only' });
    run('set', { attr: 'r', value });
    assert.equal(run('storePreset', { type: 'colour', ...more }), undefined);
  };
  store([1, 2], 100, { name: 'Own', include: true });
  const { id } = state.show.presets.at(-1);
  store([3], 5, { id });
  assert.deepEqual(state.show.presets.at(-1).fixtures, [1, 2, 3]);
  store([4], 5, { name: 'For all' });
  assert.equal(state.show.presets.at(-1).fixtures, undefined);
});

test('an effect keeps moving whatever its time is', () => {
  const { run, state, wait, look } = setup();
  const effect = state.show.presets.find((p) => p.any?.fxDim);
  run('select', { ids: [1, 2, 3, 4], mode: 'only' });
  run('set', { attr: 'dim', value: 80 });
  run('preset', { id: effect.id });
  run('setEffect', { id: effect.id, time: { beats: 0 } });
  const seen = new Set();
  for (let i = 0; i < 20; i++) { wait(0.05); seen.add(JSON.stringify([1, 2, 3, 4].map((id) => look(id).level))); }
  assert.ok(seen.size > 1);
});
