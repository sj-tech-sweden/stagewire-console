import test from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../src/engine/host.js';
import { actionName, controlName, isAction, knownAs } from '../src/engine/controls.js';
import { demoShow } from '../src/engine/demo.js';

const TOUCH = 'X-TOUCH COMPACT';

// A console with controllers plugged in. `after` lets time go by, `play` is a hand on a control.
function setup(ports = [TOUCH], saved = '') {
  let now = 10;
  const sent = [], told = [], open = new Set(), taken = new Set(), files = [];
  const io = {
    send: (screen, text) => told.push(JSON.parse(text)),
    save() {},
    saveMidi: (text) => files.push(text),
    lights: () => '{}',
    midiPorts: () => JSON.stringify(ports),
    midiOpen: (name, on) => {
      if (on && taken.has(name)) return false;
      if (on) open.add(name);
      else open.delete(name);
      return true;
    },
    midiSend: (name, bytes) => { assert.ok(open.has(name)); sent.push(bytes.join(' ')); },
  };
  const host = createHost(io, '', now, saved);
  const { state } = host.engine;
  const after = (s) => { for (const end = now + s; now < end - 1e-6;) { now += 0.05; host.frame(now); } };
  const play = (...bytes) => host.midi(ports[0], [bytes], (now += 0.01));
  const set = (what) => host.message(1, JSON.stringify({ type: 'midi', set: { name: ports[0], ...what } }), now);
  const plug = () => { host.idle(now); after(0.5); };
  const said = () => { const list = sent.splice(0); return list; };
  host.opened(1);
  plug();
  return { host, state, ports, open, taken, told, files, after, play, set, plug, said, run: (command, args) => host.engine.run(command, args) };
}

test('the X-Touch Compact is known, and its faders and lights show the show', () => {
  const { said, open, told } = setup();
  assert.ok(open.has(TOUCH));
  const first = said();
  assert.equal(first[0], '192 0'); // layer A
  assert.ok(first.includes(`176 1 ${Math.round(demoShow().executors[0].level * 1.27)}`));
  assert.ok(first.includes('176 9 127')); // the master
  assert.equal(told.findLast((m) => m.type === 'midi').devices[0].known, 'X-Touch Compact');
});

test('a controller that takes a while to open is not called busy, and works when it is there', () => {
  let answer; // nothing yet, then true or false
  const told = [], sent = [];
  const host = createHost({ send: (_, text) => told.push(JSON.parse(text)), save() {}, saveMidi() {}, lights: () => '{}', midiPorts: () => JSON.stringify([TOUCH]), midiOpen: () => answer, midiSend: (_, bytes) => sent.push(bytes) }, '', 10);
  const busy = () => told.findLast((m) => m.type === 'midi').devices[0].busy;
  host.opened(1);
  host.idle(11);
  assert.equal(busy(), false);
  assert.equal(sent.length, 0);
  answer = false;
  host.devices(11.1);
  assert.equal(busy(), true);
  answer = true;
  host.devices(12);
  assert.equal(busy(), false);
  assert.deepEqual(sent[0], [192, 0]);
});

test('a controller that is switched off while it opens is let go of', () => {
  const asked = [];
  const host = createHost({ send() {}, save() {}, saveMidi() {}, lights: () => '{}', midiPorts: () => JSON.stringify([TOUCH]), midiOpen: (name, on) => { asked.push(on); return on ? undefined : true; }, midiSend() {} }, '', 10);
  host.opened(1);
  host.idle(11);
  const set = (on) => host.message(1, JSON.stringify({ type: 'midi', set: { name: TOUCH, on } }), 11.1);
  set(false);
  assert.deepEqual(asked, [true, false]);
  set(false);
  assert.deepEqual(asked, [true, false]); // once
  set(true);
  assert.deepEqual(asked, [true, false, true]);
});

test('a fader moves its executor on every screen, and the motor leaves the hand alone', () => {
  const { state, play, after, said, told, run } = setup();
  said();
  play(0xb0, 101, 127); // a finger
  play(0xb0, 1, 64);
  assert.equal(Math.round(state.show.executors[0].level), 50);
  assert.equal(told.findLast((m) => m.type === 'command').command, 'fader');
  assert.deepEqual(told.findLast((m) => m.type === 'moved').key, 'cc:1:1');
  run('level', { exec: 1, value: 20 });
  after(1);
  assert.ok(!said().some((b) => b.startsWith('176 1 ')));
  play(0xb0, 101, 0);
  after(0.1);
  assert.ok(said().includes('176 1 25'));
  // what the motor itself makes it say is not a hand
  play(0xb0, 1, 60);
  assert.equal(state.show.executors[0].level, 20);
  // the main fader
  after(1);
  play(0xb0, 9, 0);
  assert.equal(state.master, 0);
});

test('pages move the faders, and a held button stays with its executor', () => {
  const { state, play, after, said } = setup();
  after(1);
  said();
  play(0x90, 40, 127); // flash 1
  assert.ok(state.running[1].flash);
  play(0x90, 50, 127);
  play(0x80, 50, 0);
  assert.equal(state.page, 1);
  after(0.2);
  assert.ok(said().includes('176 1 0')); // an empty executor
  play(0x80, 40, 0);
  assert.ok(!state.running[1]?.flash);
  play(0x90, 50, 127);
  assert.equal(state.page, 1); // there are two
  play(0x90, 49, 127);
  assert.equal(state.page, 0);
});

test('buttons light up for what is on, and get their light back after a press', () => {
  const { play, after, said, state } = setup();
  said();
  play(0x90, 33, 127);
  play(0x80, 33, 0);
  assert.deepEqual(state.selection, state.show.groups.find((g) => g.id === 2).fixtures);
  after(0.1);
  assert.ok(said().includes('144 17 2'));
  play(0x90, 48, 127);
  assert.ok(state.blackout);
  after(0.1);
  assert.ok(said().includes('144 32 3'));
  play(0x80, 48, 0); // it puts its own light out now
  after(0.1);
  assert.ok(said().includes('144 32 3'));
});

test('an endless knob turns on past its ends', () => {
  const { play, state, run, after, said, host } = setup();
  run('select', { ids: [1, 2], mode: 'only' });
  const dim = () => host.engine.baseValues()[1].dim;
  run('set', { attr: 'dim', value: 10 });
  play(0xb0, 10, 0);
  play(0xb0, 10, 0);
  assert.equal(dim(), 8);
  play(0xb0, 10, 3);
  assert.equal(dim(), 11);
  play(0xb0, 10, 127);
  play(0xb0, 10, 127);
  assert.equal(dim(), 100);
  said();
  after(0.1);
  assert.ok(said().includes('176 26 13'));
  play(0xb0, 18, 60);
  play(0xb0, 18, 65);
  assert.equal(state.speed, 55);
});

test('both layers do the same, and the pedal input is left out', () => {
  const { play, state, said, after, told } = setup();
  after(1);
  said();
  play(0xb0, 26, 1);
  assert.equal(told.filter((m) => m.type === 'moved').length, 0);
  play(0xb0, 111, 127);
  play(0xb0, 28, 0);
  assert.equal(state.show.executors[0].level, 0);
  after(0.1);
  assert.ok(said().includes('176 2 127')); // the other layer had its own places
  play(0x90, 103, 127);
  assert.ok(state.blackout);
});

test('another controller is off until it is switched on, and its faders wait until they are level', () => {
  const { host, state, open, play, set, told, files, after, said, ports, plug } = setup(['nanoKONTROL2']);
  play(0xb0, 0, 0);
  assert.equal(open.size, 0);
  set({ on: true });
  assert.ok(open.has('nanoKONTROL2'));
  after(0.5);
  play(0xb0, 0, 40);
  assert.deepEqual(told.findLast((m) => m.type === 'moved').key, 'cc:1:0');
  set({ key: 'cc:1:0', action: { do: 'master' } });
  set({ key: 'cc:1:1', action: { do: 'nonsense' } });
  set({ key: 'cc:1:32', action: { do: 'button', strip: 0, button: 2 } });
  after(0.5);
  play(0xb0, 0, 50);
  assert.equal(state.master, 100);
  play(0xb0, 0, 127);
  play(0xb0, 0, 64);
  assert.equal(Math.round(state.master), 50);
  host.engine.run('master', { value: 90 });
  play(0xb0, 0, 60);
  assert.equal(state.master, 90);
  play(0xb0, 0, 120);
  assert.equal(Math.round(state.master), 94);
  // a button that sends control numbers, held while the plug is pulled
  said();
  play(0xb0, 32, 127);
  assert.ok(state.running[1].flash);
  after(0.1);
  assert.ok(said().includes('176 32 127'));
  const [name] = ports.splice(0);
  plug();
  assert.ok(!state.running[1]?.flash);
  assert.ok(!open.has(name));
  assert.deepEqual(told.findLast((m) => m.type === 'midi').devices.map((d) => [d.name, d.there, d.on]), [[name, false, true]]);
  // and after a restart
  const next = setup([name], files.at(-1));
  assert.ok(next.open.has(name));
  next.set({ key: 'cc:1:0' });
  assert.deepEqual(Object.keys(JSON.parse(next.files.at(-1)).nanoKONTROL2.map), ['cc:1:32']);
  next.set({ standard: true });
  next.set({ forget: true });
  assert.equal(next.files.at(-1), '{}');
  assert.equal(next.open.size, 0);
  assert.ok(setup([name], '{"broken').host);
});

test('fader modes: pitch bend, steps, and values of the selected fixtures', () => {
  const { host, play, set, state, said, after } = setup(['Other']);
  set({ on: true, motors: true });
  set({ key: 'pitch:9', action: { do: 'master' } });
  set({ key: 'cc:1:16', action: { do: 'size', way: 'steps' } });
  set({ key: 'cc:1:20', action: { do: 'attr', attr: 'zoom' } });
  set({ key: 'note:1:5', action: { do: 'preset', type: 'effect', no: 1 } });
  after(1);
  assert.ok(said().includes('232 127 127'));
  play(0xe8, 0, 64);
  assert.equal(Math.round(state.master), 50);
  for (const v of [127, 65, 1]) play(0xb0, 16, v);
  assert.equal(state.size, 99);
  play(0x90, 5, 100);
  after(0.1);
  assert.ok(host.engine.state.selection.length === 0);
  const spot = state.show.fixtures.find((f) => f.attrs.includes('zoom'));
  host.engine.run('select', { ids: [spot.id], mode: 'only' });
  after(1);
  play(0xb0, 20, 127);
  assert.equal(host.engine.baseValues()[spot.id].zoom, 50);
  play(0x80, 5, 0);
  play(0x90, 5, 100);
  after(0.1);
  assert.ok(said().includes('144 5 127'));
});

test('a controller that another program has is opened when it comes free', () => {
  const { open, taken, told, set, plug } = setup();
  const last = () => told.findLast((m) => m.type === 'midi').devices[0];
  taken.add(TOUCH);
  set({ on: false });
  set({ on: true });
  assert.ok(last().busy && !open.size);
  taken.clear();
  plug();
  assert.ok(!last().busy && open.size);
});

test('names, and choices that make no sense', () => {
  const show = demoShow();
  assert.equal(controlName(TOUCH, 'note:1:25'), 'Button row 2, number 2');
  assert.equal(controlName(TOUCH, 'cc:1:3'), 'Fader 3');
  assert.equal(controlName('nano', 'cc:2:7'), 'Control 7, channel 2');
  for (const [key, action] of Object.entries(knownAs(TOUCH).map)) {
    assert.ok(isAction(key, action), key);
    assert.ok(actionName(show, action) && controlName(TOUCH, key), key);
  }
  for (const [key, action] of [['note:1:1', { do: 'master' }], ['x', { do: 'tap' }], ['cc:1:1', { do: 'fader', strip: 8 }], ['cc:1:1', { do: 'constructor' }], ['cc:1:1', null], ['cc:1:1', { do: 'preset', type: 'x', no: 1 }]]) assert.ok(!isAction(key, action));
});

test('keys for highlight and for going through the selection', () => {
  const { play, set, state, run } = setup();
  run('select', { ids: [1, 2], mode: 'only' });
  const press = (action) => { set({ key: 'note:1:52', action }); play(0x90, 52, 127); play(0x80, 52, 0); };
  press({ do: 'highlight' });
  assert.equal(state.highlight, true);
  press({ do: 'next' });
  assert.deepEqual(state.selection, [1]);
  press({ do: 'previous' });
  assert.deepEqual(state.selection, [2]);
  press({ do: 'whole' });
  assert.deepEqual(state.selection, [1, 2]);
});

test('a button shows a layout in one of the windows', () => {
  const { set, play, after, told } = setup();
  set({ key: 'note:1:52', action: { do: 'layout', no: 3, window: 2 } });
  after(0.5);
  play(0x90, 52, 127);
  assert.deepEqual(told.filter((m) => m.type === 'layout'), [{ type: 'layout', no: 3, window: 2 }]);
  assert.equal(actionName(demoShow(), { do: 'layout', no: 3, window: 2 }), 'Layout 3 in window 2');
  assert.equal(isAction('note:1:52', { do: 'layout', no: 3, window: 0 }), false);
});
