import test from 'node:test';
import assert from 'node:assert/strict';
import { clockOf, dayTime, mergeLayouts, moveLine, readLayouts, removeWindow, splitWindow, standardLayouts, swapWindows, windows } from '../src/layout.js';

const kinds = (layout) => [...windows(layout.root)].map((w) => w.kind);
const sizes = (node) => node.children.map((c) => Math.round(c.size));

test('split, remove and swap keep a tidy tree', () => {
  const [busk] = standardLayouts();
  assert.deepEqual(kinds(busk), ['groups', 'stage', 'presets', 'values', 'faders']);
  const stage = [...windows(busk.root)][1];
  splitWindow(busk, stage.id, 'row', 'effect');
  assert.deepEqual(kinds(busk), ['groups', 'stage', 'effect', 'presets', 'values', 'faders']);
  assert.deepEqual(sizes(busk.root.children[0]), [12, 29, 29, 30], 'it joins the row it is in');
  const effect = [...windows(busk.root)][2];
  splitWindow(busk, effect.id, 'column', 'gobo');
  assert.equal(busk.root.children[0].children[2].dir, 'column');
  removeWindow(busk, [...windows(busk.root)].find((w) => w.kind === 'gobo').id);
  assert.equal(busk.root.children[0].children[2].kind, 'effect');
  const [first, , , , last] = windows(busk.root);
  swapWindows(busk, first.id, last.id);
  assert.equal(kinds(busk)[0], 'values');
});

test('the last window stays, and lines leave room on both sides', () => {
  const [busk] = standardLayouts();
  while (kinds(busk).length > 1) removeWindow(busk, [...windows(busk.root)][0].id);
  removeWindow(busk, busk.root.id);
  assert.deepEqual(kinds(busk), ['faders']);
  const [other] = standardLayouts();
  moveLine(other.root, 0, -5);
  assert.ok(other.root.children[0].size >= 7.9);
  moveLine(other.root, 0, 5);
  assert.ok(other.root.children[1].size > 0);
});

test('saved layouts are checked before use', () => {
  const list = standardLayouts();
  assert.equal(readLayouts(JSON.stringify(list)).length, list.length);
  list[0].root.children[1].kind = 'something else';
  assert.equal(readLayouts(JSON.stringify(list)).length, list.length - 1);
  assert.equal(readLayouts('nonsense'), null);
  assert.equal(readLayouts(null), null);
});

test('two windows can change the list without losing what the other one did', () => {
  const list = standardLayouts();
  const mine = { ...list[0], name: 'Mine' };
  const theirs = [...list, { ...list[1], id: 'new', name: 'Theirs' }];
  assert.deepEqual(mergeLayouts(theirs, mine).map((l) => l.name), ['Mine', ...theirs.slice(1).map((l) => l.name)]);
  // and one that is new here, or that they deleted, stays
  assert.equal(mergeLayouts(list, theirs.at(-1)).at(-1).name, 'Theirs');
});

test('every clock has its own choices, which move along and are kept', () => {
  const [busk] = standardLayouts();
  const [groups, stage] = windows(busk.root);
  splitWindow(busk, groups.id, 'column', 'clock');
  splitWindow(busk, stage.id, 'column', 'clock');
  const clocks = () => [...windows(busk.root)].filter((w) => w.kind === 'clock');
  assert.deepEqual(clockOf(clocks()[0]), { shows: 'day', half: false, seconds: true });
  clocks()[1].clock = { shows: 'timecode', half: false, seconds: true };
  assert.deepEqual(clocks().map((w) => clockOf(w).shows), ['day', 'timecode']);
  swapWindows(busk, clocks()[0].id, clocks()[1].id);
  assert.deepEqual(clocks().map((w) => clockOf(w).shows), ['timecode', 'day']);
  const [again] = readLayouts(JSON.stringify([busk]));
  assert.deepEqual([...windows(again.root)].filter((w) => w.kind === 'clock').map((w) => clockOf(w).shows), ['timecode', 'day']);
  // choices from another version
  assert.deepEqual(clockOf({ clock: { shows: 'moon', half: 3 } }), { shows: 'day', half: false, seconds: true });
});

test('the time of day in 24 and in 12 hours', () => {
  const at = (h, m = 5, s = 9) => new Date(2026, 0, 1, h, m, s);
  assert.deepEqual(dayTime(at(20), { half: false, seconds: true }), { time: '20:05:09', half: '' });
  assert.deepEqual(dayTime(at(0), { half: false, seconds: false }), { time: '00:05', half: '' });
  assert.deepEqual(dayTime(at(0), { half: true, seconds: false }), { time: '12:05', half: 'AM' });
  assert.deepEqual(dayTime(at(12), { half: true, seconds: true }), { time: '12:05:09', half: 'PM' });
  assert.deepEqual(dayTime(at(20), { half: true, seconds: true }), { time: '8:05:09', half: 'PM' });
});
