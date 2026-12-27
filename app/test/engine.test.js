import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine/engine.js';
import { demoShow } from '../src/engine/demo.js';
import { runCommand } from '../src/engine/command.js';

function setup() {
  let time = 100;
  const engine = createEngine(demoShow(), { now: () => time });
  const wait = (s) => { time += s; engine.tick(); };
  const look = (id) => engine.output().out[id];
  const rgb = (id) => ['r', 'g', 'b'].map((c) => Math.round(look(id)[c]));
  return { engine, wait, look, rgb, run: engine.run, type: (text) => runCommand(engine, text) };
}

test('command line picks fixtures and sets levels', () => {
  const { engine, look, type } = setup();
  assert.equal(type('1 thru 4 + 6 - 2 at 50'), '');
  assert.deepEqual(engine.state.selection, [1, 3, 4, 6]);
  assert.equal(look(3).dim, 50);
  type('group 1 at full');
  assert.equal(look(106).dim, 100);
  type('at -30');
  assert.equal(look(106).dim, 70);
  type('101 thru');
  assert.equal(engine.state.selection.length, 12);
  assert.match(type('99'), /no fixture 99/);
  assert.match(type('1 at 200'), /0 to 100/);
  assert.match(type('banana'), /not a command/);
});

test('programmer wins over a cue, and the cue returns when it is cleared', () => {
  const { engine, look, rgb, run, type, wait } = setup();
  run('go', { exec: 2 });
  wait(3);
  assert.deepEqual(rgb(1), [0, 40, 255]);
  type('1 at 20');
  assert.equal(look(1).dim, 20);
  run('clear');
  assert.equal(look(1).dim, 20, 'the first clear only drops the selection');
  run('clear');
  assert.equal(look(1).dim, 100);
  assert.deepEqual(engine.state.programmer, {});
});

test('cues fade and track', () => {
  const { look, rgb, run, wait } = setup();
  run('go', { exec: 2 });
  wait(1);
  assert.equal(Math.round(look(1).dim), 50);
  wait(1);
  run('go', { exec: 2 });
  wait(2);
  assert.equal(look(1).dim, 100, 'the dimmer tracks from cue 1');
  assert.deepEqual(rgb(1), [255, 120, 0]);
  run('off', { exec: 2, fade: 1 });
  wait(0.5);
  assert.equal(Math.round(look(1).dim), 50);
  wait(1);
  assert.equal(look(1).dim, 0);
});

test('the latest executor wins, and a fader scales only the dimmer', () => {
  const { look, rgb, run, wait } = setup();
  run('go', { exec: 2 });
  wait(3);
  run('go', { exec: 6 });
  assert.deepEqual(rgb(1), [255, 255, 255]);
  run('level', { exec: 6, value: 40 });
  assert.equal(look(1).dim, 40);
  assert.deepEqual(rgb(1), [255, 255, 255]);
  run('level', { exec: 6, value: 0 });
  wait(0.1);
  assert.deepEqual(rgb(1), [0, 40, 255]);
});

test('flash lends an executor while it is held', () => {
  const { engine, look, run, wait } = setup();
  run('level', { exec: 6, value: 30 });
  run('flash', { exec: 6, down: true });
  assert.equal(look(5).dim, 100);
  run('flash', { exec: 6, down: false });
  wait(0.1);
  assert.equal(look(5).dim, 0);
  assert.deepEqual(engine.state.running, {});
});

test('presets are links: a changed preset changes a running cue', () => {
  const { engine, rgb, run, type, wait } = setup();
  run('go', { exec: 2 });
  wait(3);
  const blue = engine.state.show.presets.find((p) => p.name === 'Blue');
  type('1');
  run('set', { attr: 'r', value: 90 });
  run('storePreset', { id: blue.id, type: 'colour' });
  run('clearAll');
  assert.deepEqual(rgb(2), [90, 40, 255]);
  run('undo');
  run('undo');
  assert.deepEqual(rgb(2), [0, 40, 255]);
  run('remove', { kind: 'presets', id: blue.id });
  assert.deepEqual(rgb(2), [0, 40, 255], 'cues keep the values of a deleted preset');
});

test('position presets hold one position per head', () => {
  const { engine, look, run, type } = setup();
  type('101 + 106');
  run('nudge', { attr: 'pan', by: 10 });
  type('106');
  run('nudge', { attr: 'pan', by: 20 });
  run('storePreset', { type: 'position', name: 'Mine' });
  run('clearAll');
  type('101 + 106');
  run('preset', { id: engine.state.show.presets.at(-1).id });
  assert.deepEqual([look(101).pan, look(106).pan], [10, 30]);
});

test('cue only keeps the next cue as it was, and normal store tracks on', () => {
  for (const keepNext of [false, true]) {
    const { look, run, type, wait } = setup();
    run('go', { exec: 2 });
    wait(3);
    type('1 at 30');
    run('storeCue', { exec: 2, how: 'merge', keepNext });
    run('clearAll');
    assert.equal(look(1).dim, 30);
    run('go', { exec: 2 });
    wait(3);
    assert.equal(look(1).dim, keepNext ? 100 : 30);
  }
});

test('store makes a new executor and a new cue', () => {
  const { engine, look, run, type, wait } = setup();
  assert.match(type('store 8'), /empty/);
  type('5 at 60');
  type('store 8');
  type('5 at 10');
  type('store 8');
  run('clearAll');
  assert.equal(engine.executor(8).cues.length, 2);
  type('go 8');
  wait(3);
  assert.equal(look(5).dim, 60);
  type('go 8');
  wait(3);
  assert.equal(look(5).dim, 10);
});

test('effects move around the value underneath, and stop on their own', () => {
  const { engine, look, run, wait } = setup();
  run('go', { exec: 3 });
  wait(3);
  const rest = look(101).pan;
  run('go', { exec: 4 });
  wait(2);
  const seen = [];
  for (let i = 0; i < 80; i++) { wait(0.05); seen.push(look(101).pan); }
  assert.ok(Math.max(...seen) - rest > 15 && rest - Math.min(...seen) > 15);
  assert.equal(engine.baseValues()[101].pan, rest);
  run('select', { ids: [101], mode: 'only' });
  run('effectOff');
  assert.equal(look(101).pan, rest);
  assert.notEqual(look(102).fxPos, undefined);
});

test('grand master, blackout and tap tempo', () => {
  const { engine, look, run, type, wait } = setup();
  type('1 at 80');
  run('master', { value: 50 });
  assert.equal(look(1).level, 40);
  run('blackout');
  assert.equal(look(1).level, 0);
  for (let i = 0; i < 5; i++) { run('tap'); wait(0.4); }
  assert.equal(engine.state.bpm, 150);
});
