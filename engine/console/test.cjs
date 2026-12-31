// Runs the console program, uses its screen in a browser and checks the DMX that comes out.
//   node engine/console/test.cjs <folder that engine/package.py made> [picture folder] [fake_midi]
// It runs in this Node, or in the Electron of the app when ELECTRON says where that is.
// The MIDI controller is pretended. With fake_midi, on a Mac, it goes through the system's own MIDI.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const dgram = require('node:dgram');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const [app, shots, fakeMidi] = process.argv.slice(2);
const binary = process.env.ELECTRON || process.execPath;
const PORT = 7791;
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'console-'));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
// Waits until it is right. How fast things go has a test of its own.
const until = async (read, want) => {
  const end = performance.now() + 3000;
  for (;;) {
    try { return assert.deepEqual(await read(), want); } catch (e) { if (performance.now() > end) throw e; }
    await wait(10);
  }
};

// What arrives, as a lighting node would hear it
const levels = { sacn: {}, artnet: {} };
const times = [];
let watch; // [universe, channel, value, done]
const heard = (protocol, universe, dmx) => {
  levels[protocol][universe] = dmx;
  if (protocol === 'sacn' && universe === 1) times.push(performance.now());
  if (watch && watch[0] === universe && dmx[watch[1] - 1] === watch[2]) { watch[3](); watch = null; }
};
const sacn = dgram.createSocket({ type: 'udp4', reuseAddr: true });
const sources = new Set(); // who sent it
sacn.on('message', (m) => m.length >= 638 && m.toString('latin1', 4, 13) === 'ASC-E1.17' && sources.add(m.toString('hex', 22, 38)) && heard('sacn', m.readUInt16BE(113), m.subarray(126, 638)));
const artnet = dgram.createSocket({ type: 'udp4', reuseAddr: true });
artnet.on('message', (m) => m.toString('latin1', 0, 7) === 'Art-Net' && m.readUInt16LE(8) === 0x5000 && heard('artnet', m.readUInt16LE(14), m.subarray(18)));

// A controller: what it was told, and a hand on its controls
const TOUCH = 'X-TOUCH COMPACT';
const heardMidi = [];
const hear = (from) => {
  let rest = '';
  from.stdout.on('data', (text) => {
    const lines = (rest + text).split(/\r?\n/);
    rest = lines.pop();
    for (const line of lines) if (line.startsWith('MIDI ')) heardMidi.push(line.slice(line.lastIndexOf(':') + 2));
  });
};
let device;
const plugIn = async () => {
  if (!fakeMidi) return program.stdin.write(`+${TOUCH}\n`);
  device = spawn(fakeMidi, [TOUCH], { stdio: ['pipe', 'pipe', 'inherit'] });
  hear(device);
  await new Promise((done, fail) => { device.stdout.once('data', done); device.once('exit', (code) => fail(new Error(`the fake controller stopped with code ${code}`))); });
  device.removeAllListeners('exit');
};
const pullOut = () => (fakeMidi ? device.kill() : program.stdin.write(`-${TOUCH}\n`));
const play = (...bytes) => (fakeMidi ? device.stdin.write(`${bytes.join(' ')}\n`) : program.stdin.write(`${TOUCH}: ${bytes.join(' ')}\n`));

// A StageWire with one job, that has what the console asks for (the real one is tested by hand)
const stagewire = { allowed: false, asked: [], heard: [], own: [], synced: [] };
const token = { access_token: 'short', refresh_token: 'long', user: { full_name: 'Kim', email: 'kim@example.com', role: 'manager' } };
const job = { id: 'job1', title: 'Gala', stage_width_cm: 1000, stage_height_cm: 600 };
// More jobs than a page: Gala is so old that only a search finds it, by its venue too
const jobs = [...Array.from({ length: 60 }, (_, i) => ({ id: `new${i}`, title: `Newer ${i}`, venue_name: 'Club' })), { ...job, venue_name: 'Old theatre' }];
const findJobs = (query) => jobs.filter((j) => `${j.title}|${j.venue_name}`.toLowerCase().includes((query.get('search') ?? '').toLowerCase())).slice(0, query.get('limit') ?? 100);
const fixture = (n) => ({ id: `d${n}`, kind: 'fixture', name: `Rig par ${n}`, attributes: { fixture_id: `f${n}`, fixture_position: n, universe: 4, dmx_address: n * 4 - 3, fixture_type_id: 't', fixture_mode_id: 'm' } });
const rig = [1, 2, 3].map(fixture).map((d) => ({ ...d, revision: 1 }));
const types = [{ id: 't', name: 'Gala par', manufacturer: '', modes: [{ id: 'm', name: '', footprint: 4, visual: { channels: ['dimmer', 'red', 'green', 'blue'].map((attribute, i) => ({ offset: i + 1, attribute })) } }] }];
const web = http.createServer((request, response) => {
  const page = request.url.replace('/api/v1', '').split('?')[0];
  stagewire.asked.push(`${request.method} ${page}`);
  const signedIn = request.headers.authorization === 'Bearer short';
  const [status, body] = {
    '/env-config.js': [200, 'window.__APP_CONFIG__ = {}'],
    '/auth/devices/start': [200, { device_code: 'secret', user_code: 'BCDF-GHJK', path: '/connect?code=BCDF-GHJK' }],
    '/auth/devices/collect': stagewire.allowed ? [200, token] : [202, ''],
    '/auth/refresh': request.headers['x-refresh-token'] === 'long' ? [200, token] : [401, {}],
    '/lighting/own-fixtures/console': [200, stagewire.own],
    '/lighting/own-fixtures': [stagewire.own.length ? 409 : 200, {}],
    '/jobs': [200, findJobs(new URL(request.url, 'http://x').searchParams)], '/jobs/job1': [200, job], '/jobs/job1/graph': [200, { devices: rig, edges: [] }],
    '/jobs/job1/fixture-types': [200, types], '/jobs/job1/lighting/console-sync': [200, ''],
  }[page] ?? [404, {}];
  let sent = '';
  request.on('data', (part) => { sent += part; }).on('end', () => {
    const { replace, ...own } = request.method === 'PUT' ? JSON.parse(sent) : {};
    if (own.name && (replace || status === 200)) stagewire.own = [{ id: 'own1', updated_by: 'Kim', ...own }];
    if (page.endsWith('/console-sync')) { // only names come here
      stagewire.synced.push(JSON.parse(sent));
      for (const { id, name } of stagewire.synced.at(-1).fixtures) Object.assign(rig.find((d) => d.attributes.fixture_id === id), { name, revision: 2 });
      return response.end(JSON.stringify({ ids: {}, graph: { devices: rig, edges: [] }, types }));
    }
    response.writeHead(/^.(jobs|lighting)/.test(page) && !signedIn ? 401 : replace ? 200 : status);
    response.end(typeof body === 'string' ? body : JSON.stringify(body));
  });
});
web.on('upgrade', (request, socket) => {
  socket.on('error', () => {});
  if (request.url !== '/api/v1/ws/jobs/job1?token=short') return socket.destroy();
  const key = crypto.createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
  stagewire.say = (message) => { const text = Buffer.from(JSON.stringify(message)); socket.write(Buffer.concat([Buffer.from([0x81, text.length]), text])); }; // up to 125 bytes
  let rest = Buffer.alloc(0);
  socket.on('data', (data) => {
    rest = Buffer.concat([rest, data]);
    for (;;) {
      if (rest.length < 8) return;
      const short = rest[1] & 127;
      const [length, from] = short === 126 ? [rest.readUInt16BE(2), 4] : [short, 2];
      if (rest.length < from + 4 + length) return;
      const mask = rest.subarray(from, from + 4);
      const text = Buffer.from(rest.subarray(from + 4, from + 4 + length).map((byte, i) => byte ^ mask[i % 4]));
      if ((rest[0] & 15) === 1) stagewire.heard.push(JSON.parse(text));
      rest = rest.subarray(from + 4 + length);
    }
  });
});

// Timecode as sound: a WAV of an hour that starts at 01:00:00:00, 25 frames a second. `on` says which hour is on which channel, from 1 on
const sound = path.join(data, 'timecode.wav');
function makeSound(seconds, channels = 2, on = { 2: 1 }, rate = 48000) {
  const half = rate / 4000; // samples in half a bit
  const samples = Buffer.alloc(rate * seconds * channels * 2);
  for (const [channel, hour] of Object.entries(on).map((one) => one.map(Number))) {
    let side = 1, at = 0;
    const hold = (count) => { for (let i = 0; i < count; i++, at++) samples.writeInt16LE(side * 9000, (at * channels + channel - 1) * 2); };
    for (let n = 0; n < seconds * 25; n++) {
      const bits = Array(80).fill(0);
      const put = (from, value, count) => { for (let i = 0; i < count; i++) bits[from + i] = (value >> i) & 1; };
      const both = (value, low, high, count) => { put(low, value % 10, 4); put(high, Math.floor(value / 10), count); };
      both(n % 25, 0, 8, 2);
      both(Math.floor(n / 25) % 60, 16, 24, 3);
      both(hour, 48, 56, 2);
      [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1].forEach((bit, i) => { bits[64 + i] = bit; });
      for (const bit of bits) { side = -side; hold(half); if (bit) side = -side; hold(half); }
    }
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + samples.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); head.writeUInt16LE(channels, 22); head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * channels * 2, 28); head.writeUInt16LE(channels * 2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(samples.length, 40);
  fs.writeFileSync(sound, Buffer.concat([head, samples]));
}
makeSound(6);

let program;
const start = async () => {
  program = spawn(binary, [path.join(app, 'main.mjs'), '--port', PORT, '--app', app, '--data', data, '--pretend-sound', sound, '--times', ...(fakeMidi ? [] : ['--pretend-midi'])], { stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
  if (!fakeMidi) hear(program);
  await new Promise((done, fail) => { program.stdout.once('data', done); program.once('exit', (code) => fail(new Error(`the console stopped with code ${code}`))); });
  program.on('exit', (code, signal) => console.error(`FAIL  the console program stopped by itself, with code ${code ?? signal}`));
};

const openTimecode = async (page) => {
  await page.getByRole('button', { name: 'More' }).click();
  await page.locator('.q-menu .q-item', { hasText: 'Timecode' }).click();
};
const choose = async (page, field, option) => {
  await page.locator('.q-dialog').getByRole('combobox', { name: field }).click();
  await page.locator('.q-menu .q-item', { hasText: option }).first().click();
  await page.locator('.q-menu').waitFor({ state: 'detached' });
};

(async () => {
  await Promise.all([new Promise((done) => sacn.bind(5568, done)), new Promise((done) => artnet.bind(6454, done))]);
  await start();
  // A real address of this computer, where another device would find it. A proxy has nothing to do with that.
  const lan = Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal)?.address;
  const direct = [process.env.no_proxy ?? process.env.NO_PROXY, lan].filter(Boolean).join();
  const browser = await chromium.launch({ env: { ...process.env, no_proxy: direct, NO_PROXY: direct } });
  const problems = [];
  const open = async (prepare = () => {}) => {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => problems.push(e.message));
    // When the screen sent its last command
    await page.addInitScript(() => {
      const send = WebSocket.prototype.send;
      WebSocket.prototype.send = function (text) { if (text.includes('"command"')) window.sentAt = performance.timeOrigin + performance.now(); return send.call(this, text); };
    });
    await prepare(page);
    await page.goto(`http://127.0.0.1:${PORT}/`);
    await page.getByRole('button', { name: 'Lights off' }).or(page.getByRole('button', { name: /sACN/ })).waitFor();
    return page;
  };
  const type = async (page, text) => { await page.locator('#command-line').fill(text); await page.locator('#command-line').press('Enter'); };
  const channel = (universe, at) => levels.sacn[universe]?.[at - 1];

  // Another web page must not get in
  const refused = await browser.newPage();
  assert.equal(await refused.evaluate((port) => new Promise((done) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/`);
    socket.onopen = () => done('open');
    socket.onerror = () => done('refused');
  }), PORT), 'refused');
  await refused.close();

  const page = await open(async (it) => {
    await it.route('https://api.github.com/**', (route) => route.fulfill({ json: { tag_name: 'v99.0.0' }, headers: { 'access-control-allow-origin': '*' } }));
  });
  await wait(300);
  // The version is at the end of the menu, with a newer one when there is one
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByText(`Version ${require('../../desktop/package.json').version}`).waitFor();
  assert.match(await page.getByRole('link', { name: 'Version 99.0.0 is out' }).getAttribute('href'), /^https:\/\/github\.com\/.+\/releases\/latest$/);
  await page.keyboard.press('Escape');
  await page.locator('.q-menu').waitFor({ state: 'detached' });
  assert.deepEqual(levels.sacn, {}, 'nothing is sent before it is switched on');
  await page.getByRole('button', { name: 'Lights off' }).click();
  const pick = async (field, option) => {
    await page.getByRole('combobox', { name: field }).click();
    await page.locator('.q-menu .q-item', { hasText: option }).first().click();
    await page.locator('.q-menu').waitFor({ state: 'detached' });
  };
  await pick('Send DMX as', 'sACN');
  await pick('Network', 'This computer only');
  await page.getByLabel('Only to this address').fill('127.0.0.1');
  assert.equal(await page.getByLabel('Only to this address').inputValue(), '127.0.0.1');
  await page.getByLabel('Only to this address').press('Tab');
  await page.getByText(/Sending 3 universes, [1-9]\d* times/).waitFor();
  // An address that this network can't reach: it says so instead of counting on
  const address = page.getByLabel('Only to this address');
  await address.fill('192.0.2.1');
  await address.press('Tab');
  await page.getByText(/^Nothing gets out to the lights \(.+\)/).waitFor();
  await page.getByText('Lights: problem').waitFor();
  await address.fill('127.0.0.1');
  await address.press('Tab');
  await page.getByText(/Sending 3 universes, [1-9]\d* times/).waitFor();
  console.log('PASS  the console says when nothing gets out');
  if (shots) await page.screenshot({ path: `${shots}/console-lights.png` });
  await page.getByRole('button', { name: 'Close' }).click();
  await wait(300);

  await type(page, '1 at full');
  await until(() => [...levels.sacn[1].subarray(0, 8)], [255, 255, 255, 255, 0, 0, 0, 255]);
  await page.locator('.types button', { hasText: 'Colour' }).click();
  await page.locator('.presets .cell', { hasText: 'Red' }).click();
  await until(() => [...levels.sacn[1].subarray(0, 4)], [255, 255, 0, 0]);
  console.log('PASS  levels and colours arrive on the right channels');

  // An effect runs along the pixels of the LED bars, on universe 3
  await page.locator('.types button', { hasText: 'Looks' }).click();
  await page.locator('.presets .cell', { hasText: 'Pixel run' }).click();
  const seen = new Set();
  for (let i = 0; i < 25; i++) { await wait(40); for (let c = 0; c < 104; c++) if (levels.sacn[3][c] > 100 && c % 26 < 24) seen.add(c); }
  assert.ok(seen.size > 25, `only ${seen.size} pixel channels lit up`);
  await page.locator('.presets .cell', { hasText: 'Pixel run' }).click();
  console.log('PASS  an effect runs along the pixels');

  // The fixture editor lights one cell of a bar, and lets go of it
  await page.getByRole('button', { name: 'Patch' }).click();
  await page.locator('.patch__table tr', { hasText: 'LED bar 2' }).click();
  await page.getByRole('button', { name: 'Edit type' }).click();
  await page.locator('.type .q-toggle').click();
  await page.locator('.type').getByRole('button', { name: 'Red', exact: true }).click();
  await page.getByLabel('Cell 3', { exact: true }).click();
  const bar = () => [...levels.sacn[3].subarray(26, 52)];
  const third = [0, 0, 0, 0, 0, 0, 255, 0, 0];
  await until(() => bar().slice(0, 9), third);
  assert.equal(bar()[25], 255, 'the dimmer of the bar is open');
  await wait(7000); // longer than it lasts by itself
  assert.deepEqual(bar().slice(0, 9), third);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await until(() => bar()[25], 0);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.locator('.q-dialog').waitFor({ state: 'detached' });
  console.log('PASS  the fixture editor tries a cell on the real light');

  // From a press in the browser to the network
  const lag = [], waits = [], engine = [], slow = [];
  // Does this computer stall by itself while we wait?
  let beat = performance.now(), stall = 0;
  const pulse = setInterval(() => { const t = performance.now(); stall = Math.max(stall, t - beat - 5); beat = t; }, 5);
  for (let i = 0; i < 30; i++) {
    const [text, value] = i % 2 ? ['1 at full', 255] : ['1 at 20', 51];
    await page.locator('#command-line').fill(text);
    // How well this computer keeps a plain 20 ms wait, at the same moments
    const before = performance.now();
    await wait(20);
    waits.push(performance.now() - before);
    stall = 0;
    const from = performance.now();
    const sent = times.length;
    let late;
    const came = new Promise((done, fail) => {
      watch = [1, 1, value, done];
      late = setTimeout(() => fail(new Error(`press ${i}: channel 1 did not become ${value}`)), 5000);
    });
    came.catch(() => {}); // it is waited for below
    await page.locator('#command-line').press('Enter');
    try { await came; } catch (e) {
      // Did the lights stop, or did the command not come through?
      const [typed, said, focus] = [await page.locator('#command-line').inputValue(), await page.locator('.command__message').innerText(), await page.evaluate(() => document.activeElement?.id || document.activeElement?.className)];
      throw new Error(`${e.message}. It is ${channel(1, 1)}, ${times.length - sent} packets came since, the line has "${typed}" and the console said "${said}". The focus was on "${focus}"`);
    }
    clearTimeout(late);
    const at = performance.now();
    lag.push(at - from);
    engine.push(performance.timeOrigin + at - await page.evaluate(() => window.sentAt));
    if (at - from > 60) {
      const frames = [from, ...times.slice(sent)].map((t, n, all) => Math.round(t - (all[n - 1] ?? t))).slice(1);
      slow.push(`press ${i}: ${Math.round(at - from)} ms, ${Math.round(engine.at(-1))} after the screen; this computer stalled ${Math.round(stall)} ms; frames came after ${frames} ms`);
    }
  }
  lag.sort((a, b) => a - b);
  // A computer that can't keep a plain 20 ms wait (GitHub's virtual Macs) says nothing about our timing
  clearInterval(pulse);
  if (slow.length) { console.log(`NOTE  ${slow.join('\nNOTE  ')}`); await wait(2100); } // and let the console print its times
  engine.sort((a, b) => a - b);
  console.log(`NOTE  of which from the screen to the network: usually ${engine[15].toFixed(0)} ms, slowest ${engine[29].toFixed(0)} ms`);
  const plain = waits.sort((a, b) => a - b)[28];
  const judged = plain < 35;
  console.log(`NOTE  a plain wait of 20 ms takes up to ${plain.toFixed(0)} ms on this computer${judged ? '' : ', so timing is not judged'}`);
  // Pressing the key is the robot's own work, and that is slow on GitHub's Windows
  assert.ok(!judged || engine[28] < 60, `from the screen to the network took ${engine.slice(-5).map(Math.round)} ms`);
  console.log(`${judged ? 'PASS' : 'NOTE'}  from the Enter key to the network: usually ${lag[15].toFixed(0)} ms, slowest ${lag[29].toFixed(0)} ms`);

  // A second screen shows the same and can take over
  const other = await open();
  await other.locator('.mark.is-picked[data-id="1"]').waitFor();
  await type(other, '3 at 40');
  await until(() => page.locator('.mark[data-id="3"] .mark__level').textContent(), '40');
  await until(() => channel(1, 13), 102);
  await page.getByRole('button', { name: 'Undo' }).click();
  await until(() => other.locator('.mark[data-id="3"] .mark__level').textContent(), '0');
  await until(() => channel(1, 13), 0);
  await other.close();
  // Windows come and go all evening
  for (let round = 0; round < 5; round++) {
    await Promise.all(Array.from({ length: 6 }, async (_, i) => {
      const socket = new WebSocket(`ws://127.0.0.1:${PORT}/`, { headers: { origin: `http://127.0.0.1:${PORT}` } });
      await new Promise((done, fail) => { socket.onmessage = done; socket.onerror = () => fail(new Error('a window could not connect')); });
      await wait(i * 5);
      socket.close();
    }));
  }
  // Busy hands: a few hundred commands in a row
  await new Promise((done, fail) => {
    const socket = new WebSocket(`ws://127.0.0.1:${PORT}/`, { headers: { origin: `http://127.0.0.1:${PORT}` } });
    let n = 0;
    socket.onerror = socket.onclose = () => fail(new Error(`the program was gone after ${n} commands`));
    socket.onmessage = ({ data: text }) => {
      const { type: kind } = JSON.parse(text);
      if (kind !== 'ack' && (kind !== 'snapshot' || n)) return;
      if (n++ === 1500) { socket.onclose = done; return socket.close(); }
      const [command, args] = n % 2 ? ['select', { ids: [5 + n % 4], mode: 'only' }] : ['set', { attr: 'dim', value: n % 100 }];
      socket.send(JSON.stringify({ type: 'command', n, command, args }));
    };
  });
  await type(page, 'clear');
  await type(page, 'clear');
  await type(page, '3 at 50');
  await until(() => channel(1, 13), 128);
  await page.getByRole('button', { name: 'Undo' }).click();
  await until(() => channel(1, 13), 0);
  // The number that says whether a screen still agrees is made by the program itself, and the screen makes the same
  let asked = 0;
  let compared = 0;
  const watched = await browser.newPage();
  watched.on('websocket', (socket) => {
    socket.on('framesent', ({ payload }) => { asked += String(payload).includes('"again"'); });
    socket.on('framereceived', ({ payload }) => { compared += String(payload).includes('"digest"'); });
  });
  await watched.goto(page.url());
  await type(page, '3 at 40');
  await until(() => compared > 0, true);
  await wait(300);
  assert.equal(asked, 0);
  await watched.close();
  await type(page, 'clear');
  await type(page, 'clear');
  console.log('PASS  two screens stay the same, undo included');

  // A MIDI controller is plugged in, moves faders, lights up, and is pulled out while a button is held
  await plugIn();
  await until(() => heardMidi[0], '192 0');
  await until(() => heardMidi.includes('176 9 127'), true); // the motor of the main fader
  await wait(400);
  await type(page, 'clear');
  await type(page, '1 at full');
  await until(() => channel(1, 1), 255);
  play(176, 109, 127);
  const handAt = performance.now();
  const landed = new Promise((done) => { watch = [1, 1, 128, done]; });
  play(176, 9, 64);
  await until(() => channel(1, 1), 128);
  await landed;
  console.log(`NOTE  from a MIDI fader to the network: ${(performance.now() - handAt).toFixed(0)} ms`);
  await until(() => page.locator('.exec--master .exec__cue').innerText(), '50 %');
  play(176, 9, 127);
  play(176, 109, 0);
  await until(() => channel(1, 1), 255);
  heardMidi.length = 0;
  play(144, 50, 127);
  play(128, 50, 0);
  await until(() => page.locator('.page-keys b').innerText(), '2');
  await until(() => heardMidi.some((m) => /^176 1 0$/.test(m)), true); // the motors go to the other page
  await page.getByRole('button', { name: 'Previous page' }).click();
  await until(() => heardMidi.some((m) => /^176 1 [1-9]/.test(m)), true);
  // What a control does is chosen by moving it
  await page.getByRole('button', { name: 'More' }).click();
  await page.locator('.q-menu .q-item', { hasText: 'MIDI controllers' }).click();
  await wait(700); // hands off for a moment, as the motors just moved
  play(144, 54, 127);
  play(128, 54, 0);
  await page.locator('.midi__one', { hasText: 'Play' }).waitFor();
  await pick('What it does', 'Blackout');
  await until(() => page.locator('.midi__one [role=combobox]').first().inputValue().catch(() => page.locator('.midi__one').innerText()).then((t) => /Blackout/.test(t)), true);
  if (shots) await page.screenshot({ path: `${shots}/console-midi.png` });
  heardMidi.length = 0;
  play(144, 54, 127);
  play(128, 54, 0);
  await until(() => channel(1, 1), 0);
  await until(() => heardMidi.includes('144 38 3'), true);
  play(144, 48, 127); // the main button does that too
  play(128, 48, 0);
  await until(() => channel(1, 1), 255);
  // A button can choose the layout of a window. A second one has the same list, and a layout of its own
  const second = await page.context().newPage();
  second.setDefaultTimeout(8000);
  second.on('pageerror', (e) => problems.push(e.message));
  await second.goto(`http://127.0.0.1:${PORT}/#window=2`);
  const shows = (one) => one.locator('.layouts__tab.is-current button').first().innerText();
  await until(() => shows(second), 'Pools');
  play(144, 52, 127);
  play(128, 52, 0);
  await page.locator('.midi__one', { hasText: 'Record' }).waitFor();
  await pick('What it does', 'Show a layout on the screen');
  await pick('Which layout', 'Playback');
  await pick('In which window', '2');
  play(144, 52, 127);
  play(128, 52, 0);
  await until(() => shows(second), 'Playback');
  assert.equal(await shows(page), 'Busk');
  await second.getByRole('button', { name: 'New layout' }).click();
  await second.locator('.q-menu .q-item', { hasText: 'Start with one window' }).click();
  await second.locator('#layout-name').fill('Side screen');
  await second.getByRole('button', { name: 'Done' }).click();
  await until(() => page.locator('.layouts__list').innerText().then((t) => /Side screen/.test(t)), true);
  assert.equal(await shows(page), 'Busk');
  await second.reload();
  await until(() => shows(second), 'Side screen');
  await second.close();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.locator('.q-dialog').waitFor({ state: 'detached' });
  // It can bring timecode too
  await openTimecode(page);
  await choose(page, 'Source', 'MIDI timecode');
  await choose(page, 'MIDI device', TOUCH);
  let piece = 0; // eight of them are 01:00:05:00 and up, at 25 frames
  const tape = setInterval(() => {
    const frame = Math.floor(piece / 8) * 2, s = 5 + Math.floor(frame / 25), f = frame % 25;
    const value = [f & 15, f >> 4, s & 15, s >> 4, 0, 0, 1, 2][piece % 8];
    play(0xf1, ((piece++ % 8) << 4) | value);
  }, 10);
  await page.getByText('Following', { exact: true }).waitFor();
  await until(() => page.locator('.tc__time').innerText().then((t) => /^01:00:0[5-9]/.test(t)), true);
  clearInterval(tape);
  await page.locator('.q-dialog').getByText('Lost', { exact: true }).waitFor();
  await choose(page, 'Source', 'Off');
  await page.getByRole('button', { name: 'Close' }).click();
  await page.locator('.q-dialog').waitFor({ state: 'detached' });
  play(144, 44, 127);
  await until(() => page.locator('.exec').nth(4).locator('.key--flash.is-down').count(), 1);
  pullOut();
  await until(() => page.locator('.exec').nth(4).locator('.key--flash.is-down').count(), 0);
  console.log(`PASS  a MIDI controller works both ways${fakeMidi ? ', through the MIDI of this computer' : ''}`);

  // The screen hangs, then closes. The lights go on.
  await page.locator('.exec').nth(3).locator('.key--go').click();
  await page.locator('.exec').nth(2).locator('.key--go').click();
  page.evaluate(() => { const end = performance.now() + 3000; while (performance.now() < end); }).catch(() => {});
  await wait(300);
  times.length = 0;
  // How long this computer kept us waiting: then packets are read late, however well they were sent
  let held = 0, last = performance.now();
  const watching = setInterval(() => { const t = performance.now(); held = Math.max(held, t - last - 5); last = t; }, 5);
  const pans = new Set();
  for (let i = 0; i < 40; i++) { await wait(50); pans.add(levels.sacn[2][14]); }
  assert.ok(pans.size > 10, 'the effect stopped with the screen');
  await page.close();
  await wait(2000);
  clearInterval(watching);
  const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  assert.ok(gaps.length > (judged ? 180 : 40), `${gaps.length} frames in 4 seconds`);
  assert.ok(!judged || gaps.at(-1) - held < 60, `the longest gap was ${gaps.at(-1)} ms, and this computer stood still for ${held} ms`);
  console.log(`PASS  lights go on without a screen: ${gaps.length} frames, gap usually ${gaps[gaps.length >> 1].toFixed(1)} ms, longest ${gaps.at(-1).toFixed(1)} ms`);

  // Everything is there after a restart, and it goes on sending
  program.removeAllListeners('exit');
  program.kill('SIGKILL');
  levels.sacn = {};
  await start();
  await until(() => !!levels.sacn[1], true);
  const again = await open();
  await again.getByRole('button', { name: /sACN, 3/ }).click();
  await again.getByRole('combobox', { name: 'Send DMX as' }).click();
  await again.locator('.q-menu .q-item', { hasText: 'Art-Net' }).click();
  // to everyone: the plugin listens on the same port, and one address reaches only one of the two
  await again.getByLabel('Only to this address').fill('');
  await again.getByLabel('Only to this address').press('Tab');
  const cards = Object.values(os.networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal);
  await again.getByRole('combobox', { name: 'Network' }).click();
  await again.locator('.q-menu .q-item', { hasText: cards[0].address }).click();
  await wait(300);
  levels.artnet = {};
  // Nothing changes now, and it still repeats what the levels are
  await until(() => !!levels.artnet[2], true).catch(async () => {
    throw new Error(`no Art-Net on ${JSON.stringify(cards)}: ${await again.locator('.q-dialog').innerText()}`);
  });
  // Levels that stand still go out ten times a second only, and what goes wrong is still said all the time
  await again.getByRole('combobox', { name: 'Network' }).click();
  await again.locator('.q-menu .q-item', { hasText: 'This computer only' }).click();
  const only = again.getByLabel('Only to this address');
  await only.fill('192.0.2.1');
  await only.press('Tab');
  await again.getByText(/^Nothing gets out to the lights \(.+\)/).waitFor();
  for (let i = 0; i < 40; i++) {
    assert.equal(await again.getByText(/^Nothing gets out to the lights \(.+\)/).count(), 1);
    await wait(100);
  }
  await only.fill('');
  await only.press('Tab');
  await again.getByRole('combobox', { name: 'Network' }).click();
  await again.locator('.q-menu .q-item', { hasText: cards[0].address }).click();
  await again.getByRole('button', { name: 'Close' }).click();
  await again.locator('.q-dialog').waitFor({ state: 'detached' }); // it gives the focus back when it is gone
  await type(again, '101 at full');
  await until(() => levels.artnet[1]?.[1], 255);
  console.log('PASS  it comes back after a crash, and Art-Net works too');

  // Timecode in the sound: it runs the timeline, and says so when it stops
  await openTimecode(again);
  const setup = again.locator('.q-dialog');
  await choose(again, 'Source', 'Its own clock');
  await setup.getByRole('button', { name: 'Add', exact: true }).click();
  await setup.getByLabel('Time', { exact: true }).fill('1:00:02:00');
  await setup.getByLabel('Time', { exact: true }).press('Enter');
  await choose(again, 'What happens', 'Blackout');
  await until(() => setup.locator('tbody').innerText().then((t) => /01:00:02:00\s+Blackout on/.test(t)), true);
  await setup.getByRole('button', { name: 'Source and setup' }).click();
  const before = performance.now(); // the sound starts while the menu closes, which takes a while on a slow computer
  await choose(again, 'Source', 'Sound timecode');
  await setup.getByText('Following', { exact: true }).waitFor();
  assert.match(await setup.locator('.tc__time').innerText(), /^01:00:0/);
  assert.equal(levels.artnet[1][1], 255);
  await until(() => levels.artnet[1][1], 0);
  const passed = (performance.now() - before) / 1000;
  assert.ok(passed > 1.9 && passed < 6, `the blackout came after ${passed} seconds instead of 2`);
  if (shots) await again.screenshot({ path: `${shots}/console-timecode.png` });
  await setup.getByText('Lost', { exact: true }).waitFor();
  assert.equal(levels.artnet[1][1], 0, 'the lights stay as they are');
  await choose(again, 'Source', 'Off');
  // Many channels, as Dante has. It finds the first one with timecode, and a chosen one can be higher than it looks
  makeSound(20, 48, { 3: 2, 5: 3, 40: 4 }, 24000);
  const hour = (no) => until(() => setup.locator('.tc__time').innerText().then((t) => t.slice(0, 2)), no);
  await choose(again, 'Source', 'Sound timecode');
  await hour('02');
  await setup.getByText('Timecode found on channel 3', { exact: true }).waitFor();
  await choose(again, 'Channel', 'Channel 5');
  await hour('03');
  // A long list only has the lines in view. `part` is how far down it is
  const pickChannel = async (text, part) => {
    await setup.getByRole('combobox', { name: 'Channel' }).click();
    const wanted = again.locator('.q-menu .q-item', { hasText: text });
    await until(async () => { await again.locator('.q-menu').evaluate((e, to) => { e.scrollTop = e.scrollHeight * to; }, part); return wanted.count(); }, 1);
    await wanted.click();
    await again.locator('.q-menu').waitFor({ state: 'detached' });
  };
  await pickChannel('Channel 40', 0.8);
  await hour('04');
  await setup.getByText('Following', { exact: true }).waitFor();
  assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'timecode.json'), 'utf8')).channel, 40);
  await pickChannel('Find it automatically', 0);
  await hour('02');
  await setup.getByText('Timecode found on channel 3', { exact: true }).waitFor();
  if (shots) await again.screenshot({ path: `${shots}/console-timecode-channel.png` });
  await choose(again, 'Source', 'Off');
  console.log('PASS  a channel of the sound input can be chosen');
  await setup.getByRole('button', { name: 'Close' }).click();
  await setup.waitFor({ state: 'detached' });
  await again.getByRole('button', { name: /Blackout/ }).first().click();
  await until(() => JSON.parse(fs.readFileSync(path.join(data, 'timecode.json'), 'utf8')).source, 'off');
  console.log('PASS  timecode in the sound runs the timeline');

  // StageWire: signing in, the rig, and light for its 3D view
  await new Promise((done) => web.listen(0, '127.0.0.1', done));
  const openMenu = async () => {
    await again.getByRole('button', { name: 'More' }).click();
    await again.locator('.q-menu .q-item', { hasText: 'StageWire' }).click();
  };
  await openMenu();
  // A secure connection begins
  let hello;
  const secure = net.createServer((socket) => { socket.on('error', () => {}); socket.once('data', (data) => { hello = data[0]; socket.destroy(); }); });
  await new Promise((done) => secure.listen(0, '127.0.0.1', done));
  await again.getByLabel('Address of StageWire').fill(`https://127.0.0.1:${secure.address().port}`);
  await again.getByRole('button', { name: 'Connect', exact: true }).click();
  await again.locator('.q-dialog .problem', { hasText: 'can’t be reached' }).waitFor();
  assert.equal(hello, 22, `no secure connection: ${await again.locator('.q-dialog .problem').innerText()}`);
  secure.close();
  await again.getByLabel('Address of StageWire').fill(`127.0.0.1:${web.address().port}`);
  await again.getByRole('button', { name: 'Connect', exact: true }).click();
  await again.getByText('BCDF-GHJK', { exact: true }).waitFor();
  stagewire.allowed = true;
  await again.getByText(/as Kim/).waitFor();
  await again.getByRole('combobox', { name: 'Job' }).click();
  await again.locator('.q-menu .q-item', { hasText: 'Newer 0' }).waitFor();
  await again.getByRole('combobox', { name: 'Job' }).fill('nowhere');
  await again.getByText('No job fits that').waitFor();
  await again.getByRole('combobox', { name: 'Job' }).fill('old thea');
  await again.locator('.q-menu .q-item', { hasText: 'Gala' }).waitFor();
  if (shots) await again.screenshot({ path: `${shots}/console-jobs.png` });
  await again.locator('.q-menu .q-item', { hasText: 'Gala' }).click();
  await until(() => again.getByRole('combobox', { name: 'Job' }).inputValue(), 'Gala');
  await again.getByRole('button', { name: 'Bring in the rig' }).click();
  await again.getByText('The rig here is the same as in StageWire').waitFor();
  if (shots) await again.screenshot({ path: `${shots}/console-stagewire.png` });
  await again.getByRole('button', { name: 'Close' }).click();
  await again.locator('.q-dialog').waitFor({ state: 'detached' });
  await until(() => stagewire.heard[0]?.type, 'lighting.console.hello');
  await wait(200);
  assert.equal(stagewire.heard.length, 1, 'nobody looks yet');
  stagewire.say({ type: 'lighting.console.wanted', payload: { seconds: 25 } });
  await until(() => stagewire.heard.some((m) => m.payload.universe === 4 && m.payload.levels?.length === 512), true);
  // The new pars got the first free numbers
  const number = await again.locator('.mark').evaluateAll((marks) => marks.map((m) => Number(m.dataset.id)).sort((a, b) => a - b).find((id) => id > 8));
  await type(again, `${number} at full`);
  await until(() => levels.artnet[3]?.[0], 255);
  await until(() => stagewire.heard.some((m) => m.payload.changes?.some(([channel, value]) => m.payload.universe === 4 && channel === 1 && value === 255)), true);
  // Changed in both places: it asks, and what was chosen is in both
  await type(again, 'clear');
  rig[0].name = 'Named there';
  rig[1].name = 'New name there';
  await again.getByRole('button', { name: 'Patch', exact: true }).click();
  await again.locator('.patch__table tr', { hasText: 'Rig par 1' }).click();
  await again.getByLabel('Name', { exact: true }).fill('Named here');
  await again.locator('.patch__table tr', { hasText: 'Named here' }).waitFor();
  await again.keyboard.press('Escape');
  await again.locator('.q-dialog').waitFor({ state: 'detached' });
  stagewire.say({ type: 'lighting.fixture.upsert', payload: {} });
  await again.getByRole('button', { name: 'Rig changed in StageWire' }).click();
  await again.getByText('Changed in both places').waitFor();
  assert.ok(await again.getByRole('button', { name: 'Sync', exact: true }).isDisabled(), 'the question has to be answered first');
  await again.getByRole('radio', { name: 'Here: Named here' }).click();
  if (shots) await again.screenshot({ path: `${shots}/console-conflict.png` });
  await again.getByRole('button', { name: 'Sync', exact: true }).click();
  await again.getByText('The rig here is the same as in StageWire').waitFor();
  assert.deepEqual(stagewire.synced.map((s) => s.fixtures), [[{ id: 'f1', revision: 1, name: 'Named here' }]]);
  await again.getByRole('button', { name: 'Close' }).click();
  await again.locator('.q-dialog').waitFor({ state: 'detached' });
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(data, 'stagewire.json')).mode & 0o777, 0o600, 'only this user may read the key');
  await until(() => fs.readFileSync(path.join(data, 'show.json'), 'utf8').includes('New name there'), true); // saved when it is quiet for a moment
  console.log('PASS  StageWire: signing in, the rig of a job, a change in both places, and light for its 3D view');

  // My fixtures: made here, sent to StageWire, changed and sent again, and fetched on a computer that has none
  const dialog = again.locator('.q-dialog').last();
  await again.getByRole('button', { name: 'More' }).click();
  await again.locator('.q-menu .q-item', { hasText: 'My fixtures' }).click();
  await dialog.getByRole('button', { name: 'Make a fixture' }).click();
  const edit = async (label, value) => { await again.getByLabel(label).fill(value); await again.getByRole('button', { name: 'Save type' }).click(); await again.locator('.type').waitFor({ state: 'detached' }); };
  await edit('Name of the type', 'Home par');
  const send = again.getByRole('button', { name: 'Send Home par to StageWire' });
  await send.click();
  await again.getByText('In StageWire', { exact: true }).waitFor();
  assert.deepEqual(stagewire.own[0].modes.map((m) => [m.footprint, m.visual.channels.map((c) => c.attribute).join()]), [[4, 'dimmer,red,green,blue']]);
  await again.getByRole('button', { name: /^Home par/ }).click();
  await edit('Power, W', '90');
  await again.getByText('Differs from StageWire').waitFor();
  await send.click();
  await again.getByRole('button', { name: 'Replace' }).click();
  await until(() => stagewire.own[0].power_watts, 90);
  await again.getByText('In StageWire', { exact: true }).waitFor();
  await until(() => fs.existsSync(path.join(data, 'fixtures.json')) && JSON.parse(fs.readFileSync(path.join(data, 'fixtures.json'), 'utf8'))[0]?.power, 90);
  if (shots) await again.screenshot({ path: `${shots}/console-fixtures.png` });
  await again.getByRole('button', { name: 'Delete Home par' }).click();
  await again.getByRole('button', { name: 'Delete', exact: true }).last().click();
  await again.getByRole('button', { name: 'Get it' }).click();
  await until(() => JSON.parse(fs.readFileSync(path.join(data, 'fixtures.json'), 'utf8'))[0]?.power, 90);
  await again.getByRole('button', { name: 'Close' }).click();
  await again.locator('.q-dialog').waitFor({ state: 'detached' });
  console.log('PASS  my fixtures go to StageWire and come back');

  // Companion on this computer: a program without a page, that needs a code all the same
  const knock = (origin) => new Promise((done) => {
    const headers = { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'AAAAAAAAAAAAAAAAAAAAAA==', ...(origin ? { origin } : {}) };
    const ask = http.get(`http://127.0.0.1:${PORT}/`, { headers, agent: false }, (r) => { r.resume(); done(r.statusCode); });
    ask.on('upgrade', (r, socket) => { socket.destroy(); done(r.statusCode); });
    ask.on('error', () => done('refused'));
  });
  assert.equal(await knock(), 101);
  assert.notEqual(await knock('http://evil.example'), 101, 'another page in the browser can not');
  // Someone we don't know can't keep us busy with a long story, in one piece or in many
  for (const pieces of [1, 40]) {
    const cut = await new Promise((done) => {
      const socket = net.connect(PORT, '127.0.0.1', () => socket.write(`GET / HTTP/1.1\r\nHost: 127.0.0.1:${PORT}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n\r\n`));
      const late = setTimeout(() => { socket.destroy(); done('still there'); }, 5000);
      socket.on('error', () => {});
      socket.on('close', () => { clearTimeout(late); done('cut off'); });
      socket.once('data', async () => {
        const start = Buffer.from([0x81, 0xff, 0, 0, 0, 0, 0, 0x10, 0, 0, 0, 0, 0, 0]); // text of a megabyte
        socket.write(start);
        for (let i = 0; i < pieces && !socket.destroyed; i++) { socket.write(Buffer.alloc(20000 / pieces, 32)); await wait(10); }
      });
    });
    assert.equal(cut, 'cut off');
  }
  const companion = (first) => new Promise((done) => {
    const socket = new WebSocket(`ws://127.0.0.1:${PORT}/`);
    const heard = [];
    socket.onopen = () => socket.send(JSON.stringify({ ...first, feed: 'desk' }));
    socket.onmessage = ({ data }) => { heard.push(JSON.parse(data)); if (heard.at(-1).type === 'desk') done({ socket, heard }); };
    socket.onclose = () => done({ heard });
  });
  assert.deepEqual((await companion({ type: 'pair', code: '000000' })).heard, [], 'not while it is switched off');
  await again.getByRole('button', { name: 'More' }).click();
  await again.locator('.q-menu .q-item', { hasText: 'Other devices' }).click();
  const others = again.locator('.q-dialog');
  await others.locator('.q-toggle').click();
  await choose(again, 'On this network', 'Only this computer');
  await others.getByRole('button', { name: 'Add a device' }).click();
  const { socket: keys, heard } = await companion({ type: 'pair', code: (await others.locator('.pairing__code').innerText()).replace(/\s/g, ''), name: 'Companion' });
  assert.deepEqual(heard.map((m) => m.type), ['welcome', 'desk']);
  await others.getByText('Connected').waitFor();
  await others.getByRole('button', { name: 'Close' }).click();
  await others.waitFor({ state: 'detached' });
  for (const key of ['1', 'thru', '4', 'back', '3']) keys.send(JSON.stringify({ type: 'key', key }));
  await until(() => again.locator('#command-line').inputValue(), '1 thru 3');
  keys.send(JSON.stringify({ type: 'key', key: 'clear' }));
  await until(() => again.locator('#command-line').inputValue(), '');
  const tap = async (n, kind, id, button = 0) => {
    keys.send(JSON.stringify({ type: 'tap', n, kind, id, button, down: true }));
    await until(() => heard.some((m) => m.type === 'ack' && m.n === n), true);
    return heard.find((m) => m.type === 'ack' && m.n === n).problem;
  };
  const now = (part, key) => heard.reduce((had, m) => (m.type === 'desk' && m[part] && key in m[part] ? m[part][key] : had), undefined);
  assert.equal(await tap(1, 'groups', 1), undefined);
  await until(() => now('state', 'selected') > 0, true);
  keys.send(JSON.stringify({ type: 'key', key: 'clear' }));
  await until(() => now('state', 'selected'), 0);
  assert.equal(await tap(2, 'executors', 6), undefined);
  await until(() => now('executors', 6).on, true);
  assert.equal(await tap(3, 'executors', 6, 1), undefined);
  await until(() => now('executors', 6).on, false);
  assert.match(await tap(4, 'presets', 9999), /no preset 9999/);
  keys.close();
  await again.getByRole('button', { name: 'More' }).click();
  await again.locator('.q-menu .q-item', { hasText: 'Other devices' }).click();
  await others.getByRole('button', { name: /^Remove/ }).click();
  await again.locator('.q-dialog').last().getByRole('button', { name: /Delete|Remove/ }).last().click();
  await others.locator('.q-toggle').click();
  await others.getByRole('button', { name: 'Close' }).click();
  await others.waitFor({ state: 'detached' });
  console.log('PASS  Companion on this computer needs a code, types on the command line, plays and selects, and a page can not pretend to be it');

  // Another device: it can't get in, is let in with a code, and loses its connection while it holds a flash
  assert.ok(lan, 'this computer has no network to try it on');
  const outside = `http://${lan}:${PORT}/`;
  const answer = (address, headers = {}) => new Promise((done) => http.get(address, { headers, agent: false }, (r) => { r.resume(); done(r.statusCode); }).on('error', () => done('refused')));
  assert.equal(await answer(outside), 'refused', 'nothing listens until it is switched on');
  await again.getByRole('button', { name: 'More' }).click();
  await again.locator('.q-menu .q-item', { hasText: 'Other devices' }).click();
  const devices = again.locator('.q-dialog');
  await devices.locator('.q-toggle').click();
  await choose(again, 'On this network', lan);
  await until(() => answer(outside), 200);
  assert.equal(await answer(outside, { host: `evil.example:${PORT}` }), 404);
  assert.equal(await new Promise((done) => http.request(`${outside}quit`, { method: 'POST', headers: { 'x-console': '1' }, agent: false }, (r) => done(r.statusCode)).end()), 404, 'a device can not stop it');
  await devices.getByRole('button', { name: 'Playback only' }).click();
  await devices.getByRole('button', { name: 'Add a device' }).click();
  const code = (await devices.locator('.pairing__code').innerText()).replace(/\s/g, '');
  if (shots) await again.screenshot({ path: `${shots}/console-devices.png` });
  const hand = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  let phone = await hand.newPage();
  phone.setDefaultTimeout(8000);
  phone.on('pageerror', (e) => problems.push(e.message));
  await phone.goto(outside);
  await phone.getByLabel('Code').fill(code === '123456' ? '654321' : '123456');
  await phone.getByRole('button', { name: 'Connect' }).click();
  await phone.getByText('That is not the code').waitFor();
  await phone.goto('about:blank');
  await phone.goto(`${outside}#pair=${code}`); // what the camera reads
  await phone.locator('.executors').waitFor();
  assert.equal(new URL(phone.url()).hash, '', 'the code does not stay in the address');
  assert.equal(await phone.getByText('Groups').count(), 0, 'it only plays back');
  await devices.getByText('Connected').waitFor();
  await devices.getByRole('button', { name: 'Close' }).click();
  await devices.waitFor({ state: 'detached' });
  // executor 102 is a flash: hold it, and the phone is gone
  const flashing = () => again.locator('.keys .cell', { hasText: 'White hit' }).evaluate((e) => e.classList.contains('is-running'));
  await again.locator('.layouts__list button', { hasText: 'Playback' }).first().click();
  const hit = await phone.locator('.keys .cell', { hasText: 'White hit' }).boundingBox();
  const press = async () => { await phone.mouse.move(hit.x + hit.width / 2, hit.y + hit.height / 2); await phone.mouse.down(); await until(flashing, true); };
  await press();
  await phone.close();
  await until(flashing, false);
  // It comes back without a code, and says so when the console does not answer
  phone = await hand.newPage();
  phone.setDefaultTimeout(8000);
  await phone.goto(outside);
  await phone.locator('.executors').waitFor();
  await hand.setOffline(true);
  await again.getByRole('button', { name: 'More' }).click();
  await again.locator('.q-menu .q-item', { hasText: 'Other devices' }).click();
  await devices.locator('.q-toggle').click();
  await phone.getByText('No connection to the console').waitFor();
  if (shots) await phone.screenshot({ path: `${shots}/console-phone.png` });
  assert.equal(await answer(outside), 'refused');
  await hand.setOffline(false);
  await devices.locator('.q-toggle').click();
  await phone.getByText('No connection to the console').waitFor({ state: 'detached' });
  await devices.getByRole('button', { name: /^Remove/ }).click();
  await again.locator('.q-dialog').last().getByRole('button', { name: /Delete|Remove/ }).last().click();
  await phone.getByText('taken off the list').waitFor();
  await hand.close();
  await devices.locator('.q-toggle').click();
  await until(() => answer(outside), 'refused');
  await devices.getByRole('button', { name: 'Close' }).click();
  await devices.waitFor({ state: 'detached' });
  console.log('PASS  another device needs a code, only plays back, and lets go when it is gone');

  // The screen says so when the engine is gone
  program.removeAllListeners('exit');
  program.kill('SIGKILL');
  await again.getByRole('button', { name: 'Engine not answering' }).waitFor();
  await type(again, '101 at 10');
  await until(async () => /does not answer/.test(await again.locator('.command__message').innerText()), true);
  await start();
  await again.getByRole('button', { name: /Art-Net, 4/ }).waitFor();
  console.log('PASS  the screen says when the engine is gone, and finds it again');
  assert.deepEqual(problems, []);

  // A show with something in it that this version doesn't know: the lights stay as they are, and it says so
  const crash = () => {
    program.removeAllListeners('exit');
    program.kill('SIGKILL');
    return wait(300);
  };
  const restarted = async () => {
    await crash();
    await start();
    return open();
  };
  const showFile = path.join(data, 'show.json');
  fs.writeFileSync(path.join(data, 'lights.json'), JSON.stringify({ protocol: 'sacn', network: '127.0.0.1', target: '127.0.0.1' }));
  const { demoShow } = await import('../../app/src/engine/demo.js');
  const good = { ...demoShow(), name: 'Friday' };
  const strange = demoShow();
  const effect = strange.presets.find((p) => p.type === 'effect');
  Object.values(effect.any)[0].shape = 'future';
  strange.executors[0].cues = [{ no: 1, name: 'New', fade: 0, values: { 1: { [Object.keys(effect.any)[0]]: { p: effect.id, i: 0, n: 1 } } } }];
  fs.writeFileSync(showFile, JSON.stringify(strange));
  const odd = await restarted();
  await type(odd, '1 at full');
  await until(() => channel(1, 1), 255);
  await type(odd, 'go 1');
  await odd.getByText(/the lights stand still/).waitFor();
  await wait(200);
  const sofar = times.length;
  await wait(1000);
  assert.ok(times.length - sofar > 30, `only ${times.length - sofar} packets in a second`);
  assert.equal(channel(1, 1), 255);
  console.log('PASS  the lights stay as they are when the rules go wrong');

  // A show that can't be read makes place for the one of the last good start, and neither file is lost
  fs.writeFileSync(showFile, JSON.stringify(good));
  await restarted();
  for (const text of [JSON.stringify({ ...good, executors: [null] }), JSON.stringify(good).slice(0, 5000)]) {
    fs.writeFileSync(showFile, text);
    const damaged = await restarted();
    await damaged.getByText(/The last show can't be read/).waitFor();
    assert.equal(fs.readFileSync(path.join(data, 'show.damaged.json'), 'utf8'), text);
    assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'show.before.json'), 'utf8')).name, 'Friday');
  }
  console.log('PASS  a damaged show makes place for the one of the start before');
  // Settings of the lights that make no sense are as if there were none, from a file and from a screen
  const settings = path.join(data, 'lights.json');
  const right = fs.readFileSync(settings, 'utf8');
  fs.writeFileSync(settings, 'null');
  const unset = await restarted();
  await unset.getByText('Lights off').waitFor();
  await unset.evaluate((at) => new Promise((done) => {
    const socket = new WebSocket(at);
    socket.onopen = () => { socket.send('{"type":"lights","set":null}'); socket.send('{"type":"again"}'); };
    socket.onmessage = ({ data }) => { if (JSON.parse(data).type === 'lights' && !JSON.parse(data).protocol) { socket.close(); done(); } };
  }), `ws://127.0.0.1:${PORT}/`);
  await wait(300);
  assert.equal(await unset.getByText('Lights off').count(), 1);
  await crash();
  fs.writeFileSync(settings, right);
  await start();
  console.log('PASS  damaged settings of the lights do not stop it');
  // When the show can't be written it says so, and it is saved as soon as that works again
  fs.writeFileSync(showFile, JSON.stringify(good));
  const full = await restarted();
  const unsaved = async () => (await fetch(`http://127.0.0.1:${PORT}/unsaved`, { headers: { 'x-console': '1' } })).text();
  assert.equal(await unsaved(), 'no');
  await type(full, '1 at 40');
  await until(() => fs.readFileSync(showFile, 'utf8').length > 1000, true);
  await wait(2500);
  fs.rmSync(showFile);
  fs.mkdirSync(path.join(showFile, 'in the way'), { recursive: true }); // no file can take the place of a folder
  await type(full, '1 at 50');
  await full.getByText("The show can't be saved.").waitFor();
  await full.getByText('Show not saved').waitFor();
  assert.equal(await unsaved(), 'yes');
  assert.equal((await fetch(`http://127.0.0.1:${PORT}/unsaved`)).status, 404);
  fs.rmSync(showFile, { recursive: true });
  await full.getByText('Show not saved').waitFor({ state: 'detached', timeout: 20000 });
  assert.equal(JSON.parse(fs.readFileSync(showFile, 'utf8')).name, 'Friday');
  console.log("PASS  it says when the show can't be saved, and tries again");

  // It stops by accident: what played goes on, and the screen says so. A show that made place for another comes back
  await type(full, 'clear');
  await type(full, 'clear');
  await type(full, 'go 2');
  await type(full, '1 at 60');
  await until(() => channel(1, 1), 153);
  await wait(2500);
  const revived = await restarted();
  await revived.getByText('What played goes on').waitFor();
  await until(() => channel(1, 1), 153);
  await until(() => revived.locator('.exec').nth(1).evaluate((e) => e.classList.contains('is-running')), true);
  const menu = async (what) => {
    await revived.getByRole('button', { name: 'More' }).click();
    await revived.getByText(what, { exact: true }).click();
  };
  await menu('New show');
  await revived.getByText('You find it again under Earlier shows').waitFor();
  await revived.getByRole('dialog').getByRole('button', { name: 'New show' }).click();
  await revived.getByRole('dialog', { name: 'Patch' }).getByText('No fixtures yet').waitFor();
  await revived.keyboard.press('Escape');
  await revived.getByRole('dialog', { name: 'Patch' }).waitFor({ state: 'detached' });
  await menu('Earlier shows');
  await revived.getByRole('button', { name: /^Open Friday/ }).click();
  await revived.getByRole('button', { name: 'Open', exact: true }).click();
  await until(() => revived.locator('.chip-show').textContent(), 'Friday');
  assert.equal(fs.readdirSync(path.join(data, 'earlier')).filter((file) => file.endsWith('Friday.json')).length, 1);
  await revived.close();
  console.log('PASS  what played goes on after an accident, and an earlier show comes back');

  // Colours that fade and effects that come and go, tapped as fast as a hand can
  await new Promise((done, fail) => {
    const socket = new WebSocket(`ws://127.0.0.1:${PORT}/`, { headers: { origin: `http://127.0.0.1:${PORT}` } });
    let n = 0;
    const run = (command, args) => socket.send(JSON.stringify({ type: 'command', n: ++n, command, args }));
    const pool = good.presets.filter((p) => ['effect', 'look'].includes(p.type));
    const colours = good.presets.filter((p) => p.type === 'colour');
    socket.onerror = socket.onclose = () => fail(new Error(`the program was gone after ${n} commands`));
    socket.onmessage = ({ data: text }) => { if (/"type":"say"/.test(text)) fail(new Error(`after ${n} commands it said ${text}`)); };
    socket.onopen = async () => {
      run('setFade', { of: 'all', time: 0.1 });
      for (let i = 0; i < 200; i++) {
        run('select', { ids: good.groups[(i * 5) % good.groups.length].fixtures, mode: 'only' });
        run('preset', { id: colours[(i * 7) % colours.length].id });
        run('pressPreset', { id: pool[(i * 3) % pool.length].id, down: true });
        await wait(60 + (i % 4) * 30);
      }
      socket.onclose = done;
      socket.close();
    };
  });
  console.log('PASS  it goes on when colours and effects are tapped fast for a while');

  // Types that nobody uses any more
  await new Promise((done, fail) => {
    const socket = new WebSocket(`ws://127.0.0.1:${PORT}/`, { headers: { origin: `http://127.0.0.1:${PORT}` } });
    const ids = good.fixtures.map((f) => f.id);
    const small = good.types.find((t) => t.channels.length === 4);
    let n = 0;
    socket.onerror = socket.onclose = () => fail(new Error(`the program was gone after ${n} changes of type`));
    socket.onmessage = ({ data: text }) => {
      const { type: kind, problem } = JSON.parse(text);
      if (problem) return fail(new Error(`change ${n} of type was refused: ${problem}`));
      if (kind !== 'ack' && (kind !== 'snapshot' || n)) return;
      if (n++ === 300) { socket.onclose = done; return socket.close(); }
      socket.send(JSON.stringify({ type: 'command', n, command: 'patchType', args: { ids, type: { ...small, id: `own${n}`, model: `Own ${n}` } } }));
    };
  });
  console.log('PASS  it goes on when a fixture gets another type again and again');

  // The network that was chosen has another address than the last time, as at another venue: it is found by its name
  const [[card, [{ address: itsOwn }]]] = Object.entries(os.networkInterfaces()).map(([name, all]) => [name, all.filter((a) => a.family === 'IPv4' && !a.internal)]).filter(([, all]) => all.length);
  const lightsFile = path.join(data, 'lights.json');
  fs.writeFileSync(lightsFile, JSON.stringify({ protocol: 'sacn', network: '192.0.2.10', networkName: card, target: itsOwn }));
  levels.sacn = {};
  const elsewhere = await restarted();
  await until(() => !!levels.sacn[1], true);
  await elsewhere.getByRole('button', { name: /sACN, \d/ }).click();
  await elsewhere.locator('.q-dialog').getByText(`${card}, ${itsOwn}`).waitFor();
  // To everyone, which programs on this computer hear too
  sacn.addMembership('239.255.0.1', itsOwn);
  elsewhere.close();
  fs.writeFileSync(lightsFile, JSON.stringify({ protocol: 'sacn', network: itsOwn, target: '' }));
  await crash();
  levels.sacn = {};
  await start();
  // GitHub's Macs let no program do this ("No route to host"), so there it can't be tried
  const cannot = await new Promise((done) => {
    const any = dgram.createSocket('udp4');
    any.bind(0, itsOwn, () => { any.setMulticastInterface(itsOwn); any.send('x', 5568, '239.255.0.1', (e) => { any.close(); done(e); }); });
  });
  if (cannot) console.log(`NOT TRIED  sACN by multicast, because this computer refuses it to every program: ${cannot.message}`);
  else {
    await until(() => Object.keys(levels.sacn), ['1']);
    console.log('PASS  sACN goes to everyone by multicast');
  }
  fs.writeFileSync(lightsFile, JSON.stringify({ protocol: 'sacn', network: '192.0.2.10', networkName: 'Gone', target: '127.0.0.1' }));
  await crash();
  await start();
  const lost = new WebSocket(`ws://127.0.0.1:${PORT}/`, { headers: { origin: `http://127.0.0.1:${PORT}` } });
  let said;
  lost.onmessage = ({ data: text }) => { const message = JSON.parse(text); if (message.type === 'lights') said = message.problem; };
  await until(() => said, 'The network Gone, 192.0.2.10 is not there');
  lost.close();
  console.log('PASS  the lights go on when the network has another address');
  await browser.close();

  // Without the program that sends the DMX the console stops, so that the app starts both again
  if (process.platform !== 'win32') {
    program.removeAllListeners('exit');
    const stopped = new Promise((done) => program.once('exit', done));
    require('node:child_process').execFileSync('pkill', ['-KILL', '-P', String(program.pid), 'lights']);
    assert.equal(await stopped, 4);
    fs.writeFileSync(lightsFile, JSON.stringify({ protocol: 'sacn', network: '127.0.0.1', target: '127.0.0.1' }));
    levels.sacn = {};
    await start();
    await until(() => !!levels.sacn[1], true);
    console.log('PASS  it stops when the lights program is gone, and starts again');
  }

  // It only stops for our own app
  const quit = (headers) => fetch(`http://127.0.0.1:${PORT}/quit`, { method: 'POST', headers });
  assert.equal((await quit({})).status, 404);
  program.removeAllListeners('exit');
  const stopped = new Promise((done) => program.once('exit', done));
  program.stdin.end(); // it can't end while it waits for a pretended controller
  await quit({ 'x-console': '1' });
  assert.equal(await stopped, 0);
  assert.equal(fs.readFileSync(path.join(data, 'playing.json'), 'utf8'), ''); // nothing goes on by itself the next time
  console.log('PASS  it stops when asked');
  assert.match([...sources].join(), /^[0-9a-f]{12}4[0-9a-f]{19}$/); // one source all the time, for lights that keep them apart
})().then(() => 0, (e) => { console.error(e.stack.slice(0, 1500)); return 1; }).then((code) => {
  program?.removeAllListeners('exit');
  program?.kill('SIGKILL');
  device?.kill();
  fs.rmSync(data, { recursive: true, force: true });
  process.exit(code);
});
