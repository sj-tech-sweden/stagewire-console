// Moving and copying executors
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine/engine.js';
import { demoShow } from '../src/engine/demo.js';
import { createTimecode } from '../src/engine/timecode.js';

function setup() {
  let time = 100;
  const engine = createEngine(demoShow(), { now: () => time });
  const { state } = engine;
  return {
    engine, state, run: engine.run,
    wait: (s) => { for (let left = s; left > 0.0001; left -= 0.05) { time += Math.min(0.05, left); engine.tick(); engine.output(); } },
    lights: () => JSON.stringify(engine.output().out),
    exec: (id) => state.show.executors.find((x) => x.id === id),
    content: (id) => { const { id: _, ...rest } = state.show.executors.find((x) => x.id === id); return JSON.stringify(rest); },
    texts: () => state.past.map((one) => one.text),
  };
}
const EMPTY = 14;

test('an executor moves to an empty place, and what plays goes on', () => {
  const { run, state, wait, lights, content, exec, texts } = setup();
  run('go', { exec: 2 });
  run('go', { exec: 1 });
  run('go', { exec: 2 });
  wait(0.4); // in the middle of a fade
  const [was, seen, order, name] = [content(2), lights(), state.running[2].order, exec(2).name];
  assert.equal(run('moveExec', { exec: 2, to: EMPTY }), undefined);
  assert.equal(content(EMPTY), was);
  assert.deepEqual([exec(2).cues.length, state.running[2], state.running[EMPTY].order], [0, undefined, order]);
  assert.equal(lights(), seen);
  assert.equal(texts().at(-1), `moved ${name} to executor ${EMPTY}`);
  // the fader is where the hand left it, also after going back
  run('fader', { exec: EMPTY, value: 40 });
  const dimmed = lights();
  run('undo');
  assert.deepEqual([exec(2).level, exec(2).name, state.running[EMPTY], state.running[2].order], [40, name, undefined, order]);
  assert.equal(lights(), dimmed);
  run('redo');
  assert.equal(lights(), dimmed);
  assert.equal(exec(EMPTY).level, 40);
  assert.deepEqual(state.show.executors.map((x) => x.id), [...state.show.executors.map((x) => x.id)].sort((a, b) => a - b));
});

test('two that are used change places', () => {
  const { run, state, lights, wait, content, exec, texts } = setup();
  run('go', { exec: 1 });
  run('go', { exec: 2 });
  wait(5);
  run('fader', { exec: 1, value: 70 });
  const [one, two, seen, names] = [content(1), content(2), lights(), [exec(1).name, exec(2).name]];
  const orders = [state.running[1].order, state.running[2].order];
  run('moveExec', { exec: 1, to: 2 });
  assert.deepEqual([content(1), content(2), lights()], [two, one, seen]);
  assert.deepEqual([state.running[2].order, state.running[1].order], orders);
  assert.equal(texts().at(-1), `swapped ${names[0]} and ${names[1]}`);
  run('undo');
  assert.deepEqual([content(1), content(2), lights()], [one, two, seen]);
});

test('between a fader and a button it gets the buttons of its new place, at full', () => {
  const { run, exec, content } = setup();
  run('setExec', { exec: 2, buttons: ['back', 'go'], fader: 'speed', priority: 'high' });
  run('fader', { exec: 2, value: 80 });
  run('level', { exec: 2, value: 30, still: true });
  const was = content(2);
  const key = 125;
  assert.equal(exec(key).cues.length, 0);
  run('moveExec', { exec: 2, to: key });
  const { buttons, fader, speed, level, priority } = exec(key);
  assert.deepEqual([buttons, fader, speed, level, priority], [undefined, undefined, undefined, 100, 'high']);
  run('undo');
  assert.equal(content(2), was);
  // a fader for something else can't be a button, whichever way it would go
  run('setExec', { exec: EMPTY, kind: 'fade', of: 'colour' });
  assert.match(run('moveExec', { exec: EMPTY, to: key }), /needs a fader/);
  assert.match(run('copyExec', { exec: EMPTY, to: key }), /needs a fader/);
  run('copyExec', { exec: 2, to: key });
  assert.match(run('moveExec', { exec: key, to: EMPTY }), /needs a fader/);
});

test('a copy has cues of its own, and nothing is copied over', () => {
  const { run, state, exec, content, texts } = setup();
  run('setExec', { exec: 2, locked: true });
  run('go', { exec: 2 });
  assert.equal(run('copyExec', { exec: 2, to: EMPTY }), undefined);
  assert.equal(texts().at(-1), `copied ${exec(2).name} to executor ${EMPTY}`);
  assert.deepEqual([exec(EMPTY).cues, exec(EMPTY).locked, state.running[EMPTY]], [exec(2).cues, undefined, undefined]);
  const was = content(2);
  run('editCue', { exec: EMPTY, cue: 0, name: 'Other' });
  assert.equal(content(2), was);
  assert.equal(run('copyExec', { exec: 1, to: EMPTY }), `Executor ${EMPTY} is used. Choose an empty one`);
});

test('what can’t be moved says so and changes nothing', () => {
  const { run, state } = setup();
  const steps = () => state.past.length;
  run('setExec', { exec: 1, locked: true });
  const before = steps();
  for (const [args, why] of [[{ exec: 1, to: 2 }, 'Executor 1 is locked'], [{ exec: 2, to: 1 }, 'Executor 1 is locked'], [{ exec: 2, to: 2 }, 'It is there already'],
    [{ exec: EMPTY, to: 2 }, `Executor ${EMPTY} is empty`], [{ exec: 2, to: 999 }, 'There is no such executor'], [{ exec: 999, to: 2 }, 'There is no such executor']]) {
    assert.equal(run('moveExec', args), why);
  }
  run('flash', { exec: 2, down: true });
  assert.equal(run('moveExec', { exec: 2, to: EMPTY }), 'Let go of its button first');
  run('flash', { exec: 2, down: false });
  run('changeCue', { exec: 2, cue: 0 });
  assert.ok(run('moveExec', { exec: 2, to: EMPTY }));
  run('cueDone', { keep: false });
  assert.equal(state.show.executors.find((x) => x.id === EMPTY).cues.length, 0);
  run('lock', { on: true });
  assert.match(run('moveExec', { exec: 2, to: EMPTY }), /show is locked/);
  assert.ok(steps() >= before);
});

test('the timeline goes along, and nothing is recorded', () => {
  let time = 100;
  const engine = createEngine(demoShow(), { now: () => time });
  engine.run('importEvents', { events: [{ at: 1, do: 'cue', exec: 1, cue: 0 }, { at: 2, do: 'fader', exec: 1, points: [[0, 100], [4, 0]] }, { at: 8, do: 'off', exec: 2 }] });
  engine.run('setTimecode', { lost: 'exec', exec: 1 });
  let tc;
  const run = (command, args) => {
    const was = tc.before(command, args);
    const problem = engine.run(command, args);
    if (command === 'moveExec' && !problem) tc.swapped(args);
    tc.after(was, time);
    return problem;
  };
  tc = createTimecode({}, JSON.stringify({ source: 'own' }), { engine, run, tell() {} });
  const go = (seconds) => { for (const end = time + seconds; time < end - 1e-6;) { time += 0.02; tc.frame(time); engine.tick(time); } };
  const exec = (id) => engine.executor(id);
  tc.ask({ do: 'source', source: 'own' }, time);
  tc.ask({ do: 'record', on: true }, time);
  tc.ask({ do: 'play' }, time);
  go(3.5);
  const events = () => engine.state.show.timecode.events;
  const count = events().length;
  const at = exec(1).level;
  assert.ok(at > 50 && at < 80, `it is on its way down: ${at}`);
  assert.equal(run('moveExec', { exec: 1, to: 2 }), undefined);
  assert.deepEqual(events().map((e) => e.exec), [2, 2, 1]);
  assert.equal(engine.state.show.timecode.exec, 2);
  const still = exec(1).level;
  go(1);
  assert.ok(exec(2).level < at - 15, 'the fader goes on in its new place');
  assert.equal(exec(1).level, still);
  run('undo');
  assert.deepEqual(events().map((e) => e.exec), [1, 1, 2]);
  const again = exec(1).level;
  go(0.5);
  assert.ok(exec(1).level < again - 5, 'and back');
  assert.equal(events().length, count, 'moving is not recorded');
});

test('any order of moves and steps back leaves everything as it was', () => {
  let seed = 7;
  const any = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const { run, state } = setup();
  const start = JSON.stringify(state.show);
  const ids = state.show.executors.map((x) => x.id);
  let done = 0;
  for (let i = 0; i < 60; i++) if (!run(any(4) ? 'moveExec' : 'copyExec', { exec: ids[any(ids.length)], to: ids[any(ids.length)] })) done++;
  assert.ok(done > 5, `${done} worked`);
  assert.deepEqual(state.show.executors.map((x) => x.id), ids);
  const end = JSON.stringify(state.show);
  for (let i = 0; i < done; i++) run('undo');
  assert.equal(JSON.stringify(state.show), start);
  for (let i = 0; i < done; i++) run('redo');
  assert.equal(JSON.stringify(state.show), end);
});
