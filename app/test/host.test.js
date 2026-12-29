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

test('what played goes on when the program stopped by accident, and not when it was closed', () => {
  const kept = [];
  const made = (saved, playing, at) => {
    const files = [];
    const got = [];
    const host = createHost({ send: (_, text) => got.push(JSON.parse(text)), save: (text) => files.push(text), savePlaying: (text) => kept.push(text), midiPorts: () => '[]', lights: () => '{}' }, saved, at, '', '', '', '', '', '', playing);
    return { host, files, got, run: (command, args, now) => host.message(1, JSON.stringify({ type: 'command', n: 1, command, args }), now) };
  };
  const first = made('', '', 1000);
  first.host.opened(1);
  first.run('go', { exec: 2 }, 1001);
  first.run('go', { exec: 2 }, 1002);
  first.run('press', { exec: 101, button: 0, down: true }, 1002); // a swap that is held
  first.run('master', { value: 60 }, 1002);
  first.run('select', { ids: [1], mode: 'only' }, 1002);
  first.run('set', { attr: 'dim', value: 50 }, 1002);
  first.host.idle(1003.5);
  first.host.idle(1014);
  const show = first.files.at(-1);
  // the computer started again as well, so its time did too
  const second = made(show, kept.at(-1), 5);
  const { state } = second.host.engine;
  assert.deepEqual(Object.keys(state.running), ['2']);
  assert.equal(state.running[2].cue, 1);
  assert.equal(state.master, 60);
  assert.equal(state.programmer[1].dim.v, 50);
  assert.equal(new Uint8Array(second.host.frame(5.02)[1])[0], Math.round(255 * 0.5 * 0.6));
  second.host.opened(1);
  assert.match(second.got.at(-1).text, /What played goes on/);
  // it isn't tried again and again, but an accident much later is another one
  const third = made(show, kept.at(-1), 5);
  assert.equal(third.host.engine.state.master, 60);
  assert.equal(made(show, kept.at(-1), 5).host.engine.state.master, 100);
  third.host.idle(40);
  assert.equal(JSON.parse(kept.at(-1)).tries, 0);
  // hours later nothing comes on by itself, and neither does something that can't be read
  const old = JSON.parse(kept.at(-1));
  for (const text of [JSON.stringify({ ...old, clock: old.clock - 3600 }), '{', JSON.stringify({ ...old, state: { running: 5 } })]) assert.deepEqual(made(show, text, 5).host.engine.state.running, {});
  first.host.save();
  assert.equal(kept.at(-1), '');
});

test('a show that makes place for another is kept, twenty of them', () => {
  const disk = new Map([['notes.json', 'x']]);
  const got = [];
  const host = createHost({ send: (_, text) => got.push(JSON.parse(text)), save() {}, midiPorts: () => '[]', lights: () => '{}', earlierShows: () => JSON.stringify([...disk.keys()]), keepShow: (file, text) => disk.set(file, text), earlierShow: (file) => disk.get(file) ?? '', dropShow: (file) => disk.delete(file) }, '', 0);
  host.opened(1);
  const run = (command, args) => host.message(1, JSON.stringify({ type: 'command', n: 1, command, args }), 1);
  run('openShow', { show: emptyShow() });
  assert.equal(disk.size, 1); // the demo is always there
  run('openShow', { show: demoShow() });
  assert.equal(disk.size, 1); // and an empty one is nothing to keep
  run('nameShow', { name: 'Summer: tour/2' });
  run('openShow', { show: emptyShow() });
  const { shows } = got.filter((m) => m.type === 'earlier').at(-1);
  assert.equal(shows[0].name, 'Summer tour 2');
  host.message(1, JSON.stringify({ type: 'earlier', file: shows[0].file }), 2);
  assert.equal(JSON.parse(got.at(-1).text).name, 'Summer: tour/2');
  for (const file of ['notes.json', '../show.json']) {
    host.message(1, JSON.stringify({ type: 'earlier', file }), 2);
    assert.equal(got.at(-1).type, 'say');
  }
  for (let i = 0; i < 25; i++) { run('openShow', { show: { ...demoShow(), name: `Show ${i}` } }); }
  assert.equal(disk.size, 21);
});
