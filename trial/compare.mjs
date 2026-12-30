// Runs the console program that people have now and the trial after each other, with the same show and the same
// commands. It checks that the lights get the same levels, and measures how evenly the packets come.
//
//   node trial/compare.mjs <folder with shows> <console program> <its folder> [program to run engine.mjs with]
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import dgram from 'node:dgram';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';

const here = import.meta.dirname;
const [shows, binary, folder, node = process.execPath] = process.argv.slice(2);
const PORT = 7792;
const MEASURE = 10; // seconds
const programs = {
  now: [binary, ['--app', folder]],
  trial: [node, [path.join(here, 'engine.mjs'), '--app', path.join(here, '../app/dist')]],
};
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const levels = {};
let packets = []; // [when, whether the levels are new] of universe 2, where the spots go round
const receiver = dgram.createSocket('udp4');
receiver.on('message', (m) => {
  const universe = m.readUInt16BE(113);
  const dmx = Buffer.from(m.subarray(126));
  if (universe === 2) packets.push([performance.now(), !levels[2]?.equals(dmx)]);
  levels[universe] = dmx;
});
receiver.bind(5568, '127.0.0.1');
await once(receiver, 'listening');

async function use(name, show, work) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'compare-'));
  fs.copyFileSync(path.join(shows, `${show}.json`), path.join(data, 'show.json'));
  fs.writeFileSync(path.join(data, 'lights.json'), JSON.stringify({ protocol: 'sacn', network: '127.0.0.1', target: '127.0.0.1' }));
  const [program, args] = programs[name];
  const child = spawn(program, [...args, '--port', PORT, '--data', data], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
  let said = '';
  child.stderr.on('data', (text) => { said += text; });
  const ended = once(child, 'exit');
  await Promise.race([once(child.stdout, 'data'), ended.then(() => { throw new Error(`${name} stopped: ${said}`); })]);
  const socket = new WebSocket(`ws://127.0.0.1:${PORT}/`, { origin: `http://127.0.0.1:${PORT}`, maxPayload: 64 << 20 });
  const problems = [];
  let commands = 0;
  socket.on('message', (text) => { const m = JSON.parse(text); if (m.problem && m.type === 'ack') problems.push(m.problem); });
  await once(socket, 'open');
  const here_ = setInterval(() => socket.send('{"type":"here"}'), 1000);
  try {
    for (const key of Object.keys(levels)) delete levels[key];
    return await work((command, args_ = {}) => socket.send(JSON.stringify({ type: 'command', n: ++commands, command, args: args_ })));
  } finally {
    clearInterval(here_);
    await fetch(`http://127.0.0.1:${PORT}/quit`, { method: 'POST', headers: { 'x-console': '1' } }).catch(() => {});
    await Promise.race([ended, wait(5000).then(() => child.kill())]);
    assert.deepEqual(problems, [], `${name} refused a command`);
  }
}

// Things that stand still after a moment
const scenes = [
  [['go', { exec: 1 }], ['go', { exec: 2 }], ['go', { exec: 3 }]],
  [['go', { exec: 2 }], ['go', { exec: 3 }], ['level', { exec: 3, value: 37 }]],
  [['select', { ids: [1, 2, 3, 301], mode: 'only' }], ['set', { attr: 'dim', value: 63 }], ['set', { attr: 'r', value: 21 }], ['spread', { attr: 'b', from: 0, to: 100 }]],
  [['master', { value: 55 }], ['go', { exec: 6 }]],
  [['blackout', {}]],
];
const pictures = {};
for (const name of Object.keys(programs)) {
  pictures[name] = await use(name, 'demo', async (run) => {
    const seen = [];
    for (const scene of scenes) {
      for (const [command, args] of scene) run(command, args);
      await wait(3500);
      seen.push(Object.fromEntries(Object.entries(levels).map(([universe, dmx]) => [universe, [...dmx]])));
    }
    return seen;
  });
}
assert.deepEqual(Object.keys(pictures.now[0]), ['1', '2', '3']);
const lit = pictures.now.map((scene) => Object.values(scene).flat().filter(Boolean).length);
assert.ok(lit.slice(0, 4).every((count) => count > 20), `nothing much is lit: ${lit}`);
assert.equal(new Set(pictures.now.map((scene) => JSON.stringify(scene))).size, scenes.length, 'two scenes are the same');
assert.deepEqual(pictures.trial, pictures.now);
console.log(`PASS  the same levels on every channel, in ${scenes.length} scenes with ${lit.join(', ')} channels lit`);

for (const show of ['demo', 'bars120']) {
  for (const name of Object.keys(programs)) {
    await use(name, show, async (run) => {
      for (const exec of [1, 2, 3, 4, 5, ...(show === 'demo' ? [] : [8, 8])]) run('go', { exec });
      await wait(2500);
      packets = [];
      // Does this computer stall by itself while we listen?
      let beat = performance.now(), stall = 0;
      const pulse = setInterval(() => { const t = performance.now(); stall = Math.max(stall, t - beat - 5); beat = t; }, 5);
      // And a hand on a fader meanwhile
      const hand = setInterval(() => run('level', { exec: 2, value: 50 + Math.round(40 * Math.sin(performance.now() / 300)) }), 50);
      await wait(MEASURE * 1000);
      clearInterval(pulse);
      clearInterval(hand);
      const gaps = packets.slice(1).map(([at], i) => at - packets[i][0]).sort((a, b) => a - b);
      const fresh = packets.filter(([, other]) => other).length / MEASURE;
      const at = (part) => gaps[Math.floor((gaps.length - 1) * part)].toFixed(1);
      console.log(`${process.platform.padEnd(6)} ${show.padEnd(8)} ${name.padEnd(6)} ${(packets.length / MEASURE).toFixed(1)} packets a second, ${fresh.toFixed(1)} with new levels. Gap 1% ${at(0.01)} ms, usually ${at(0.5)}, 99% ${at(0.99)}, longest ${at(1)}. This computer stalled ${stall.toFixed(0)} ms`);
    });
  }
}
receiver.close();
