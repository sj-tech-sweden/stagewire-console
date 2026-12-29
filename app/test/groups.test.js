import test from 'node:test';
import assert from 'node:assert/strict';
import { runCommand } from '../src/engine/command.js';
import { digestOf } from '../src/engine/digest.js';
import { createEngine } from '../src/engine/engine.js';
import { emptyShow } from '../src/engine/show.js';

const PAR = { model: 'Par', own: true, channels: [['Dimmer', 'dim'], ['Red', 'r'], ['Green', 'g'], ['Blue', 'b']] };
const HEAD = { model: 'Head', own: true, channels: [['Pan', 'pan'], ['Tilt', 'tilt'], ['Dimmer', 'dim'], ['Macro', '']] };

// Group 1 has 1 to 4, group 2 has 11 to 14, and 5, 6 and 21 are in none
function setup() {
  let time = 100;
  const engine = createEngine(emptyShow(), { now: () => time });
  const { run, state } = engine;
  const add = (type, first, count, address, group) => assert.equal(run('patchAdd', { type, first, count, universe: 1, address, group }) ?? '', '');
  add(PAR, 1, 4, 1, true);
  add(PAR, 11, 4, 101, true);
  add(PAR, 5, 2, 201, false);
  add(HEAD, 21, 2, 301, false);
  return {
    engine, run, state,
    type: (text) => runCommand(engine, text),
    wait: (seconds) => { time += seconds; engine.tick(); },
    dim: (id) => engine.output().out[id].dim,
    look: (id) => engine.output().out[id],
    cue: (exec = 1, cue = 0) => state.show.executors.find((e) => e.id === exec).cues[cue].values,
    store: (exec = 1, more = {}) => { assert.equal(run('storeCue', { exec, ...more }) ?? '', ''); run('clearAll'); },
    group: (id, fixtures) => assert.equal(run('setGroup', { id, fixtures }) ?? '', ''),
    preset: (name) => state.show.presets.find((p) => p.name === name).id,
  };
}

test('a group is found by its number on the command line, whichever it is', () => {
  const { type, dim, state } = setup();
  assert.equal(type('group 2 at 100'), '');
  assert.deepEqual([dim(1), dim(11), dim(14)], [0, 100, 100]);
  assert.equal(type('group 1 + group 2 - 12 at 50'), '');
  assert.deepEqual(state.selection, [1, 2, 3, 4, 11, 13, 14]);
  assert.equal(type('group 9 at 10'), 'There is no group 9');
  assert.match(type('group'), /number of a group/);
  assert.match(type('group at 10'), /number of a group/);
});

test('a cue that was stored with a group follows it, on the light too', () => {
  const { type, store, group, run, dim, wait, cue } = setup();
  type('group 2 at 100');
  store();
  run('go', { exec: 1 });
  wait(10);
  assert.deepEqual([dim(5), dim(11)], [0, 100]);
  group(2, [11, 12, 13, 14, 5]);
  assert.equal(dim(5), 100, 'the new one comes on at once');
  group(2, [12, 13, 14, 5]);
  assert.equal(dim(11), 0);
  assert.equal(cue()[11], undefined);
  run('undo');
  run('undo');
  assert.deepEqual(Object.keys(cue()), ['11', '12', '13', '14']);
  assert.deepEqual([dim(5), dim(11)], [0, 100]);
});

test('what was set on fixtures by hand stays as it is', () => {
  const { type, store, group, run, cue, state } = setup();
  type('11 thru 14 at 100');
  store(1);
  type('group 2 + 1 at 80'); // 1 is not there because of the group
  store(2);
  run('select', { ids: [11, 12, 13, 14], group: 2 });
  run('select', { ids: [13], mode: 'remove' });
  run('set', { attr: 'dim', value: 60 });
  store(3);
  group(2, [12, 13, 14, 5]);
  assert.deepEqual(Object.keys(cue(1)), ['11', '12', '13', '14']);
  assert.deepEqual(Object.keys(cue(2)), ['1', '5', '12', '13', '14']);
  assert.deepEqual(Object.keys(cue(3)), ['5', '12', '14'], 'the one that was left out stays out');
  assert.deepEqual(state.via, {});
});

test('a new fixture gets presets, effects with new places, and nothing where each has its own', () => {
  const { store, group, run, cue, look, preset, state } = setup();
  run('select', { ids: [11, 12, 13, 14], group: 2 });
  run('preset', { id: preset('Red') });
  run('newEffect', { shape: 'chase', name: 'Run' });
  run('preset', { id: preset('Run') });
  run('set', { attr: 'dim', value: 70 });
  store();
  run('select', { ids: [11, 12], group: 2 });
  run('set', { attr: 'dim', value: 30 });
  run('select', { ids: [13, 14], mode: 'only', group: 2 });
  run('set', { attr: 'dim', value: 40 });
  store(2);
  group(2, [5, 11, 12, 13, 14, 21]);
  const [attr] = Object.keys(state.show.presets.find((p) => p.name === 'Run').any);
  assert.deepEqual([5, 11, 12, 13, 14, 21].map((id) => [cue()[id][attr].i, cue()[id][attr].n]), [[0, 6], [1, 6], [2, 6], [3, 6], [4, 6], [5, 6]]);
  assert.equal(cue()[5].r.p, preset('Red'));
  assert.equal(cue()[21].r, undefined, 'it has no colour');
  assert.equal(cue()[21].dim.v, 70);
  assert.equal(cue(2)[5], undefined);
  run('go', { exec: 1 });
  assert.equal(look(5).base.r >= 0, true);
  group(2, [14, 11]);
  assert.deepEqual([14, 11].map((id) => [cue()[id][attr].i, cue()[id][attr].n]), [[0, 2], [1, 2]]);
  assert.deepEqual(Object.keys(cue()), ['11', '14']);
});

test('the next cue, a look, a pool button and the programmer follow too', () => {
  const { type, store, group, run, cue, state, dim, preset } = setup();
  type('group 2 at 100');
  store();
  run('go', { exec: 1 });
  type('group 2');
  run('giveBack', { type: 'dimmer' });
  store();
  type('group 2 at 55');
  run('storeLook', { name: 'Mine' });
  run('clearAll');
  run('select', { ids: [11, 12, 13, 14], group: 2 });
  run('newEffect', { shape: 'chase', name: 'Run' });
  run('setPreset', { id: preset('Run'), button: 'toggle' });
  run('pressPreset', { id: preset('Run') });
  type('group 2 at 25');
  group(2, [11, 12, 13, 14, 5]);
  assert.equal(cue(1, 1)[5].dim, null);
  assert.equal(state.show.presets.find((p) => p.name === 'Mine').values[5].dim.v, 55);
  assert.deepEqual(state.toggles[preset('Run')].ids, [11, 12, 13, 14, 5]);
  assert.equal(dim(5), 25);
});

test('changing a cue in blind keeps it with its group, and a deleted group lets go', () => {
  const { type, store, group, run, cue } = setup();
  type('group 2 at 100');
  store();
  run('changeCue', { exec: 1, cue: 0 });
  type('at 40');
  run('cueDone', { keep: true });
  group(2, [11, 12, 13, 14, 5]);
  assert.equal(cue()[5].dim.v, 40);
  run('remove', { kind: 'groups', id: 2 });
  run('select', { ids: [6], mode: 'only' });
  run('storeGroup', { name: 'Another' }); // gets the same number
  group(2, [6, 1]);
  assert.deepEqual(Object.keys(cue()), ['5', '11', '12', '13', '14']);
});

test('one by one and back keeps the group, and two engines agree', () => {
  const { engine, type, run, state } = setup();
  type('group 2');
  run('step', { by: 1 });
  assert.deepEqual(state.via, {});
  run('step', { by: 0 });
  assert.equal(state.via[12], 2);
  const other = createEngine(emptyShow());
  other.restore(engine.snapshot());
  for (const one of [engine, other]) {
    runCommand(one, 'at 50');
    one.run('storeCue', { exec: 1 });
    one.run('setGroup', { id: 2, fixtures: [14, 5, 11] });
  }
  assert.equal(digestOf(other.state), digestOf(engine.state));
});
