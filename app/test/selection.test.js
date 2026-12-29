import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine/engine.js';
import { demoShow } from '../src/engine/demo.js';
import { digestOf } from '../src/engine/digest.js';
import { runCommand } from '../src/engine/command.js';
import { inOrder, partOf, sharesOf, takePart } from '../src/engine/selection.js';

function setup() {
  let time = 100;
  const engine = createEngine(demoShow(), { now: () => time });
  const { state, run } = engine;
  const values = (attr) => state.selection.map((id) => engine.baseValues()[id][attr]);
  return { engine, state, run, values, type: (text) => runCommand(engine, text), wait: (s) => { time += s; engine.tick(); } };
}

test('every other one, the next part with one more press, and all of them again', () => {
  const { state, run } = setup();
  run('select', { ids: [1, 2, 3, 4, 5], mode: 'only' });
  run('part', { split: 2 });
  assert.deepEqual(state.selection, [1, 3, 5]);
  run('part', { split: 2 });
  assert.deepEqual(state.selection, [2, 4]);
  run('part', { split: 2 });
  assert.deepEqual(state.selection, [1, 3, 5]);
  run('part', { split: 2, block: true });
  assert.deepEqual(state.selection, [1, 2, 3], 'another part is taken from the whole row');
  run('part', { split: 2, block: true });
  assert.deepEqual(state.selection, [4, 5]);
  run('part', { split: 1 });
  assert.deepEqual(state.selection, [1, 2, 3, 4, 5]);
  assert.equal(partOf(state), null);
  run('select', { ids: [1], mode: 'only' });
  assert.match(run('part', { split: 2 }), /Select more/);
  assert.equal(run('part', { split: 1 }), 'Select more fixtures first');
});

test('blocks never leave a part empty', () => {
  for (let n = 2; n < 12; n++) {
    for (let split = 2; split <= n; split++) {
      const ids = Array.from({ length: n }, (_, i) => i);
      const parts = Array.from({ length: split }, (_, at) => takePart({ ids, split, block: true, at }));
      assert.ok(parts.every((p) => p.length), `${n} in ${split}`);
      assert.deepEqual(parts.flat(), ids);
    }
  }
});

test('a part remembers the group, and one by one goes through the part', () => {
  const { state, run } = setup();
  const { id, fixtures } = state.show.groups[0];
  run('select', { ids: fixtures, group: id });
  run('part', { split: 2 });
  run('part', { split: 2 });
  assert.deepEqual(state.via, Object.fromEntries(state.selection.map((f) => [f, id])));
  const part = [...state.selection];
  run('step', { by: 1 });
  assert.deepEqual(state.selection, [part[0]]);
  run('step', { by: 0 });
  assert.deepEqual(state.selection, part);
  assert.ok(partOf(state), 'and the way back to all of them is still there');
  run('order', { how: 'back' });
  assert.ok(partOf(state));
  run('part', { split: 1 });
  assert.deepEqual(state.selection, fixtures);
  // what was picked by hand is not a part, also when it is the same
  run('part', { split: 2 });
  run('select', { ids: [...state.selection], mode: 'only' });
  assert.equal(partOf(state), null);
});

test('orders', () => {
  const { state, run } = setup();
  const show = { fixtures: [[1, 3], [2, -3], [3, 0], [4, 0]].map(([id, x]) => ({ id, pos: [x, 0, 5] })) };
  assert.deepEqual(inOrder('x', [1, 4, 3, 2], show), [2, 3, 4, 1]);
  assert.deepEqual(inOrder('id', [3, 1, 2], show), [1, 2, 3]);
  assert.deepEqual(inOrder('middle', [1, 2, 3, 4], show), [2, 3, 1, 4]);
  assert.deepEqual(inOrder('middle', [1, 2, 3], show), [2, 1, 3]);
  run('select', { ids: [1, 2, 3, 4], mode: 'only' });
  run('order', { how: 'back' });
  assert.deepEqual(state.selection, [4, 3, 2, 1]);
  for (let seed = 0; seed < 50; seed++) {
    const mixed = inOrder('random', [1, 2, 3, 4], show, seed);
    assert.notDeepEqual(mixed, [1, 2, 3, 4]);
    assert.deepEqual([...mixed].sort(), [1, 2, 3, 4]);
    assert.deepEqual(mixed, inOrder('random', [1, 2, 3, 4], show, seed));
    assert.deepEqual(inOrder('random', [1, 2], show, seed), [2, 1]);
  }
  assert.match(run('order', { how: 'sideways' }), /no such/);
});

test('a group keeps the order, and an effect on it follows', () => {
  const { state, run } = setup();
  run('select', { ids: [1, 2, 3, 4], mode: 'only' });
  run('order', { how: 'middle' });
  run('storeGroup', { name: 'Middle out' });
  const group = state.show.groups.at(-1);
  assert.deepEqual(group.fixtures, [2, 3, 1, 4]);
  run('clear');
  run('select', { ids: group.fixtures, group: group.id });
  assert.deepEqual(state.selection, [2, 3, 1, 4]);
  run('newEffect', { shape: 'chase' });
  run('preset', { id: state.show.presets.at(-1).id });
  assert.deepEqual([2, 3, 1, 4].map((id) => state.programmer[id].fxDim.i), [0, 1, 2, 3]);
});

test('spreads a value in the order of the selection', () => {
  const { state, run, values, type } = setup();
  assert.equal(type('1 thru 5 at 100 thru 20'), '');
  assert.deepEqual(values('dim'), [100, 80, 60, 40, 20]);
  run('order', { how: 'back' });
  type('at full thru zero');
  assert.deepEqual([5, 4, 3, 2, 1].map((id) => state.programmer[id].dim.v), [100, 75, 50, 25, 0]);
  type('1 thru 5 at 20 thru 100 thru 20');
  assert.deepEqual(values('dim'), [20, 60, 100, 60, 20]);
  type('1 thru 4 at 20 thru 100 thru 20');
  assert.deepEqual(values('dim'), [20, 100, 100, 20], 'two in the middle');
  type('1 at 100 thru 20');
  assert.deepEqual(values('dim'), [100]);
  for (const bad of ['at 100 thru', 'at thru 20', 'at 200 thru 20', 'at 10 thru 20 thru 30', 'at 10 thru 20 thru 10 thru 20']) assert.match(type(bad), /two levels/, bad);
  assert.deepEqual(values('dim'), [100]);
  run('undo');
  assert.notDeepEqual(values('dim'), [100]);
});

test('an encoder spreads, and turning it back gives the same as before', () => {
  const { run, values, type, state } = setup();
  run('select', { ids: [101, 102, 103, 104, 105], mode: 'only' });
  run('set', { attr: 'pan', value: 0 });
  run('fan', { how: 'ends' });
  for (let i = 0; i < 30; i++) run('nudge', { attr: 'pan', by: 1 });
  assert.deepEqual(values('pan'), [-30, -15, 0, 15, 30]);
  run('fan', { how: 'middle' });
  run('nudge', { attr: 'pan', by: 10 });
  assert.deepEqual(values('pan'), [-20, -10, 0, 20, 40]);
  run('nudge', { attr: 'pan', by: -10 });
  run('fan', { how: 'end' });
  run('nudge', { attr: 'pan', by: 40 });
  assert.deepEqual(values('pan'), [-30, -5, 20, 45, 70]);
  type('at 50');
  type('at +10');
  assert.deepEqual(values('dim'), [60, 60, 60, 60, 60], 'a level that is typed is for all of them');
  assert.match(run('fan', { how: 'odd' }), /no such/);
  run('fan', {});
  run('nudge', { attr: 'dim', by: 1 });
  assert.deepEqual(values('dim'), [61, 61, 61, 61, 61]);
  // every step counts on a long row
  run('select', { ids: state.show.fixtures.map((f) => f.id), mode: 'only' });
  type('at 0');
  run('fan', { how: 'end' });
  for (let i = 0; i < 50; i++) run('nudge', { attr: 'dim', by: 1 });
  const row = values('dim');
  row.forEach((v, i) => assert.ok(Math.abs(v - (50 * i) / (row.length - 1)) < 0.1, `${i}: ${v}`));
});

test('values without anything in between stay whole', () => {
  const { run, values } = setup();
  run('select', { ids: [101, 102, 103, 104, 105, 106], mode: 'only' });
  run('set', { attr: 'gobo', value: 0 });
  run('fan', { how: 'end' });
  for (let i = 0; i < 5; i++) run('nudge', { attr: 'gobo', by: 1 });
  assert.deepEqual(values('gobo'), [0, 1, 2, 3, 4, 5]);
  run('fan', { how: 'middle' });
  run('nudge', { attr: 'gobo', by: -1 });
  assert.ok(values('gobo').every(Number.isInteger));
  assert.deepEqual(sharesOf(1, 'ends'), [1]);
  assert.deepEqual(sharesOf(2, 'middle'), [1, 1]);
});

test('two engines agree, and it all works in a locked show', () => {
  const { engine, run, state } = setup();
  const other = createEngine(demoShow(), { now: () => 100 });
  other.restore(engine.snapshot());
  run('lock', { on: true });
  other.run('lock', { on: true });
  for (const [command, args] of [
    ['select', { ids: [1, 2, 3, 4, 5, 6], mode: 'only' }], ['order', { how: 'random', seed: 12345 }], ['part', { split: 3 }],
    ['spread', { attr: 'dim', from: 0, to: 100 }], ['fan', { how: 'ends' }], ['nudge', { attr: 'dim', by: -5 }],
  ]) {
    const before = digestOf(state);
    assert.equal(run(command, args), undefined, command);
    other.run(command, args);
    assert.notEqual(digestOf(state), before, command);
    assert.equal(digestOf(other.state), digestOf(state), command);
  }
});

test('something that is not a number changes nothing', () => {
  const { run, state } = setup();
  run('select', { ids: [101, 102, 103], mode: 'only' });
  for (const how of ['', 'end']) {
    run('fan', { how });
    const before = digestOf(state);
    for (const attr of ['dim', 'gobo']) {
      for (const value of [undefined, 'x', {}]) {
        assert.throws(() => run('nudge', { attr, by: value }), /not a number/);
        assert.throws(() => run('spread', { attr, from: 10, to: value }), /not a number/);
      }
    }
    assert.match(run('part', { split: 1.5 }), /Select more/);
    assert.equal(digestOf(state), before);
  }
});
