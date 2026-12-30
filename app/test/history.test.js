import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createEngine } from '../src/engine/engine.js';
import { demoShow } from '../src/engine/demo.js';
import { digestOf } from '../src/engine/digest.js';
import { createPacker, peek, unpack } from '../src/engine/steps.js';
import { NAMED } from '../src/engine/history.js';

function setup(now = () => 100) {
  const engine = createEngine(demoShow(), { now });
  const picture = () => JSON.stringify([engine.state.show, engine.state.programmer]);
  return { engine, picture, run: engine.run, state: engine.state, texts: () => engine.state.past.map((s) => s.text) };
}

test('every command that can be undone has a name', () => {
  for (const file of ['engine', 'patch', 'timecode', 'park']) {
    const lines = fs.readFileSync(new URL(`../src/engine/${file}.js`, import.meta.url), 'utf8').split('\n');
    let command;
    for (const line of lines) {
      command = /^    (\w+)\(.*\{$/.exec(line)?.[1] ?? command;
      if (command && /\bremember\(\);/.test(line)) assert.ok(NAMED.includes(command), `${file}.js: ${command}`);
    }
  }
});

test('steps say what they did, and go back and forward', () => {
  const { run, state, picture, texts } = setup();
  const seen = [picture()];
  const step = (...what) => { assert.equal(run(...what), undefined); seen.push(picture()); };
  run('select', { ids: [1, 2], mode: 'only' });
  step('set', { attr: 'dim', value: 50 });
  step('storeCue', { exec: 2 });
  step('rename', { kind: 'groups', id: 1, name: 'Tops' });
  step('patchRemove', { ids: [3] });
  const [set, stored, renamed, deleted] = texts();
  assert.equal(set, 'set dimmer of 2 fixtures to 50%');
  assert.match(stored, /^stored cue \d+ in Par colours$/);
  assert.equal(renamed, 'renamed All spots to Tops');
  assert.equal(deleted, 'deleted fixture 3');
  for (let i = 3; i >= 0; i--) { run('undo'); assert.equal(picture(), seen[i]); }
  assert.equal(state.canUndo, false);
  for (let i = 1; i <= 4; i++) { run('redo'); assert.equal(picture(), seen[i]); }
  assert.equal(state.canRedo, false);
  assert.deepEqual(texts(), [set, stored, renamed, deleted]);

  // several at once, and forward again
  const { id } = state.past[1];
  run('undo', { to: id });
  assert.equal(picture(), seen[1]);
  run('redo', { to: state.future[1].id });
  assert.equal(picture(), seen[3]);
  assert.equal(run('undo', { to: 999 }), 'That step is not there any more');
  // something new ends the way forward
  run('clearAll');
  assert.equal(state.canRedo, false);
  run('redo');
  assert.deepEqual(texts(), [set, stored, renamed, 'cleared everything']);
});

test('what plays follows a cue that goes, comes back and goes again', () => {
  const { run, state } = setup();
  run('goto', { exec: 2, cue: 1 });
  const { no } = state.show.executors[1].cues[1];
  const now = () => state.show.executors[1].cues[state.running[2].cue].no;
  run('removeCue', { exec: 2, cue: 0 });
  assert.equal(now(), no);
  run('undo');
  assert.equal(now(), no);
  run('redo');
  assert.equal(now(), no);
  assert.equal(state.running[2].cue, 0);
});

test('faders stay where they are', () => {
  const { run, state } = setup();
  const level = () => state.show.executors[1].level;
  run('patchName', { id: 1, name: 'A' });
  run('level', { exec: 2, value: 30 });
  run('setFade', { of: 'colour', time: 7 });
  run('undo');
  assert.deepEqual([level(), state.show.fades.colour], [30, 7]);
  run('level', { exec: 2, value: 45 });
  run('redo');
  assert.equal(level(), 45);
  // another show has its own
  run('openShow', { show: demoShow() });
  run('level', { exec: 2, value: 10 });
  run('undo');
  assert.equal(level(), 45);
  run('redo');
  assert.equal(level(), 10);
});

test('the lock holds the steps from before it, both ways', () => {
  const { run, state } = setup();
  run('patchName', { id: 1, name: 'A' });
  run('patchName', { id: 1, name: 'B' });
  run('undo');
  run('lock', { on: true });
  assert.deepEqual([state.canUndo, state.canRedo], [false, false]);
  assert.match(run('redo'), /locked/);
  assert.match(run('undo'), /locked/);
  run('select', { ids: [1], mode: 'only' });
  run('set', { attr: 'dim', value: 9 });
  run('undo');
  assert.equal(state.canRedo, true);
  run('redo');
  assert.equal(state.programmer[1].dim.v, 9);
  assert.match(run('undo', { to: state.past[0].id }), /locked/);
});

test('a screen that came later has the same list', () => {
  const { engine, run } = setup();
  run('patchName', { id: 1, name: 'A' });
  const screen = createEngine(demoShow(), { now: () => 100 });
  screen.restore(engine.snapshot());
  for (const e of [engine, screen]) for (let i = 0; i < 45; i++) e.run('patchName', { id: 1, name: `N${i}` });
  assert.equal(digestOf(engine.state), digestOf(screen.state));
  assert.equal(screen.state.past.length, 40);
});

test('what plays in another show stops when undo or redo leaves it', () => {
  const { run, state } = setup();
  const look = state.show.presets.find((p) => p.type === 'look').id;
  run('openShow', { show: demoShow() });
  run('go', { exec: 1 });
  run('pressPreset', { id: look });
  run('hold', { list: [{ id: look, on: true }] });
  run('undo');
  assert.deepEqual([state.running, state.toggles, state.played], [{}, {}, {}]);
  run('go', { exec: 1 });
  run('redo');
  assert.deepEqual(state.running, {});
  // an ordinary step leaves it alone
  run('go', { exec: 1 });
  run('nameShow', { name: 'X' });
  run('undo');
  assert.deepEqual(Object.keys(state.running), ['1']);
});

test('turning a value is one step, until the hand rests or takes something else', () => {
  let time = 100;
  const { run, state, snapshot, restore } = createEngine(demoShow(), { now: () => time });
  const level = () => state.programmer[1]?.dim?.v;
  const turn = (attr = 'dim') => { for (let i = 0; i < 10; i++) { time += 0.1; run('nudge', { attr, by: 1 }); } };
  run('nudge', { attr: 'dim', by: 1 }); // nothing is selected
  assert.equal(state.past.length, 0);
  run('select', { ids: [1, 2], mode: 'only' });
  run('set', { attr: 'dim', value: 50 });
  turn();
  assert.deepEqual(state.past.map((s) => s.text), ['set dimmer of 2 fixtures to 50%', 'turned dimmer of 2 fixtures']);
  restore(snapshot()); // a screen that comes in goes on with the same step
  turn();
  assert.equal(state.past.length, 2);
  time += 5;
  turn();
  assert.equal(state.past.length, 3);
  time += 0.1;
  run('set', { attr: 'dim', value: 90, quiet: true }); // a fader that sets the value
  assert.equal(state.past.length, 3);
  run('select', { ids: [1], mode: 'only' });
  turn();
  assert.equal(state.past.length, 4);
  run('undo');
  assert.equal(level(), 90);
  turn(); // after undo it is a new step
  assert.equal(state.past.length, 4);
});

test('turning an effect is one step for as long as the hand goes on', () => {
  let time = 100;
  const { run, state, texts } = setup(() => time);
  const effect = state.show.presets.find((p) => p.type === 'effect');
  const size = () => Object.values(effect.any)[0].size;
  const before = size();
  for (const to of [31, 32, 33, 33]) run('setEffect', { id: effect.id, quiet: true, size: to });
  time += 0.5; // the hand goes to another one
  run('setEffect', { id: effect.id, quiet: true, spread: 0.25 });
  assert.deepEqual(texts(), [`changed ${effect.name}`, `changed ${effect.name}`]);
  run('undo');
  run('undo');
  assert.equal(Object.values(state.show.presets.find((p) => p.id === effect.id).any)[0].size, before);
});

test('two hands that turn two things at once make one step', () => {
  let time = 100;
  const { run, state, texts } = setup(() => time);
  run('select', { ids: [101, 102], mode: 'only' });
  for (let i = 0; i < 20; i++) {
    time += 0.03;
    run('nudge', { attr: i % 2 ? 'pan' : 'tilt', by: 1 });
  }
  assert.deepEqual(texts(), ['turned values of 2 fixtures']);
  time += 0.5; // one after the other is two
  run('nudge', { attr: 'zoom', by: 1 });
  assert.equal(texts().length, 2);
  run('undo');
  run('undo');
  assert.deepEqual({ ...state.programmer }, {});
});

test('what was deleted on another screen is said, and takes no step', () => {
  const { run, state, picture } = setup();
  const before = picture();
  const commands = {
    preset: [['setPreset', { id: 999, name: 'x' }], ['copyPreset', { id: 999 }], ['setEffect', { id: 999, size: 1 }], ['editLook', { id: 999 }], ['trimLook', { id: 999, ids: [1] }], ['storeLook', { id: 999 }], ['storePreset', { id: 999, type: 'colour' }], ['remove', { kind: 'presets', id: 999 }]],
    group: [['rename', { kind: 'groups', id: 999, name: 'x' }], ['storeGroup', { id: 999 }]],
    fixture: [['patchName', { id: 999, name: 'x' }], ['patchNumber', { id: 999, to: 998 }], ['patchMove', { id: 999, x: 1 }], ['patchHang', { ids: [999], flip: true }], ['patchAddress', { ids: [999], universe: 1, address: 1 }], ['patchRemove', { ids: [999] }]],
    executor: [['go', { exec: 999 }], ['fader', { exec: 999, value: 1 }], ['setExec', { exec: 999, name: 'x' }], ['storeCue', { exec: 999 }]],
    event: [['storeEvent', { id: 999, at: 1 }]],
  };
  for (const [what, list] of Object.entries(commands)) for (const [command, args] of list) assert.equal(run(command, args), `That ${what} is not there any more`, command);
  assert.equal(state.past.length, 0);
  assert.equal(picture(), before);
  // the ones that are left are still changed
  assert.equal(run('patchHang', { ids: [1, 999], turn: 90 }), undefined);
  assert.equal(state.show.fixtures.find((f) => f.id === 1).turn, 90);
});

test('steps are kept as text, and what stays the same is one piece', () => {
  const pack = createPacker();
  const { state } = createEngine(demoShow(), { now: () => 0 });
  const one = pack(state);
  state.show.groups[0].name = 'Other';
  const two = pack(state);
  assert.notEqual(one.pieces['show.groups'], two.pieces['show.groups']);
  assert.notDeepEqual(unpack(one).show.groups, state.show.groups);
  assert.deepEqual(unpack(two).show, state.show);
  assert.equal(peek(two).show.groups[0].name, 'Other');
  assert.equal(peek(two).selection.length, 0);
  assert.equal(peek(two).show.nothing, undefined);
});
