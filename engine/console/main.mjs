// The console as a program on this computer. It runs the console's rules (app/dist/host.js) and gives the DMX they
// come up with to the lights program (engine/lights), which sends it. The screen is a web page that it serves to
// this computer, and to other devices when someone switches that on. When the screen freezes or closes, the lights go on.
//
//   node engine/console/main.mjs [--port 7790] [--app <folder with index.html, host.js and the lights program>] [--data <folder>]
//
// The desktop app (desktop/) runs it with its own Electron, as if that was Node (ELECTRON_RUN_AS_NODE), and shows the
// screen. It stops on POST /quit, not when the app is gone, so the lights survive that too.
//
// The rules run 50 times a second, when the lights program says that it is time: its clock is exact, and the timers of
// JavaScript are not. It keeps sending the last levels if the rules are late.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import vm from 'node:vm';
import { createDoor } from './door.mjs';
import { createFiles, read } from './files.mjs';
import { createLights } from './lights.mjs';
import { createWeb } from './web.mjs';

const { values: options } = parseArgs({
  options: {
    port: { type: 'string', default: '7790' },
    app: { type: 'string', default: import.meta.dirname },
    data: { type: 'string', default: path.join(os.homedir(), '.stagewire-console') }, // the app gives its own folder
    times: { type: 'boolean', default: false }, // print how long things take
    // For tests: MIDI controllers from the input instead of real ones, and the sound of timecode from a WAV file
    'pretend-midi': { type: 'boolean', default: false },
    'pretend-sound': { type: 'string' },
  },
});
const port = Number(options.port);
const seconds = () => Number(process.hrtime.bigint()) / 1e9;

// How long things take, printed every other second with --times: name, times, usual and longest in ms
const took = new Map();
let printed = performance.now();
function time(name, from) {
  if (!options.times) return;
  const now = performance.now();
  if (!took.has(name)) took.set(name, []);
  took.get(name).push(now - from);
  if (now - printed < 2000) return;
  printed = now;
  console.error(`TIMES${[...took].map(([what, list]) => { list.sort((a, b) => a - b); return `  ${what} ${list.length}x ${list[list.length >> 1].toFixed(1)}/${list.at(-1).toFixed(1)}`; }).join('')}`);
  took.clear();
}

const page = read(path.join(options.app, 'index.html'));
const rules = read(path.join(options.app, 'host.js'));
if (!page || !rules) {
  console.error(`index.html or host.js is missing in ${options.app}`);
  process.exit(1);
}

let host;
function call(name, ...args) {
  const from = performance.now();
  try { return host[name](...args); } catch (e) { console.error(`${name}: ${e?.stack ?? e}`); } finally { time(name, from); }
}
const frame = () => lights.show(call('frame', seconds()));
// At once, so a hand on a fader does not wait, and one time for all that came in together
let soon = false;
function showSoon() {
  if (soon) return;
  soon = true;
  setImmediate(() => { soon = false; frame(); });
}

// The port first: when it is taken, most likely the console runs already, and its show and lights are not ours to touch
const screens = new Map(); // number -> web socket
let last = 0;
function arrived(socket, stranger) {
  if (!host) return socket.terminate();
  const id = ++last;
  screens.set(id, socket);
  socket.on('message', (text) => {
    if (!screens.has(id) || socket.readyState !== socket.OPEN) return;
    call('message', id, String(text), seconds());
    showSoon();
  });
  socket.on('close', () => { screens.delete(id); call('closed', id, seconds()); });
  return call('opened', id, seconds(), stranger);
}
const here = createDoor(page, [`127.0.0.1:${port}`, `localhost:${port}`], false, { arrived, quit: () => quit(), unsaved: () => files.failed('show.json') });
try {
  await here.listen(port, '127.0.0.1');
} catch (e) {
  console.error(`port ${port} is taken: ${e.message}`);
  process.exit(3);
}

const files = createFiles(options.data, time);
// Who we are to the lights. The same at every start, see engine/lights/output.h
let id = files.read('sender-id').trim();
if (!/^[0-9a-f]{32}$/.test(id)) {
  id = crypto.randomUUID().replaceAll('-', '');
  files.save('sender-id', id);
}
let quitting = false;
const lights = createLights(path.join(options.app, process.platform === 'win32' ? 'lights.exe' : 'lights'), [
  '--id', id, ...(options.times ? ['--times'] : []), ...(options['pretend-midi'] ? ['--pretend-midi'] : []), ...(options['pretend-sound'] ? ['--pretend-sound', options['pretend-sound']] : []),
], files, {
  tick: () => host && frame(),
  second: () => host && call('idle', seconds()),
  midi(name, bytes) { if (host) { call('midi', name, [bytes], seconds()); showSoon(); } },
  devices: () => host && call('devices', seconds()),
  ltc: (frames) => host && call('ltc', frames, seconds()),
  gone(why) {
    if (quitting) return;
    // Without it there is no light. The app starts everything again, and what played goes on
    console.error(`the lights program stopped with ${why}`);
    // What is being written still gets its moment
    Promise.race([files.done(), new Promise((done) => setTimeout(done, 500))]).then(() => process.exit(4));
  },
});
const web = createWeb((...answer) => call('web', ...answer, seconds()), (what, text) => call('socket', what, text, seconds()));

// The door for other devices, when someone switched that on. The rules decide who gets in.
let outdoors = null; // { address, door, state: 'opening', 'open' or 'failed', why }
function listen(address) {
  if (outdoors && outdoors.address !== address) {
    outdoors.door.close();
    outdoors = null;
  }
  if (!address) return '';
  if (outdoors && outdoors.state !== 'failed') return outdoors.why;
  // When it failed the rules ask again every second. Until it works they hear why it didn't
  const it = { address, door: createDoor(page, [`${address}:${port}`], true, { arrived }), state: 'opening', why: outdoors?.why ?? '' };
  outdoors = it;
  it.door.listen(port, address).then(() => Object.assign(it, { state: 'open', why: '' }), (e) => {
    const first = !it.why;
    Object.assign(it, { state: 'failed', why: `Other devices can't get in on ${address}: ${e.message}` });
    if (!first || outdoors !== it) return;
    console.error(it.why);
    call('shut', it.why);
  });
  return it.why;
}

// What the rules can reach outside themselves
const io = {
  send(screen, text) { screens.get(screen)?.send(text); },
  save(text) { files.save('show.json', text); },
  savePlaying(text) { files.save('playing.json', text); }, // for when the program stops by accident
  lights(set) {
    if (set) lights.set(JSON.parse(set));
    return JSON.stringify({ ...lights.status(), unsaved: files.failed('show.json') });
  },
  // Shows that made place for another one. The rules check the names
  earlierShows: () => JSON.stringify(files.list('earlier')),
  keepShow(file, text) { files.save(`earlier/${file}`, text); },
  earlierShow: (file) => files.read(`earlier/${file}`),
  dropShow(file) { files.remove(`earlier/${file}`); },
  midiPorts: () => JSON.stringify(lights.midiPorts()),
  midiOpen: lights.midiOpen,
  midiSend: lights.midiSend,
  saveMidi(text) { files.save('midi.json', text); },
  sound: (wanted) => JSON.stringify(lights.sound(JSON.parse(wanted))),
  saveTimecode(text) { files.save('timecode.json', text); },
  http: web.request,
  socketOpen: web.open,
  socketSend: web.send,
  socketClose: web.close,
  saveStagewire(text) { files.save('stagewire.json', text, true); },
  computer: () => os.hostname().split('.')[0],
  listen,
  close(screen) {
    const socket = screens.get(screen);
    if (!socket) return;
    socket.close(); // what was said is still sent
    setTimeout(() => socket.terminate(), 1000).unref(); // a device that is gone never answers
  },
  trust(screen) { const socket = screens.get(screen); if (socket) socket.stranger = false; },
  random: () => crypto.randomBytes(32).toString('hex'),
  hash: (text) => crypto.createHash('sha256').update(text).digest('hex'),
  saveFixtures(text) { files.save('fixtures.json', text); },
  saveRemote(text) { files.save('remote.json', text, true); },
};

vm.runInThisContext(rules, { filename: 'host.js' });
const saved = files.read('show.json');
host = globalThis.ConsoleHost.createHost(io, saved, seconds(), ...['midi', 'stagewire', 'timecode', 'remote', 'fixtures', 'show.before', 'playing'].map((name) => files.read(`${name}.json`)));
// The last good show stays as a copy, in case the next one can't be read. One that can't is kept too, for someone to look at.
if (saved) files.save(host.damaged ? 'show.damaged.json' : 'show.before.json', saved);

async function quit() {
  if (quitting) return;
  quitting = true;
  call('save');
  await files.done(); // what is waiting is still written
  lights.close();
  setTimeout(() => process.exit(), 100); // and the answer still sent
}
process.on('SIGTERM', quit);
process.on('SIGINT', quit);

if (options['pretend-midi']) {
  let rest = '';
  process.stdin.setEncoding('utf8').on('data', (text) => {
    const lines = (rest + text).split(/\r?\n/);
    rest = lines.pop();
    for (const line of lines) if (line) lights.pretend(line);
  });
}
// Before other programs when it is busy. On Linux and Mac that is not for everyone
try { os.setPriority(os.constants.priority.PRIORITY_HIGH); } catch { /* then it goes as the others do */ }
console.log(`StageWire Console is running. The screen is at http://127.0.0.1:${port}`);
