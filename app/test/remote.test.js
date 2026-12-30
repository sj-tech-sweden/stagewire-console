import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { createHost } from '../src/engine/host.js';

const LAN = { address: '192.168.1.20', name: 'en0' };
function setup(saved = '', networks = [{ address: '127.0.0.1', name: 'lo' }, LAN]) {
  const got = {};
  const files = [];
  const asked = [];
  const closed = [];
  const host = createHost({
    send: (screen, text) => (got[screen] ??= []).push(JSON.parse(text)),
    save() {}, midiPorts: () => '[]', lights: () => JSON.stringify({ protocol: 'off', networks }),
    listen: (address) => { asked.push(address); return ''; }, close: (screen) => closed.push(screen), trust() {},
    random: () => randomBytes(32).toString('hex'), hash: (text) => createHash('sha256').update(text).digest('hex'),
    saveRemote: (text) => files.push(JSON.parse(text)),
  }, '', 10, '', '', '', saved);
  const say = (screen, message, at = 11) => host.message(screen, JSON.stringify(message), at);
  const of = (screen, type) => (got[screen] ?? []).filter((m) => m.type === type);
  const remote = () => of(1, 'remote').at(-1);
  host.opened(1, 10, false);
  return { host, got, files, asked, closed, say, of, remote, networks };
}
// Lets screen 9 in, and gives the key it got
function pairUp(s, level = 'full', screen = 9, at = 11) {
  s.say(1, { type: 'remote', do: 'set', on: true, network: LAN }, at);
  s.say(1, { type: 'remote', do: 'pair', level }, at);
  s.host.opened(screen, at, true);
  s.say(screen, { type: 'pair', code: s.remote().pair.code, name: ' iPad ' }, at);
  return s.of(screen, 'welcome')[0]?.token;
}

test('when the console can not listen after all, the screen says why', () => {
  const s = setup();
  s.say(1, { type: 'remote', do: 'set', on: true, network: LAN });
  assert.equal(s.remote().problem, '');
  s.host.shut('The port is taken');
  assert.deepEqual([s.remote().address, s.remote().problem], ['', 'The port is taken']);
  s.say(1, { type: 'remote', do: 'pair', level: 'full' }); // no code for a door that is closed
  assert.equal(s.remote().pair, null);
  s.host.idle(12); // and it tries again
  assert.deepEqual(s.asked, [LAN.address, LAN.address]);
  assert.deepEqual([s.remote().address, s.remote().problem], [LAN.address, '']);
});

test('nobody is let in until it is switched on, and then only on the chosen network', () => {
  const s = setup();
  assert.equal(s.remote().on, false);
  s.host.idle(12);
  s.say(1, { type: 'remote', do: 'pair', level: 'full' });
  assert.equal(s.remote().pair, null);
  assert.deepEqual(s.asked, []);
  s.say(1, { type: 'remote', do: 'set', on: true, network: LAN });
  assert.deepEqual(s.asked, [LAN.address]);
  assert.equal(s.remote().address, LAN.address);
  // the computer gets another address on the same network, and then loses it
  s.networks[1] = { address: '192.168.1.77', name: 'en0' };
  s.host.idle(13);
  assert.deepEqual(s.asked.slice(1), ['', '192.168.1.77']);
  s.networks.pop();
  s.host.idle(14);
  assert.match(s.remote().problem, /en0 is not there/);
  assert.equal(s.asked.at(-1), '');
  s.say(1, { type: 'remote', do: 'set', on: false });
  assert.equal(s.remote().problem, '');
  assert.equal(s.files.at(-1).on, false);
});

test('a device gets nothing before it is in, and comes back with its key', () => {
  const s = setup();
  s.say(1, { type: 'remote', do: 'set', on: true, network: LAN });
  s.host.opened(9, 11, true);
  assert.equal(s.got[9], undefined);
  s.say(9, { type: 'command', n: 1, command: 'master', args: { value: 3 } });
  s.say(9, { type: 'again' });
  assert.deepEqual(s.got[9], [{ type: 'refused', why: 'token' }]);
  assert.equal(s.host.engine.state.master, 100);
  assert.deepEqual(s.closed, [9]);
  // even when the connection is still there for a moment
  s.say(9, { type: 'command', n: 1, command: 'master', args: { value: 3 } });
  s.say(9, { type: 'remote', do: 'pair', level: 'full' });
  assert.equal(s.host.engine.state.master, 100);
  assert.equal(s.remote().pair, null);
  s.host.closed(9, 11);

  const token = pairUp(s, 'full', 10);
  assert.equal(s.of(10, 'welcome')[0].name, 'iPad');
  assert.equal(s.of(10, 'snapshot').length, 1);
  assert.equal(s.of(10, 'remote').length, 0); // codes and the list stay on the computer itself
  assert.equal(s.remote().pair, null); // a code works once
  assert.deepEqual(s.remote().devices.map((d) => [d.name, d.level, d.here]), [['iPad', 'full', true]]);
  assert.ok(!JSON.stringify(s.files).includes(token), 'only the hash of the key is kept');
  s.say(10, { type: 'command', n: 1, command: 'master', args: { value: 30 } });
  assert.equal(s.of(1, 'command').at(-1).command, 'master');
  s.say(10, { type: 'remote', do: 'pair', level: 'full' });
  assert.equal(s.remote().pair, null, 'a device can’t let others in');
  s.host.closed(10, 12);
  assert.equal(s.remote().devices[0].here, false);

  // after a restart
  const next = setup(JSON.stringify(s.files.at(-1)));
  next.host.idle(11);
  assert.deepEqual(next.asked, [LAN.address]);
  next.host.opened(5, 11, true);
  next.say(5, { type: 'hello', token });
  assert.equal(next.of(5, 'welcome')[0].token, undefined);
  assert.equal(next.of(5, 'snapshot').length, 1);
  next.host.opened(6, 11, true);
  next.say(6, { type: 'hello', token: `${token}x` });
  assert.deepEqual(next.of(6, 'refused'), [{ type: 'refused', why: 'token' }]);
  // taken off the list
  next.say(1, { type: 'remote', do: 'remove', id: 1 });
  assert.equal(next.of(5, 'refused')[0].why, 'removed');
  next.say(5, { type: 'command', n: 2, command: 'master', args: { value: 1 } });
  assert.equal(next.host.engine.state.master, 100);
});

test('a code can’t be guessed, and gets old', () => {
  const s = setup();
  s.say(1, { type: 'remote', do: 'set', on: true, network: LAN });
  s.say(1, { type: 'remote', do: 'pair', level: 'full' });
  const { code } = s.remote().pair;
  assert.match(code, /^\d{6}$/);
  const wrong = code === '111111' ? '222222' : '111111';
  for (let i = 0; i < 5; i++) {
    s.host.opened(20 + i, 12, true);
    s.say(20 + i, { type: 'pair', code: wrong, name: 'x' }, 12);
    assert.equal(s.of(20 + i, 'refused')[0].why, i < 4 ? 'code' : 'late');
  }
  assert.match(s.remote().result, /too many wrong codes/);
  s.host.opened(30, 12, true);
  s.say(30, { type: 'pair', code, name: 'x' }, 12);
  assert.equal(s.of(30, 'refused')[0].why, 'late');
  s.say(1, { type: 'remote', do: 'pair', level: 'full' }, 20);
  s.host.idle(321);
  assert.equal(s.remote().pair, null);
  assert.match(s.remote().result, /too old/);
  // something that connects and says nothing has to go, and only a few can wait
  s.host.opened(40, 400, true);
  s.host.idle(411);
  assert.equal(s.closed.at(-1), 40);
  for (let i = 0; i < 9; i++) s.host.opened(50 + i, 420, true);
  assert.equal(s.closed.at(-1), 58);
});

test('playback only means the executors and the master', () => {
  const s = setup();
  pairUp(s, 'playback');
  const go = (command, args) => { s.say(9, { type: 'command', n: 1, command, args }); return s.of(9, 'ack').at(-1).problem; };
  assert.equal(go('go', { exec: 1 }), undefined);
  assert.equal(go('master', { value: 50 }), undefined);
  assert.equal(go('press', { exec: 2, button: 0 }), undefined);
  for (const [command, args] of [['openShow', { show: {} }], ['patchRemove', { ids: [1] }], ['select', { ids: [1] }], ['undo'], ['tryOut', { id: 1, levels: [255] }]]) assert.match(go(command, args), /only play back/, command);
  for (const type of ['midi', 'stagewire', 'lights', 'timecode', 'remote']) s.say(9, { type, set: {}, do: 'signOut' });
  assert.equal(s.of(9, 'midi').length + s.of(9, 'stagewire').length + s.of(9, 'remote').length, 0);
  // more is allowed: it is let in again as that
  s.say(1, { type: 'remote', do: 'device', id: 1, level: 'full', name: 'Tablet' });
  assert.equal(s.closed.at(-1), 9);
  assert.deepEqual(s.files.at(-1).devices.map((d) => [d.name, d.level]), [['Tablet', 'full']]);
});

test('a held button comes up when its device disappears', () => {
  const s = setup();
  const exec = s.host.engine.state.show.executors.find((e) => e.cues.length && !s.host.engine.state.running[e.id]).id;
  const flashing = () => !!s.host.engine.state.running[exec]?.flash;
  // the connection breaks
  pairUp(s, 'playback');
  s.say(9, { type: 'command', n: 1, command: 'flash', args: { exec, down: true } }, 12);
  assert.ok(flashing());
  s.host.closed(9, 12.1);
  assert.ok(!flashing());
  assert.deepEqual(s.of(1, 'command').at(-1).args, { exec, down: false });
  // it only goes quiet, as out of reach of the network
  pairUp(s, 'playback', 10, 20);
  s.say(10, { type: 'command', n: 1, command: 'flash', args: { exec, down: true } }, 20);
  s.say(10, { type: 'here' }, 22);
  s.host.idle(24);
  assert.ok(flashing(), 'as long as it says something it may hold on');
  s.host.idle(25);
  assert.ok(!flashing());
  assert.ok(!s.closed.includes(10));
  s.host.idle(33);
  assert.ok(s.closed.includes(10));
  assert.deepEqual(s.remote().devices.map((d) => d.here), [false, false]);
  // one that was let go in the usual way stays as it is
  s.say(1, { type: 'command', n: 1, command: 'flash', args: { exec, down: true } }, 40);
  s.say(1, { type: 'command', n: 2, command: 'flash', args: { exec, down: false } }, 40);
  s.say(1, { type: 'command', n: 3, command: 'go', args: { exec } }, 40);
  s.host.closed(1, 41);
  assert.ok(s.host.engine.state.running[exec] && !s.host.engine.state.running[exec].off);
});

test('a device can ask to be forgotten', () => {
  const s = setup();
  pairUp(s);
  s.say(9, { type: 'leave' });
  assert.equal(s.files.at(-1).devices.length, 0);
  assert.equal(s.closed.at(-1), 9);
});
