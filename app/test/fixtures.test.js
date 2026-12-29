import test from 'node:test';
import assert from 'node:assert/strict';
import { createHost } from '../src/engine/host.js';
import { emptyShow } from '../src/engine/show.js';
import { readOwn } from '../src/engine/fixtures.js';
import { libraryModes, libraryOptions } from '../src/library.js';
import { typesFrom, writeFixture } from '../src/qxf.js';
import { rigFrom, toStagewire } from '../src/stagewire.js';

const type = (mode, channels, more = {}) => ({ maker: 'Own', model: 'Pixel bar', mode, own: true, channels, ...more });
const RGB = (n) => Array.from({ length: n }, (_, k) => [[`Red ${k + 1}`, 'r'], [`Green ${k + 1}`, 'g'], [`Blue ${k + 1}`, 'b']]).flat();
const BAR = { maker: 'Own', model: 'Pixel bar', weight: 4.5, power: 90, types: [type('Long', [['Dimmer', 'dim'], ['Strobe', 'strobe', [5, 20, 250]], ...RGB(4)]), type('Short', [['Red', 'r'], ['Green', 'g'], ['Blue', 'b']])] };

function start(saved) {
  const files = [];
  const got = {};
  const host = createHost({
    send: (screen, text) => (got[screen] ??= []).push(JSON.parse(text)), save() {}, midiPorts: () => '[]', lights: () => '{"protocol":"off"}', saveFixtures: (text) => files.push(text),
  }, '', 10, '', '', '', '', saved);
  host.opened(1, 10);
  const list = (screen = 1) => got[screen].findLast((m) => m.type === 'fixtures').list;
  return { host, files, got, list, say: (message) => host.message(1, JSON.stringify({ type: 'fixtures', ...message }), 11) };
}

test('my fixtures are kept apart from the show, one of each name', () => {
  const s = start();
  assert.deepEqual(s.list(), []);
  s.say({ do: 'save', fixture: BAR });
  s.say({ do: 'save', fixture: { ...BAR, maker: ' own ', model: 'PIXEL  bar', types: [BAR.types[0]] } });
  assert.deepEqual(s.list().map((f) => [f.maker, f.model, f.types.length, f.types[0].pixels]), [['own', 'PIXEL bar', 1, 4]]);
  // another name takes the place of the old one
  s.say({ do: 'save', fixture: { ...BAR, model: 'Batten' }, was: 'own|pixel bar' });
  assert.deepEqual(s.list().map((f) => [f.model, f.types[0].model, f.weight]), [['Batten', 'Batten', 4.5]]);
  // a new show, and a new start
  s.host.message(1, JSON.stringify({ type: 'command', n: 1, command: 'openShow', args: { show: emptyShow() } }), 12);
  const next = start(s.files.at(-1));
  assert.deepEqual(next.list(), s.list());
  next.say({ do: 'remove', key: 'own|batten' });
  assert.deepEqual(next.list(), []);
  assert.equal(next.files.at(-1), '[]');
});

test('what makes no sense is not kept', () => {
  const s = start('not a list');
  for (const fixture of [null, {}, { ...BAR, model: ' ' }, { ...BAR, types: [] }, { ...BAR, types: [type('x', [['Red', 'nonsense']])] }, { ...BAR, types: [type('x', 'abc')] }, { ...BAR, types: [type('x', RGB(200))] }]) {
    s.say({ do: 'save', fixture });
    assert.match(s.got[1].at(-1).text, /could not be kept/);
  }
  assert.equal(s.files.length, 0);
});

test('StageWire gets the channels, cells, strobe and gobos of a fixture', () => {
  const sent = toStagewire(BAR);
  assert.deepEqual([sent.manufacturer, sent.name, sent.weight_kg, sent.power_watts, sent.replace], ['Own', 'Pixel bar', 4.5, 90, false]);
  const [long, short] = sent.modes;
  assert.deepEqual([long.name, long.footprint, long.visual.shape, long.visual.cells.length], ['Long', 14, 'bar', 4]);
  assert.deepEqual(long.visual.channels, [{ offset: 1, attribute: 'dimmer' }, { offset: 2, attribute: 'shutter' }]);
  assert.deepEqual(long.visual.cells[1], [{ offset: 6, attribute: 'red' }, { offset: 7, attribute: 'green' }, { offset: 8, attribute: 'blue' }]);
  assert.deepEqual(long.visual.ranges.shutter, [{ from: 5, to: 5, kind: 'open' }, { from: 20, to: 250, kind: 'strobe', hz_from: 1, hz_to: 20 }]);
  assert.deepEqual([short.visual.cells, short.visual.shape], [undefined, 'par']);
  const head = toStagewire({ maker: '', model: 'Head', types: [type('', [['Pan', 'pan'], ['Gobo', 'gobo', [0, 15, 30]], ['Zoom', 'zoom', -1]], { range: [540, 270, 8, 40] }), type('', [['Pan', 'pan'], ['a', ''], ['b', '']])] });
  assert.deepEqual(head.modes.map((m) => m.name), ['3 channels', '3 channels (2)']);
  assert.deepEqual(head.modes[0].visual.ranges.gobo_wheel.map((s) => [s.from, s.to, s.gobo]), [[0, 14, 0], [15, 29, 1], [30, 255, 2]]);
  assert.deepEqual([head.modes[0].visual.pan_deg, head.modes[0].visual.tilt_deg, head.modes[0].visual.beam_deg, head.modes[0].visual.beam_full_deg], [540, undefined, 40, 8]);
});

test('a job that uses it gives it back with everything it had', () => {
  const sent = toStagewire(BAR);
  const own = [{ ...sent, id: 'o1' }];
  const from = {
    job: { id: 'j', title: 'Gala' }, types: [{ id: 't', name: 'Pixel bar', manufacturer: 'Own', modes: sent.modes.map((m, i) => ({ ...m, id: `m${i}` })) }],
    graph: { devices: [{ id: 'd', kind: 'fixture', name: 'Bar', attributes: { fixture_id: 'f', fixture_type_id: 't', fixture_mode_id: 'm0', universe: 1, dmx_address: 1 } }] },
  };
  const kept = readOwn(BAR);
  for (const rig of [rigFrom({ ...from, own }), rigFrom(from, [kept])]) assert.deepEqual(rig.fixtures[0].type, kept.types[0]);
  // corrected in StageWire: the console sees that there is something new
  const other = structuredClone(own);
  other[0].console[0].channels[1][2] = [0, 10, 240];
  assert.notEqual(rigFrom({ ...from, own: other }).fixtures[0].key, rigFrom({ ...from, own }).fixtures[0].key);
  // damaged there: what StageWire itself knows is still good
  other[0].console = [{ mode: 'x' }];
  assert.equal(rigFrom({ ...from, own: other }).fixtures[0].type.pixels, 4);
});

test('every type of the library fits', () => {
  const row = libraryOptions.findIndex((o) => /MAC Aura$/.test(o.label));
  const types = libraryModes(row);
  assert.equal(readOwn({ maker: types[0].maker, model: types[0].model, types }).types.length, types.length);
  const file = writeFixture(BAR.types, BAR).text;
  const { weight, power } = typesFrom(file);
  assert.deepEqual([weight, power], [4.5, 90]);
});
