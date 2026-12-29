import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeLayouts, moveLine, readLayouts, removeWindow, splitWindow, standardLayouts, swapWindows, windows } from '../src/layout.js';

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
