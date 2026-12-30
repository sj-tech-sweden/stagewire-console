// Makes one script of all tests, in the same way as the rules are made into host.js: build.mjs <folder>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const NOT_HERE = [
  // These read files, which the program never does by itself
  'every command that can be undone has a name', 'the library has only known roles, and every mode has channels', 'pixels come from the library, or from how often the colours come back',
  // These are about QLC+ files and pasted tables, which only the screen reads
  'every type of the library fits', 'a QLC+ file comes back the same, with its modes, cells and ranges', 'a file of our own can be read by QLC+, and says what it could not hold',
  'files with mistakes are refused or explained', 'the tables of a manual can be pasted as they are, with every mode', 'ranges and their colours come through a file and a list from a manual',
];

const here = path.dirname(fileURLToPath(import.meta.url));
const tests = path.dirname(here);
const out = path.resolve(process.argv[2]);
const files = fs.readdirSync(tests).filter((name) => name.endsWith('.test.js') && name !== 'old-js.test.js');
const start = path.join(out, 'start.js');
fs.writeFileSync(start, ['../src/engine/old-js.js', ...files].map((name) => `import ${JSON.stringify(path.join(tests, name))};\n`).join(''));

await build({
  configFile: false,
  root: path.dirname(tests),
  logLevel: 'error',
  resolve: { alias: { 'node:test': `${here}/test.js`, 'node:assert/strict': `${here}/assert.js`, 'node:crypto': `${here}/crypto.js`, 'node:fs': `${here}/files.js` } },
  plugins: [{
    name: 'tests',
    transform: (code, id) => (id.endsWith('.test.js') ? code.replaceAll('import.meta.url', "''") : null),
  }],
  build: { target: 'es2016', minify: false, emptyOutDir: false, outDir: out, lib: { entry: start, name: 'Tests', formats: ['iife'], fileName: () => 'tests.js' } },
});
fs.writeFileSync(path.join(out, 'skip.json'), JSON.stringify(NOT_HERE));
