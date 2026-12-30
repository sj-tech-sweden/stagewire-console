// Writes the shows that the trial is measured with: the demo show, and LED bars of 8 pixels in it with
// one cue list that fades their colour.   node trial/bench/shows.mjs <folder>
import fs from 'node:fs';
import path from 'node:path';
import '../../app/src/engine/old-js.js';
import { demoShow } from '../../app/src/engine/demo.js';
import { attrsOf, inARow, kindOf, pixelsOf } from '../../app/src/engine/patch.js';

const folder = process.argv[2];
fs.mkdirSync(folder, { recursive: true });
fs.writeFileSync(path.join(folder, 'demo.json'), JSON.stringify(demoShow()));

for (const count of [20, 60, 120]) {
  const show = demoShow();
  const type = show.types[3];
  const patched = inARow({ universe: 10, address: 1 }, Array(count).fill(type.channels.length));
  const ids = patched.map((place, i) => {
    const fixture = { id: 1001 + i, name: `Bar ${i + 1}`, place: 'Low truss', pos: [(i % 20) - 10, -2, 1 + Math.floor(i / 20)], type: 4, attrs: attrsOf(type.channels), pixels: pixelsOf(type), ...place };
    show.fixtures.push({ ...fixture, kind: kindOf(fixture.attrs, fixture.pos) });
    return fixture.id;
  });
  const id = (kind, name) => show.presets.find((p) => p.type === kind && p.name === name).id;
  const colour = (name) => Object.fromEntries(ids.map((f) => [f, { dimmer: { p: id('dimmer', 'Full') }, ...Object.fromEntries(['r', 'g', 'b'].map((c) => [c, { p: id('colour', name) }])) }]));
  Object.assign(show.executors[7], { name: 'Bars', level: 100, cues: [{ no: 1, name: 'Blue', fade: 0, values: colour('Blue') }, { no: 2, name: 'Amber', fade: 600, values: colour('Amber') }] });
  fs.writeFileSync(path.join(folder, `bars${count}.json`), JSON.stringify(show));
}
