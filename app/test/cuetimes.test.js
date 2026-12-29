import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine/engine.js';
import { timingOf } from '../src/engine/cuetimes.js';
import { emptyShow } from '../src/engine/show.js';
import { demoShow } from '../src/engine/demo.js';

// Two cues on executor 1, for spots 101 and 102: up and red, then 101 down, 102 up and blue
function setup(fades = [0, 4]) {
  let time = 100;
  const engine = createEngine({ ...demoShow(), executors: emptyShow().executors }, { now: () => time });
  const { run, state } = engine;
  const wait = (s) => { time += s; engine.tick(); };
  const v = (values) => Object.fromEntries(Object.entries(values).map(([attr, value]) => [attr, value && typeof value === 'object' ? value : { v: value }]));
  const x = engine.executor(1);
  const cue = (no, fade, values) => ({ no, name: `Cue ${no}`, fade, values });
  Object.assign(x, { name: 'List', cues: [
    cue(1, fades[0], { 101: v({ dim: 80, r: 200, pan: 0, gobo: 1 }), 102: v({ dim: 20 }) }),
    cue(2, fades[1], { 101: v({ dim: 0, r: 100, pan: 40, gobo: 2 }), 102: v({ dim: 60 }) }),
  ] });
  const look = (id = 101) => engine.output().out[id];
  const near = (value, want, why) => assert.ok(Math.abs(value - want) < 0.01, `${why ?? ''} ${value} is not ${want}`);
  const setTime = (what, time_, kind) => run('cueTime', { exec: 1, cue: 1, what, time: time_, kind });
  return { engine, run, state, wait, x, v, cue, look, near, setTime };
}

test('every kind of value has its own fade and delay, and dimmers go down in another time than up', () => {
  const { run, wait, look, near, setTime, state } = setup();
  setTime('delay', 1);
  setTime('fade', 2, 'colour');
  setTime('down', 8, 'dimmer');
  setTime('delay', 0, 'position');
  run('go', { exec: 1 });
  run('go', { exec: 1 });
  assert.equal(state.running[1].fade, 9, 'the slowest one');
  wait(0.5);
  assert.deepEqual([look().dim, look().r, look().gobo], [80, 200, 1], 'they wait');
  near(look().pan, 5);
  wait(1.5);
  near(look().r, 150);
  near(look().dim, 70);
  near(look(102).dim, 30);
  assert.equal(look().gobo, 2);
  wait(3);
  near(look(102).dim, 60);
  near(look().dim, 40);
  wait(4);
  near(look().dim, 0);
});

test('a time can be in beats, and taken away again', () => {
  const { run, x, setTime, state } = setup();
  setTime('fade', { beats: 4 }, 'colour');
  assert.deepEqual(timingOf(x.cues[1], [x.cues[1].values], 60).times.colour, { fade: 4, down: 4, delay: 0 });
  assert.equal(timingOf(x.cues[1], [{ 1: { r: { v: 1 } } }], 120).fade, 2, 'only what is in it counts');
  setTime('delay', 2);
  assert.deepEqual([x.cues[1].delay, x.cues[1].times], [2, { colour: { fade: { beats: 4 } } }]);
  setTime('fade', null, 'colour');
  setTime('delay', null);
  assert.deepEqual(Object.keys(x.cues[1]), ['no', 'name', 'fade', 'values']);
  run('undo');
  assert.equal(x === undefined, false);
  assert.equal(state.show.executors[0].cues[1].delay, 2);
  for (const args of [['fade', 'x', 'colour'], ['fade', -1, 'colour'], ['fade', {}, 'colour']]) assert.match(setTime(...args), /not a time/);
  for (const args of [['down', 1, 'colour'], ['fade', 1], ['fade', 1, 'look']]) assert.match(setTime(...args), /no such time/);
  run('setExec', { exec: 1, locked: true });
  assert.match(setTime('delay', 1), /locked/);
});

test('a fade that is asked for is for everything', () => {
  const { run, wait, look, near, setTime } = setup();
  setTime('delay', 5);
  run('goto', { exec: 1, cue: 0, fade: 0 });
  run('goto', { exec: 1, cue: 1, fade: 2 });
  wait(1);
  near(look().dim, 40);
  run('goto', { exec: 1, cue: 1, fade: 0 });
  near(look().dim, 0);
});

test('a cue in the middle of another one goes on from where the light is', () => {
  const { run, wait, look, near, x, cue, v } = setup();
  x.cues.push(cue(3, 2, { 101: v({ dim: 100 }) }));
  run('go', { exec: 1 });
  run('go', { exec: 1 });
  wait(2);
  near(look().dim, 40);
  run('go', { exec: 1 });
  near(look().dim, 40, 'no jump');
  near(look().r, 150);
  near(look().pan, 20);
  wait(1);
  near(look().dim, 70);
  near(look().r, 125);
  run('fader', { exec: 1, value: 50 });
  near(look().dim, 35, 'and it is still on its fader');
  run('fader', { exec: 1, value: 100 });
  run('off', { exec: 1 });
  near(look().dim, 70);
  wait(0.5);
  near(look().dim, 35, 'going off as well');
  run('go', { exec: 1 }); // the first cue has no fade
  assert.equal(look().dim, 80);
});

test('one that was on its way off comes back from what is seen, and from nothing it starts from below', () => {
  const { run, wait, look, near, x, engine, cue, v } = setup([2, 4]);
  Object.assign(engine.executor(2), { name: 'Under', yields: false, cues: [cue(1, 0, { 101: v({ dim: 40 }) })] });
  run('go', { exec: 2 });
  run('go', { exec: 1 });
  wait(1);
  near(look().dim, 60, 'half way from what runs underneath');
  run('go', { exec: 1 });
  near(look().dim, 60);
  wait(4);
  run('off', { exec: 1, fade: 2 });
  wait(1);
  near(look().dim, 20);
  run('go', { exec: 1 });
  near(look().dim, 20);
  wait(1);
  near(look().dim, 50);
  assert.equal(x.cues.length, 2);
});

test('an effect that goes on in the next cue keeps its size, also half way', () => {
  const { run, wait, state, x, cue, v, look, near } = setup([2, 2]);
  const chase = state.show.presets.find((p) => p.name === 'Chase').id;
  const wave = state.show.presets.find((p) => p.name === 'Wave').id;
  const fx = (p) => ({ p, i: 0, n: 1 });
  x.cues = [cue(1, 2, { 101: v({ dim: 100, fxDim: fx(chase) }) }), cue(2, 2, { 101: v({ r: 9 }) }), cue(3, 2, { 101: { fxDim: fx(wave) } })];
  run('go', { exec: 1 });
  wait(1);
  near(look().base.fxDim.amount, 0.5);
  run('go', { exec: 1 });
  near(look().base.fxDim.amount, 0.5);
  wait(1);
  near(look().base.fxDim.amount, 0.75);
  wait(1);
  run('go', { exec: 1 });
  assert.equal(look().base.fxDim.id, wave);
  near(look().base.fxDim.amount, 0, 'another one grows');
  wait(1);
  run('off', { exec: 1, fade: 2 });
  near(look().base.fxDim.amount, 0.5);
  wait(1);
  near(look().base.fxDim.amount, 0.25);
});

test('an executor goes off in its own time', () => {
  const { run, wait, state, look, near } = setup();
  run('go', { exec: 1 });
  run('press', { exec: 1, button: 1 });
  assert.equal(state.running[1].fade, 1);
  wait(2);
  assert.match(run('setExec', { exec: 1, offTime: 'x' }), /not a time/);
  run('setExec', { exec: 1, offTime: { beats: 8 } });
  run('go', { exec: 1 });
  run('allOff');
  wait(2);
  near(look().dim, 40);
  wait(2.1);
  assert.deepEqual(state.running, {});
  run('go', { exec: 1 });
  run('off', { exec: 1, fade: 0 });
  assert.equal(look().dim, 0, 'the timeline can still say so');
});

test('the brightest and rapid presses keep their place too', () => {
  const { run, wait, look, near, engine, state } = setup([4, 4]);
  run('setExec', { exec: 1, brightest: true });
  run('go', { exec: 1 });
  wait(2);
  near(look().dim, 40);
  run('go', { exec: 1 });
  near(look().dim, 40);
  for (let i = 0; i < 50; i++) { run('go', { exec: 1 }); wait(0.1); }
  assert.ok(JSON.stringify(state.running).length < 1000, 'nothing piles up');
  assert.ok(look().dim >= 0 && look().dim <= 80);
  const copy = createEngine(demoShow(), { now: () => 0 });
  copy.restore(engine.snapshot());
  assert.equal(copy.state.running[1].fade, state.running[1].fade);
});
