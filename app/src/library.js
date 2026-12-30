// Fixture types to choose from, made from QLC+'s library by engine/make-library.js.
import { rangesOf, restOf } from './engine/channels.js';
import { attrsOf, pixelsOf, readType, typeName } from './engine/patch.js';
import rows from './library.json' with { type: 'json' };

// Search options for every fixture. The value is its row.
export const libraryOptions = rows.map(([maker, model, kind], value) => ({ label: typeName({ maker, model }), caption: kind, maker, model, value }));

export const libraryRow = (row) => ({ maker: rows[row][0], model: rows[row][1] });

// Ranges are most of what the library has to say, so they are kept as text: where the channel rests, and then a
// line for each range with where it starts, where it ends unless the next one starts there, its colour and its name.
export function pack([name, role, how]) {
  const ranges = rangesOf(how);
  if (!ranges.length) return [name, role, ...(how === undefined ? [] : [how])];
  return [name, role, [restOf(how) || '', ...ranges.map(([from, to, text, colour], i) => (
    `${from}${to === (ranges[i + 1]?.[0] ?? 256) - 1 ? '' : `-${to}`}${colour ?? ''} ${text}`))].join('\n')];
}
export function unpack([name, role, how]) {
  if (typeof how !== 'string') return how === undefined ? [name, role] : [name, role, how];
  const [rest, ...lines] = how.split('\n');
  const read = lines.map((line) => line.match(/^(\d+)(?:-(\d+))?(#[#/0-9a-f]+)? (.*)$/));
  const ranges = read.map(([, from, to, colour, text], i) => [Number(from), Number(to ?? (read[i + 1]?.[1] ?? 256) - 1), text, ...(colour ? [colour] : [])]);
  return [name, role, { ...(rest ? { rest: Number(rest) } : {}), ranges }];
}

// Its modes, as types that the patch can take
export const libraryModes = (row) => {
  const [maker, model, , modes, channels, range] = rows[row];
  return modes.map(([mode, order, more]) => ({ maker, model, mode, channels: order.map((i) => unpack(channels[i])), ...(range.some(Boolean) ? { range } : {}), ...more }));
};

// How the library has a type that somebody changed: the mode with the same name, or else the only one with as
// many channels. Null when it has none, as for a fixture that somebody made.
const tidy = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
let places; // where each fixture is in the library
export function libraryType({ maker, model, mode, channels }) {
  places ??= new Map(rows.map((r, i) => [`${tidy(r[0])}|${tidy(r[1])}`, i]));
  const row = places.get(`${tidy(maker)}|${tidy(model)}`);
  if (row === undefined) return null;
  const modes = libraryModes(row);
  const alike = modes.filter((m) => m.channels.length === channels.length);
  return modes.find((m) => tidy(m.mode) === tidy(mode)) ?? (alike.length === 1 ? alike[0] : null);
}

// A newer library knows more: what channel values mean, how cells sit, and what the parts of a channel do.
// The types of a show that are still the way an older one had them, with what is known now.
const plain = ({ channels, range, pixels, grid, cells }) => JSON.stringify([channels, range ?? null, pixels ?? 1, grid ?? null, cells ?? null]);
export function newerTypes(types) {
  const names = (type) => JSON.stringify(type.channels.map(([name]) => name));
  return types.flatMap((type) => {
    if (type.own) return [];
    const row = rows.findIndex(([maker, model]) => maker === type.maker && model === type.model);
    const same = row >= 0 && libraryModes(row).find((m) => m.mode === type.mode && names(m) === names(type));
    if (!same) return [];
    const next = readType({ ...same, own: false });
    return plain(next) === plain(type) ? [] : [{ id: type.id, ...next }];
  });
}
export function withLibrary(show) {
  const newer = newerTypes(show.types);
  if (!newer.length) return show;
  const types = show.types.map((type) => newer.find((t) => t.id === type.id) ?? type);
  const fixtures = show.fixtures.map((f) => {
    const type = newer.find((t) => t.id === f.type);
    return type ? { ...f, attrs: attrsOf(type.channels), pixels: pixelsOf(type), grid: type.grid } : f;
  });
  return { ...show, types, fixtures };
}
