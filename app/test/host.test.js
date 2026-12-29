import test from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../src/engine/host.js';
import { createEngine } from '../src/engine/engine.js';
import { demoShow } from '../src/engine/demo.js';
import { canPlay, emptyShow } from '../src/engine/show.js';
import { digestOf } from '../src/engine/digest.js';

function setup(saved = '', before = '', unsaved = () => false) {
  const got = {};
  const files = [];
  const host = createHost({
    send: (screen, text) => (got[screen] ??= []).push(JSON.parse(text)),
    save: (text) => files.push(text),
    midiPorts: () => '[]',
    lights: (set) => JSON.stringify(set ? JSON.parse(set) : { protocol: 'off', unsaved: unsaved() }),
  }, saved, 10, '', '', '', '', '', before);
  const say = (screen, message, at = 11) => host.message(screen, JSON.stringify(message), at);
  const of = (screen, type) => got[screen].filter((m) => m.type === type);
  return { host, got, files, say, of };
}

test('a screen gets the show, and others see what it does', () => {
  const { host, say, of } = setup();
  host.opened(1);
  host.opened(2);
  assert.equal(of(1, 'snapshot')[0].state.show.name, 'Demo show');
  say(1, { type: 'command', n: 1, command: 'select', args: { ids: [1, 2], mode: 'only' } });
  assert.deepEqual(of(1, 'ack'), [{ type: 'ack', n: 1 }]);
  assert.equal(of(1, 'command').length, 0);
  assert.equal(of(2, 'command')[0].command, 'select');
  say(1, { type: 'command', n: 2, command: 'patchNumber', args: { id: 1, to: 2 } });
  assert.match(of(1, 'ack')[1].problem, /there already/);
  say(1, { type: 'command', n: 3, command: 'constructor' });
  assert.ok(of(1, 'ack')[2].problem);
  say(1, { type: '__proto__' });
  host.message(1, 'not json', 12);
  host.closed(2);
  say(1, { type: 'command', n: 4, command: 'clear' });
  assert.equal(of(2, 'command').length, 1);
});

test('a show that can not be saved is said once, and tried again', () => {
  let unsaved = false;
  const { host, files, say, of } = setup('', '', () => unsaved);
  host.opened(1);
  say(1, { type: 'command', n: 1, command: 'master', args: { value: 40 } });
  host.idle(13);
  assert.equal(files.length, 1);
  unsaved = true;
  for (const at of [14, 15, 16]) host.idle(at);
  assert.equal(of(1, 'say').length, 1);
  assert.match(of(1, 'say')[0].text, /can't be saved/);
  assert.equal(of(1, 'lights').at(-1).unsaved, true);
  assert.equal(files.length, 1);
  host.idle(24);
  assert.equal(files.length, 2);
  unsaved = false;
  for (const at of [25, 40]) host.idle(at);
  assert.equal(files.length, 2);
});

test('two engines agree after the same commands, and undo comes as a whole', () => {
  const { host, say, of } = setup();
  host.opened(1);
  const mine = createEngine(demoShow(), { now: () => 50 });
  const { type, at, ...from } = of(1, 'snapshot')[0];
  mine.restore(from);
  const steps = [['select', { ids: [301, 302], mode: 'only' }], ['set', { attr: 'dim', value: 60 }], ['pressPreset', { id: 30 }], ['go', { exec: 1 }], ['level', { exec: 1, value: 40 }], ['storeCue', { exec: 12, name: 'x' }]];
  steps.forEach(([command, args], n) => { say(1, { type: 'command', n, command, args }, 11 + n); mine.run(command, args); });
  host.idle(16.2);
  assert.equal(of(1, 'sync').at(-1).digest, undefined); // too soon
  host.idle(17);
  assert.equal(of(1, 'sync').at(-1).digest, digestOf(mine.state));
  mine.run('master', { value: 10 });
  assert.notEqual(digestOf(host.engine.state), digestOf(mine.state));
  say(1, { type: 'command', n: 9, command: 'undo' });
  assert.deepEqual(of(1, 'snapshot').at(-1).state.show.executors[11].cues, []);
  assert.equal(of(1, 'snapshot').at(-1).state.future.at(-1).text, 'stored cue 1 in x');
  say(1, { type: 'command', n: 10, command: 'redo' });
  assert.equal(of(1, 'snapshot').at(-1).state.show.executors[11].cues.length, 1);
});

test('it saves the show, opens it again and gives DMX', () => {
  const { host, say, files } = setup();
  say(1, { type: 'command', n: 1, command: 'select', args: { ids: [1], mode: 'only' } }, 11);
  say(1, { type: 'command', n: 2, command: 'set', args: { attr: 'dim', value: 100 } }, 11);
  say(1, { type: 'command', n: 3, command: 'nameShow', args: { name: 'Friday' } }, 11);
  const frame = host.frame(11.02);
  assert.deepEqual([frame[0], new Uint8Array(frame[1])[0], frame.length], [1, 255, 6]);
  host.idle(11.5);
  assert.equal(files.length, 0);
  host.idle(12.5);
  host.idle(13.5);
  assert.equal(files.length, 1);
  assert.equal(setup(files[0]).host.engine.state.show.name, 'Friday');
  assert.equal(setup('{"broken').host.engine.state.show.name, 'Demo show');
});

test('what is set in blind is not in the DMX', () => {
  const { host } = setup();
  const sent = () => host.frame(20).filter((_, i) => i % 2).map((b) => [...new Uint8Array(b)].join()).join('/');
  const before = sent();
  host.engine.run('blind');
  host.engine.run('select', { ids: [1, 2, 101], mode: 'only' });
  host.engine.run('set', { attr: 'dim', value: 80 });
  assert.equal(sent(), before);
  host.engine.run('blind', { on: false, keep: true, time: 0 });
  assert.notEqual(sent(), before);
});

test('a locked show is locked for every screen, and plays on', () => {
  const { host, say, of } = setup();
  say(1, { type: 'command', n: 1, command: 'lock', args: { on: true } }, 11);
  const name = host.engine.state.show.name;
  say(2, { type: 'command', n: 1, command: 'nameShow', args: { name: 'Other' } }, 11);
  assert.equal(host.engine.state.show.name, name);
  say(2, { type: 'command', n: 2, command: 'go', args: { exec: 1 } }, 11);
  assert.ok(host.engine.state.running[1]);
  assert.match(of(2, 'ack')[0].problem, /The show is locked/);
});

// An effect that only a newer version knows, in a cue
function newerShow() {
  const show = demoShow();
  const effect = show.presets.find((p) => p.type === 'effect');
  Object.values(effect.any)[0].shape = 'future';
  show.executors[0].cues = [{ no: 1, name: 'New', fade: 0, values: { [show.fixtures[0].id]: { [Object.keys(effect.any)[0]]: { p: effect.id, i: 0, n: 1 } } } }];
  return show;
}

test('when the rules go wrong the lights are left as they are, and it says so', (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const { host, say, of } = setup(JSON.stringify(newerShow()));
  host.opened(1);
  assert.equal(host.damaged, false);
  assert.ok(host.frame(11).length);
  say(1, { type: 'command', n: 1, command: 'go', args: { exec: 1 } }, 12);
  for (let i = 0; i < 100; i++) assert.equal(host.frame(12 + i / 50), null);
  assert.equal(of(1, 'say').length, 1);
  assert.match(of(1, 'say')[0].text, /lights stand still/);
  assert.equal(log.mock.callCount(), 1);
  say(1, { type: 'command', n: 2, command: 'off', args: { exec: 1, fade: 0 } }, 15);
  host.engine.tick(15);
  assert.ok(host.frame(15.1).length);
});

test('a show that can not be read makes place for the one of the start before', () => {
  const good = JSON.stringify({ ...demoShow(), name: 'Friday' });
  const broken = demoShow();
  broken.executors[0] = null;
  for (const bad of [JSON.stringify(broken), good.slice(0, 5000), '{}', 'null']) {
    const { host, say, of } = setup(bad, good);
    host.opened(1);
    assert.deepEqual([host.damaged, host.engine.state.show.name], [true, 'Friday']);
    assert.match(of(1, 'say')[0].text, /can't be read.*start before.*show\.damaged\.json/);
    say(1, { type: 'command', n: 0, command: 'typesKnow', args: { types: [] } }); // a screen does that by itself
    host.opened(3);
    assert.equal(of(3, 'say').length, 1);
    say(1, { type: 'command', n: 1, command: 'select', args: { ids: [1] } });
    host.opened(2);
    assert.equal(of(2, 'say').length, 0);
  }
  const { host, of } = setup('{', '{');
  host.opened(1);
  assert.match(of(1, 'say')[0].text, /demo show/);
  assert.equal(setup().host.damaged, false);
  assert.equal(setup(good, '{').host.damaged, false);
});

test('a show is tried before it is opened', () => {
  assert.equal(canPlay(demoShow()), true);
  assert.equal(canPlay(emptyShow()), true);
  assert.equal(canPlay(newerShow()), false);
  const show = demoShow();
  delete show.executors[0].cues[0].values;
  assert.equal(canPlay(show), false);
});

test('a universe with nothing in it any more goes dark before it is quiet', () => {
  const { host, say } = setup();
  host.opened(1);
  const universes = (at) => { const list = host.frame(at); return Object.fromEntries(list.flatMap((u, i) => (i % 2 ? [] : [[u, new Uint8Array(list[i + 1])]]))); };
  const before = Object.keys(universes(11));
  const ids = host.engine.state.show.fixtures.filter((f) => f.universe === 1).map((f) => f.id);
  say(1, { type: 'command', n: 1, command: 'patchRemove', args: { ids } }, 12);
  assert.deepEqual(Object.keys(universes(12)), before);
  assert.ok(universes(12.5)[1].every((v) => v === 0));
  assert.deepEqual(Object.keys(universes(15)), before.filter((u) => u !== '1'));
});
