import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEngine } from '../src/engine/engine.js';
import { createHost } from '../src/engine/host.js';
import { demoShow } from '../src/engine/demo.js';
import { createMtc, createTimecode, fromCsv, RATES, rateOfSound, readLabel, readTimeline, secondsOf, timeLabel, toCsv } from '../src/engine/timecode.js';

// A player with a clock that the test moves on, frame by frame
function player(events = [], settings = { source: 'own' }, line = {}) {
  let time = 100;
  const engine = createEngine(demoShow(), { now: () => time });
  engine.run('importEvents', { events: events.length ? events : [{ at: 5, do: 'off', exec: 1 }] });
  engine.run('setTimecode', line);
  const done = [];
  let tc;
  const run = (command, args) => {
    const was = tc.before(command, args);
    const problem = engine.run(command, args);
    if (command !== 'storeEvent') done.push(`${command} ${args.exec ?? args.id ?? args.on ?? args.value}${args.cue !== undefined ? `.${args.cue}` : ''}`);
    tc.after(was, time);
    return problem;
  };
  let saved = '';
  tc = createTimecode({ saveTimecode: (text) => { saved = text; } }, JSON.stringify(settings), { engine, run, tell() {} });
  const go = (seconds, each) => {
    for (const end = time + seconds; time < end - 1e-6;) { time += 0.02; each?.(time); tc.frame(time); engine.tick(time); }
    return done.splice(0);
  };
  const ask = (what, more = {}) => tc.ask({ do: what, ...more }, time);
  if (settings.source === 'own') ask('source', { source: 'own' });
  return { engine, tc, go, ask, run, now: () => time, saved: () => saved, state: engine.state };
}
const cue = (at, exec, no = 0) => ({ at, do: 'cue', exec, cue: no });

test('times are written and read at every rate, drop frame too', () => {
  assert.equal(timeLabel(3723.16, '25', true), '01:02:03:04');
  assert.equal(readLabel('1:02:03:04', '25'), 3723.16);
  assert.equal(readLabel('2:30', '25'), 150);
  assert.equal(readLabel('12,5', '25'), 12.5);
  for (const wrong of ['', 'abc', '1:60', '25:00:00:00', '0:0:0:25']) assert.equal(readLabel(wrong, '25'), null, wrong);
  // drop frame: 00:00:59;29 is followed by 00:01:00;02, and ten minutes are exactly 17982 frames
  const { real } = RATES.df;
  assert.equal(timeLabel(1799 / real, 'df', true), '00:00:59;29');
  assert.equal(timeLabel(1800 / real, 'df', true), '00:01:00;02');
  assert.equal(timeLabel(17982 / real, 'df', true), '00:10:00;00');
  for (const rate of Object.keys(RATES)) {
    for (const n of [0, 1, 1799, 1800, 17981, 17982, 107892, 2000000]) {
      const label = timeLabel(n / RATES[rate].real, rate, true);
      assert.ok(Math.abs(readLabel(label, rate) - n / RATES[rate].real) < 1e-6, `${rate} ${n} ${label}`);
    }
  }
});

test('an event happens once, and again after winding back', () => {
  const p = player([cue(1, 5), { at: 2, do: 'off', exec: 5 }, { ...cue(1.5, 6), skip: true }], undefined, { jump: 'skip' });
  p.ask('play');
  assert.deepEqual(p.go(0.9), []);
  assert.deepEqual(p.go(0.3), ['goto 5.0']);
  assert.deepEqual(p.go(3), ['off 5']);
  p.ask('to', { at: 0.5 });
  assert.deepEqual(p.go(1), ['goto 5.0']);
  p.ask('pause');
  assert.deepEqual(p.go(3), []);
  // one at the very start comes when it plays, not before
  p.ask('to', { at: 2 });
  assert.deepEqual(p.go(1), []);
  p.ask('play');
  assert.deepEqual(p.go(0.1), ['off 5']);
});

test('after a jump the lights are as they should be there', () => {
  const p = player([cue(1, 2), cue(5, 2, 1), cue(6, 5), { at: 8, do: 'off', exec: 5 }, { at: 9, do: 'blackout', on: true }]);
  p.ask('to', { at: 7 });
  assert.deepEqual(p.go(0.1), ['goto 2.1', 'goto 5.0']);
  p.ask('to', { at: 10 });
  assert.deepEqual(p.go(0.1), ['off 5', 'blackout true']);
  p.ask('to', { at: 3 });
  // what it did not start by then goes off, and by hand things stay
  p.engine.run('go', { exec: 7 });
  assert.deepEqual(p.go(0.1), ['blackout false', 'goto 2.0']);
  assert.equal(p.state.running[7].off, false);
  p.ask('to', { at: 0 });
  assert.deepEqual(p.go(0.1), ['off 2']);
});

test('disarmed it does nothing, and armed again it catches up', () => {
  const p = player([cue(1, 5)]);
  p.ask('arm', { on: false });
  p.ask('play');
  assert.deepEqual(p.go(2), []);
  p.ask('arm', { on: true });
  assert.deepEqual(p.go(0.1), ['goto 5.0']);
  assert.match(p.saved(), /"armed":true/);
});

test('what hands do is recorded, and what the timeline does is not', () => {
  const p = player([cue(1, 5)]);
  p.engine.run('removeEvents', { ids: [1] });
  p.ask('record', { on: true });
  p.ask('play');
  p.go(1);
  p.run('press', { exec: 2, button: 0 });
  p.go(1);
  p.run('press', { exec: 2, button: 0 });
  p.run('press', { exec: 6, button: 2 });
  p.go(0.5);
  p.run('press', { exec: 6, button: 2, down: false });
  const look = p.state.show.presets.find((x) => x.type === 'look');
  p.run('pressPreset', { id: look.id });
  p.go(0.5);
  p.run('off', { exec: 2 });
  p.run('blackout', {});
  const events = p.state.show.timecode.events;
  assert.deepEqual(events.map((e) => [e.do, e.exec ?? e.of ?? '', e.cue ?? e.down ?? e.on ?? '']), [
    ['cue', 2, 0], ['cue', 2, 1], ['flash', 6, true], ['flash', 6, false], ['preset', look.id, true], ['off', 2, ''], ['blackout', '', true]]);
  assert.ok(Math.abs(events[0].at - 1) < 0.03 && Math.abs(events[2].at - 2) < 0.03);
  p.go(1);
  assert.equal(p.state.show.timecode.events.length, 7);
  // playing it back does the same
  p.ask('record', { on: false });
  p.run('blackout', { on: false });
  p.ask('to', { at: 0 });
  p.go(0.1);
  assert.deepEqual(p.go(4), ['goto 2.0', 'goto 2.1', 'flash 6', 'flash 6', `poolOn ${look.id}`, 'off 2', 'blackout true']);
  // one step back takes the whole recording away
  p.engine.run('undo');
  assert.equal(p.state.show.timecode.events.length, 0);
});

// The eight messages of one MIDI time
const quarters = ([h, m, s, f], code) => [f & 15, f >> 4, s & 15, s >> 4, m & 15, m >> 4, h & 15, (h >> 4) | (code << 1)].map((v, i) => [0xf1, (i << 4) | v]);

test('MIDI timecode is read, forwards only', () => {
  const heard = createMtc();
  const [last] = quarters([1, 2, 3, 4], 1).map(heard).slice(-1);
  assert.equal(last.rate, '25');
  assert.ok(Math.abs(last.at - (secondsOf([1, 2, 3, 4], '25') + 0.07)) < 1e-9);
  assert.deepEqual(quarters([1, 2, 3, 4], 1).reverse().map(heard).filter(Boolean), []);
  assert.equal(quarters([20, 0, 0, 2], 2).map(heard).pop().rate, 'df');
  assert.deepEqual(heard([0xf0, 0x7f, 0x7f, 1, 1, 0x20 | 10, 0, 5, 0, 0xf7]), { at: 36005, rate: '25', still: true });
  assert.equal(heard([0xf0, 0x7f, 0x7f, 6, 2, 0, 0, 0, 0, 0xf7]), null);
});

test('it follows a MIDI clock, runs on for a moment without it, and then says it is lost', () => {
  const p = player([cue(10.5, 5), cue(11.2, 6), cue(12, 7)], { source: 'mtc', device: 'DAW' }, { after: 0.5, lost: 'off' });
  let sent = 10 * 100;
  // four messages per frame at 25
  const feed = () => {
    for (let i = 0; i < 2; i++, sent++) {
      const frame = Math.floor(sent / 8) * 2;
      p.tc.midi(quarters([0, 0, Math.floor(frame / 25), frame % 25], 1)[sent % 8], p.now());
    }
  };
  assert.deepEqual(p.go(1, feed), ['goto 5.0']);
  assert.equal(p.tc.status().lock, 'locked');
  assert.equal(p.tc.status().rate, '25');
  assert.ok(Math.abs(p.tc.position(p.now()) - sent / 100) < 0.03, `${p.tc.position(p.now())} ${sent / 100}`);
  assert.deepEqual(p.go(0.3), ['goto 6.0']);
  assert.equal(p.tc.status().lock, 'freewheel');
  assert.deepEqual(p.go(1), ['off 5', 'off 6']);
  assert.equal(p.tc.status().lock, 'lost');
  assert.deepEqual(p.go(3), []);
  assert.deepEqual(p.go(0.4, feed), ['goto 5.0', 'goto 6.0']); // it comes back
});

test('one wrong time in the sound is not believed', () => {
  const p = player([cue(0.5, 5), cue(100, 6)], { source: 'ltc', device: '' });
  let n = 0;
  const feed = (wrong) => () => { n += 0.5; if (n % 1 === 0) p.tc.ltc([wrong && n === 40 ? [0, 5, 0, 0, false, 25, 0] : [0, 0, Math.floor(n / 25), n % 25, false, 25, 0]], p.now()); };
  assert.deepEqual(p.go(3, feed(true)), ['goto 5.0']);
  assert.equal(p.tc.status().rate, '25');
  assert.ok(Math.abs(p.tc.position(p.now()) - (n + 1) / 25) < 0.03);
  assert.equal(rateOfSound(true, 0, '25'), 'df');
  assert.equal(rateOfSound(false, 29.98, '30'), '29.97');
  assert.equal(rateOfSound(false, 29.9999, '29.97'), '30');
  assert.equal(rateOfSound(false, 24.0, '25'), '24');
});

test('a channel of the sound input can be chosen, and another input finds it by itself again', () => {
  const asked = [];
  const kept = [];
  const heard = { inputs: ['Dante', 'Mixer'], open: true, problem: '', channels: 64, found: 0, level: 0 };
  const make = (saved) => createTimecode({ sound: (wanted) => { asked.push(wanted); return heard; }, saveTimecode: (text) => kept.push(text) }, saved,
    { engine: createEngine(demoShow(), { now: () => 0 }), run() {}, tell() {} });
  const tc = make('{"source":"ltc","device":"Dante"}');
  assert.equal(tc.status().channel, 0);
  const choose = (more) => { tc.ask({ do: 'source', source: 'ltc', device: 'Dante', ...more }, 1); return [tc.status().channel, asked.at(-1).channel, tc.status().problem]; };
  assert.deepEqual(choose({ channel: 40 }), [40, 40, '']);
  tc.ltc([[0, 0, 1, 0, false, 25, 0]], 1);
  tc.ltc([[0, 0, 1, 1, false, 25, 0]], 1.04);
  assert.equal(tc.status().lock, 'locked');
  assert.equal(make(kept.at(-1)).status().channel, 40);
  // the time of another channel has to be found anew
  choose({ channel: 41 });
  assert.equal(tc.status().lock, 'none');
  assert.deepEqual(choose({ channel: 65 }), [65, 65, 'This sound input has no channel 65']);
  for (const wrong of [-1, 1.5, '3', 255, null]) assert.equal(choose({ channel: wrong })[0], 0, `${wrong}`);
  choose({ channel: 3 });
  assert.deepEqual(choose({ device: 'Mixer' }), [0, 0, '']);
  assert.equal(make('{"source":"ltc","channel":"x"}').status().channel, 0);
});

test('a timeline goes to a file and back', () => {
  const p = player([cue(1.04, 2, 1), { at: 2, do: 'flash', exec: 6, down: true }, { at: 3, do: 'bpm', value: 128, skip: true }, { at: 4, do: 'blackout', on: false }]);
  const text = toCsv(p.state.show);
  assert.match(text, /^time,action,number,value,on,name\n00:00:01:01,cue,2,2,yes,/);
  const { events, wrong } = fromCsv(p.state.show, `${text}00:00:09:00,cue,99,1,yes\nrubbish\n`);
  assert.deepEqual(wrong, [6, 7]);
  assert.deepEqual(events.map((e) => [e.at, e.do]), [[1.04, 'cue'], [2, 'flash'], [3, 'bpm'], [4, 'blackout']]);
  assert.equal(events[0].cue, 1);
  assert.equal(events[2].skip, true);
});

test('the timeline follows changes to executors, and a damaged one is mended', () => {
  const p = player([cue(1, 2, 0), cue(2, 2, 1), cue(3, 5)]);
  p.engine.run('removeCue', { exec: 2, cue: 0 });
  assert.deepEqual(p.state.show.timecode.events.map((e) => [e.exec, e.cue]), [[2, 0], [5, 0]]);
  p.engine.run('remove', { kind: 'executors', id: 5 });
  assert.equal(p.state.show.timecode.events.length, 1);
  assert.deepEqual(readTimeline({ rate: 'x', after: 900, events: [{ at: 'x' }, { id: 1, at: 2, do: 'off', exec: 1 }] }).events.length, 1);
  assert.equal(readTimeline(null).rate, '25');
  assert.match(p.engine.run('setTimecode', { rate: '99' }), /does not work/);
  assert.match(p.engine.run('moveEvents', { ids: [1, 2, 3], by: -10 }), /before the start/);
});

test('in the console: a controller that is off still gives its timecode, and the show keeps the timeline', () => {
  const sent = [];
  const opened = [];
  const ports = ['DAW'];
  const io = { send: (_, text) => sent.push(JSON.parse(text)), save() {}, lights: () => '{}', midiPorts: () => JSON.stringify(ports), midiOpen: (name, on) => { opened.push([name, on]); return true; }, midiSend() {}, saveMidi() {}, saveTimecode() {}, sound: () => '{}' };
  const host = createHost(io, '', 0);
  host.opened(1);
  host.idle(0);
  assert.deepEqual(opened, []);
  host.message(1, JSON.stringify({ type: 'timecode', do: 'source', source: 'mtc', device: 'DAW' }), 1);
  assert.deepEqual(opened, [['DAW', true]]);
  host.message(1, JSON.stringify({ type: 'command', n: 1, command: 'storeEvent', args: { at: 3600.5, do: 'cue', exec: 5, cue: 0 } }), 1);
  host.midi('DAW', quarters([1, 0, 0, 10], 1), 2);
  host.frame(2);
  host.frame(2.02);
  host.midi('DAW', quarters([1, 0, 0, 12], 1), 2.08);
  host.frame(2.1);
  assert.equal(host.engine.state.running[5].cue, 0);
  assert.equal(sent.filter((m) => m.type === 'timecode').at(-1).lock, 'locked');
  assert.ok(sent.some((m) => m.type === 'command' && m.command === 'goto'));
});

const near = (a, b, by = 1.5) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const exec = (p, id) => p.state.show.executors.find((x) => x.id === id);
const events = (p) => p.state.show.timecode.events;
function recorder() {
  const p = player([cue(1, 5)]);
  p.engine.run('removeEvents', { ids: [1] });
  p.ask('record', { on: true });
  p.ask('play');
  return p;
}
// Moves a fader over some seconds, a step every frame
function glide(p, command, args, from, to, seconds) {
  const start = p.now();
  p.go(seconds, (now) => p.run(command, { ...args, value: Math.round((from + ((to - from) * Math.min(1, (now - start) / seconds))) * 100) / 100 }));
}

test('fader moves are recorded as curves and played back, wherever the fader was left', () => {
  const p = recorder();
  p.engine.run('level', { exec: 2, value: 80 });
  p.engine.run('off', { exec: 2, fade: 0 });
  p.go(1);
  p.run('press', { exec: 2, button: 0 });
  p.go(1);
  glide(p, 'fader', { exec: 2 }, 80, 20, 2);
  p.go(0.5); // rests, and goes on
  glide(p, 'fader', { exec: 2 }, 20, 60, 1);
  glide(p, 'master', {}, 100, 50, 1);
  p.go(1.2);
  p.ask('record', { on: false });
  assert.deepEqual(events(p).map((e) => [e.do, e.exec ?? e.of]), [['cue', 2], ['fader', 2], ['fader', 'master']]);
  assert.equal(events(p)[0].level, 80);
  const { points } = events(p)[1];
  assert.ok(points.length <= 8, `${points.length} points`);
  near(points.at(-1)[0], 3.5, 0.1);

  p.engine.run('allOff');
  p.engine.run('level', { exec: 2, value: 0 });
  p.engine.run('master', { value: 100 });
  p.ask('to', { at: 0 });
  p.go(1.5);
  assert.equal(exec(p, 2).level, 80, 'the start brings the fader along');
  p.go(1.5);
  near(exec(p, 2).level, 50);
  p.go(1.25);
  near(exec(p, 2).level, 20);
  p.go(1.75);
  near(exec(p, 2).level, 60);
  near(p.state.master, 75, 4);
  p.go(1);
  assert.equal(p.state.master, 50);
  // jumps: into the middle of a move, which goes on, and past all of them
  p.ask('to', { at: 3 });
  p.go(0.04);
  near(exec(p, 2).level, 50);
  p.go(0.5);
  near(exec(p, 2).level, 35);
  p.ask('to', { at: 30 });
  p.go(0.1);
  assert.deepEqual([exec(p, 2).level, p.state.master], [60, 50]);
  p.engine.run('undo'); // everything off is a step of its own
  p.engine.run('undo');
  assert.equal(events(p).length, 0, 'one step back takes the recording away');
});

test('a fader that starts and stops its executor does so again', () => {
  const p = recorder();
  p.engine.run('level', { exec: 2, value: 0 });
  p.go(1);
  glide(p, 'fader', { exec: 2 }, 0, 100, 1);
  p.go(2);
  glide(p, 'fader', { exec: 2 }, 100, 0, 1);
  p.go(1.2);
  p.ask('record', { on: false });
  assert.deepEqual(events(p).filter((e) => e.do !== 'fader').map((e) => [e.do, e.fade, e.level]), [['cue', 0, undefined], ['off', 0, undefined]]);
  p.engine.run('level', { exec: 2, value: 70 }); // left somewhere else
  p.engine.run('off', { exec: 2, fade: 0 });
  p.ask('to', { at: 0 });
  p.go(1.5);
  assert.equal(p.state.running[2].off, false);
  near(exec(p, 2).level, 50, 3);
  p.go(3.8);
  assert.ok(!p.state.running[2] || p.state.running[2].off);
  assert.equal(exec(p, 2).level, 0);
});

test('a hand takes a fader over, and a new recording takes the place of the old one', () => {
  const move = (at, points, more = { exec: 2 }) => ({ at, do: 'fader', ...more, points });
  const p = player([move(1, [[0, 0], [4, 100]]), move(8, [[2, 40]])]);
  p.ask('play');
  p.go(2);
  near(exec(p, 2).level, 25);
  p.run('fader', { exec: 2, value: 90 });
  p.go(2);
  assert.equal(exec(p, 2).level, 90, 'the hand has it');
  p.go(5);
  near(exec(p, 2).level, 65, 2); // the next one goes on from there
  p.go(2);
  assert.equal(exec(p, 2).level, 40);
  // the middle of the first one anew
  p.ask('to', { at: 0 });
  p.ask('record', { on: true });
  p.go(2);
  glide(p, 'fader', { exec: 2 }, 60, 70, 1);
  p.go(1.2);
  p.ask('record', { on: false });
  [[1, 1, 25], [2, 1, 70], [8, 2, 40]].forEach((want, i) => { const e = events(p)[i]; [e.at, ...e.points.at(-1)].forEach((v, k) => near(v, want[k], [0.1, 0.1, 1][k])); });
});

test('curves go to a file and back, and broken ones are left out', () => {
  const all = [{ at: 1, do: 'fader', of: 'master', points: [[0, 100], [2.5, 0]] }, { at: 2, do: 'fader', exec: 2, points: [[3, 50.5]] }, { ...cue(3, 2, 1), level: 80, fade: 0 }, { at: 4, do: 'off', exec: 2, fade: 0 }];
  const p = player(all);
  const { events: back, wrong } = fromCsv(p.state.show, toCsv(p.state.show));
  assert.deepEqual(wrong, []);
  assert.deepEqual(back, all);
  for (const points of [[], [[1, 200]], [[2, 1], [1, 1]], 'x', [[0]]]) assert.match(p.engine.run('storeEvent', { at: 1, do: 'fader', exec: 2, points }), /not a time or an action/);
  const { id } = events(p)[1];
  p.engine.run('level', { exec: 2, value: 0 });
  p.ask('test', { id });
  p.go(3.1);
  assert.equal(exec(p, 2).level, 50.5, 'it can be tried without the clock');
});

test('presets pressed on fixtures are recorded, with letting go of them, and stay out of the programmer', () => {
  const p = recorder();
  const { show } = p.state;
  const group = show.groups[0];
  const ids = [...group.fixtures];
  const [red, blue] = show.presets.filter((x) => x.type === 'colour' && !x.fixtures);
  const holds = () => events(p).map((e) => [e.do, e.of ?? e.value, e.on, e.ids?.length]);
  p.run('select', { ids, mode: 'only', group: group.id });
  p.go(1);
  p.run('pressPreset', { id: red.id });
  p.go(1);
  p.run('pressPreset', { id: blue.id });
  p.run('set', { attr: 'r', value: 7 }); // by hand, so not recorded
  p.go(1);
  p.run('clear', {});
  p.run('clear', {});
  p.run('bpm', { value: 90 });
  p.go(0.5);
  p.run('bpm', { value: 96 });
  p.go(0.5);
  p.ask('record', { on: false });
  assert.deepEqual(holds(), [['hold', red.id, true, ids.length], ['hold', blue.id, true, ids.length], ['hold', blue.id, false, ids.length], ['bpm', 96, undefined, undefined]]);
  assert.equal(events(p)[0].via[ids[0]], group.id);

  const colour = () => { const { r, g, b } = p.engine.baseValues()[ids[0]]; return [r, g, b].join(); };
  const rest = colour();
  p.engine.run('select', { ids, mode: 'only' });
  p.engine.run('preset', { id: red.id });
  const isRed = colour();
  p.engine.run('clearAll');
  p.ask('to', { at: 0 });
  p.go(1.5);
  assert.equal(colour(), isRed);
  assert.deepEqual(p.state.programmer, {}, 'the programmer is for hands');
  // a new fixture in the group is in the event, and on the lights
  const extra = show.fixtures.find((f) => !ids.includes(f.id) && f.attrs.includes('r')).id;
  p.engine.run('setGroup', { id: group.id, fixtures: [...ids, extra] });
  assert.ok(events(p)[0].ids.includes(extra) && p.state.played[extra]);
  p.engine.run('patchNumber', { id: extra, to: 900 });
  assert.ok(events(p)[0].ids.includes(900) && p.state.played[900]);
  const { events: back, wrong } = fromCsv(show, toCsv(show));
  assert.deepEqual([wrong, back.map((e) => [e.do, e.of, e.on, e.ids, e.via])], [[], events(p).map((e) => [e.do, e.of, e.on, e.ids, e.via])]);
  p.go(2);
  assert.deepEqual(p.state.played, {});
  assert.equal(colour(), rest);
  p.ask('to', { at: 1.5 }); // back to where it is red
  p.go(0.1);
  assert.equal(p.state.played[ids[0]].r.p, red.id);
  p.ask('pause');
  p.engine.run('clear');
  assert.deepEqual(p.state.played, {}, 'Clear takes it away');
});
