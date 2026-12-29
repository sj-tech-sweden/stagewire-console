import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine/engine.js';
import { contentsOf } from '../src/engine/desk.js';
import { emptyShow } from '../src/engine/show.js';
import { demoShow } from '../src/engine/demo.js';
import { cueNumber, repeatsIn, sameEntry, trackedIn } from '../src/engine/tracking.js';

// Cue 1: fixtures 1 and 2 at 100. Cue 2: 1 at 50. Cue 3: 2 at 50 and 1 at 50 again. Cue 4: 3 at 10
function setup() {
  let time = 100;
  const show = { ...demoShow(), executors: emptyShow().executors, timecode: emptyShow().timecode };
  const engine = createEngine(show, { now: () => time });
  const { run, state } = engine;
  const wait = (s) => { time += s; engine.tick(); };
  const v = (dim) => ({ dim: { v: dim } });
  const cue = (no, values) => ({ no, name: `Cue ${no}`, fade: 0, values });
  const x = () => engine.executor(1);
  Object.assign(x(), { name: 'List', cues: [cue(1, { 1: v(100), 2: v(100) }), cue(2, { 1: v(50) }), cue(3, { 1: v(50), 2: v(50) }), cue(4, { 3: v(10) })] });
  const lit = () => [1, 2, 3].map((id) => engine.output().out[id].dim);
  // What every cue looks like, by its number
  const looks = () => Object.fromEntries(x().cues.map((c, i) => [c.no, [1, 2, 3].map((id) => engine.tracked(x(), i)[id]?.dim?.v ?? null).join()]));
  const set = (id, value) => { run('clearAll'); run('select', { ids: [id], mode: 'only' }); run('set', { attr: 'dim', value }); };
  return { engine, run, state, wait, x, lit, looks, set };
}
const ALL = { 1: '100,100,', 2: '50,100,', 3: '50,50,', 4: '50,50,10' };

test('a cue shows what it sets itself, and from which cue the rest comes', () => {
  const { state, x } = setup();
  assert.deepEqual(trackedIn(x(), 0), []);
  assert.deepEqual(trackedIn(x(), 1), [{ cue: 0, values: { 2: { dim: { v: 100 } } } }]);
  assert.deepEqual(trackedIn(x(), 3), [{ cue: 2, values: { 1: { dim: { v: 50 } }, 2: { dim: { v: 50 } } } }]);
  assert.deepEqual(contentsOf(state.show, trackedIn(x(), 3)[0].values)[0].ids, [1, 2]);
  assert.deepEqual(repeatsIn(x(), 2), { 1: { dim: { v: 50 } } });
  // nothing comes from a value that was let go of
  x().cues[1].values[2] = { dim: null };
  assert.deepEqual(trackedIn(x(), 1), []);
  assert.ok(sameEntry({ v: 1, g: 2 }, { g: 2, v: 1 }) && sameEntry(null, undefined));
  assert.ok(!sameEntry({ v: 1, g: 2 }, { v: 1 }) && !sameEntry({ p: 1 }, null));
});

test('a blocked cue keeps its look when the ones before it change, and it can be opened again', () => {
  const { run, looks, x, state } = setup();
  assert.equal(run('blockCue', { exec: 1, cue: 1 }), undefined);
  assert.deepEqual(looks(), ALL);
  assert.deepEqual(trackedIn(x(), 1), []);
  x().cues[0].values[2].dim.v = 7;
  assert.equal(looks()[2], '50,100,');
  x().cues[0].values[2].dim.v = 100;
  run('blockCue', { exec: 1, cue: 1, on: false });
  assert.deepEqual(looks(), ALL);
  assert.deepEqual(x().cues[1].values, { 1: { dim: { v: 50 } } });
  assert.match(run('blockCue', { exec: 1, cue: 1, on: false }), /same as before/);
  run('blockCue', { exec: 1, cue: 2, on: false });
  assert.deepEqual(x().cues[2].values, { 2: { dim: { v: 50 } } }, 'fixture 1 was the same');
  run('undo');
  assert.equal(Object.keys(x().cues[2].values).length, 2);
  run('setExec', { exec: 1, locked: true });
  for (const command of ['blockCue', 'trimCue']) assert.match(run(command, { exec: 1, cue: 1, ids: [1] }), /locked/);
  state.locked = true;
  assert.match(run('blockCue', { exec: 1, cue: 1 }), /locked/);
});

test('values are taken out of a cue, with or without the cues after it', () => {
  const { run, looks, x } = setup();
  run('trimCue', { exec: 1, cue: 2, ids: [2] });
  assert.deepEqual(looks(), { ...ALL, 3: '50,100,', 4: '50,100,10' });
  run('undo');
  run('trimCue', { exec: 1, cue: 2, ids: [2], type: 'colour' });
  assert.deepEqual(looks(), ALL);
  run('trimCue', { exec: 1, cue: 2, ids: [2], type: 'dimmer', keepNext: true });
  assert.deepEqual(looks(), { ...ALL, 3: '50,100,' });
  assert.match(run('trimCue', { exec: 1, cue: 0, ids: [1, 2] }), /Delete the cue/);
  run('trimCue', { exec: 1, cue: 1, ids: [1] });
  assert.deepEqual(x().cues[1].values, {}, 'a later cue can be the same as the one before');
});

test('deleting a cue can keep the ones after it, and what plays stays where it is', () => {
  const { run, looks, lit, state, wait } = setup();
  run('goto', { exec: 1, cue: 2 });
  wait(1);
  run('removeCue', { exec: 1, cue: 0, keepNext: true });
  const { 1: gone, ...left } = ALL;
  assert.deepEqual(looks(), left);
  assert.equal(state.running[1].cue, 1);
  assert.deepEqual(lit(), [50, 50, 0]);
  run('undo');
  assert.equal(state.running[1].cue, 2);
  assert.deepEqual(looks(), ALL);
  run('removeCue', { exec: 1, cue: 0 });
  assert.equal(looks()[2], '50,,', 'without it, what came from the cue is gone');
  run('undo');
  run('removeCue', { exec: 1, cue: 3, keepNext: true });
  assert.equal(Object.keys(looks()).length, 3);
});

test('a cue goes in between two others, and the timeline and what plays follow', () => {
  const { run, looks, state, set, x, engine } = setup();
  run('storeEvent', { at: 1, do: 'cue', exec: 1, cue: 1 });
  run('goto', { exec: 1, cue: 1 });
  set(2, 30);
  assert.match(run('storeCue', { exec: 1, no: 2 }), /cue 2 already/);
  for (const no of ['x', 0, -1, '']) assert.match(run('storeCue', { exec: 1, no }), /number/);
  assert.equal(x().cues.length, 4);
  assert.equal(run('storeCue', { exec: 1, no: '1.5', keepNext: true }), undefined);
  assert.deepEqual(looks(), { ...ALL, 1.5: '100,30,' });
  assert.deepEqual(x().cues.map((c) => c.no), [1, 1.5, 2, 3, 4]);
  assert.equal(state.running[1].cue, 2);
  assert.equal(state.show.timecode.events[0].cue, 2);
  run('undo');
  assert.deepEqual([state.running[1].cue, state.show.timecode.events[0].cue], [1, 1]);
  run('storeCue', { exec: 1, no: 1.5 });
  assert.equal(looks()[2], '50,30,', 'it tracks on');
  run('storeCue', { exec: 1 });
  assert.equal(x().cues.at(-1).no, 5);
  // while a cue is being changed the list stays as it is
  run('changeCue', { exec: 1, cue: 2 });
  assert.match(run('storeCue', { exec: 1, no: 1.7 }), /being changed/);
  assert.match(run('editCue', { exec: 1, cue: 0, no: 9 }), /being changed/);
  assert.equal(engine.executor(1).cues[2].no, 2);
});

test('a cue gets another number, and another place when that is needed', () => {
  const { run, x, state } = setup();
  run('storeEvent', { at: 1, do: 'cue', exec: 1, cue: 2 });
  run('goto', { exec: 1, cue: 3 });
  assert.match(run('editCue', { exec: 1, cue: 0, no: 3 }), /already/);
  run('editCue', { exec: 1, cue: 0, no: 1.25 });
  assert.deepEqual([x().cues[0].no, x().cues[0].name], [1.25, 'Cue 1.25']);
  run('editCue', { exec: 1, cue: 3, no: 1.5 });
  assert.deepEqual(x().cues.map((c) => c.no), [1.25, 1.5, 2, 3]);
  assert.deepEqual([state.running[1].cue, state.show.timecode.events[0].cue], [1, 3]);
  run('undo');
  assert.deepEqual(x().cues.map((c) => c.no), [1.25, 2, 3, 4]);
  assert.equal(state.running[1].cue, 3);
  run('editCue', { exec: 1, cue: 0, no: 9 });
  assert.deepEqual([x().cues.map((c) => c.no), state.running[1].cue, state.show.timecode.events[0].cue], [[2, 3, 4, 9], 2, 1]);
  assert.equal(cueNumber('1.23456'), 1.235);
});

test('replacing or changing a cue can leave the ones after it alone', () => {
  const { run, looks, set, state } = setup();
  run('goto', { exec: 1, cue: 0 });
  set(1, 20);
  run('storeCue', { exec: 1, how: 'overwrite', keepNext: true });
  assert.deepEqual(looks(), { ...ALL, 1: '20,,' }, 'also what is no longer in it');
  run('undo');
  run('clearAll');
  run('changeCue', { exec: 1, cue: 0 });
  run('letGo');
  run('select', { ids: [3], mode: 'only' });
  run('set', { attr: 'dim', value: 5 });
  run('cueDone', { keep: true, keepNext: true });
  assert.equal(state.blind, false);
  assert.deepEqual(looks(), { ...ALL, 1: ',,5' });
});
