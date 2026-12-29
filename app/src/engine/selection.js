// The selection is a row: the fixtures in the order they were picked. These put a row in another order, take a
// part of it, and say how far along each place is, for a value that is spread over it.

export const ORDERS = { x: 'From left to right on the stage', id: 'By number', back: 'The other way round', middle: 'From the middle out', random: 'Random' };

// `seed` makes a random order the same in every engine. Without one it follows from the row itself.
export function inOrder(how, ids, show, seed) {
  if (how === 'back') return [...ids].reverse();
  if (how === 'random') return shuffled(ids, seed ?? ids.reduce((sum, id) => sum * 31 + id, 7));
  const pos = (id) => show.fixtures.find((f) => f.id === id)?.pos[0] ?? 0;
  const middle = (ids.length - 1) / 2;
  // Never two that are equal, because not every engine keeps those as they were
  const sort = {
    id: (a, b) => a.id - b.id,
    x: (a, b) => a.x - b.x || a.id - b.id,
    middle: (a, b) => Math.abs(a.at - middle) - Math.abs(b.at - middle) || a.at - b.at,
  }[how];
  return ids.map((id, at) => ({ id, at, x: pos(id) })).sort(sort).map((one) => one.id);
}
function shuffled(ids, seed) {
  const out = [...ids];
  if (out.length < 2) return out;
  let at = seed >>> 0;
  while (out.join() === ids.join()) { // something has to happen
    for (let i = out.length - 1; i > 0; i--) {
      at = (Math.imul(at, 1664525) + 1013904223) >>> 0;
      const k = Math.floor((at / 4294967296) * (i + 1));
      [out[i], out[k]] = [out[k], out[i]];
    }
  }
  return out;
}

// A part of a row: `split` parts, every so many fixtures, or in blocks next to each other. `at` counts from 0.
export const takePart = ({ ids, split, block, at }) => ids.filter((_, i) => (block ? Math.floor((i * split) / ids.length) : i % split) === at);
// The part that is selected now, or null when something else was selected since. Its order may have changed.
export function partOf({ part, selection }) {
  if (!part) return null;
  const ids = takePart(part);
  return ids.length === selection.length && ids.every((id) => selection.includes(id)) ? part : null;
}

// What an encoder does to a row while spreading is on
export const FANS = {
  end: 'The first stays, the last moves most',
  ends: 'The middle stays, the ends move apart',
  middle: 'The middle stays, both ends move the same way',
};
// How far each of n places goes along
export function sharesOf(n, fan) {
  const line = Array.from({ length: n }, (_, i) => (n > 1 ? i / (n - 1) : 1));
  if (fan === 'end') return line;
  if (fan === 'ends') return line.map((t) => (n > 1 ? t * 2 - 1 : 1));
  const far = (n - 1) / 2;
  const least = n % 2 ? 0 : 0.5; // an even row has two in the middle
  return line.map((_, i) => (far > least ? (Math.abs(i - far) - least) / (far - least) : 1));
}
