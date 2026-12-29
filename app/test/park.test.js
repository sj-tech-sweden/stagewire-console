import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine/engine.js';
import { demoShow } from '../src/engine/demo.js';
import { runCommand } from '../src/engine/command.js';
import { dmxOf, levelsOf } from '../src/engine/dmx.js';
import { countParked, litParked } from '../src/engine/park.js';

function setup() {
  let time = 100;
  const engine = createEngine(demoShow(), { now: () => time });
  const { run, state } = engine;
  const live = (id) => engine.output(time, { live: true }).out[id];
  const dmx = (id) => {
    const f = state.show.fixtures.find((x) => x.id === id);
    return levelsOf(state.show.types.find((t) => t.id === f.type), f, live(id));
  };
  return { engine, run, state, live, dmx, wait: (s) => { time += s; engine.tick(); }, type: (text) => runCommand(engine, text) };
}

test('every fixture sends the same after it is parked, whatever comes', () => {
  const { engine, run, state, live, dmx, wait } = setup();
  run('go', { exec: 1 });
  for (const p of state.show.presets.filter((x) => x.type === 'effect')) run('poolOn', { id: p.id, on: true, ids: state.show.fixtures.map((f) => f.id) });
  wait(3.3);
  const ids = state.show.fixtures.map((f) => f.id);
  const before = ids.map(dmx);
  assert.equal(run('park', { ids }), undefined);
  const same = (why) => ids.forEach((id, i) => dmx(id).forEach((v, k) => assert.ok(Math.abs(v - before[i][k]) <= 1 || /Fine/.test(state.show.types.find((t) => t.id === state.show.fixtures[i].type).channels[k][1]), `${why}: ${id} channel ${k}, ${before[i][k]} to ${v}`)));
  same('at once');
  wait(1.7);
  same('effects');
  run('select', { ids, mode: 'only' });
  for (const [attr, value] of [['dim', 3], ['r', 7], ['pan', 40], ['zoom', 44], ['gobo', 2], ['wheel', 20], ['strobe', 9]]) run('set', { attr, value });
  same('programmer');
  run('highlight', { on: true });
  run('master', { value: 20 });
  same('highlight and master');
  run('blackout', {});
  same('blackout');
  assert.ok(dmxOf(state.show, engine.output(0, { live: true }).out).size);
  run('flash', { exec: 2, down: true, swap: true });
  same('swap');
  run('blind', { on: true });
  same('blind');
  run('blind', { on: false, keep: false });
  assert.equal(run('unpark', { all: true }), undefined);
  assert.equal(live(1).level, 0);
  assert.equal(run('unpark', { all: true }), 'Nothing is parked');
});

test('one kind of value is parked, and the rest goes on', () => {
  const { run, state, live, type } = setup();
  type('101 at 50');
  run('set', { attr: 'pan', value: 30 });
  run('park', { type: 'position' });
  type('101 at 80');
  run('set', { attr: 'pan', value: -60 });
  assert.equal(live(101).pan, 30);
  assert.equal(live(101).level, 80);
  assert.equal(live(101).base.pan, -60); // what is stored
  assert.equal(litParked(state.show), 0);
  type('101 at 40');
  run('park', { type: 'dimmer' });
  assert.equal(litParked(state.show), 1);
  run('unpark', { type: 'position' });
  assert.equal(live(101).pan, -60);
  run('blackout', {});
  assert.equal(live(101).level, 40);
  run('undo');
  assert.equal(live(101).pan, 30);
});

test('what is parked follows a new number, goes with its fixture and is saved with the show', () => {
  const { engine, run, state, type } = setup();
  assert.equal(run('park'), 'Select fixtures first');
  assert.equal(type('park 1 + 2 + 3'), '');
  assert.deepEqual(state.selection, []);
  run('patchNumber', { id: 1, to: 77 });
  assert.ok(state.show.parked[77] && !state.show.parked[1]);
  run('patchRemove', { ids: [2] });
  assert.equal(countParked(state.show), 2);
  const next = createEngine(JSON.parse(JSON.stringify(engine.state.show)));
  assert.equal(countParked(next.state.show), 2);
  run('lock', { on: true });
  assert.equal(type('unpark 3'), '');
  assert.equal(type('unpark 3'), 'These are not parked');
  assert.equal(type('unpark all'), '');
  assert.equal(countParked(state.show), 0);
});
