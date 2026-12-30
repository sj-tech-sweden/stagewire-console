import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine/engine.js';
import { emptyShow, readShow } from '../src/engine/show.js';
import { demoShow } from '../src/engine/demo.js';
import { clashes } from '../src/engine/patch.js';
import { afterSync, hasChanges, isEmpty, isNothing, landed, leftOut, planRig, questions, sentOf, settle } from '../src/engine/sync.js';
import { changesFor, rigFrom, withIds } from '../src/stagewire.js';

const layout = (...attributes) => ({ channels: attributes.map((attribute, i) => ({ offset: i + 1, attribute })) });
const TEN = { id: 'par10', name: '10ch', footprint: 10, visual: layout('dimmer', 'red', 'green', 'blue', 'white', 'amber', 'uv', 'zoom', 'pan', 'tilt') };
const job = () => ({
  job: { id: 'job1', title: 'Gala', stage_width_cm: 1000, stage_height_cm: 600, venue_stage_deck_height_cm: 100 },
  types: [{ id: 'par', name: 'My par', manufacturer: 'Acme', modes: [{ id: 'par4', name: '4ch', footprint: 4, visual: layout('dimmer', 'red', 'green', 'blue') }] }],
  graph: { devices: [
    { id: 't1', revision: 1, kind: 'rigging_point', name: 'Back', attributes: { trim_height_cm: 450, plot_shape: { kind: 'line', points: [[100, 100], [900, 100]] } } },
    ...[1, 2, 3, 4].map((n) => ({
      id: `g${n}`, revision: 1, kind: 'fixture', name: `Par ${n}`, canvas_rotation: 0, canvas_x_cm: 100 * n + 80, canvas_y_cm: 80, canvas_elevation_cm: null,
      attributes: { fixture_id: `f${n}`, fixture_type_id: 'par', fixture_mode_id: 'par4', universe: 1, dmx_address: n * 4 - 3, fixture_position: n, rigging_point_id: 't1' },
    })),
  ] },
});

// StageWire's side of a sync, as its console_sync.py does it
function takeChanges(raw, { trusses, fixtures, gone_trusses, gone_fixtures }) {
  const { devices } = raw.graph;
  const ids = {};
  const find = (id) => devices.find((d) => d.id === id || d.attributes.fixture_id === id);
  for (const row of [...trusses, ...fixtures, ...gone_trusses, ...gone_fixtures]) if (row.id) assert.equal(find(row.id).revision, row.revision);
  const node = (row, kind) => {
    const found = row.id ? find(row.id) : { id: `new-${row.key}`, revision: 0, kind, name: '', canvas_rotation: 0, canvas_x_cm: null, canvas_y_cm: null, canvas_elevation_cm: null, attributes: kind === 'fixture' ? { fixture_id: `fix-${row.key}`, fixture_position: 99 } : {} };
    if (row.key) { devices.push(found); ids[row.key] = found.attributes.fixture_id ?? found.id; }
    found.revision++;
    if (row.name) found.name = row.name;
    return found;
  };
  for (const row of trusses) {
    const { attributes } = node(row, 'rigging_point');
    if (row.trim_height_cm !== undefined) attributes.trim_height_cm = row.trim_height_cm;
    if (row.points) attributes.plot_shape = { kind: 'line', ...attributes.plot_shape, points: row.points };
  }
  for (const row of fixtures) {
    const found = node(row, 'fixture');
    for (const key of ['universe', 'dmx_address', 'location']) if (key in row) found.attributes[key] = row[key];
    for (const key of ['canvas_x_cm', 'canvas_y_cm', 'canvas_elevation_cm']) if (key in row) found[key] = row[key];
    if ('truss' in row) found.attributes.rigging_point_id = ids[row.truss] ?? row.truss;
    if (row.type) {
      const id = `${row.type.name}/${row.type.mode}`;
      raw.types = [...raw.types.filter((t) => t.id !== id), { id, name: row.type.name, manufacturer: row.type.manufacturer, modes: [{ id, name: row.type.mode, footprint: row.type.footprint, visual: row.type.visual }] }];
      Object.assign(found.attributes, { fixture_type_id: id, fixture_mode_id: id });
    }
  }
  raw.graph.devices = devices.filter((d) => ![...gone_trusses, ...gone_fixtures].some((g) => g.id === d.id || g.id === d.attributes.fixture_id));
  return ids;
}

function setup(show = emptyShow(), raw = job()) {
  const engine = createEngine(show, { now: () => 100 });
  const run = (command, args) => assert.equal(engine.run(command, args), undefined);
  const s = {
    engine, raw, run,
    show: () => engine.state.show,
    get: (name) => s.show().fixtures.find((f) => f.name === name),
    node: (id) => s.raw.graph.devices.find((d) => d.id === id || d.attributes.fixture_id === id),
    truss: (name) => s.show().stage.trusses.find((t) => t.name === name),
    plan: () => planRig(s.show(), rigFrom(s.raw)),
    asks: () => questions(s.plan()).map((q) => [q.id, q.field]),
    // What the screen does (useStagewire.js). `answer` is for every question
    sync({ answer, ...choices } = {}) {
      const plan = s.plan();
      const { push, take } = settle(s.show(), plan, { answers: Object.fromEntries(questions(plan).map((q) => [q.key, answer])), ...choices });
      if (isNothing(push)) return run('takeRig', { rig: rigFrom(s.raw), ...take });
      const sent = sentOf(s.show(), push);
      s.changes = changesFor(s.show(), s.raw, push);
      const ids = takeChanges(s.raw, JSON.parse(JSON.stringify(s.changes)));
      return run('takeRig', { rig: rigFrom(s.raw), ...take, sent: withIds(sent, ids) });
    },
    same() {
      const plan = s.plan();
      assert.ok(isEmpty(plan), JSON.stringify([plan.add, plan.change, plan.ask, plan.trusses.change]));
      assert.ok(!hasChanges(plan), JSON.stringify([plan.send, plan.trusses.send]));
    },
  };
  s.sync();
  s.same();
  return s;
}

test('what is changed here goes to StageWire, and only that', () => {
  const s = setup();
  s.run('patchName', { id: 1, name: 'Par SL' });
  s.run('patchAddress', { ids: [2], universe: 3, address: 101 });
  s.run('patchMove', { id: 3, x: 0, z: 1.2 });
  s.run('patchNumber', { id: 4, to: 40 });
  assert.ok(isEmpty(s.plan()), 'nothing to take');
  assert.ok(hasChanges(s.plan()));
  s.sync();
  assert.deepEqual(s.changes.fixtures.map((f) => Object.keys(f)), [['id', 'revision', 'name'], ['id', 'revision', 'universe', 'dmx_address'], ['id', 'revision', 'truss', 'canvas_x_cm', 'canvas_y_cm', 'canvas_elevation_cm']]);
  assert.equal(s.node('f1').name, 'Par SL');
  assert.deepEqual([s.node('f2').attributes.universe, s.node('f2').attributes.dmx_address], [3, 101]);
  assert.deepEqual(rigFrom(s.raw).fixtures[2].pos, s.get('Par 3').pos, 'the same place there');
  s.run('patchPlace', { ids: [3], place: 'Floor' });
  s.sync();
  assert.deepEqual([s.node('f3').attributes.rigging_point_id, s.node('f3').attributes.location, s.node('f3').canvas_elevation_cm], [null, 'Floor', 0]);
  s.same();
  assert.equal(s.get('Par 4').id, 40, 'numbers are only here');
  // not patched any more
  s.run('patchAddress', { ids: [2], address: null });
  s.sync();
  assert.equal(s.node('f2').attributes.dmx_address, null);
  s.same();
});

test('a mode with too many channels for the end of the universe leaves the fixture without an address, and says so', () => {
  const s = setup();
  s.node('f1').attributes.dmx_address = 505;
  s.sync();
  assert.deepEqual([s.get('Par 1').address, leftOut(s.show())], [505, []]);
  s.raw.types[0].modes.push(TEN);
  // only the type changes there
  s.node('f1').attributes.fixture_mode_id = 'par10';
  s.node('f2').attributes.fixture_mode_id = 'par10';
  s.sync();
  assert.deepEqual(['Par 1', 'Par 2'].map((name) => [s.get(name).address, s.show().types.find((t) => t.id === s.get(name).type).mode]), [[null, '10ch'], [5, '10ch']]);
  assert.deepEqual(leftOut(s.show()).map((f) => [f.id, f.sw.was.address]), [[1, '1.505']]);
  s.same(); // StageWire keeps its address
  // another address goes there
  s.run('patchAddress', { ids: [1], universe: 2, address: 1 });
  assert.deepEqual(leftOut(s.show()), []);
  s.sync();
  assert.equal(s.node('f1').attributes.universe, 2);
  s.same();
  // one that is taken off its address here on purpose is not left out
  s.run('patchAddress', { ids: [1], address: null });
  assert.deepEqual(leftOut(s.show()), []);
});

test('the end of the universe counts for the type and the address that were chosen, wherever they came from', () => {
  const s = setup();
  const big = { maker: 'Own', model: 'Big', mode: '', own: true, channels: Array.from({ length: 10 }, (_, i) => [`c${i}`, i ? '' : 'dim']) };
  s.run('patchType', { ids: [1], type: big });
  s.node('f1').attributes.dmx_address = 505;
  s.sync({ send: false });
  assert.deepEqual([s.get('Par 1').address, leftOut(s.show()).map((f) => f.id)], [null, [1]], 'the type from here, the address from there');
  // an address that was changed here and not sent
  const t = setup();
  t.raw.types[0].modes.push(TEN);
  t.run('patchAddress', { ids: [1], universe: 1, address: 505 });
  t.node('f1').attributes.fixture_mode_id = 'par10';
  t.sync({ send: false });
  assert.deepEqual([t.get('Par 1').address, leftOut(t.show()).map((f) => f.id)], [null, [1]]);
  assert.ok(!hasChanges(t.plan()), 'StageWire keeps the address it has');
});

// A sync, and what is suggested after it. `move` says yes to that.
function take(s) {
  const before = JSON.parse(JSON.stringify(s.show()));
  s.sync();
  const last = landed(before, s.show());
  const look = () => afterSync(s.show(), last);
  return { look, to: () => look().moves.map(({ id, to }) => [id, `${to.universe}.${to.address}`]), move: () => s.run('patchAddress', { ids: look().moves.map((m) => m.id), at: look().moves.map(({ id, to }) => ({ id, ...to })) }) };
}

test('fixtures that a sync puts on top of others get addresses suggested, and StageWire gets them with the next one', () => {
  const s = setup();
  s.raw.types[0].modes.push(TEN);
  s.node('f1').attributes.fixture_mode_id = 'par10';
  const one = take(s);
  assert.deepEqual([one.to(), one.look().sharing], [[[1, '1.17']], [1, 2, 3]], 'the one with the new mode moves');
  assert.equal(s.get('Par 1').address, 1, 'and not by itself');
  one.move();
  s.run('undo');
  assert.equal(s.get('Par 1').address, 1, 'undo takes back the move and not the sync');
  assert.deepEqual(one.to(), [[1, '1.17']], 'the bigger mode is still there');
  one.move();
  assert.deepEqual([one.to(), one.look().sharing, clashes(s.show()).size], [[], [], 0]);
  assert.equal(s.node('f1').attributes.dmx_address, 1, 'StageWire has the old one until the next sync');
  s.sync();
  assert.equal(s.node('f1').attributes.dmx_address, 17);
  s.same();
  // all of them stay a row
  for (const n of [2, 3, 4]) s.node(`f${n}`).attributes.fixture_mode_id = 'par10';
  assert.deepEqual(take(s).to(), [[3, '1.27'], [4, '1.37']]);
});

test('what a sync left out gets another address suggested, also later', () => {
  const s = setup();
  s.raw.types[0].modes.push(TEN);
  Object.assign(s.node('f4').attributes, { dmx_address: 505, fixture_mode_id: 'par10' });
  s.sync();
  assert.deepEqual(leftOut(s.show()).map((f) => f.id), [4]);
  const later = () => afterSync(s.show()).moves.map((m) => [m.id, m.from.address, `${m.to.universe}.${m.to.address}`]);
  assert.deepEqual([later(), afterSync(s.show()).sharing], [[[4, 505, '1.13']], []]);
  s.run('patchAddress', { ids: [4], at: [{ id: 4, universe: 1, address: 13 }] });
  assert.deepEqual([s.get('Par 4').address, later()], [13, []]);
  s.sync();
  assert.equal(s.node('f4').attributes.dmx_address, 13);
  s.same();
  assert.match(s.engine.run('patchAddress', { ids: [4], at: [{ id: 4, universe: 1, address: 510 }] }), /last address it can start on is 503/);
});

test('fixtures that share an address on purpose are left alone after a sync', () => {
  const s = setup();
  s.node('f2').attributes.dmx_address = 1; // the same type on the same address
  assert.deepEqual(take(s).look(), { moves: [], sharing: [], must: false });
  // and one that was put on top of another one here before
  s.run('patchAddress', { ids: [3], universe: 1, address: 3 });
  s.node('f4').attributes.dmx_address = 101;
  assert.deepEqual(take(s).look().moves, []);
  // one that is moved by hand after the sync is no question any more
  s.node('f4').attributes.dmx_address = 2;
  const last = take(s);
  assert.equal(last.to().length, 1);
  s.run('patchAddress', { ids: [4], universe: 1, address: 4 });
  assert.deepEqual(last.to(), []);
});

test('new fixtures and trusses go there, with what they hang on and what their channels do', () => {
  const s = setup();
  s.run('truss', { name: 'Side', x: 3, y: -1, z: 3.5, length: 2 });
  s.run('truss', { name: 'Nothing on it', z: 3 });
  const bar = { maker: 'Own', model: 'Bar', mode: 'RGB', own: true, channels: [['r', 'r'], ['g', 'g'], ['b', 'b']] };
  s.run('patchAdd', { type: bar, first: 9, name: 'Bar', universe: 2, address: 1, place: 'Side' });
  s.run('patchAdd', { type: bar, first: 10, name: 'House light', place: 'Floor' });
  assert.deepEqual(s.plan().send.add, [9, 10]);
  s.sync({ others: 'send' });
  assert.deepEqual(rigFrom(s.raw).trusses.map((t) => [t.name, t.x, t.y, t.z, t.length]), [['Back', 0, -5, 4.5, 8], ['Side', 3, -1, 3.5, 2]]);
  const [there, house] = ['Bar', 'House light'].map((name) => rigFrom(s.raw).fixtures.find((f) => f.name === name));
  assert.deepEqual([there.name, there.on, there.universe, there.address, there.type.model], ['Bar', s.truss('Side').sw.id, 2, 1, 'Bar']);
  assert.deepEqual(there.type.channels.map(([, role]) => role), ['r', 'g', 'b']);
  assert.deepEqual([house.place, house.address], ['Floor', null]);
  s.same();
  assert.equal(s.show().fixtures.length, 6, 'they are the same ones, not new ones');

  // a truss that moves there takes along what hangs on it, and nobody has to send that back
  s.node(s.truss('Side').sw.id).attributes.trim_height_cm = 250;
  s.sync();
  assert.deepEqual([s.truss('Side').z, s.get('Bar').pos[2]], [2.5, 2.5]);
  s.same();
  // and one that moves here
  s.run('truss', { id: s.truss('Back').id, z: 5, x: 1 });
  s.sync();
  assert.deepEqual(s.node('t1').attributes, { trim_height_cm: 500, plot_shape: { kind: 'line', points: [[200, 100], [1000, 100]] } });
  assert.equal(s.changes.fixtures.length, 4);
  s.same();
});

test('a fixture can stay only here, and go there later', () => {
  const s = setup(demoShow());
  const mine = s.plan().local;
  assert.equal(mine.length, s.show().fixtures.length - 4, 'what was here from another show is not sent by itself');
  assert.deepEqual(s.plan().send.add, []);
  s.sync({ others: 'send', also: [mine[0]] });
  assert.equal(s.raw.graph.devices.filter((d) => d.kind === 'fixture').length, 5);
  assert.equal(s.plan().local.length, mine.length - 1);
  s.same();
  assert.ok(!s.show().fixtures.find((f) => f.id === mine[0]).local);
});

test('what was changed in both places is a question, for every part of it', () => {
  for (const answer of ['here', 'there']) {
    const s = setup();
    s.run('patchName', { id: 1, name: 'Mine' });
    s.run('patchAddress', { ids: [1], universe: 5, address: 5 });
    s.run('patchName', { id: 2, name: 'Same' });
    s.run('truss', { id: s.truss('Back').id, name: 'Upstage' });
    s.node('f1').name = 'Theirs';
    s.node('f1').canvas_x_cm = 480;
    s.node('f2').name = 'Same';
    s.node('t1').name = 'Rear';
    assert.deepEqual(s.asks(), [[s.truss('Upstage').id, 'name'], [1, 'name']]);
    s.sync({ answer });
    const f = s.show().fixtures[0];
    assert.equal(f.name, answer === 'here' ? 'Mine' : 'Theirs');
    assert.equal(f.pos[0], 0, 'what was only changed there came in');
    assert.equal(s.node('f1').name, f.name);
    assert.equal(s.node('f1').attributes.universe, 5, 'and what was only changed here went there');
    assert.equal(s.node('t1').name, answer === 'here' ? 'Upstage' : 'Rear');
    assert.ok(s.truss(s.node('t1').name));
    s.same();
  }
});

test('an answer is only good for what was asked', () => {
  const s = setup();
  s.run('patchName', { id: 1, name: 'Mine' });
  s.node('f1').name = 'Theirs';
  const [{ key }] = questions(s.plan());
  s.node('f1').name = 'Again another';
  assert.notEqual(questions(s.plan())[0].key, key);
});

test('what is deleted in one place', () => {
  const s = setup();
  s.run('patchRemove', { ids: [1, 2] });
  s.node('f2').name = 'Needed after all';
  assert.ok(!s.plan().add.length, 'it does not come back by itself');
  assert.deepEqual(s.asks(), [[undefined, 'deleted']]);
  s.sync({ answer: 'there' });
  assert.equal(s.node('f1'), undefined);
  assert.ok(s.get('Needed after all'), 'one that was changed there can come back');
  assert.equal(s.show().stagewire.gone, undefined);
  s.same();

  // deleted there: asked, because the looks and cues here have it
  for (const answer of ['here', 'there']) {
    s.raw.graph.devices = s.raw.graph.devices.filter((d) => d !== s.node('f3'));
    assert.deepEqual(s.asks(), [[3, 'gone']]);
    s.sync({ answer });
    assert.equal(!!s.get('Par 3'), answer === 'here');
    assert.equal(rigFrom(s.raw).fixtures.some((f) => f.name === 'Par 3'), answer === 'here');
    s.same();
    if (answer === 'here') s.node(s.get('Par 3').sw.id).attributes.fixture_id = s.get('Par 3').sw.id = 'f3';
  }
  // a truss, and undo brings it back in both
  s.run('trussRemove', { id: s.truss('Back').id });
  s.engine.run('undo');
  s.same();
  s.run('trussRemove', { id: s.truss('Back').id });
  s.sync();
  assert.equal(s.node('t1'), undefined);
  s.same();
});

test('without sending, what was changed here stays a change', () => {
  const s = setup();
  s.run('patchName', { id: 1, name: 'Mine' });
  s.node('f1').name = 'Theirs';
  s.node('f2').name = 'New there';
  const before = JSON.stringify(s.raw);
  s.sync({ answer: 'here', send: false });
  assert.equal(JSON.stringify(s.raw), before);
  assert.deepEqual([s.show().fixtures[0].name, s.show().fixtures[1].name], ['Mine', 'New there']);
  assert.deepEqual(s.asks(), [], 'it was answered');
  assert.deepEqual(s.plan().send.change.map((c) => [c.id, c.what]), [[1, ['name']]]);
  s.sync();
  assert.equal(s.node('f1').name, 'Mine');
  s.same();
});

test('a change while StageWire answers is not lost', () => {
  const s = setup();
  s.run('patchName', { id: 1, name: 'First' });
  const { push, take } = settle(s.show(), s.plan(), {});
  const sent = sentOf(s.show(), push);
  takeChanges(s.raw, changesFor(s.show(), s.raw, push));
  s.run('patchName', { id: 1, name: 'Second' });
  s.run('takeRig', { rig: rigFrom(s.raw), ...take, sent });
  assert.equal(s.show().fixtures[0].name, 'Second');
  assert.deepEqual(s.plan().send.change.map((c) => c.what), [['name']]);
});

test('a type that somebody changes goes there, and one the library knows more about does not', () => {
  const s = setup();
  const type = s.show().types[0];
  s.run('typesKnow', { types: [{ ...type, channels: type.channels.map(([, role]) => [`${role}!`, role]) }] });
  s.same();
  s.run('typesSave', { types: [{ ...type, channels: [['Dimmer', 'dim'], ['White', 'w'], ['Green', 'g'], ['Blue', 'b']] }] });
  assert.equal(s.plan().send.change.length, 4);
  s.sync();
  assert.deepEqual(s.changes.fixtures[0].type.visual.channels.map((c) => c.attribute), ['dimmer', 'white', 'green', 'blue']);
  assert.equal(s.changes.fixtures[0].type.own, true);
  s.same();
});

test('a show from before it could send knows what was changed here', () => {
  const s = setup();
  s.run('patchName', { id: 1, name: 'Mine' });
  const old = JSON.parse(JSON.stringify(s.show()));
  for (const one of [...old.fixtures, ...old.stage.trusses]) if (one.sw) one.sw = { id: one.sw.id, was: one.sw.was };
  const show = readShow(old, demoShow);
  const plan = planRig(show, rigFrom(s.raw));
  assert.ok(isEmpty(plan));
  assert.deepEqual([...plan.send.change, ...plan.trusses.send.change].map((c) => [c.id, c.what]), [[1, ['name']]]);
});

test('another job is another rig', () => {
  const s = setup();
  s.run('patchRemove', { ids: [4] });
  s.run('stagewireJob', { job: { id: 'job2', title: 'Other' } });
  s.raw = { ...job(), job: { ...job().job, id: 'job2' }, graph: { devices: [] } };
  assert.deepEqual([s.asks(), s.plan().send.add], [[], [1, 2, 3]], 'nothing was deleted in this one');
});

test('StageWire gets what the channels do when it does not know, and keeps a layout that it has', () => {
  const s = setup();
  // Somebody chose the type in StageWire, and nobody said there what its channels do
  const type = s.show().types.find((t) => t.id === s.get('Par 1').type);
  s.raw.types[0].modes[0].visual = null;
  const ours = [{ maker: 'Acme', model: 'My par', types: [{ ...type, own: true }] }];
  assert.ok(rigFrom(s.raw, ours).fixtures.every((f) => f.bare));
  const rig = rigFrom(s.raw, ours);
  const plan = planRig(s.show(), rig);
  assert.deepEqual(plan.send.layout.map((c) => c.id), s.show().fixtures.filter((f) => f.sw).map((f) => f.id));
  assert.ok(hasChanges(plan) && isEmpty(plan), 'a layout that is gone there is no reason to forget it here');
  assert.ok(isNothing(settle(s.show(), plan, { send: false }).push), 'only when it may be sent');

  const { push, take } = settle(s.show(), plan, {});
  const changes = changesFor(s.show(), s.raw, push);
  assert.deepEqual(changes.fixtures.map((f) => [Object.keys(f), f.type.mode_id, f.type.own])[0], [['id', 'revision', 'type'], 'par4', false]);
  const sent = sentOf(s.show(), push);
  s.raw.types[0].modes[0].visual = changes.fixtures[0].type.visual;
  const now = rigFrom(s.raw, ours);
  s.run('takeRig', { rig: now, ...take, sent });
  const after = planRig(s.show(), now);
  assert.ok(isEmpty(after) && !hasChanges(after), 'settled');

  // One without anything to show has nothing to send
  s.raw.types[0].modes[0].visual = null;
  s.run('typesSave', { types: s.show().types.map((t) => ({ ...t, channels: t.channels.map(([name]) => [name, '']) })) });
  assert.deepEqual(planRig(s.show(), rigFrom(s.raw)).send.layout, []);
});

test('other channels in both places are a question, also under the same name', () => {
  const s = setup();
  const type = s.show().types.find((t) => t.id === s.get('Par 1').type);
  s.run('typesSave', { types: [{ ...type, channels: [['Dimmer', 'dim'], ['White', 'w'], ['Green', 'g'], ['Blue', 'b']] }] });
  s.raw.types[0].modes[0].visual = layout('dimmer', 'blue', 'green', 'red');
  assert.deepEqual(s.asks(), [1, 2, 3, 4].map((id) => [id, 'type']));
  s.sync({ answer: 'here' });
  assert.deepEqual([s.changes.fixtures[0].type.own, s.changes.fixtures[0].type.mode_id], [true, 'par4']);
});

test('one that is found by its address asks which name to keep', () => {
  const start = () => {
    const s = setup();
    s.raw.graph.devices.push({ ...structuredClone(s.node('f4')), id: 'g5', name: 'Front', attributes: { ...s.node('f4').attributes, fixture_id: 'f5', universe: 7, dmx_address: 1 } });
    s.run('patchAdd', { type: s.show().types[0], count: 1, first: 50, name: 'By hand', universe: 7, address: 1, place: 'Floor' });
    assert.deepEqual(s.asks(), [[50, 'name']]);
    return s;
  };
  const own = (s) => s.show().fixtures.find((f) => f.id === 50);
  const there = start();
  there.sync({ answer: 'there' });
  assert.deepEqual([own(there).name, own(there).sw.id], ['Front', 'f5']);
  there.same();

  const here = start();
  here.sync({ answer: 'here' });
  assert.deepEqual(here.changes.fixtures.map((f) => Object.keys(f)), [['id', 'revision', 'name']]);
  assert.deepEqual([own(here).name, own(here).sw.id, here.node('f5').name], ['By hand', 'f5', 'By hand']);
  assert.equal(own(here).place, 'Back', 'its place comes from StageWire');
  here.same();

  // not sent: it is a change from here, that can go there later
  const later = start();
  later.sync({ answer: 'here', send: false });
  assert.deepEqual([own(later).name, later.node('f5').name], ['By hand', 'Front']);
  assert.deepEqual([later.asks(), later.plan().send.change.map((c) => [c.id, c.what])], [[], [[50, ['name']]]]);
  later.sync();
  assert.equal(later.node('f5').name, 'By hand');
  later.same();
});
