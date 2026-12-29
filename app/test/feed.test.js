import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { createHost } from '../src/engine/host.js';

const HERE = { address: '127.0.0.1', name: 'this computer' };
// A console with a screen (1) and Companion (9), which shows what `desk` said
function setup(level = 'full') {
  const got = {};
  const listened = [];
  const closed = [];
  const host = createHost({
    send: (screen, text) => (got[screen] ??= []).push(JSON.parse(text)),
    save() {}, midiPorts: () => '[]', lights: () => JSON.stringify({ protocol: 'off', networks: [HERE] }),
    listen: (address) => { listened.push(address); return ''; }, close: (screen) => closed.push(screen), trust() {},
    random: () => randomBytes(32).toString('hex'), hash: (text) => createHash('sha256').update(text).digest('hex'), saveRemote() {},
  }, '', 10);
  let at = 11;
  const say = (screen, message) => host.message(screen, JSON.stringify(message), at);
  const of = (screen, type) => (got[screen] ?? []).filter((m) => m.type === type);
  const pass = (seconds) => { for (let i = 0; i < Math.round(seconds * 10); i++) { at += 0.1; host.frame(at); } };
  host.opened(1, 10, false);
  say(1, { type: 'remote', do: 'set', on: true, network: HERE });
  say(1, { type: 'remote', do: 'pair', level });
  host.opened(9, at, true);
  say(9, { type: 'pair', code: of(1, 'remote').at(-1).pair.code, name: 'Companion', feed: 'desk' });
  const desk = () => {
    const out = {};
    for (const { type, full, ...parts } of of(9, 'desk')) for (const [part, values] of Object.entries(parts)) for (const [key, value] of Object.entries(values)) {
      out[part] ??= {};
      if (value === null && !['state', 'pad', 'timecode'].includes(part)) delete out[part][key]; else out[part][key] = value;
    }
    return out;
  };
  let n = 0;
  const ask = (message) => { say(9, { n: ++n, ...message }); return of(9, 'ack').find((a) => a.n === n)?.problem; };
  return { host, got, say, of, pass, desk, ask, listened, closed, run: (command, args) => ask({ type: 'command', command, args }), tap: (kind, id, more) => ask({ type: 'tap', kind, id, ...more }), state: host.engine.state, now: () => at };
}

test('keys on this computer get in without a network, and hear a summary and nothing else', () => {
  const s = setup();
  assert.deepEqual(s.listened, []);
  assert.deepEqual([...new Set(s.got[9].map((m) => m.type))], ['welcome', 'desk']);
  const { state, executors, groups, presets } = s.desk();
  assert.equal(state.show, 'Demo show');
  assert.deepEqual([executors[2].name, executors[2].on, executors[2].next.name, executors[2].cues], ['Par colours', false, 'Blue and pink', [1, 2, 3, 4]]);
  assert.equal(executors[9].text, 'Snap'); // a fader for a fade time
  assert.equal(executors[101].fader, undefined);
  assert.deepEqual(groups[2], { name: 'Spots odd', count: 3, on: false });
  assert.deepEqual(Object.values(presets).filter((p) => p.type === 'colour').slice(3, 4).map((p) => [p.no, p.name, p.colour]), [[4, 'Red', '#ff0000']]);
  s.run('go', { exec: 2 });
  s.pass(1);
  assert.deepEqual([...new Set(s.got[9].map((m) => m.type))], ['welcome', 'desk', 'ack']);
});

test('after the first time only what is different comes, at most ten times a second', () => {
  const s = setup();
  s.pass(1);
  const before = s.of(9, 'desk').length;
  s.pass(1);
  assert.equal(s.of(9, 'desk').length, before);
  for (let i = 0; i < 50; i++) s.run('fader', { exec: 1, value: i });
  s.pass(0.3);
  assert.ok(s.of(9, 'desk').length <= before + 3);
  const last = s.of(9, 'desk').at(-1);
  assert.deepEqual(Object.keys(last), ['type', 'executors']);
  assert.deepEqual(Object.keys(last.executors), ['1']);
  assert.equal(s.desk().executors[1].fader, 49);
  // still there, when nothing happens
  s.host.idle(s.now());
  assert.deepEqual(s.of(9, 'desk').at(-1), { type: 'desk' });
  s.run('storeGroup', { name: 'x' }); // refused: nothing is selected
  s.tap('groups', 2);
  s.run('storeGroup', { name: 'Odd again' });
  s.run('remove', { kind: 'groups', id: 1 });
  s.pass(0.3);
  assert.equal(s.desk().groups[1], undefined);
  assert.equal(s.desk().groups[9].name, 'Odd again');
  // one that comes later gets the same, whole
  s.say(9, { type: 'again' });
  assert.deepEqual({ ...s.of(9, 'desk').at(-1), type: undefined, full: undefined }, { ...s.desk(), type: undefined, full: undefined });
});

test('an executor that goes off by itself goes dark on the keys', () => {
  const s = setup();
  s.tap('executors', 6);
  s.pass(0.2);
  assert.equal(s.desk().executors[6].on, true);
  s.run('off', { exec: 6, fade: 0.5 });
  s.pass(1);
  assert.equal(s.desk().executors[6].on, false);
});

test('a tap does what the key on the screen does', () => {
  const s = setup();
  assert.equal(s.tap('groups', 2), undefined);
  assert.deepEqual(s.state.selection, [101, 103, 105]);
  const red = Object.entries(s.desk().presets).find(([, p]) => p.name === 'Red')[0];
  s.tap('presets', +red);
  s.pass(0.2);
  assert.equal(s.desk().presets[red].used, true);
  assert.equal(s.desk().state.values, true);
  assert.match(s.tap('executors', 8), /empty/);
  assert.match(s.tap('executors', 99), /no executor/);
  assert.match(s.tap('groups', 99), /no group/);
  assert.match(s.tap('show', 1), /not something/);
  assert.equal(s.tap('executors', 102, { down: true }), undefined);
  assert.ok(s.state.running[102]);
  s.tap('executors', 102, { down: false });
  assert.equal(s.state.running[102], undefined);
});

test('a flash goes off when Companion stops', () => {
  const s = setup();
  s.tap('executors', 102);
  assert.ok(s.state.running[102]);
  s.host.closed(9, s.now());
  assert.equal(s.state.running[102], undefined);
  s.pass(1); // nobody to tell any more
});

test('the keypad works on the window that was used last', () => {
  const s = setup();
  assert.match(s.ask({ type: 'key', key: '1' }), /Open the console/);
  s.say(1, { type: 'pad', front: false, armed: '', line: '', text: '', bad: false });
  s.host.opened(2, s.now(), false);
  s.say(2, { type: 'pad', front: false, armed: 'store', line: '9' }); // not the one in use
  s.ask({ type: 'key', key: '1' });
  assert.deepEqual(s.of(1, 'key'), [{ type: 'key', key: '1' }]);
  s.say(2, { type: 'pad', front: true, armed: '', line: '10' });
  s.ask({ type: 'key', key: 'thru' });
  assert.equal(s.of(2, 'key').length, 1);
  assert.match(s.ask({ type: 'key', key: 'quit' }), /no such key/);
  s.pass(0.2);
  assert.deepEqual([s.desk().pad.line, s.desk().pad.screen], ['10', true]);
  s.host.closed(2, s.now());
  assert.equal(s.of(1, 'pad').length, 1); // the other one is asked for what it has
  s.pass(0.2);
  assert.deepEqual([s.desk().pad.line, s.desk().pad.screen], ['', false]);
});

test('while Store is lit a tap is its target, and letting go of the key does nothing', () => {
  const s = setup();
  s.say(1, { type: 'pad', front: true, armed: 'store' });
  s.tap('executors', 102);
  assert.deepEqual(s.of(1, 'tap'), [{ type: 'tap', kind: 'executors', id: 102 }]);
  s.say(1, { type: 'pad', armed: '' });
  s.tap('executors', 102, { down: false });
  assert.equal(s.state.running[102], undefined);
  s.tap('executors', 102);
  assert.ok(s.state.running[102]);
});

test('keys that only play back do not store, select or type', () => {
  const s = setup('playback');
  s.say(1, { type: 'pad', front: true, armed: 'store' });
  assert.equal(s.tap('executors', 101), undefined);
  assert.ok(s.state.running[101]);
  assert.equal(s.of(1, 'tap').length, 0);
  assert.match(s.tap('groups', 2), /only play back/);
  assert.match(s.ask({ type: 'key', key: 'store' }), /only play back/);
  s.say(9, { type: 'pad', front: true, armed: 'delete' });
  s.pass(0.2);
  assert.equal(s.desk().pad.armed, 'store');
});

test('switched off, nobody on this computer gets in and who was in is out', () => {
  const s = setup();
  s.tap('executors', 102);
  s.say(1, { type: 'remote', do: 'set', on: false });
  assert.deepEqual(s.closed, [9]);
  s.tap('executors', 101);
  assert.equal(s.state.running[101], undefined);
  s.host.closed(9, s.now());
  assert.equal(s.state.running[102], undefined);
  s.host.opened(10, s.now(), true);
  assert.deepEqual(s.closed, [9, 10]);
});

test('a device that sends something else than a number changes nothing', () => {
  const s = setup();
  const was = JSON.stringify([s.state.page, s.state.master, s.state.bpm, s.state.speed, s.state.show]);
  const wrong = [{}, 'x', undefined];
  for (const value of wrong) {
    for (const [command, args] of [['page', { to: value }], ['master', { value }], ['bpm', { value }], ['effectSpeed', { value }], ['fader', { exec: 1, value }]]) {
      assert.match(s.ask({ type: 'command', command, args }), /not a number/, command);
    }
  }
  assert.equal(JSON.stringify([s.state.page, s.state.master, s.state.bpm, s.state.speed, s.state.show]), was);
});
