import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEngine } from '../src/engine/engine.js';
import { demoShow } from '../src/engine/demo.js';
import { emptyShow } from '../src/engine/show.js';
import { attrsOf, clashes, freeAddress, freeNumber, pixelsOf, ROLES, sizesAfter, suggestAddresses, usage } from '../src/engine/patch.js';

const rgb = { model: 'My par', own: true, channels: [['Red', 'r'], ['Green', 'g'], ['Blue', 'b']] };
const head = { maker: 'X', model: 'Head', mode: 'Short', channels: [['Pan', 'pan'], ['Tilt', 'tilt'], ['Dimmer', 'dim'], ['Cyan', 'c'], ['Magenta', 'm'], ['Yellow', 'y']] };
const setup = (show = emptyShow()) => {
  const engine = createEngine(show);
  return { engine, run: engine.run, show: () => engine.state.show, get: (id) => engine.state.show.fixtures.find((f) => f.id === id) };
};

test('a show can be patched from nothing and used at once', () => {
  const { engine, run, show, get } = setup();
  assert.equal(run('patchAdd', { type: rgb, count: 4, first: 1, name: 'Par', universe: 1, address: 1, place: 'Floor', group: true }), undefined);
  assert.equal(run('patchAdd', { type: head, count: 2, first: 101, universe: 1, address: 13, group: true }), undefined);
  assert.deepEqual(show().fixtures.map((f) => [f.id, f.name, f.address]), [[1, 'Par 1', 1], [2, 'Par 2', 4], [3, 'Par 3', 7], [4, 'Par 4', 10], [101, 'Head 1', 13], [102, 'Head 2', 19]]);
  assert.deepEqual(get(1).attrs, ['dim', 'r', 'g', 'b']); // the console makes the missing dimmer
  assert.equal(get(101).kind, 'head');
  assert.equal(show().types.length, 2);
  assert.deepEqual(usage(show()), [{ universe: 1, used: 24 }]);
  run('select', { ids: show().groups[0].fixtures });
  run('preset', { id: show().presets.find((p) => p.name === 'Red').id });
  run('set', { attr: 'dim', value: 60 });
  assert.equal(engine.output().out[3].level, 60);
  assert.equal(engine.output().out[3].g, 0);
});

test('addresses go on in the next universe, and what does not fit is refused', () => {
  const { run, get } = setup();
  run('patchAdd', { type: rgb, count: 3, first: 1, universe: 1, address: 507 });
  assert.deepEqual([1, 2, 3].map((id) => [get(id).universe, get(id).address]), [[1, 507], [1, 510], [2, 1]]);
  assert.match(run('patchAdd', { type: rgb, first: 9, universe: 1, address: 511 }), /510/);
  assert.match(run('patchAdd', { type: rgb, first: 3, universe: 1, address: 1 }), /3 is there already/);
  assert.match(run('patchAdd', { type: { model: '', channels: [] }, first: 9 }), /name/);
  assert.match(run('patchAddress', { ids: [1], universe: 0, address: 1 }), /Universes/);
});

test('a gap is found that is big enough, and shared addresses are pointed out', () => {
  const { run, show } = setup();
  run('patchAdd', { type: rgb, first: 1, universe: 1, address: 1 });
  run('patchAdd', { type: rgb, first: 2, universe: 1, address: 10 });
  assert.deepEqual(freeAddress(show(), 3, 2), { universe: 1, address: 4 });
  assert.deepEqual(freeAddress(show(), 7), { universe: 1, address: 13 });
  assert.deepEqual(freeAddress(show(), 512), { universe: 2, address: 1 });
  assert.deepEqual(freeAddress(show(), 200, 5), { universe: 1, address: 13 });
  assert.equal(freeNumber(show(), 2), 3);
  assert.equal(clashes(show()).size, 0);
  run('patchAddress', { ids: [2], universe: 1, address: 3 });
  assert.deepEqual([...clashes(show())], [[1, [2]], [2, [1]]]);
  run('patchAddress', { ids: [2], address: null });
  assert.equal(clashes(show()).size, 0);
});

test('a new number follows into groups, presets, cues and the programmer', () => {
  const { engine, run, show } = setup(demoShow());
  run('go', { exec: 3 });
  run('select', { ids: [101], mode: 'only' });
  run('set', { attr: 'dim', value: 10 });
  assert.match(run('patchNumber', { id: 101, to: 102 }), /already/);
  assert.equal(run('patchNumber', { id: 101, to: 150 }), undefined);
  assert.deepEqual(engine.state.selection, [150]);
  assert.equal(engine.state.programmer[150].dim.v, 10);
  assert.ok(show().groups[0].fixtures.includes(150));
  assert.ok(show().executors[2].cues[0].values[150]);
  assert.ok(show().presets.find((p) => p.name === 'Fan out').values[150]);
  assert.ok(!JSON.stringify([show(), engine.state.programmer]).includes('"101"'));
  run('undo');
  assert.ok(show().fixtures.some((f) => f.id === 101));
});

test('deleting takes a fixture out everywhere, and another type keeps what fits', () => {
  const { engine, run, show, get } = setup(demoShow());
  run('go', { exec: 3 });
  run('patchType', { ids: [102], type: rgb });
  assert.deepEqual(get(102).attrs, ['dim', 'r', 'g', 'b']);
  assert.ok(show().executors[2].cues[0].values[102].r);
  run('patchRemove', { ids: [101, 103] });
  assert.ok(!show().groups.some((g) => g.fixtures.includes(101)));
  assert.equal(engine.output().out[101], undefined);
  assert.equal(engine.output().out[102].gobo, undefined);
  run('patchRemove', { ids: [201, 202] });
  assert.ok(!show().types.some((t) => t.model === 'Generic RGB'));
});

test('a type that has left the show can still be given to a fixture', () => {
  const { run, show, get } = setup();
  run('patchAdd', { type: rgb, first: 1 });
  run('patchAdd', { type: { ...head, own: false }, first: 2 });
  const gone = JSON.parse(JSON.stringify(show().types.find((t) => t.model === 'Head')));
  run('patchRemove', { ids: [2] });
  assert.ok(!show().types.some((t) => t.model === 'Head'));
  assert.equal(run('patchType', { ids: [1], type: gone }), undefined);
  assert.equal(show().types.find((t) => t.id === get(1).type).model, 'Head');
});

const long = (mode, count) => ({ model: 'Long', mode, channels: Array.from({ length: count }, (_, i) => [`c${i}`, i ? '' : 'dim']) });
// Four of ten channels in a row from `address` on, and what is suggested when some get another mode
function row(address = 1) {
  const s = setup();
  s.run('patchAdd', { type: long('S', 10), count: 4, first: 1, universe: 1, address });
  s.suggest = (args) => suggestAddresses(s.show(), sizesAfter(s.show(), args));
  s.to = (args) => s.suggest(args).moves.map(({ id, to }) => [id, `${to.universe}.${to.address}`]);
  s.at = () => s.show().fixtures.map((f) => `${f.universe}.${f.address}`);
  return s;
}

test('fixtures that get more channels than there is room for get addresses suggested', () => {
  const s = row();
  const type = long('L', 20);
  // a whole row stays a row, and the first one stays
  assert.deepEqual(s.to({ ids: [1, 2, 3, 4], type }), [[2, '1.21'], [3, '1.41'], [4, '1.61']]);
  assert.deepEqual(s.suggest({ ids: [1, 2, 3, 4], type }).sharing, [1, 2, 3, 4]);
  // one of them goes to the first room after it, and the others stay
  assert.deepEqual(s.to({ ids: [1], type }), [[1, '1.41']]);
  assert.deepEqual(s.to({ ids: [4], type }), []);
  assert.deepEqual(s.to({ ids: [1, 4], type }), [[1, '1.51']], 'the last one has room where it is');
  assert.deepEqual(s.to({ ids: [1, 2, 3, 4], type: long('T', 5) }), []);
  assert.deepEqual(s.at(), ['1.1', '1.11', '1.21', '1.31'], 'asking changes nothing');
  // two on the same address are meant to do the same, and stay together
  s.run('patchAddress', { ids: [2], universe: 1, address: 1 });
  assert.deepEqual(s.to({ ids: [1, 2], type }), []);
  assert.deepEqual(s.to({ ids: [1, 2], type: long('XL', 30) }), [[1, '1.41'], [2, '1.41']]);
  // not patched, so nothing to move
  s.run('patchAddress', { ids: [1, 2, 3, 4], address: null });
  assert.deepEqual(s.to({ ids: [1, 2, 3, 4], type }), []);
});

test('at the end of a universe the suggestion goes to earlier room, and then to the next universe', () => {
  const s = row(473);
  const type = long('L', 20);
  assert.equal(s.suggest({ ids: [4], type }).must, true);
  assert.deepEqual(s.to({ ids: [4], type }), [[4, '1.1']]);
  s.run('patchAdd', { type: long('F', 472), first: 9, universe: 1, address: 1 });
  assert.deepEqual(s.to({ ids: [3, 4], type }), [[4, '2.1']], 'number 3 has room when number 4 goes');
  assert.match(s.run('patchType', { ids: [4], type }), /past address 512/);
  assert.match(s.run('patchType', { ids: [4], type, at: [{ id: 4, universe: 1, address: 600 }] }), /1 to 512/);
  assert.equal(s.run('patchType', { ids: [4], type, at: [{ id: 4, universe: 2, address: 1 }] }), undefined);
  assert.deepEqual(s.at(), ['1.473', '1.483', '1.493', '2.1', '1.1']);
  s.run('undo');
  assert.deepEqual([s.get(4).address, s.show().types.length], [503, 2], 'the type and the address are one step');
});

test('a changed, deleted or reset mode moves its fixtures in the same step', () => {
  const change = {
    changed: (id) => ['typesSave', { types: [{ ...long('S', 20), id }] }],
    deleted: (id) => ['typesSave', { types: [{ ...long('L', 20), takes: [id] }], gone: [id] }],
    reset: (id) => ['typesReset', { types: [{ ...long('S', 20), id }] }],
  };
  for (const [name, make] of Object.entries(change)) {
    const s = row();
    const [command, args] = make(s.show().types[0].id);
    const at = s.suggest(args).moves.map(({ id, to }) => ({ id, ...to }));
    assert.equal(s.run(command, { ...args, at }), undefined);
    assert.deepEqual([s.at(), clashes(s.show()).size, s.show().types.map((t) => t.channels.length)], [['1.1', '1.21', '1.41', '1.61'], 0, [20]], name);
    s.run('undo');
    assert.deepEqual(s.at(), ['1.1', '1.11', '1.21', '1.31'], name);
  }
});

test('another show opens, and undo brings the old one back', () => {
  const { engine, run, show } = setup(demoShow());
  run('go', { exec: 1 });
  run('openShow', { show: emptyShow() });
  assert.equal(show().fixtures.length, 0);
  assert.deepEqual(engine.output().out, {});
  run('undo');
  assert.equal(show().fixtures.length, 20);
});

test('the library has only known roles, and every mode has channels', () => {
  const rows = JSON.parse(readFileSync(new URL('../src/library.json', import.meta.url)));
  assert.ok(rows.length > 1700);
  for (const [maker, model, , modes, channels] of rows) {
    assert.ok(maker && model && modes.length);
    for (const [, role] of channels) assert.ok(role in ROLES, role);
    for (const [, order] of modes) assert.ok(order.length > 0 && order.length <= 512 && order.every((i) => channels[i]), model);
  }
  const mode = rows.find((r) => r[1] === 'Rogue R2 Spot');
  assert.deepEqual(attrsOf(mode[4]), ['dim', 'strobe', 'pan', 'tilt', 'wheel', 'gobo', 'focus', 'prism', ...Array.from({ length: 10 }, (_, i) => `x${i + 1}`)]);
});

test('pixels come from the library, or from how often the colours come back', () => {
  const rgb = [['Red', 'r'], ['Green', 'g'], ['Blue', 'b']];
  assert.equal(pixelsOf({ channels: [['Dimmer', 'dim'], ...rgb] }), 1);
  assert.equal(pixelsOf({ channels: [...rgb, ...rgb, ...rgb] }), 3);
  assert.equal(pixelsOf({ channels: [...rgb, ...rgb], pixels: 1 }), 1);
  const library = JSON.parse(readFileSync(new URL('../src/library.json', import.meta.url)));
  const find = (model, mode) => library.find((row) => row[1] === model)[3].find(([name]) => name === mode)[2].pixels;
  assert.equal(find('LED Light Bar 8', 'd-P4'), 8);
  assert.equal(find('Pixel Bar 12', '36 Channels'), 12);
});

test('trusses can be added, moved with what hangs on them, and taken away', () => {
  const { run, show, get } = setup();
  assert.deepEqual(show().stage.trusses.map((t) => t.name), ['Back truss', 'Front truss']);
  run('truss', { tower: true, x: -5, z: 3 });
  assert.equal(show().stage.trusses[2].name, 'Tower 1');
  run('patchAdd', { type: rgb, count: 3, first: 1, place: 'Tower 1' });
  assert.deepEqual([1, 2, 3].map((id) => get(id).pos[0]), [-5, -5, -5]);
  assert.ok(get(1).pos[2] > get(2).pos[2] && get(3).pos[2] >= 0.6);
  run('truss', { id: 3, x: -4 });
  assert.equal(get(2).pos[0], -4);
  run('patchAdd', { type: rgb, count: 2, first: 11 });
  const [x, , z] = get(11).pos;
  run('truss', { id: 1, z: 4, x: 1, name: 'Upstage' });
  assert.deepEqual([get(11).place, get(11).pos[0], get(11).pos[2]], ['Upstage', Math.round((x + 1) * 10) / 10, Math.round((z - 0.6) * 10) / 10]);
  assert.match(run('truss', { id: 1, name: 'Front truss' }), /already/);
  assert.match(run('truss', { id: 1, name: ' ' }), /name/);
  assert.match(run('stageSize', { height: 3 }), /outside/);
  assert.equal(run('stageSize', { width: 20 }), undefined);
  run('truss', { id: 1, x: 9 });
  assert.equal(show().stage.trusses[0].x, 9);
  run('patchMove', { id: 11, x: 0, z: 0.2 });
  assert.equal(get(11).place, 'Floor');
  run('trussRemove', { id: 1 });
  assert.equal(show().stage.trusses.length, 2);
  assert.equal(get(12).place, '');
});

test('a group can be changed: its name, who is in it and in which order', () => {
  const { engine, run, show } = setup();
  run('patchAdd', { type: rgb, count: 4, first: 1, name: 'Par', universe: 1, address: 1, place: 'Floor', group: true });
  const { id } = show().groups[0];
  run('setGroup', { id, fixtures: [3, 1, 3, 99] }); // twice the same, and one that isn't there
  assert.deepEqual(show().groups[0].fixtures, [3, 1]);
  run('setGroup', { id, name: ' Front ' });
  assert.deepEqual([show().groups[0].name, show().groups[0].fixtures], ['Front', [3, 1]]);
  run('select', { ids: show().groups[0].fixtures, mode: 'only' });
  assert.deepEqual(engine.state.selection, [3, 1]);
  assert.match(run('setGroup', { id, name: ' ' }), /needs a name/);
  assert.match(run('setGroup', { id: 77, name: 'x' }), /gone/);
  run('undo');
  run('undo');
  assert.deepEqual([show().groups[0].name, show().groups[0].fixtures], ['Par', [1, 2, 3, 4]]);
});

test('a row does not go past the last universe', () => {
  const { run, show } = setup();
  assert.match(run('patchAdd', { type: rgb, count: 5, first: 1, universe: 63999, address: 505 }), /63999 is the last universe/);
  assert.equal(show().fixtures.length, 0);
  assert.equal(run('patchAdd', { type: rgb, count: 5, first: 1, universe: 1, address: 1 }), undefined);
  assert.match(run('patchAddress', { ids: [1, 2, 3, 4, 5], universe: 63999, address: 505 }), /63999 is the last universe/);
  assert.equal(run('patchAddress', { ids: [1, 2], universe: 63999, address: 505 }), undefined);
});
