// The fixture type that is open in the editor, a fixture with its modes, and My fixtures: the ones that are
// kept on this computer for every show (engine/fixtures.js).
import { ref } from 'vue';
import { createFixtures, fixtureKey } from './engine/fixtures.js';
import { fillCells, modeOf, newRow } from './typeDraft.js';
import { typesFrom } from './qxf.js';
import { ask, hosted, ownFixtures } from './link.js';
import { say, state } from './useConsole.js';

// { maker, model, weight, power, modes, at, gone, notes, fixture, done, from, was }. `at` is the mode that is
// shown, `gone` the modes that were deleted, `fixture` the number of a fixture to try it on, `done` gets the
// type that was saved. `from` is where it was opened, 'show' or 'own', and `was` its key then.
export const draft = ref(null);

// ── My fixtures ──
const SAVED = 'stagewire-console.fixtures.v1';
export const ownOf = (type) => ownFixtures.value.find((f) => fixtureKey(f) === fixtureKey(type));
let alone; // the version to click around in keeps them in the browser
if (!hosted) {
  let saved = '';
  try { saved = localStorage.getItem(SAVED) ?? ''; } catch { /* not allowed */ }
  alone = createFixtures(saved, {
    save(text) { try { localStorage.setItem(SAVED, text); } catch { /* full or not allowed */ } },
    tell({ list }) { ownFixtures.value = [...list]; },
  });
  ownFixtures.value = alone.status().list;
}
const change = (message) => {
  if (!alone) return ask('fixtures', JSON.parse(JSON.stringify(message)));
  const problem = alone.ask(JSON.parse(JSON.stringify(message)));
  if (problem) say(problem, true);
};
export const keepOwn = (fixture, was) => change({ do: 'save', fixture, was });
export const removeOwn = (fixture) => change({ do: 'remove', key: fixtureKey(fixture) });

// The other modes that this show has of the same fixture. Those from the library are left alone.
export const modesInShow = (type) => state.show.types.filter((t) => t.maker === type.maker && t.model === type.model);
// What was made for this show and is not in My fixtures, as from a show of another computer
export function onlyInShow() {
  const found = new Map();
  for (const t of state.show.types ?? []) if (t.own && !ownOf(t)) found.set(fixtureKey(t), { maker: t.maker, model: t.model, types: modesInShow(t).filter((m) => m.own) });
  return [...found.values()];
}

// ── The editor ──
const open = (from, { maker, model, weight = null, power = null }, types, more = {}) => {
  draft.value = {
    maker, model, weight, power, at: 0, gone: [], notes: [], from, was: types.length ? fixtureKey({ maker, model }) : '',
    modes: types.map((t) => ({ ...modeOf(t), was: t.mode ?? '' })), ...more,
  };
};
export function newType(model, done, from = 'show') {
  const mode = { mode: '', grid: { cols: 1, rows: 1 }, rows: [newRow('dim')] };
  fillCells(mode, ['r', 'g', 'b']);
  open(from, { maker: '', model }, [], { modes: [mode], done });
}
export function editType(type, { fixture, done } = {}) {
  const types = modesInShow(type).filter((t) => t.own || t.id === type.id);
  const { weight, power } = ownOf(type) ?? {};
  open('show', { maker: type.maker, model: type.model, weight, power }, types, { at: types.findIndex((t) => t.id === type.id), fixture, done });
}
export const editOwn = (fixture, done) => open('own', fixture, fixture.types, { done });
export async function openTypeFile(file, done, from = 'show') {
  try {
    const { types, notes, weight, power } = typesFrom(await file.text());
    open(from, { maker: types[0].maker, model: types[0].model, weight, power }, types, { notes, file: file.name, done, was: '' });
  } catch (e) {
    say(`"${file.name}" could not be read. ${e.message}`, true);
  }
}
