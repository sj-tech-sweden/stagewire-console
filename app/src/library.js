// Fixture types to choose from, made from QLC+'s library by engine/make_library.py.
import { typeName } from './engine/patch.js';
import rows from './library.json';

// Search options for every fixture. The value is its row.
export const libraryOptions = rows.map(([maker, model, kind], value) => ({ label: typeName({ maker, model }), caption: kind, value }));

// Its modes, as types that the patch can take
export const libraryModes = (row) => {
  const [maker, model, , modes, channels] = rows[row];
  return modes.map(([mode, order, pixels]) => ({ maker, model, mode, channels: order.map((i) => [...channels[i]]), ...(pixels ? { pixels } : {}) }));
};
