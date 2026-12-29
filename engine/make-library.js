// Makes the screen's fixture library, app/src/library.json, from the QLC+ checkout that test.py fetched.
//
//   node engine/make-library.js
//
// One line per fixture: [maker, model, kind, [[mode, [channel, ...], more], ...], [[channel name, role, how], ...],
// [pan, tilt, zoom from, zoom to]]. `more` has pixels, how many parts light up by themselves, and where
// they need it a grid and cells (app/src/engine/cells.js), and a range of its own when the mode has one.
// Role and how are explained in app/src/qxf.js,
// and app/src/library.js packs the ranges. The last list has degrees, 0 when unknown.

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { pack } from '../app/src/library.js';
import { readFixture } from '../app/src/qxf.js';

const from = new URL('./qlcplus/resources/fixtures/', import.meta.url);
const out = new URL('../app/src/library.json', import.meta.url);
const rows = [];
for (const maker of readdirSync(from, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
  for (const file of readdirSync(new URL(`${encodeURIComponent(maker)}/`, from)).filter((f) => f.endsWith('.qxf')).sort()) {
    const f = readFixture(readFileSync(new URL(`${encodeURIComponent(maker)}/${encodeURIComponent(file)}`, from), 'utf8'));
    const modes = f.modes.map(({ name, order, more }) => [name, order, ...(Object.keys(more).length ? [more] : [])]);
    if (modes.length) rows.push([f.maker, f.model, f.kind, modes, f.channels.map(pack), f.range]);
  }
}
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
rows.sort((a, b) => order(a[0].toLowerCase(), b[0].toLowerCase()) || order(a[1].toLowerCase(), b[1].toLowerCase()));
writeFileSync(out, `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
console.log(`${rows.length} fixtures, ${Math.floor(statSync(out).size / 1024)} kB`);
