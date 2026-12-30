import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine/engine.js';
import { demoShow } from '../src/engine/demo.js';
import { darkIn, darkText } from '../src/engine/dark.js';
import { nextList } from '../src/engine/desk.js';
import { libraryOptions } from '../src/library.js';
import { search } from '../src/search.js';

test('what is stored without a dimmer is counted', () => {
  const { state } = createEngine(demoShow(), { now: () => 0 });
  const colour = { r: { v: 255 } };
  assert.equal(darkIn(state.show, [{ 1: colour, 2: colour }]), 2);
  assert.equal(darkIn(state.show, [{ 1: { ...colour, dim: { v: 50 } }, 2: { ...colour, fxDim: {} } }]), 0);
  assert.equal(darkIn(state.show, [{ 1: { dim: { v: 50 } } }, { 1: colour }]), 0); // the cue before has it
  assert.equal(darkIn(state.show, [{ 1: { fxDim: null } }]), 0); // only gives something back
  assert.equal(darkText(state.show, [{ 1: { dim: { v: 50 } } }]), '');
});

test('everything off can be undone, and done again', () => {
  let at = 100;
  const { state, run, output } = createEngine(demoShow(), { now: () => at });
  assert.equal(run('allOff'), undefined);
  assert.equal(state.canUndo, false); // nothing ran
  run('go', { exec: 2 });
  run('go', { exec: 2 });
  at += 60;
  const light = JSON.stringify(output(at).out[1]);
  run('allOff');
  at += 60;
  output(at);
  assert.equal(state.past.at(-1).text, 'stopped everything');
  run('go', { exec: 3 }); // what was started since stays
  run('undo');
  assert.equal(state.running[2].cue, 1);
  assert.equal(state.running[2].off, false);
  assert.equal(state.running[3].off, false);
  run('off', { exec: 3, fade: 0 });
  at += 60;
  assert.equal(JSON.stringify(output(at).out[1]), light);
  run('redo');
  assert.equal(state.running[2].off, true);
  run('undo');
  assert.equal(state.running[2].off, false);
});

test('Space goes on with the cue list that was started last', () => {
  const { state, run } = createEngine(demoShow(), { now: () => 0 });
  assert.equal(nextList(state), undefined);
  const lists = state.show.executors.filter((x) => x.cues.length > 1).map((x) => x.id);
  run('go', { exec: lists[1] });
  assert.equal(nextList(state).id, lists[1]);
  run('go', { exec: lists[0] });
  run('go', { exec: state.show.executors.find((x) => x.cues.length === 1).id });
  assert.equal(nextList(state).id, lists[0]);
});

test('a maker is found by what people call it, and before a model with the same letters', () => {
  const makers = (text) => search(libraryOptions, text).map((o) => o.maker);
  assert.ok(makers('adj').length > 100);
  assert.equal(makers('adj')[0], 'American DJ');
  assert.equal(makers('robe')[0], 'Robe');
  assert.ok(makers('robe').lastIndexOf('Robe') < makers('robe').findIndex((m) => m === 'American DJ' || m === 'Martin'));
  assert.equal(makers('american dj mega').length, makers('adj mega').length);
  assert.ok(makers('strobe').length > 10);
  assert.equal(search(libraryOptions, '').length, libraryOptions.length);
  assert.equal(search(libraryOptions, 'xyzzy').length, 0);
});
