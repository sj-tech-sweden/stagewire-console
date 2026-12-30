import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine/engine.js';
import { emptyShow, readShow } from '../src/engine/show.js';
import { demoShow } from '../src/engine/demo.js';
import { isEmpty, planRig } from '../src/engine/sync.js';
import { createHost } from '../src/engine/host.js';
import { tidyAddress } from '../src/engine/stagewire.js';
import rows from '../src/library.json' with { type: 'json' };
import { isBlank, rigFrom } from '../src/stagewire.js';

const layout = (...attributes) => ({ channels: attributes.map((attribute, i) => ({ offset: i + 1, attribute })).filter((c) => c.attribute) });
const TYPES = [
  { id: 'par', name: 'My par', manufacturer: 'Acme', modes: [{ id: 'par4', name: '4ch', footprint: 4, visual: layout('dimmer', 'red', 'green', 'blue') }] },
  { id: 'mac', name: 'Mac Quantum Profile', manufacturer: 'Martin', modes: [{ id: 'macb', name: 'Basic', footprint: 19, visual: {} }] },
  { id: 'bar', name: 'Pixel thing', manufacturer: '', modes: [{ id: 'bar7', name: '', footprint: 7, visual: { channels: [{ offset: 7, attribute: 'shutter' }], cells: [0, 3].map((o) => ['red', 'green', 'blue'].map((attribute, i) => ({ offset: o + i + 1, attribute }))) } }] },
  { id: 'odd', name: 'Mystery', manufacturer: '', modes: [{ id: 'odd3', name: '', footprint: 3, visual: {} }] },
];
const JOB = { id: 'job1', title: 'Spring gala', stage_width_cm: 1000, stage_height_cm: 600, venue_stage_deck_height_cm: 100 };
const node = (id, name, type, mode, address, more = {}, at = {}) => ({
  id: `g-${id}`, kind: 'fixture', name, canvas_rotation: 0, canvas_x_cm: null, canvas_y_cm: null, canvas_elevation_cm: null, ...at,
  attributes: { fixture_id: id, fixture_type_id: type, fixture_mode_id: mode, universe: 1, dmx_address: address, fixture_position: Number(id.slice(1)), ...more },
});
const point = (id, name, trim, shape) => ({ id, kind: 'rigging_point', name, attributes: { trim_height_cm: trim, ...(shape ? { plot_shape: shape } : {}) } });
const raw = () => ({
  job: { ...JOB }, types: structuredClone(TYPES),
  graph: { devices: [
    { id: 'mixer', kind: 'mixer', name: 'FOH', attributes: {} },
    point('t1', 'Back', 450, { kind: 'line', points: [[100, 100], [900, 100]] }),
    point('t2', 'FOH truss', 600, { kind: 'line', points: [[200, 1000], [800, 1000]] }),
    point('m1', 'Motor', 500, { kind: 'point', points: [[500, 300]] }),
    node('f1', 'Par 1', 'par', 'par4', 1, { rigging_point_id: 't1' }, { canvas_x_cm: 180, canvas_y_cm: 80 }),
    node('f2', 'Par 2', 'par', 'par4', 5, { rigging_point_id: 't1' }),
    node('f3', 'Head', 'mac', 'macb', 20, { rigging_point_id: 't2' }),
    node('f4', 'Bar', 'bar', 'bar7', 50, {}, { canvas_x_cm: 480, canvas_y_cm: 480 }),
    node('f5', 'What', 'odd', 'odd3', null, { rigging_point_id: 'm1' }),
  ] },
});
const setup = (show = emptyShow()) => {
  const engine = createEngine(show, { now: () => 100 });
  const take = (from, remove = false) => assert.equal(engine.run('takeRig', { rig: rigFrom(from), remove }), undefined);
  return { engine, take, get: (name) => engine.state.show.fixtures.find((f) => f.name === name), plan: (from) => planRig(engine.state.show, rigFrom(from)) };
};

test('it reads a job: places in metres from the front edge, trusses, and what the channels do', () => {
  const rig = rigFrom(raw());
  assert.deepEqual(rig.trusses.map((t) => [t.name, t.x, t.y, t.z, t.length]), [['Back', 0, -5, 4.5, 8], ['FOH truss', 0, 4, 5, 6]]);
  const [par, , mac, bar, odd] = rig.fixtures;
  assert.deepEqual(par.pos, [-3, -5, 4.5]);
  assert.deepEqual(par.type.channels.map(([, role]) => role), ['dim', 'r', 'g', 'b']);
  assert.ok(mac.type.channels.some(([, role, how]) => role === 'gobo' && how.length > 3), 'the Mac comes from the library, with its gobos');
  assert.equal(bar.type.pixels, 2);
  assert.deepEqual(odd.pos, [0, -3, 5]);
  assert.deepEqual(rig.fixtures.map(isBlank), [false, false, false, false, true]);
  assert.ok(rows.length > 1000);
});

test('a type is only taken from the library when it is surely the same', () => {
  const from = raw();
  const mode = from.types[1].modes[0];
  mode.visual = layout('dimmer', 'red'); // StageWire says other channels than the library
  assert.deepEqual(rigFrom(from).fixtures[2].type.channels.slice(0, 2).map(([, role]) => role), ['dim', 'r']);
  mode.visual = {};
  mode.footprint = 18;
  assert.ok(isBlank(rigFrom(from).fixtures[2]));
});

test('the rig comes in with numbers, places and groups, and nothing is left to take', () => {
  const { engine, take, get, plan } = setup();
  take(raw());
  const { show } = engine.state;
  assert.deepEqual(show.fixtures.map((f) => [f.id, f.name, f.universe, f.address]), [[1, 'Par 1', 1, 1], [2, 'Par 2', 1, 5], [3, 'Head', 1, 20], [4, 'Bar', 1, 50], [5, 'What', 1, null]]);
  assert.equal(get('Par 1').place, 'Back');
  assert.equal(get('Par 2').place, 'Back');
  assert.equal(get('Head').kind, 'head');
  assert.equal(get('Head').place, 'FOH truss');
  assert.equal(get('Bar').pixels, 2);
  assert.deepEqual(show.groups.map((g) => [g.name, g.fixtures]), [['My par', [1, 2]]]);
  assert.deepEqual(show.stagewire, { id: 'job1', title: 'Spring gala' });
  assert.ok(isEmpty(plan(raw())));
  assert.ok(show.stage.width >= 10);
  // a show file keeps all of it
  assert.ok(isEmpty(planRig(readShow(JSON.parse(JSON.stringify(show)), demoShow), rigFrom(raw()))));
  engine.run('undo');
  assert.equal(engine.state.show.fixtures.length, 0);
});

test('later changes come in, and numbers, cues and what was changed here stay', () => {
  const { engine, take, get, plan } = setup();
  take(raw());
  engine.run('patchNumber', { id: 1, to: 11 });
  engine.run('patchName', { id: 2, name: 'My own name' });
  engine.run('patchType', { ids: [5], type: { model: 'Chosen here', channels: [['Dimmer', 'dim'], ['Red', 'r'], ['x', '']] } });
  engine.run('select', { ids: [11], mode: 'only' });
  engine.run('set', { attr: 'dim', value: 60 });
  engine.run('storeCue', { exec: 1, name: 'x' });
  assert.ok(isEmpty(plan(raw())), 'what is changed here is no news from StageWire');

  const next = raw();
  const at = (id) => next.graph.devices.find((d) => d.attributes.fixture_id === id || d.id === id);
  at('f1').name = 'Par SL';
  at('f1').attributes.dmx_address = 101;
  at('t1').attributes.trim_height_cm = 550;
  next.graph.devices.push(node('f6', 'Par 3', 'par', 'par4', 9, { rigging_point_id: 't1' }));
  next.graph.devices = next.graph.devices.filter((d) => d.attributes.fixture_id !== 'f4');
  const found = plan(next);
  assert.deepEqual(found.change.map((c) => [c.id, c.what]), [[11, ['name', 'address', 'spot']]]);
  assert.deepEqual([found.add.length, found.extra, found.trusses.change.length], [1, [4], 1]);
  take(next);
  assert.equal(get('Par SL').id, 11);
  assert.deepEqual([get('Par SL').address, get('Par SL').pos[2]], [101, 5.5]);
  assert.equal(get('My own name').pos[2], 5.5, 'it moves with the truss');
  assert.equal(engine.state.show.types.find((t) => t.id === get('What').type).model, 'Chosen here');
  assert.ok(engine.state.show.executors[0].cues[0].values[11], 'the cue still has it');
  assert.deepEqual(engine.state.show.groups[0].fixtures, [11, 2, 1]);
  assert.ok(get('Bar'), 'it is only removed when asked');
  take(next, true);
  assert.equal(get('Bar'), undefined);
});

test('what is patched here already is the same light, and the rest can go', () => {
  const { engine, take } = setup(demoShow());
  engine.run('patchAdd', { type: { model: 'Mine', channels: [['d', 'dim'], ['r', 'r'], ['g', 'g'], ['b', 'b']] }, first: 900, name: 'Old par', universe: 9, address: 1, place: 'Floor' });
  const from = raw();
  from.graph.devices.find((d) => d.attributes.fixture_id === 'f2').attributes = { ...from.graph.devices.find((d) => d.attributes.fixture_id === 'f2').attributes, universe: 9, dmx_address: 1 };
  take(from, true);
  const old = engine.state.show.fixtures.find((f) => f.id === 900);
  assert.equal(old.sw.id, 'f2');
  assert.equal(old.name, from.graph.devices.find((d) => d.attributes.fixture_id === 'f2').name, 'without an answer the name in StageWire counts');
  assert.equal(engine.state.show.fixtures.length, 5);
  assert.deepEqual(engine.state.show.groups.map((g) => g.name), [], 'the empty groups went with them');
  assert.deepEqual(engine.state.show.stage.trusses.map((t) => t.name).sort(), ['Back', 'FOH truss']);
});

// A StageWire that answers by itself
function stage(savedShow = '', saved = '') {
  const asked = [];
  const sent = [];
  const got = [];
  const files = {};
  let url = null;
  let time = 10;
  const host = createHost({
    send: (_, text) => got.push(JSON.parse(text)), save: () => {}, midiPorts: () => '[]', lights: () => '{"protocol":"off"}', computer: () => 'FOH-laptop',
    http: (id, method, to, headers, body) => asked.push({ id, method, url: to, headers: JSON.parse(headers), body: body && JSON.parse(body) }),
    socketOpen: (to) => { url = to; }, socketSend: (text) => sent.push(JSON.parse(text)), socketClose: () => { url = null; },
    saveStagewire: (text) => { files.stagewire = JSON.parse(text); },
  }, savedShow, time, '', saved);
  host.opened(1);
  return {
    host, asked, sent, got, files, socket: () => url,
    ask: (what, more) => host.message(1, JSON.stringify({ type: 'stagewire', do: what, ...more }), time),
    answer(part, status, reply, at) {
      const i = asked.findIndex((a) => a.url.includes(part));
      assert.ok(i >= 0, `nothing asked for ${part}: ${asked.map((a) => a.url)}`);
      const [one] = asked.splice(i, 1);
      host.web(one.id, status, typeof reply === 'string' ? reply : JSON.stringify(reply), at ?? one.url, time);
      return one;
    },
    wait: (seconds) => { for (let i = 0; i < seconds; i++) host.idle(++time); },
    frame: () => host.frame(time += 0.05),
    hear: (type, payload) => host.socket('text', JSON.stringify({ type, payload }), time),
    open: () => host.socket('open', '', time),
    status: () => got.filter((m) => m.type === 'stagewire').at(-1),
  };
}
const TOKEN = (n, role = 'manager') => ({ access_token: `short${n}`, refresh_token: `long${n}`, user: { full_name: 'Kim', email: 'kim@example.com', role } });

test('the address can be typed as people do', () => {
  assert.equal(tidyAddress(' StageWire.example.com/jobs/1?x '), 'https://stagewire.example.com');
  assert.equal(tidyAddress('http://a.se:81/'), 'http://a.se:81');
  assert.equal(tidyAddress('192.168.1.5:9010'), 'http://192.168.1.5:9010');
  assert.equal(tidyAddress('stagewire.local'), 'http://stagewire.local');
  assert.equal(tidyAddress('  '), '');
});

test('a fixture goes to StageWire, and replaces the one there only when asked', () => {
  const s = stage('', JSON.stringify({ address: 'https://a.se', api: 'https://a.se', refresh: 'long1', who: 'Kim', editor: true }));
  const fixture = { name: 'Bar', manufacturer: 'Own', modes: [] };
  s.ask('send', { fixture });
  s.answer('/refresh', 200, TOKEN(2));
  const sent = s.answer('/own-fixtures', 409, { detail: 'It is there' });
  assert.deepEqual([sent.method, sent.url, sent.body], ['PUT', 'https://a.se/api/v1/lighting/own-fixtures', fixture]);
  assert.deepEqual(s.got.at(-1), { type: 'swTaken', name: 'Bar', maker: 'Own' });
  s.ask('send', { fixture });
  s.answer('/own-fixtures', 401, {}); // the key ran out in between: the same again
  s.answer('/refresh', 200, TOKEN(3));
  assert.deepEqual(s.answer('/own-fixtures', 200, {}).body, fixture);
  assert.equal(s.got.findLast((m) => m.type.startsWith('sw')).type, 'swSent');
  s.ask('send', { fixture });
  s.answer('/own-fixtures', 404, {});
  assert.match(s.got.at(-1).text, /too old/);
  s.ask('fixtures');
  s.answer('/own-fixtures/console', 200, [{ id: '1' }]);
  assert.deepEqual(s.got.at(-1).fixtures, [{ id: '1' }]);
});

test('what was changed here goes to the job, and only the one that sent it gets the answer', () => {
  const s = stage('', JSON.stringify({ address: 'https://a.se', api: 'https://a.se', refresh: 'long1', who: 'Kim', editor: true }));
  const changes = { fixtures: [{ id: 'f1', revision: 2, name: 'Par SL' }] };
  const push = (status, reply) => {
    s.ask('push', { job: 'job1', changes });
    if (s.asked[0]?.url.includes('/refresh')) s.answer('/refresh', 200, TOKEN(2));
    const sent = s.answer('/jobs/job1/lighting/console-sync', status, reply);
    assert.deepEqual([sent.method, sent.body], ['POST', changes]);
    return s.got.findLast((m) => m.type.startsWith('sw'));
  };
  assert.deepEqual(push(200, { ids: {}, graph: { devices: [] }, types: [] }), { type: 'swSynced', job: 'job1', answer: { ids: {}, graph: { devices: [] }, types: [] } });
  assert.equal(push(409, { detail: { code: 'console_outdated' } }).type, 'swOutdated');
  assert.match(push(404, { detail: 'Not Found' }).text, /too old/);
  assert.match(push(404, { detail: 'Production job not found' }).text, /job not found/);
  assert.match(push(422, { detail: [] }).text, /Nothing was changed/);
  assert.match(push(0, 'the network is gone').text, /can’t be reached/);
});

test('it is allowed in the browser, and no screen sees the key', () => {
  const s = stage();
  assert.equal(s.status().step, 'off');
  s.ask('jobs');
  assert.equal(s.asked.length, 0, 'nothing is asked before it is connected');
  s.ask('connect', { address: 'stagewire.example.com' });
  s.answer('/env-config.js', 200, 'window.__APP_CONFIG__ = Object.assign({ API_BASE_URL: "https://api.example.com" }, {})');
  const start = s.answer('/auth/devices/start', 200, { device_code: 'secret', user_code: 'BCDF-GHJK', path: '/connect?code=BCDF-GHJK' });
  assert.equal(start.url, 'https://api.example.com/api/v1/auth/devices/start');
  assert.match(start.body.name, /FOH-laptop/);
  assert.deepEqual([s.status().step, s.status().code, s.status().link], ['waiting', 'BCDF-GHJK', 'https://stagewire.example.com/connect?code=BCDF-GHJK']);
  s.wait(3);
  s.answer('/collect', 202, '');
  s.wait(3);
  s.answer('/collect', 0, 'the network is gone');
  s.wait(3);
  s.answer('/collect', 200, TOKEN(1));
  assert.deepEqual([s.status().step, s.status().who, s.status().editor], ['on', 'Kim', true]);
  assert.equal(s.files.stagewire.refresh, 'long1');
  assert.doesNotMatch(JSON.stringify(s.got), /secret|short1|long1/);

  s.ask('jobs');
  assert.equal(s.answer('/jobs?', 200, [{ id: 'job1', title: 'Gala' }]).headers.authorization, 'Bearer short1');
  assert.equal(s.got.at(-1).jobs[0].title, 'Gala');
  // StageWire does the searching, and the answer says what it was for
  s.ask('jobs', { search: ' Malmö & co ' });
  const search = new Map(s.answer('/jobs?', 200, []).url.split('?')[1].split('&').map((part) => part.split('=').map(decodeURIComponent)));
  assert.deepEqual([search.get('search'), search.get('newest_first')], ['Malmö & co', 'true']);
  assert.deepEqual(s.got.at(-1), { type: 'swJobs', search: 'Malmö & co', jobs: [] });
  // the key ran out: a new one, and the same question again
  s.ask('rig', { job: 'job1' });
  s.answer('/jobs/job1/graph', 401, {});
  s.answer('/refresh', 200, TOKEN(2));
  s.answer('/fixture-types', 200, []);
  s.answer('/own-fixtures', 404, { detail: 'Not Found' }); // a StageWire from before it had those
  assert.equal(s.answer('/graph', 200, { devices: [] }).headers.authorization, 'Bearer short2');
  s.answer('/jobs/job1', 200, JOB);
  assert.deepEqual(rigFrom(s.got.findLast((m) => m.type === 'swRig')).fixtures, []);
  // signed out over there
  s.ask('jobs');
  s.answer('/jobs?', 401, {});
  s.answer('/refresh', 401, {});
  assert.equal(s.status().step, 'off');
  assert.match(s.status().problem, /signed this console out/);
  assert.equal(s.files.stagewire.refresh, undefined);
});

test('it says what is wrong with an address', () => {
  const s = stage();
  const said = (steps) => { s.ask('connect', { address: 'x.example.com' }); steps(); assert.equal(s.status().step, 'off'); return s.status().problem; };
  assert.match(said(() => s.answer('/env-config.js', 0, 'Host x not found')), /can’t be reached: Host x not found/);
  assert.match(said(() => { s.answer('/env-config.js', 404, ''); s.answer('/start', 404, 'nope'); }), /no StageWire on that address/);
  assert.match(said(() => { s.answer('/env-config.js', 200, ''); s.answer('/start', 404, { detail: 'Not Found' }); }), /too old/);
  // cancelled: a late answer changes nothing
  s.ask('connect', { address: 'x.example.com' });
  s.ask('cancel');
  s.host.web(s.asked[0].id, 200, '', '', 20);
  assert.equal(s.asked.length, 1);
});

test('the light goes to the job while somebody looks', () => {
  const saved = JSON.stringify({ address: 'https://a.se', api: 'https://a.se', refresh: 'long0', who: 'Kim', editor: true });
  const s = stage(JSON.stringify({ ...demoShow(), stagewire: { id: 'job1', title: 'Gala' } }), saved);
  s.wait(1);
  assert.equal(s.answer('/refresh', 200, TOKEN(1)).headers['x-refresh-token'], 'long0');
  assert.equal(s.socket(), 'wss://a.se/api/v1/ws/jobs/job1?token=short1');
  s.open();
  assert.deepEqual(s.sent, [{ type: 'lighting.console.hello', payload: { name: 'FOH-laptop' } }]);
  s.frame();
  assert.equal(s.sent.length, 1, 'nobody looks');
  s.hear('lighting.console.wanted', { seconds: 25 });
  s.frame();
  assert.equal(s.status().seen, true);
  assert.deepEqual(s.sent.slice(1).map((m) => [m.type, m.payload.universe, m.payload.levels.length]), [1, 2, 3].map((u) => ['lighting.console.frame', u, 512]));
  s.sent.length = 0;
  s.frame();
  assert.equal(s.sent.length, 0, 'nothing changed');
  s.host.engine.run('blackout');
  s.host.engine.run('select', { ids: [1], mode: 'only' });
  s.host.engine.run('blackout');
  s.host.engine.run('set', { attr: 'dim', value: 100 });
  s.frame();
  assert.deepEqual(s.sent.map((m) => m.payload.changes), [[[1, 255]]]);
  // a universe that nothing is patched in any more goes dark there too
  s.sent.length = 0;
  s.host.engine.run('select', { ids: s.host.engine.state.show.fixtures.map((f) => f.id), mode: 'only' });
  s.host.engine.run('set', { attr: 'dim', value: 100 });
  s.frame();
  assert.ok(s.sent.some((m) => m.payload.universe === 3));
  s.sent.length = 0;
  s.host.engine.run('patchAddress', { ids: s.host.engine.state.show.fixtures.filter((f) => f.universe === 3).map((f) => f.id), address: null });
  s.frame();
  const dark = s.sent.find((m) => m.payload.universe === 3).payload;
  assert.ok((dark.levels ?? dark.changes.map(([, v]) => v)).every((v) => v === 0));
  s.wait(26);
  s.sent.length = 0;
  s.frame();
  assert.equal(s.sent.length, 0, 'nobody looks any more');

  const changed = () => s.got.filter((m) => m.type === 'swChanged').length;
  const before = changed();
  s.hear('graph.device.upsert', { id: 'x', attributes: { channel: 1 } });
  s.hear('channel.upsert', {});
  assert.equal(changed(), before, 'what sound does is not our business');
  s.hear('graph.device.upsert', { id: 'x', attributes: { fixture_id: 'f1' } });
  assert.equal(changed(), before + 1);
  s.hear('lighting.fixture.upsert', { id: 'f1' });
  assert.equal(changed(), before + 2);

  // the network goes and comes back, and another job is another socket
  s.host.socket('closed', '', 50);
  assert.equal(s.status().live, false);
  s.wait(5);
  s.open();
  assert.equal(s.status().live, true);
  s.host.engine.run('stagewireJob', { job: { id: 'job2', title: 'Other' } });
  s.wait(1);
  assert.match(s.socket(), /job2/);
  s.host.engine.run('stagewireJob', {});
  s.wait(1);
  assert.equal(s.socket(), null);
});
