// Runs the console program, uses its screen in a browser and checks the DMX that comes out.
//   node engine/console/test.cjs <console binary> <folder with index.html, host.js and plugins> [picture folder] [fake_midi]
// The MIDI controller is pretended. With fake_midi, on a Mac, it goes through the system's own MIDI.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const dgram = require('node:dgram');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const [binary, app, shots, fakeMidi] = process.argv.slice(2);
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
sacn.on('message', (m) => m.length >= 638 && m.toString('latin1', 4, 13) === 'ASC-E1.17' && heard('sacn', m.readUInt16BE(113), m.subarray(126, 638)));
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

let program;
const start = async () => {
  program = spawn(binary, ['--port', PORT, '--app', app, '--data', data, '--times', ...(fakeMidi ? [] : ['--pretend-midi'])], { stdio: ['pipe', 'pipe', 'inherit'] });
  if (!fakeMidi) hear(program);
  await new Promise((done, fail) => { program.stdout.once('data', done); program.once('exit', (code) => fail(new Error(`the console stopped with code ${code}`))); });
};

(async () => {
  await Promise.all([new Promise((done) => sacn.bind(5568, done)), new Promise((done) => artnet.bind(6454, done))]);
  await start();
  const browser = await chromium.launch();
  const problems = [];
  const open = async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => problems.push(e.message));
    // When the screen sent its last command
    await page.addInitScript(() => {
      const send = WebSocket.prototype.send;
      WebSocket.prototype.send = function (text) { if (text.includes('"command"')) window.sentAt = performance.timeOrigin + performance.now(); return send.call(this, text); };
    });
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

  const page = await open();
  await wait(300);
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
  await page.getByLabel('Only to this address').press('Tab');
  await page.getByText(/Sending 3 universes, [1-9]\d* times/).waitFor();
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
    const came = new Promise((done) => { watch = [1, 1, value, done]; });
    await page.locator('#command-line').press('Enter');
    await came;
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
  const pans = new Set();
  for (let i = 0; i < 40; i++) { await wait(50); pans.add(levels.sacn[2][14]); }
  assert.ok(pans.size > 10, 'the effect stopped with the screen');
  await page.close();
  await wait(2000);
  const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  assert.ok(gaps.length > (judged ? 180 : 40), `${gaps.length} frames in 4 seconds`);
  assert.ok(!judged || gaps.at(-1) < 60, `the longest gap was ${gaps.at(-1)} ms`);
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
  await again.getByRole('button', { name: 'Close' }).click();
  await again.locator('.q-dialog').waitFor({ state: 'detached' }); // it gives the focus back when it is gone
  await type(again, '101 at full');
  await until(() => levels.artnet[1]?.[1], 255);
  console.log('PASS  it comes back after a crash, and Art-Net works too');

  // The screen says so when the engine is gone
  program.removeAllListeners('exit');
  program.kill('SIGKILL');
  await again.getByRole('button', { name: 'Engine not answering' }).waitFor();
  await type(again, '101 at 10');
  await until(async () => /does not answer/.test(await again.locator('.command__message').innerText()), true);
  await start();
  await again.getByRole('button', { name: /Art-Net, 3/ }).waitFor();
  console.log('PASS  the screen says when the engine is gone, and finds it again');
  await browser.close();
  assert.deepEqual(problems, []);

  // It only stops for our own app
  const quit = (headers) => fetch(`http://127.0.0.1:${PORT}/quit`, { method: 'POST', headers });
  assert.equal((await quit({})).status, 404);
  program.removeAllListeners('exit');
  const stopped = new Promise((done) => program.once('exit', done));
  program.stdin.end(); // it can't end while it waits for a pretended controller
  await quit({ 'x-console': '1' });
  assert.equal(await stopped, 0);
  console.log('PASS  it stops when asked');
})().then(() => 0, (e) => { console.error(e.stack.slice(0, 1500)); return 1; }).then((code) => {
  program?.removeAllListeners('exit');
  program?.kill('SIGKILL');
  device?.kill();
  fs.rmSync(data, { recursive: true, force: true });
  process.exit(code);
});
