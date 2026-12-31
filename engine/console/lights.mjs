// The lights program (engine/lights) as the rules see it: the DMX that goes out, the MIDI controllers and the sound inputs.
import { spawn } from 'node:child_process';
import os from 'node:os';

const PROTOCOLS = ['sacn', 'artnet'];
const HINT = process.platform === 'darwin'
  ? 'Check the cable and the address. Then look in System Settings, Privacy & Security, Local Network: StageWire Console should be on. If it is on already, switch it off and on again.'
  : 'Check the cable, the network and the address.';
const NO_SOUND = { inputs: [], open: false, problem: '', channels: 0, found: 0, level: 0 };

const networks = () => Object.entries(os.networkInterfaces()).flatMap(([name, all]) => all.filter((a) => a.family === 'IPv4').map(({ address }) => ({ address, name })));

/** `hears` gets what comes from the program: tick(), midi(name, bytes), devices(), ltc(json), second() and gone(why). */
export function createLights(program, args, files, hears) {
  // ── The program ──
  const child = spawn(program, args, { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  let gone = false;
  const over = (why) => { if (!gone) { gone = true; hears.gone(why); } };
  child.on('error', (e) => over(e.message));
  child.on('exit', (code, signal) => over(signal ?? `code ${code}`));
  child.stdin.on('error', () => {}); // then it stops, and exit tells
  function tell(kind, data) {
    const what = Buffer.from(data);
    const head = Buffer.alloc(5);
    head.write(kind, 'latin1');
    head.writeUInt32BE(what.length, 1);
    child.stdin.write(Buffer.concat([head, what]));
  }
  const line = (text) => String(text).replaceAll('\n', ' ');
  const tellLines = (kind, ...lines) => tell(kind, lines.map(line).join('\n'));

  // ── The DMX ──
  // Settings from a damaged file or another device can be anything
  const settings = (found) => (found && typeof found === 'object' && !Array.isArray(found) ? found : {});
  let set = {};
  try { set = settings(JSON.parse(files.read('lights.json') || '{}')); } catch { /* as if it was never set */ }
  let all = networks();
  let using = ''; // the address of the network that is used now, empty when it is not there
  let problem = '';
  let universes = 0;
  let rate = 0;
  let stuckSince = 0; // from when on no packet got out, or 0
  let why = '';

  const keep = () => files.save('lights.json', JSON.stringify(set, null, 1));
  // The address to send from. The one that was chosen, or else what the network with the same name has now: another
  // router gives the computer another address. One that Windows and Mac make up without a router (169.254) comes last.
  function findNetwork() {
    const { network = '', networkName = '' } = set;
    const chosen = all.find((n) => n.address === network);
    if (chosen) {
      if (chosen.name !== networkName) { set.networkName = chosen.name; keep(); }
      return network;
    }
    const named = all.filter((n) => networkName && n.name === networkName);
    return (named.find((n) => !n.address.startsWith('169.254.')) ?? named[0])?.address ?? '';
  }
  function open() {
    const { protocol = '', target = '', network = '', networkName = '' } = set;
    using = findNetwork();
    stuckSince = 0;
    const on = PROTOCOLS.includes(protocol);
    problem = on && !using ? `The network ${networkName ? `${networkName}, ${network}` : network} is not there` : '';
    tellLines('S', ...(on && using ? [protocol, using, target] : ['', '', '']));
    if (on && using) console.error(`sending ${protocol} on ${using} to ${target || 'everyone'}`);
  }

  // ── MIDI. The rules want an answer at once, and the program can take a while ──
  let ports = [];
  const devices = new Map(); // name -> 'asked', 'open' or 'failed'

  // ── The sound inputs ──
  let sound = NO_SOUND;
  let asked = 0; // the number of the last question
  let since = 0; // and of the first one about this input
  let wanted = '';

  let rest = '';
  child.stdout.setEncoding('utf8').on('data', (text) => {
    const lines = (rest + text).split('\n');
    rest = lines.pop();
    let tick = false;
    for (const one of lines) {
      const [what, a, b] = JSON.parse(one);
      if (what === 'tick') tick = true;
      else if (what === 'midi') hears.midi(a, b);
      else if (what === 'ltc') hears.ltc(JSON.stringify(a));
      else if (what === 'sent') console.log(`MIDI ${a}: ${b.join(' ')}`);
      else if (what === 'ports') {
        ports = a;
        for (const name of devices.keys()) if (!ports.includes(name)) devices.delete(name);
        hears.devices();
      } else if (what === 'opened') {
        if (!devices.has(a)) continue; // it was closed, or is gone
        const before = devices.get(a);
        devices.set(a, b ? 'open' : 'failed');
        if (before !== devices.get(a)) hears.devices();
      } else if (what === 'sound') {
        // The rules look now and then, so the loudest since then counts
        if (a >= since) sound = { ...b, level: Math.max(sound.level, b.level) };
      } else if (what === 'rate') {
        rate = a;
        why = b;
        stuckSince = why ? stuckSince || performance.now() : 0;
        hears.second();
      }
    }
    if (tick) hears.tick(); // one, also when several were missed
  });

  open();
  return {
    /** New levels: [universe, ArrayBuffer, universe, ArrayBuffer, ...]. Anything else means that the rules failed: the last ones stay. */
    show(frame) {
      if (!Array.isArray(frame) || child.stdin.writableLength > 1 << 20) return;
      universes = frame.length / 2;
      const data = Buffer.alloc(universes * 514);
      for (let i = 0; i < universes; i++) {
        data.writeUInt16BE(frame[i * 2], i * 514);
        data.set(new Uint8Array(frame[i * 2 + 1]).subarray(0, 512), i * 514 + 2);
      }
      tell('L', data);
    },
    set(next) {
      const { network, networkName } = set;
      set = settings(next);
      // One that is not there now keeps the name it had
      if (!('networkName' in set) && networkName && (set.network === network || set.network === using)) set.networkName = networkName;
      open();
      keep();
    },
    status() {
      const now = networks();
      if (JSON.stringify(now) !== JSON.stringify(all)) { all = now; open(); }
      const stuck = !problem && stuckSince && performance.now() - stuckSince > 1000;
      return {
        ...set, ...(using && { network: using }), networks: all, rate,
        universes: PROTOCOLS.includes(set.protocol) && using ? universes : 0,
        problem: stuck ? `Nothing gets out to the lights (${why}). ${HINT}` : problem,
      };
    },
    networks: () => all,

    midiPorts: () => ports,
    /** True when it is open (or closed), false when that failed, and nothing when the answer has yet to come: hears.devices() tells */
    midiOpen(name, on) {
      if (!on) {
        devices.delete(name);
        tellLines('O', 0, name);
        return true;
      }
      const now = devices.get(name);
      if (now === 'open') return true;
      if (now === 'asked') return undefined;
      if (!now) devices.set(name, 'asked');
      tellLines('O', 1, name);
      return now ? false : undefined;
    },
    midiSend(name, bytes) {
      const to = Buffer.from(name);
      if (to.length < 256) tell('M', Buffer.concat([Buffer.from([to.length]), to, Buffer.from(bytes)]));
    },
    /** A line for a controller that is pretended, see engine/lights/midi.h */
    pretend: (text) => tellLines('T', text),

    sound({ on = false, name = '', channel = 0, look = false }) {
      asked++;
      const now = JSON.stringify([on, name, channel]);
      if (now !== wanted) {
        wanted = now;
        since = asked;
        sound = { ...NO_SOUND, inputs: sound.inputs }; // what is known is about another one
      }
      tellLines('A', asked, on ? 1 : 0, Math.trunc(channel) || 0, look ? 1 : 0, name);
      const answer = sound;
      sound = { ...sound, level: 0 };
      return answer;
    },
    close() { gone = true; child.stdin.end(); },
  };
}
