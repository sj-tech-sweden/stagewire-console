// A trial of the console program without QLC+ and Qt: the same rules (app/dist/host.js), the same screen and the same
// options as engine/console, in the JavaScript of Node, which the desktop app has inside already. The DMX goes out
// through trial/sender.cpp.
//
//   node trial/engine.mjs [--port 7790] [--app <folder with index.html and host.js>] [--data <folder>] [--sender <program>]
//   or, with the desktop app instead of Node: ELECTRON_RUN_AS_NODE=1 "StageWire Console" trial/engine.mjs ...
//
// Real MIDI controllers and timecode in sound are not in it. engine/console/midi.h and ltc.h would move to the sender.

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { parseArgs } from 'node:util';
import { WebSocket, WebSocketServer } from 'ws';

const here = import.meta.dirname;
const { values: options } = parseArgs({
  options: {
    port: { type: 'string', default: '7790' },
    app: { type: 'string', default: path.join(here, '../app/dist') },
    data: { type: 'string', default: path.join(os.homedir(), '.stagewire-console-trial') }, // not the folder of the real one
    sender: { type: 'string', default: path.join(here, 'build', process.platform === 'win32' ? 'sender.exe' : 'sender') },
    times: { type: 'boolean', default: false },
    'pretend-midi': { type: 'boolean', default: false },
    'pretend-sound': { type: 'string' }, // taken, so that the same tests can start it, but not heard
  },
});
const seconds = () => performance.now() / 1000 + 1; // above 0, as a computer that is on for a while
const file = (name) => path.join(options.data, name);
const read = (name) => { try { return fs.readFileSync(name, 'utf8'); } catch { return ''; } };

const page = read(path.join(options.app, 'index.html'));
const rules = read(path.join(options.app, 'host.js'));
if (!page || !rules) {
  console.error(`index.html or host.js is missing in ${options.app}`);
  process.exit(1);
}
fs.mkdirSync(options.data, { recursive: true });

// How long things take, printed every other second with --times: name, times, usual and longest in ms
const took = new Map();
let printed = seconds();
function time(name, since) {
  if (!options.times) return;
  const now = seconds();
  if (!took.has(name)) took.set(name, []);
  took.get(name).push((now - since) * 1000);
  if (now - printed < 2) return;
  printed = now;
  console.error(`TIMES${[...took].map(([what, list]) => { list.sort((a, b) => a - b); return `  ${what} ${list.length}x ${list[list.length >> 1].toFixed(1)}/${list.at(-1).toFixed(1)}`; }).join('')}`);
  took.clear();
}

// Files are written one after the other, next to the old one and then swapped, so a crash can't leave half a show
let quitting = false;
const waiting = new Map();
const failed = new Set();
let writing = false;
function writeNow(name, text) {
  const next = `${name}.new`;
  const f = fs.openSync(next, 'w');
  try { fs.writeSync(f, text); fs.fsyncSync(f); } finally { fs.closeSync(f); }
  fs.renameSync(next, name);
}
async function write(name, text, secret) {
  const next = `${name}.new`;
  const f = await fs.promises.open(next, 'w', secret ? 0o600 : 0o666);
  try { await f.writeFile(text); await f.sync(); } finally { await f.close(); }
  // On Windows a file can't be replaced while something reads it, such as a virus scanner or a backup
  for (let i = 0; ; i++) {
    try { return await fs.promises.rename(next, name); } catch (e) { if (i === 5) throw e; }
    await new Promise((done) => setTimeout(done, 40 << i));
  }
}
async function save(name, text, secret = false) {
  waiting.set(file(name), [text, secret]); // only the newest counts
  if (writing) return;
  writing = true;
  while (waiting.size) {
    const [[to, [what, hidden]]] = waiting;
    waiting.delete(to);
    try { await write(to, what, hidden); failed.delete(to); } catch (e) { failed.add(to); console.error(`could not save ${to}: ${e.message}`); }
  }
  writing = false;
}
const unsaved = () => failed.has(file('show.json'));

// The lights. The sender does the work, this knows which network it is and what to say about it.
const lights = { set: {}, using: '', problem: '', rate: 0, stuckSince: 0, why: '', universes: '', count: 0 };
try { lights.set = JSON.parse(read(file('lights.json')) || '{}'); } catch { /* as if it was never set */ }
const sender = spawn(options.sender, options.times ? ['--times'] : [], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
sender.on('error', (e) => { lights.problem = 'The output program is missing'; console.error(e.message); });
sender.on('exit', (code, signal) => { if (!quitting) { console.error(`the sender stopped with ${signal ?? `code ${code}`}`); process.exit(1); } });
sender.stdin.on('error', () => {}); // its end is told by exit
function tell(kind, data) {
  const head = Buffer.alloc(5);
  head.write(kind, 'latin1');
  head.writeUInt32BE(data.length, 1);
  sender.stdin.write(Buffer.concat([head, data]));
}
const networks = () => Object.entries(os.networkInterfaces()).flatMap(([name, all]) => all.filter((a) => a.family === 'IPv4').map((a) => ({ address: a.address, name })));
let known = '';
const saveLights = () => save('lights.json', JSON.stringify(lights.set, null, 1));
// The address to send from: the one that was chosen, or else what the network with the same name has now
function findNetwork(all) {
  const { network = '', networkName = '' } = lights.set;
  const exact = all.find((n) => n.address === network);
  if (exact) {
    if (exact.name !== networkName) { lights.set.networkName = exact.name; saveLights(); }
    return network;
  }
  const named = all.filter((n) => networkName && n.name === networkName);
  return (named.find((n) => !n.address.startsWith('169.254.')) ?? named[0])?.address ?? '';
}
function reopen() {
  const all = networks();
  known = JSON.stringify(all);
  const { protocol = '', target = '', network = '', networkName = '' } = lights.set;
  lights.using = findNetwork(all);
  lights.stuckSince = 0;
  const on = protocol === 'sacn' || protocol === 'artnet';
  lights.problem = on && !lights.using ? `The network ${networkName ? `${networkName}, ${network}` : network} is not there` : '';
  tell('S', Buffer.from(on && lights.using ? `${protocol}\n${lights.using}\n${target}` : '\n\n'));
}
function show(frame) {
  if (!Array.isArray(frame)) return; // the rules failed: the last levels stay
  const data = Buffer.alloc((frame.length / 2) * 514);
  lights.count = frame.length / 2;
  for (let i = 0; i < frame.length; i += 2) {
    data.writeUInt16BE(frame[i], i * 257);
    data.set(new Uint8Array(frame[i + 1]).subarray(0, 512), i * 257 + 2);
  }
  // A sender that does not keep up gets the newest later, not all of the old ones
  if (sender.stdin.writableLength < 1 << 20) tell('L', data);
}
function lightsStatus() {
  if (JSON.stringify(networks()) !== known) reopen();
  const on = !lights.problem && !!lights.using && ['sacn', 'artnet'].includes(lights.set.protocol);
  const stuck = lights.stuckSince && seconds() - lights.stuckSince > 1;
  return {
    ...lights.set, ...(lights.using && { network: lights.using }), networks: networks(), rate: lights.rate, universes: on ? lights.count : 0,
    problem: lights.problem || (stuck ? `Nothing gets out to the lights (${lights.why}). Check the cable, the network and the address.` : ''),
  };
}

// A MIDI controller that a test plays: "+name", "-name" and "name: 144 60 127" on the input, as in engine/console/midi.h
const ports = new Set();
const pretend = options['pretend-midi'];
if (pretend) {
  let rest = '';
  process.stdin.on('data', (text) => {
    const lines = (rest + text).split(/\r?\n/);
    rest = lines.pop();
    for (const line of lines) {
      if (line[0] === '+') ports.add(line.slice(1));
      else if (line[0] === '-') ports.delete(line.slice(1));
      else if (line.includes(': ')) {
        const at = line.lastIndexOf(': ');
        call('midi', line.slice(0, at), [line.slice(at + 2).split(' ').map(Number)], seconds());
        frame();
      }
    }
  });
}

// StageWire: requests and one web socket
async function request(id, method, url, headers, body) {
  let answer;
  try {
    const wanted = JSON.parse(headers || '{}');
    // The key is in the headers, so only a plain page may send us somewhere else
    const plain = !wanted.authorization && !wanted['x-refresh-token'] && method === 'GET';
    const response = await fetch(url, { method, headers: wanted, ...(body && { body }), redirect: plain ? 'follow' : 'manual', signal: AbortSignal.timeout(20000) });
    answer = [response.status, await response.text(), response.url];
  } catch (e) {
    answer = [0, e.cause?.message ?? e.message, url];
  }
  call('web', id, ...answer, seconds());
}
let line = null;
function hangUp() {
  line?.removeAllListeners().on('error', () => {}).terminate();
  line = null;
}

// What the rules can reach outside themselves
const screens = new Map();
const digest = (text) => crypto.createHash('sha256').update(text).digest('hex');
const io = {
  send(screen, text) { screens.get(screen)?.send(text); },
  save(text) { save('show.json', text); },
  savePlaying(text) { save('playing.json', text); },
  lights(set) {
    if (set) {
      const before = lights.set;
      lights.set = JSON.parse(set);
      if (!('networkName' in lights.set) && [before.network, lights.using].includes(lights.set.network)) lights.set.networkName = before.networkName;
      reopen();
      saveLights();
    }
    return JSON.stringify({ ...lightsStatus(), unsaved: unsaved() });
  },
  earlierShows() { try { return JSON.stringify(fs.readdirSync(file('earlier')).filter((f) => f.endsWith('.json')).sort()); } catch { return '[]'; } },
  keepShow(name, text) { fs.mkdirSync(file('earlier'), { recursive: true }); save(`earlier/${name}`, text); },
  earlierShow: (name) => read(file(`earlier/${name}`)),
  dropShow(name) { fs.rmSync(file(`earlier/${name}`), { force: true }); },
  midiPorts: () => JSON.stringify([...ports]),
  midiOpen: () => pretend,
  midiSend(name, bytes) { if (pretend) console.log(`MIDI ${name}: ${[...bytes].join(' ')}`); },
  saveMidi(text) { save('midi.json', text); },
  sound: () => '{"inputs":[]}',
  saveTimecode(text) { save('timecode.json', text); },
  http: request,
  socketOpen(url) {
    hangUp();
    line = new WebSocket(url);
    let why = '';
    line.on('open', () => call('socket', 'open', '', seconds()));
    line.on('message', (text) => call('socket', 'text', String(text), seconds()));
    line.on('error', (e) => { why = e.message; });
    line.on('close', () => call('socket', 'closed', why, seconds()));
  },
  // On a slow line the light is left out rather than sent too late
  socketSend(text) { if (line?.readyState === WebSocket.OPEN && line.bufferedAmount < 256 * 1024) line.send(text); },
  socketClose: hangUp,
  saveStagewire(text) { save('stagewire.json', text, true); },
  computer: () => os.hostname().split('.')[0],
  listen(address) { return open(address); },
  close(screen) {
    const socket = screens.get(screen);
    if (!socket) return;
    socket.close();
    setTimeout(() => socket.terminate(), 1000); // a device that is gone never answers
  },
  trust(screen) { const socket = screens.get(screen); if (socket) socket.trusted = true; },
  random: () => crypto.randomBytes(32).toString('hex'),
  hash: digest,
  saveFixtures(text) { save('fixtures.json', text); },
  saveRemote(text) { save('remote.json', text, true); },
};

vm.runInThisContext(rules, { filename: 'host.js' });
const saved = read(file('show.json'));
const host = globalThis.ConsoleHost.createHost(io, saved, seconds(), ...['midi', 'stagewire', 'timecode', 'remote', 'fixtures', 'show.before', 'playing'].map((name) => read(file(`${name}.json`))));
if (saved) writeNow(file(host.damaged ? 'show.damaged.json' : 'show.before.json'), saved);
function call(name, ...args) {
  const from = seconds();
  try { return host[name](...args); } catch (e) { console.error(`${name}: ${e.stack}`); } finally { time(name, from); }
}
const frame = () => show(call('frame', seconds()));
// At once, so a hand on a fader does not wait, and one time for all that came in together
let soon = false;
function showSoon() {
  if (soon) return;
  soon = true;
  setImmediate(() => { soon = false; frame(); });
}

// The sender says when it is time for a frame: its clock is exact, and Node's timers are not on Windows
let said = '';
sender.stdout.on('data', (text) => {
  const lines = (said + text).split('\n');
  said = lines.pop();
  if (lines.includes('tick')) frame();
  for (const line of lines) {
    const [, rate, why] = /^rate (\d+) (.*)$/.exec(line) ?? [];
    if (!rate) continue;
    lights.rate = Number(rate);
    lights.stuckSince = why ? lights.stuckSince || seconds() : 0;
    lights.why = why;
    call('idle', seconds());
  }
});

// The screen: one page and one web socket on the same port, as engine/console/door.h does it
const port = Number(options.port);
let last = 0;
function door(address, names, outside) {
  const own = page.replace('<head>', `<head><meta name="console-engine" content="${outside ? 'outside' : 'here'}">`);
  const known = (request) => names.includes(request.headers.host);
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 << 20 });
  const server = http.createServer((request, response) => {
    const ours = known(request) && request.headers['x-console'] !== undefined && !outside; // a web page can't send this header to us
    response.setHeader('Connection', 'close');
    if (ours && request.method === 'POST' && request.url === '/quit') {
      response.writeHead(204).end();
      return setTimeout(quit, 100);
    }
    if (ours && request.method === 'GET' && request.url === '/unsaved') return response.end(unsaved() ? 'yes' : 'no');
    const found = known(request) && request.method === 'GET' && (request.url === '/' || request.url.startsWith('/?'));
    response.writeHead(found ? 200 : 404, { 'Content-Type': found ? 'text/html; charset=utf-8' : 'text/plain', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store' });
    return response.end(found ? own : 'Not here');
  });
  server.on('upgrade', (request, socket, head) => {
    // A browser always says which page it is. Something else, such as Companion, has no page but needs a key.
    const { origin } = request.headers;
    if (!known(request) || (origin && !names.some((name) => origin === `http://${name}`))) return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    return sockets.handleUpgrade(request, socket, head, (it) => {
      const id = ++last;
      const stranger = outside || !origin;
      it.trusted = !stranger;
      screens.set(id, it);
      it.on('error', () => {});
      it.on('message', (text) => {
        if (!it.trusted && text.length > 4096) return it.terminate(); // until we know who it is it has nothing long to say
        call('message', id, String(text), seconds());
        return showSoon();
      });
      it.on('close', () => { screens.delete(id); call('closed', id, seconds()); });
      call('opened', id, seconds(), stranger);
    });
  });
  return { server, sockets };
}
let outdoors = null;
function open(address) {
  if (outdoors) {
    const { server, sockets } = outdoors;
    outdoors = null;
    server.close();
    setImmediate(() => { for (const it of sockets.clients) it.terminate(); }); // the one who closes it may be in the middle of something
  }
  if (!address) return '';
  if (!networks().some((n) => n.address === address)) return `Other devices can't get in on ${address}: it is not an address of this computer`;
  outdoors = door(address, [`${address}:${port}`], true);
  outdoors.server.on('error', (e) => console.error(`other devices can't get in on ${address}: ${e.message}`));
  outdoors.server.listen(port, address);
  return '';
}

async function quit() {
  if (quitting) return;
  quitting = true;
  call('save');
  for (let i = 0; i < 100 && writing; i++) await new Promise((done) => setTimeout(done, 20)); // what is waiting is still written
  sender.stdin.end();
  process.exit();
}
process.on('SIGTERM', quit);
process.on('SIGINT', quit);
try { os.setPriority(os.constants.priority.PRIORITY_HIGH); } catch { /* on Linux and Mac that is not allowed to everyone */ }

reopen();
const inside = door('127.0.0.1', [`127.0.0.1:${port}`, `localhost:${port}`], false).server;
inside.on('error', (e) => { console.error(`port ${port} is taken: ${e.message}`); quitting = true; process.exit(3); });
inside.listen(port, '127.0.0.1', () => console.log(`StageWire Console is running. The screen is at http://127.0.0.1:${port}`));
