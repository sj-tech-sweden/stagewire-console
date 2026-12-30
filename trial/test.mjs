// Runs the test of the real console program (engine/console/test.cjs) on the trial, all but the timecode in sound,
// which is not in it.   node trial/test.mjs [program to run engine.mjs with, this Node by default]
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
let test = fs.readFileSync(path.join(here, '../engine/console/test.cjs'), 'utf8').replaceAll('\r\n', '\n');
const change = (from, to) => { assert.equal(test.split(from).length, 2, `not once in test.cjs: ${from}`); test = test.replace(from, () => to); };
const start = '  // Timecode in the sound: it runs the timeline';
const end = '  // StageWire: signing in, the rig, and light for its 3D view';
assert.ok(test.includes(start) && test.includes(end));
test = test.slice(0, test.indexOf(start)) + test.slice(test.indexOf(end));
change("spawn(binary, ['--port'", `spawn(binary, [${JSON.stringify(path.join(here, 'engine.mjs'))}, '--port'`);
// What played only goes on twice until the console has run for 30 seconds (SAFE_AFTER in host.js). The real test takes
// that long by itself, and without the timecode it is sometimes just too short.
change('  // It stops by accident: what played goes on', '  await wait(15000);\n  // It stops by accident: what played goes on');
fs.mkdirSync(path.join(here, 'build'), { recursive: true });
const file = path.join(here, 'build', 'test.cjs'); // as deep as the original, for its own requires
fs.writeFileSync(file, test);
const { status } = spawnSync(process.execPath, [file, process.argv[2] ?? process.execPath, path.join(here, '../app/dist')], { stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
process.exit(status ?? 1);
