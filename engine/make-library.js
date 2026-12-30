// Makes the screen's fixture library, app/src/library.json, from QLC+'s fixture library, which it downloads at a fixed commit.
//
//   node engine/make-library.js
//
// One line per fixture: [maker, model, kind, [[mode, [channel, ...], more], ...], [[channel name, role, how], ...],
// [pan, tilt, zoom from, zoom to]]. `more` has pixels, how many parts light up by themselves, and where
// they need it a grid and cells (app/src/engine/cells.js), and a range of its own when the mode has one.
// Role and how are explained in app/src/qxf.js,
// and app/src/library.js packs the ranges. The last list has degrees, 0 when unknown.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pack } from '../app/src/library.js';
import { readFixture } from '../app/src/qxf.js';

const REPO = 'https://github.com/mcallegari/qlcplus';
const COMMIT = '0f5f612ac4554ba28796cd5d00d43af1b0288d2d'; // a newer one has more fixtures

const checkout = fileURLToPath(new URL('./qlcplus', import.meta.url));
const git = (...args) => execFileSync('git', args, { stdio: 'inherit' });
if (!existsSync(checkout)) git('clone', '--filter=blob:none', '--no-checkout', REPO, checkout);
git('-C', checkout, 'sparse-checkout', 'set', 'resources/fixtures');
git('-C', checkout, 'checkout', '--quiet', COMMIT);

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
