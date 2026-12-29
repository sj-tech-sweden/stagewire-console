// Fixture types to choose from, made from QLC+'s library by engine/make-library.js.
import { pixelsOf, typeName } from './engine/patch.js';
import rows from './library.json' with { type: 'json' };

// Search options for every fixture. The value is its row.
export const libraryOptions = rows.map(([maker, model, kind], value) => ({ label: typeName({ maker, model }), caption: kind, value }));

export const libraryRow = (row) => ({ maker: rows[row][0], model: rows[row][1] });

// Its modes, as types that the patch can take
export const libraryModes = (row) => {
  const [maker, model, , modes, channels, range] = rows[row];
  return modes.map(([mode, order, more]) => ({ maker, model, mode, channels: order.map((i) => [...channels[i]]), ...(range.some(Boolean) ? { range } : {}), ...more }));
};

// Shows from before the library knew what channel values mean, or how cells sit, get that for the types they use.
export function withLibrary(show) {
  const roles = (type) => type.channels.map(([, role]) => role).join();
  const old = (type) => !type.own && !type.grid && !type.cells && (type.pixels > 1 || !(type.range || type.channels.some((c) => c.length > 2)));
  const known = (type) => {
    if (!old(type)) return type;
    const row = rows.findIndex(([maker, model]) => maker === type.maker && model === type.model);
    const same = row >= 0 && libraryModes(row).find((m) => m.mode === type.mode && roles(m) === roles(type));
    return same ? { ...type, ...same } : type;
  };
  const types = show.types.map(known);
  const fixtures = show.fixtures.map((f) => {
    const type = types.find((t) => t.id === f.type);
    return type === show.types.find((t) => t.id === f.type) ? f : { ...f, pixels: pixelsOf(type), grid: type.grid };
  });
  return { ...show, types, fixtures };
}
