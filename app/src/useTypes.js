// The fixture type that is open in the editor: a fixture with its modes.
import { ref } from 'vue';
import { fillCells, modeOf, newRow } from './typeDraft.js';
import { typesFrom } from './qxf.js';
import { say, state } from './useConsole.js';

// { maker, model, modes, at, gone, notes, fixture, done }. `at` is the mode that is shown, `gone` the ids of
// modes that were deleted, `fixture` the number of a fixture to try it on, `done` gets the type that was saved.
export const draft = ref(null);

// The other modes that this show has of the same fixture. Those from the library are left alone.
export const modesInShow = (type) => state.show.types.filter((t) => t.maker === type.maker && t.model === type.model);

export function newType(model, done) {
  const mode = { mode: '', grid: { cols: 1, rows: 1 }, rows: [newRow('dim')] };
  fillCells(mode, ['r', 'g', 'b']);
  draft.value = { maker: '', model, modes: [mode], at: 0, gone: [], notes: [], done };
}
export function editType(type, { fixture, done } = {}) {
  const types = modesInShow(type).filter((t) => t.own || t.id === type.id);
  draft.value = { maker: type.maker, model: type.model, modes: types.map(modeOf), at: types.findIndex((t) => t.id === type.id), gone: [], notes: [], fixture, done };
}
export async function openTypeFile(file, done) {
  try {
    const { types, notes } = typesFrom(await file.text());
    draft.value = { maker: types[0].maker, model: types[0].model, modes: types.map(modeOf), at: 0, gone: [], notes, file: file.name, done };
  } catch (e) {
    say(`"${file.name}" could not be read. ${e.message}`, true);
  }
}
