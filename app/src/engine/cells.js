// A fixture can have cells: parts that light up by themselves, as on an LED bar or a matrix. In the
// engine and in effects they are called pixels, counted in the order they have in the fixture.
//
// A type says how they sit: `grid` is { cols, rows, byColumn, snake, right, bottom }, seen from the front.
// The first one is top left, or to the right or at the bottom. They go row by row, or column by
// column, and with `snake` every other row goes back. Without a grid they are in one row.
// Which cell a channel belongs to follows from how often its role comes back. `cells` says it for
// types where that does not work: for every channel its cell, or null when it is for the whole fixture.

import { coarseOf } from './channels.js';

export const LIGHT = ['r', 'g', 'b', 'w', 'a', 'uv', 'lime', 'indigo', 'c', 'm', 'y'];
const LIT = ['dim', ...LIGHT];
export const givesLight = (role) => LIT.includes(coarseOf(role)); // or is the fine half of one that does

// The cell of every channel, as far as the roles tell. Dimmers for each cell can have one for all in front.
export function guessCells(channels, pixels) {
  if (pixels < 2) return channels.map(() => null);
  const count = (role) => channels.filter(([, r]) => r === role).length;
  const seen = {};
  const dims = count('dim');
  return channels.map(([, own]) => {
    const nth = seen[own] ?? 0;
    seen[own] = nth + 1;
    const role = coarseOf(own);
    let at = null;
    if (role === 'dim') at = dims >= pixels ? nth - (dims - pixels) : null;
    else if (LIGHT.includes(role)) at = count(own) >= pixels ? nth : null;
    return at !== null && at >= 0 && at < pixels ? at : null;
  });
}
export const cellsOf = (type, pixels) => type.cells ?? guessCells(type.channels, pixels);

// How many cells: only the ones that give light count.
export function countCells({ channels, cells }) {
  const lit = new Set(cells.filter((cell, i) => cell !== null && LIT.includes(channels[i][1])));
  return Math.max(1, lit.size);
}

// Without what the console finds out by itself: cells that the roles tell, and a grid that is a plain row.
// Cells are counted from 0 without gaps.
export function tidyCells({ cells, grid, pixels, ...type }) {
  const out = { ...type };
  let count = pixels;
  if (cells) {
    const lit = [...new Set(cells.filter((cell, i) => cell !== null && LIT.includes(type.channels[i][1])))].sort((a, b) => a - b);
    const next = cells.map((cell) => (cell !== null && lit.length > 1 && lit.includes(cell) ? lit.indexOf(cell) : null));
    count = Math.max(1, lit.length);
    const guessed = guessCells(type.channels, count);
    const matters = (i) => givesLight(type.channels[i][1]);
    if (count > 1 && next.some((cell, i) => matters(i) && cell !== guessed[i])) out.cells = next;
  }
  if (count !== undefined) out.pixels = count;
  const fits = grid && count > 1 && grid.cols * grid.rows === count;
  if (fits && (grid.rows > 1 || grid.right)) {
    out.grid = { cols: grid.cols, rows: grid.rows };
    for (const key of ['byColumn', 'snake', 'right', 'bottom']) if (grid[key]) out.grid[key] = true;
  }
  return out;
}

// Where cell k sits, as [column, row] from the top left corner
export function placeInGrid({ cols, rows, byColumn, snake, right, bottom }, k) {
  const long = byColumn ? rows : cols;
  const line = Math.floor(k / long);
  const along = snake && line % 2 ? long - 1 - (k % long) : k % long;
  const [col, row] = byColumn ? [line, along] : [along, line];
  return [right ? cols - 1 - col : col, bottom ? rows - 1 - row : row];
}
export const gridOf = ({ grid, pixels = 1 }) => grid ?? { cols: pixels, rows: 1 };

// The same for a fixture in the rig, as it hangs: turned around, or upside down.
export function spotOf(fixture, k) {
  const grid = gridOf(fixture);
  const [col, row] = placeInGrid(grid, k);
  return [fixture.flip ? grid.cols - 1 - col : col, fixture.flipY ? grid.rows - 1 - row : row];
}
