import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine/engine.js';
import { emptyShow } from '../src/engine/show.js';
import { applyEffects, newEffect, placesOf } from '../src/engine/effects.js';
import { placeInGrid, spotOf, tidyCells } from '../src/engine/cells.js';
import { dmxOf, levelsOf } from '../src/engine/dmx.js';
import { pixelsOf, TRY_FOR } from '../src/engine/patch.js';
import { libraryModes, libraryOptions, libraryType, withLibrary } from '../src/library.js';
import { readXml, typesFrom, writeFixture } from '../src/qxf.js';
import { addFine, cellCount, fillCells, gridProblem, lightUp, modeOf, newRow, readList, readModes, roleFrom, typeOfMode } from '../src/typeDraft.js';

const order = (grid) => {
  const out = Array.from({ length: grid.rows }, () => []);
  for (let k = 0; k < grid.cols * grid.rows; k++) { const [col, row] = placeInGrid(grid, k); out[row][col] = k + 1; }
  return out.map((row) => row.join(' '));
};
const matrix = (cols, rows, kind = ['r', 'g', 'b'], more = {}) => {
  const mode = { mode: 'Pixel', grid: { cols, rows, ...more }, rows: [newRow('dim'), newRow('strobe')] };
  fillCells(mode, kind);
  return typeOfMode({ maker: 'Own', model: 'Matrix' }, mode);
};
const words = (list) => list.map((r) => `${r.role}${r.cell === null ? '' : r.cell + 1}`).join(' ');

test('cells are counted row by row or column by column, back and forth, from any corner', () => {
  assert.deepEqual(order({ cols: 3, rows: 2 }), ['1 2 3', '4 5 6']);
  assert.deepEqual(order({ cols: 3, rows: 2, snake: true }), ['1 2 3', '6 5 4']);
  assert.deepEqual(order({ cols: 3, rows: 2, byColumn: true }), ['1 3 5', '2 4 6']);
  assert.deepEqual(order({ cols: 3, rows: 2, byColumn: true, snake: true }), ['1 4 5', '2 3 6']);
  assert.deepEqual(order({ cols: 3, rows: 2, right: true }), ['3 2 1', '6 5 4']);
  assert.deepEqual(order({ cols: 3, rows: 2, bottom: true, snake: true }), ['6 5 4', '1 2 3']);
  // as it hangs in the rig
  const grid = { cols: 3, rows: 2 };
  assert.deepEqual(spotOf({ pixels: 6, grid }, 0), [0, 0]);
  assert.deepEqual(spotOf({ pixels: 6, grid, flip: true }, 0), [2, 0]);
  assert.deepEqual(spotOf({ pixels: 6, grid, flipY: true }, 1), [1, 1]);
  assert.deepEqual(spotOf({ pixels: 8, flip: true }, 0), [7, 0]);
});

test('the footprint follows the cells, and the console says when they do not agree', () => {
  const type = matrix(5, 5);
  assert.equal(type.channels.length, 2 + 25 * 3);
  assert.equal(pixelsOf(type), 25);
  assert.deepEqual(type.grid, { cols: 5, rows: 5 });
  assert.equal(type.cells, undefined); // the roles tell
  const mode = modeOf(type);
  assert.equal(gridProblem(mode), '');
  mode.grid.cols = 6;
  assert.match(gridProblem(mode), /30 cells, but the channels light up 25/);
  // fewer cells, other colours: the channels for the whole fixture stay
  Object.assign(mode.grid, { cols: 2, rows: 1 });
  fillCells(mode, ['r', 'g', 'b', 'w'], true);
  assert.equal(words(mode.rows), 'dim strobe r1 r2 g1 g2 b1 b2 w1 w2');
  // a plain one that gets cells gives up its own colours, and back again
  const par = modeOf({ model: 'Par', channels: [['Dimmer', 'dim'], ['Red', 'r'], ['Green', 'g'], ['Blue', 'b'], ['Mode', '', 7]] });
  par.grid = { cols: 2, rows: 1 };
  fillCells(par, ['r', 'g', 'b']);
  assert.equal(words(par.rows), 'dim r1 g1 b1 r2 g2 b2 ');
  par.grid = { cols: 1, rows: 1 };
  fillCells(par, ['r']);
  assert.equal(words(par.rows), 'dim r ');
  assert.equal(cellCount(par), 0);
  const head = modeOf({ model: 'Head', channels: [['Pan', 'pan'], ['Tilt', 'tilt'], ['Tilt fine', 'tiltFine'], ['Dimmer', 'dim']] });
  addFine(head, head.rows);
  assert.equal(words(head.rows), 'pan panFine tilt tiltFine dim dimFine');
});

test('cells that the roles do not tell are kept, and light up on the right channels', () => {
  // colours of the whole fixture in front, a dimmer for all of them last
  const channels = [['Red', 'r'], ['Red 1', 'r'], ['Red 2', 'r'], ['Dim 1', 'dim'], ['Dim 2', 'dim'], ['Master', 'dim']];
  const type = tidyCells({ channels, cells: [null, 4, 9, 4, 9, null] });
  assert.deepEqual(type, { channels, cells: [null, 0, 1, 0, 1, null], pixels: 2 });
  assert.deepEqual(lightUp({ ...type, model: 'X' }, [1], [255, 0, 0]), [255, 255, 255, 0, 255, 255]);
  // some cells with a dimmer of their own and some without
  const mixed = { channels: [['Spot', 'dim'], ['Ring', 'r'], ['Ring', 'g'], ['Ring', 'b']], cells: [0, 1, 1, 1] };
  assert.equal(pixelsOf(mixed), 2);
  const light = { r: 255, g: 255, b: 255, level: 50, dim: 50 };
  assert.deepEqual(levelsOf(mixed, {}, { ...light, pixels: [light, { ...light, level: 100, g: 0 }] }), [128, 255, 0, 255]);
});

test('an effect goes over a matrix in columns, rows or pixel by pixel', () => {
  const lit = (along, fixture, others = [], at = 0) => {
    const [place] = placesOf([fixture, ...others]);
    const o = { dim: 100, r: 0, g: 0, b: 0, fxDim: { ...newEffect('chase'), along, ...place } };
    applyEffects(o, () => at, fixture);
    const { cols, rows } = fixture.grid;
    const out = Array.from({ length: rows }, () => Array(cols).fill('.'));
    o.pixels.forEach((p, k) => { const [col, row] = spotOf(fixture, k); if (p.dim > 50) out[row][col] = 'X'; });
    return out.map((row) => row.join(''));
  };
  const f = { pixels: 6, grid: { cols: 3, rows: 2, snake: true } };
  assert.deepEqual(lit('columns', f, [], 0.4), ['.X.', '.X.']);
  assert.deepEqual(lit(undefined, f, [], 0.4), ['.X.', '.X.']); // from before there was a choice
  assert.deepEqual(lit('rows', f, [], 0.6), ['...', 'XXX']);
  assert.deepEqual(lit('pixels', f, [], 0.55), ['...', 'X..']);
  // however it hangs, the effect starts to the left and at the top
  assert.deepEqual(lit('columns', { ...f, flip: true }, [], 0.1), ['X..', 'X..']);
  assert.deepEqual(lit('rows', { ...f, flipY: true }, [], 0.1), ['XXX', '...']);
  // next to a bar of six: a matrix is as many steps as it has columns, here half of the round
  assert.deepEqual(lit('columns', f, [{ pixels: 6 }], 0.25), ['.X.', '.X.']);
  assert.deepEqual(lit('columns', f, [{ pixels: 6 }], 0.75), ['...', '...']);
});

test('a type is changed for every fixture that has it, and one that would not fit is refused', () => {
  const engine = createEngine(emptyShow());
  const { run, state } = engine;
  const type = matrix(4, 1);
  run('patchAdd', { type, count: 2, first: 1, universe: 1, address: 495 });
  assert.equal(state.show.fixtures[1].universe, 2);
  const saved = JSON.parse(JSON.stringify(state.show.types[0]));
  assert.match(run('typesSave', { types: [{ ...matrix(6, 5), id: saved.id }] }), /Fixture 1 would go past address 512/);
  assert.match(run('typesSave', { types: [{ ...type, grid: { cols: 3, rows: 2 } }] }), /3 by 2 is 6 cells, but 4/);
  assert.match(run('typesSave', { types: [{ ...type, model: ' ' }] }), /name/);
  run('patchAddress', { ids: [1], universe: 1, address: 1 });
  assert.equal(run('typesSave', { types: [{ ...matrix(3, 2), id: saved.id, mode: 'Big' }, { ...type, mode: 'Small' }] }), undefined);
  assert.deepEqual(state.show.types.map((t) => [t.id, t.mode, t.channels.length, t.own]), [[1, 'Big', 20, true], [2, 'Small', 14, true]]);
  assert.deepEqual(state.show.fixtures.map((f) => [f.type, f.pixels, f.grid.rows]), [[1, 6, 2], [1, 6, 2]]);
  assert.match(run('typesSave', { gone: [1] }), /Fixture 1, 2 would lose its type/);
  assert.equal(run('typesSave', { gone: [2] }), undefined);
  assert.equal(state.show.types.length, 1);
  run('undo');
  run('undo');
  assert.equal(state.show.fixtures[0].grid, undefined);
  assert.equal(state.show.types.length, 1);
});

test('a mode that is taken away gives its fixtures another one', () => {
  const engine = createEngine(emptyShow());
  const { run, state } = engine;
  const type = matrix(4, 1);
  run('patchAdd', { type: { ...type, mode: 'Small' }, count: 2, first: 1, universe: 1, address: 499 });
  run('patchAdd', { type: { ...matrix(3, 2), mode: 'Big' }, first: 5, universe: 3, address: 1 });
  const [small, big] = JSON.parse(JSON.stringify(state.show.types));
  run('patchAddress', { ids: [2], universe: 2, address: 1 });
  run('select', { ids: [1, 2] });
  run('set', { attr: 'dim', value: 40 });
  const before = JSON.stringify(state.show);
  assert.match(run('typesSave', { types: [{ ...big, takes: [small.id] }], gone: [small.id] }), /Fixture 1 would go past address 512/);
  assert.equal(JSON.stringify(state.show), before);
  run('patchAddress', { ids: [1], universe: 1, address: 1 });
  assert.equal(run('typesSave', { types: [{ ...big, takes: [small.id] }], gone: [small.id] }), undefined);
  assert.deepEqual(state.show.fixtures.map((f) => [f.type, f.pixels]), [[big.id, 6], [big.id, 6], [big.id, 6]]);
  assert.deepEqual(state.show.types.map((t) => [t.id, t.takes]), [[big.id, undefined]]);
  assert.equal(state.programmer[1].dim.v, 40);
  // it is one step back, and a mode that is new can take them too
  run('undo');
  assert.deepEqual(state.show.fixtures.map((f) => f.type), [small.id, small.id, big.id]);
  const { id, ...fresh } = small;
  assert.equal(run('typesSave', { types: [big, { ...fresh, mode: 'New', takes: [small.id] }], gone: [small.id] }), undefined);
  assert.deepEqual(state.show.fixtures.map((f) => state.show.types.find((t) => t.id === f.type).mode), ['New', 'New', 'Big']);
});

test('trying a type lights only that fixture, and ends by itself or in a blackout', () => {
  let time = 0;
  const engine = createEngine(emptyShow(), { now: () => time });
  const type = matrix(2, 1);
  engine.run('patchAdd', { type, count: 2, first: 1, universe: 1, address: 1 });
  const before = JSON.stringify(engine.state.show);
  engine.run('tryOut', { id: 2, levels: lightUp(type, [1], [255, 0, 0]) });
  const levels = () => [...dmxOf(engine.state.show, engine.output().out, engine.state.test).get(1).slice(0, 16)];
  assert.deepEqual(levels(), [0, 0, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 0, 255, 0, 0]);
  assert.equal(JSON.stringify(engine.state.show), before);
  time = TRY_FOR + 1;
  engine.tick(time);
  assert.equal(engine.state.test, null);
  assert.equal(engine.run('tryOut', { id: 99, levels: [1] }), undefined);
  assert.equal(engine.state.test, null);
});

test('a list from a manual becomes channels', () => {
  const list = (text) => readList(text);
  assert.equal(words(list('1 Master dimmer\n2 Strobe\n3-14: RGB\n15 Macro').rows), 'dim strobe r1 g1 b1 r2 g2 b2 r3 g3 b3 r4 g4 b4 ');
  assert.equal(words(list('Dimmer\n2 x RGBW\nStrobe').rows), 'dim r1 g1 b1 w1 r2 g2 b2 w2 strobe');
  assert.equal(words(list('CH1 - Red 1\r\nCH2 - Green 1\r\nCH3 - Blue 1\r\nCH4 - Red 2\r\nCH5 - Green 2\r\nCH6 - Blue 2\r\nCH7 - Master').rows), 'r1 g1 b1 r2 g2 b2 dim');
  assert.equal(words(list('Dimmer, Red, Green, Blue').rows), 'dim r g b');
  assert.equal(words(list('1\tPan\n2\tPan fine\n3\tTilt\n4\tTilt 16 bit\n5\tPan/tilt speed\n6\tColour wheel').rows), 'pan panFine tilt tiltFine  wheel');
  // values under a channel, and a channel that the list skips
  const { rows, notes } = list('1 Shutter\n000-010 Open\n011-255 Strobe slow to fast\n2 Gobo\n0-9 Open\n10-19 Dots\n20-255 Gobo rotation\n4 Dimmer\n2 Red');
  assert.deepEqual(rows.map((r) => [r.name, r.role, r.how]), [['Shutter', 'strobe', [0, 11, 255]], ['Gobo', 'gobo', [0, 14]], ['Channel 3', '', null], ['Dimmer', 'dim', null], ['Red', 'r', null]]);
  assert.match(notes[0], /became channel 5/);
  assert.equal(list('600 Dimmer').rows.length, 0);
  assert.equal(list('700 x RGB\n').rows.length, 0);
  for (const [name, role] of [['Red dimmer', 'r'], ['R', 'r'], ['Dimmer speed', ''], ['Strobe speed', 'strobe'], ['Gobo rotation', ''], ['Warm white', 'a'], ['UV', 'uv'], ['Dim fine', 'dimFine'], ['Colour macros', 'wheel'], ['Reset', '']]) assert.equal(roleFrom(name), role, name);
});

test('a QLC+ file comes back the same, with its modes, cells and ranges', () => {
  // every fixture in the library with cells, and a part of the others
  const strip = (t) => JSON.stringify([t.channels.map(([, role, how]) => [role, how ?? null]), pixelsOf(t), t.grid ?? null, t.cells ?? null, t.range ?? [0, 0, 0, 0]]);
  let checked = 0;
  libraryOptions.forEach(({ value, label }, i) => {
    const types = libraryModes(value);
    if (i % 7 && !types.some((t) => t.pixels > 1)) return;
    const back = typesFrom(writeFixture(types).text).types;
    types.forEach((t, k) => assert.equal(strip(back[k]), strip(t), `${label} ${t.mode}`));
    checked += types.length;
  });
  assert.ok(checked > 1000);
});

test('a file of our own can be read by QLC+, and says what it could not hold', () => {
  const type = matrix(3, 2, ['r', 'g', 'b'], { snake: true, right: true });
  const { text, notes, name } = writeFixture([{ ...type, maker: '', model: 'Fish & <chips>' }]);
  assert.equal(name, 'Own-Fish-chips.qxf');
  assert.match(notes.join(), /row by row from the top left/);
  assert.match(notes.join(), /no maker/);
  const root = readXml(text).one('FixtureDefinition');
  assert.equal(root.textOf('Model'), 'Fish & <chips>');
  const names = root.all('Channel').map((c) => c.get('Name'));
  assert.equal(new Set(names).size, names.length); // QLC+ finds channels by name
  const heads = root.one('Mode').all('Head').map((h) => h.all('Channel').map((c) => Number(c.text)));
  assert.deepEqual(heads[0], [8, 9, 10]); // top left is the third one
  assert.deepEqual(heads[3], [11, 12, 13]); // and under it the fourth
  // the same light in the same place when it comes back
  const [back] = typesFrom(text).types;
  const at = (t, spot) => Array.from({ length: 6 }, (_, k) => k).find((k) => placeInGrid(t.grid, k).join() === spot);
  for (const spot of ['0,0', '2,0', '1,1']) assert.deepEqual(lightUp(back, [at(back, spot)], [255, 0, 0]), lightUp(type, [at(type, spot)], [255, 0, 0]));
});

test('files with mistakes are refused or explained', () => {
  const file = (inside) => `<?xml version="1.0"?><!DOCTYPE FixtureDefinition><FixtureDefinition xmlns="x"><Manufacturer>A</Manufacturer><Model>B</Model>${inside}</FixtureDefinition>`;
  assert.throws(() => typesFrom('hello'), /not a QLC\+ fixture/);
  assert.throws(() => typesFrom('<FixtureDefinition><Model>'), /damaged/);
  assert.throws(() => typesFrom(file('')), /no fixture with channels/);
  const channels = '<Channel Name="Red 1" Preset="IntensityRed"/><Channel Name="Red 2" Preset="IntensityRed"/><Channel Name="Dimmer" Preset="IntensityMasterDimmer"/><Channel Name="Show"><Group Byte="0">Effect</Group><Capability Min="0" Max="9">Off</Capability><Capability Min="10" Max="255">On</Capability></Channel>';
  const list = (...names) => names.map((n, i) => `<Channel Number="${i}">${n}</Channel>`).join('');
  const heads = '<Head><Channel>0</Channel><Channel>2</Channel></Head><Head><Channel>1</Channel><Channel>2</Channel></Head><Head><Channel>3</Channel></Head><Head><Channel>77</Channel></Head><Head><Channel>-1</Channel></Head>';
  const { types, notes } = typesFrom(file(`${channels}<Mode Name="Good"><Physical><Layout Width="3" Height="3"/></Physical>${list('Red 1', 'Red 2', 'Dimmer', 'Show')}${heads}</Mode><Mode Name="Bad">${list('Nothing')}</Mode><Mode Name="Empty"/>`));
  assert.equal(types.length, 1);
  assert.equal(types[0].pixels, 2); // a head without light is none, and a dimmer they share is for all
  assert.equal(types[0].grid, undefined);
  assert.equal(notes.length, 2, notes.join('\n'));
  assert.match(notes.join('\n'), /3 by 3 cells but has 2[\s\S]*"Bad" was left out/);
  assert.deepEqual(types[0].channels[3], ['Show', '', { ranges: [[0, 9, 'Off'], [10, 255, 'On']] }]);
});

test('shows from before get the cells that the library knows now', () => {
  const row = libraryOptions.find(({ value }) => libraryModes(value).some((m) => m.grid?.rows > 1)).value;
  const { grid, cells, ...old } = libraryModes(row).find((m) => m.grid?.rows > 1);
  const engine = createEngine(emptyShow());
  engine.run('patchAdd', { type: old, first: 1 });
  const show = withLibrary(engine.state.show);
  assert.deepEqual(show.types[0].grid, grid);
  assert.deepEqual(show.fixtures[0].grid, grid);
});

// The layout of the manual of an ADJ Mega Tri 60: the number stands with the name, and the values are below it
const HEAD = (count) => `Mega Tri 60 ${count} Channel - DMX Values & Functions\nChannel Value Function\n`;
const FOOT = '©American DJ® - www.Americandj.com - Mega Tri 60 User Manual Page 18\n';
const lights = (from, to, name = 'LED') => {
  const lines = [];
  for (let k = from; k <= to; k++) ['RED', 'GREEN', 'BLUE'].forEach((colour, i) => lines.push(`${k * 3 - 2 + i} ${colour} ${name} ${k}`, '0 - 255 0% - 100%'));
  return `${lines.join('\n')}\n`;
};
const end = (at) => `${at} STROBING\n0 - 7 NO STROBING\n8 - 255 STROBING SLOW - FAST \n${at + 1} MASTER DIMMER\n0 - 255 0% - 100%\n`;
const EIGHT = `${HEAD(8)}1 RED\n0 - 255 0% - 100%\n2 GREEN\n0 - 255 0% - 100%\n3 BLUE\n0 - 255 0% - 100%\n4 COLOR MACROS\n0 - 255 SEE COLOR MACROS TABLE
5 PROGRAMS\n0 - 15 NOTHING\n16 - 235 PROGRAMS\n236 - 255 SOUND ACTIVE\n${FOOT}${HEAD(8)}6 PROGRAM SPEED/SOUND \nSENSITIVITY\n0 - 255 PROGRAM SPEED SLOW - FAST
0 - 255 SOUND SENSITIVITY \nLEAST SENSITIVE - MOST SENSITIVE\n7 STROBING\n0 - 7 NOTHING\n8 - 255 STROBING SLOW - FAST\n8 MASTER DIMMER \n0 - 255 0% - 100%
Channels 1, 2, and 3 will not work, when Channel 4 is being used.\n${FOOT}`;
const MANUAL = `There are 3 modes\n${EIGHT}${HEAD(11)}${lights(1, 3, 'LEDs 1-')}${end(10)}${FOOT}${HEAD(29)}${lights(1, 6)}${FOOT}${HEAD(29)}${lights(7, 9)}${end(28)}${FOOT}`
  + 'Mega Tri 60 Color Macros Table\nCOLOR MACROS\n1 - 7 BASTARD AMBER\n8 - 15 MEDIUM AMBER\n16 - 255 RED\n';

test('the tables of a manual can be pasted as they are, with every mode', () => {
  // Some programs put each cell of a table on a line of its own
  const apart = MANUAL.replace(/^(\d+) ([A-Z])/gm, '$1\n$2').replace(/^(\d+ - \d+) /gm, '$1\n');
  for (const text of [MANUAL, apart, MANUAL.replace(/\n/g, '\r\n')]) {
    const modes = readModes(text);
    assert.deepEqual(modes.map((m) => [m.mode, m.rows.length, m.notes]), [['8 channel', 8, []], ['11 channel', 11, []], ['29 channel', 29, []]]);
    const [eight, eleven, all] = modes.map((m) => m.rows);
    assert.equal(words(eight), 'r g b wheel   strobe dim');
    assert.deepEqual(eight[3].how.ranges.map((r) => r.slice(0, 3)), [[1, 7, 'BASTARD AMBER'], [8, 15, 'MEDIUM AMBER'], [16, 255, 'RED']]);
    assert.deepEqual(eight[4].how, { ranges: [[0, 15, 'NOTHING'], [16, 235, 'PROGRAMS'], [236, 255, 'SOUND ACTIVE']] });
    assert.equal(eight[5].name, 'PROGRAM SPEED/SOUND SENSITIVITY');
    assert.equal(words(eleven), 'r1 g1 b1 r2 g2 b2 r3 g3 b3 strobe dim');
    assert.deepEqual([eight[6].how, eleven[9].how, all[27].how], [[0, 8, 255], [0, 8, 255], [0, 8, 255]]);
    assert.equal(words(all.slice(24)), 'r9 g9 b9 strobe dim');
  }
  const [short] = readModes(MANUAL.replace(/^29 MASTER DIMMER\n.*\n/m, '')).slice(-1);
  assert.match(short.notes[0], /says 29 channels, and 28 were found/);
  // one table without a title, and the values on the line of the channel
  assert.deepEqual(readModes('1 Dimmer\n2-13 RGB').map((m) => [m.mode, m.rows.length]), [['', 13]]);
  const { rows } = readList('1 0-255 Red\n2 | 0-255 | Green\n3 Strobe 0-10 Open\n11-255 Strobe slow to fast\n4\tDimmer\t000-255\t0-100%\n5 Zoom');
  assert.deepEqual(rows.map((r) => [r.name, r.role, r.how]), [['Red', 'r', null], ['Green', 'g', null], ['Strobe', 'strobe', [0, 11, 255]], ['Dimmer', 'dim', null], ['Zoom', 'zoom', null]]);
});

test('a type of the library that somebody changed can be reset', () => {
  const row = libraryOptions.findIndex(({ value }) => libraryModes(value).length > 1 && libraryModes(value)[0].channels.length > 5);
  const [first, second] = libraryModes(row);
  const engine = createEngine(emptyShow());
  const run = (command, args) => engine.run(command, args);
  run('patchAdd', { type: first, first: 1, count: 2, name: 'A', universe: 1, address: 1, place: 'Floor' });
  const before = JSON.parse(JSON.stringify(engine.state.show.types[0]));
  const changed = { ...before, channels: before.channels.map(([name], i) => (i ? [name, ''] : ['Mine', 'dim'])) };
  assert.equal(run('typesSave', { types: [changed] }), undefined);
  assert.equal(engine.state.show.types[0].own, true);
  // found again by its maker, name and mode, and by its channels when the mode got another name
  assert.equal(libraryType(changed).mode, first.mode);
  assert.equal(libraryType({ ...changed, maker: ` ${first.maker.toUpperCase()}`, mode: second.mode }).mode, second.mode);
  assert.equal(libraryType({ ...changed, model: 'Something I made' }), null);
  assert.equal(libraryType({ ...changed, mode: 'Mine', channels: Array(300).fill(['x', '']) }), null);

  assert.equal(run('typesReset', { types: [{ ...libraryType(changed), id: 1 }] }), undefined);
  const [type, ...others] = engine.state.show.types;
  assert.deepEqual([others.length, type.own, type.channels], [0, false, before.channels]);
  assert.ok(engine.state.show.fixtures.every((f) => f.type === type.id));
  run('undo', {});
  assert.equal(engine.state.show.types[0].channels[0][0], 'Mine');

  // The show has the library's too: it is kept once
  run('patchAdd', { type: first, first: 11, count: 1, name: 'B', universe: 2, address: 1, place: 'Floor' });
  assert.equal(engine.state.show.types.length, 2);
  run('typesReset', { types: [{ ...first, id: 1 }] });
  assert.equal(engine.state.show.types.length, 1);
  assert.deepEqual(engine.state.show.fixtures.map((f) => f.type), Array(3).fill(engine.state.show.types[0].id));

  // Nothing happens when a fixture would not fit any more, or when the type is gone
  const id = engine.state.show.types[0].id;
  run('typesSave', { types: [{ ...first, id, channels: [['Dimmer', 'dim']] }] });
  run('patchAddress', { ids: [11], universe: 2, address: 512 });
  assert.match(run('typesReset', { types: [{ ...first, id }] }), /Fixture 11 would go past address 512/);
  assert.equal(engine.state.show.types[0].own, true);
  assert.match(run('typesReset', { types: [{ ...first, id: 99 }] }), /not in the show/);
});
