// Other devices: a phone, an iPad or another computer that shows the console. It is off until someone
// switches it on, and then the engine also listens on one network of this computer (engine/console/main.mjs).
//
// A device gets in with a code that this computer shows for a few minutes, and keeps a key of its own for
// the next time. Here only the hash of the key is kept, apart from the show. A device has full control,
// or only plays back. What it sends is not encrypted, because no certificate for an address on
// such a network would be trusted, and the screen says so.
//
// Another program on this computer, such as Companion, gets in the same way. That needs no network, so there is
// a choice for this computer only.
//
// From a device: hello { token } or pair { code, name }, and later leave {}. With `feed: 'desk'` it gets what keys show (feed.js). To it: welcome { level, name, token },
// refused { why }. From a screen on this computer: remote { do: 'set', 'pair', 'stopPair', 'device' or 'remove' }.
//
// `io`: listen(address) -> what went wrong, and '' stops. What goes wrong later comes in shut(); close(screen); trust(screen); random() -> 64 hex digits;
// hash(text); saveRemote(text).

const PAIR_FOR = 300; // seconds that a code is good
const TRIES = 5; // wrong codes before it is not good any more
const ENTER = 10; // seconds to say who it is
const WAITING = 8; // devices that have not said it yet, at the same time
const MOST = 50;
const HERE = '127.0.0.1'; // the console always listens there, so that takes no io.listen
export const SILENT = 10; // seconds without a word, and a device is gone

// What a device may do that only plays back: the executors, the master and the tempo
export const PLAYBACK = ['go', 'back', 'press', 'fader', 'goto', 'off', 'allOff', 'flash', 'level', 'page', 'master', 'blackout', 'bpm', 'tap', 'effectSpeed', 'effectSize'];
const LEVELS = ['full', 'playback'];

export function createRemote(io, saved, { networks, tell, send, admit }) {
  let kept = {};
  try { kept = JSON.parse(saved) ?? {}; } catch { /* never used */ }
  kept = { on: kept.on === true, network: kept.network ?? null, devices: Array.isArray(kept.devices) ? kept.devices : [] };
  let listening = ''; // the address
  let problem = '';
  let pair = null; // { code, level, until, tries }
  let result = ''; // what became of the last code
  let time = 0;
  const guests = new Map(); // screen -> { device, since }

  const keep = () => io.saveRemote(JSON.stringify(kept));
  const here = (id) => [...guests].filter(([, g]) => g.device === id).map(([screen]) => screen);
  const status = () => ({
    type: 'remote', on: kept.on, network: kept.network, address: listening, problem, result,
    pair: pair && { code: pair.code, level: pair.level, left: Math.max(0, Math.round(pair.until - time)) },
    devices: kept.devices.map(({ id, name, level, seen }) => ({ id, name, level, seen, here: here(id).length > 0 })),
  });
  const changed = () => tell(status());

  // The network that was chosen. The computer may have another address on it than yesterday.
  function wanted() {
    if (!kept.on || !kept.network) return '';
    if (kept.network.address === HERE) return HERE;
    const all = networks();
    return (all.find((n) => n.address === kept.network.address) ?? all.find((n) => n.name === kept.network.name))?.address ?? '';
  }
  function listen() {
    const next = wanted();
    const was = `${listening} ${problem}`;
    if (next !== listening) {
      if (listening && listening !== HERE) io.listen('');
      listening = '';
      problem = next && next !== HERE ? io.listen(next) : '';
      if (next && !problem) listening = next;
    }
    if (kept.on && !next) problem = kept.network ? `The network ${kept.network.name} is not there` : 'Choose a network';
    if (!kept.on) problem = '';
    return was !== `${listening} ${problem}`;
  }
  function refuse(screen, why) {
    send(screen, { type: 'refused', why });
    guests.delete(screen);
    io.close(screen);
  }
  const part = (id) => here(id).forEach((screen) => refuse(screen, 'removed'));

  function enter(screen, device, keys, token) {
    guests.set(screen, { device: device.id, since: time });
    device.seen = Date.now();
    keep();
    io.trust(screen);
    send(screen, { type: 'welcome', level: device.level, name: device.name, ...(token ? { token } : {}) });
    admit(screen, device.level, keys);
    changed();
  }

  const answers = {
    set({ on = kept.on, network = kept.network }) {
      kept.on = on === true;
      kept.network = network && { address: String(network.address), name: String(network.name) };
      if (!kept.on) {
        pair = null;
        for (const screen of [...guests.keys()]) { guests.delete(screen); io.close(screen); }
      }
      keep();
      listen();
    },
    pair({ level }) {
      if (!listening) return;
      const code = String(parseInt(io.random().slice(0, 12), 16) % 1000000).padStart(6, '0');
      pair = { code, level: LEVELS.includes(level) ? level : 'playback', until: time + PAIR_FOR, tries: 0 };
      result = '';
    },
    stopPair() { pair = null; },
    device({ id, name, level }) {
      const device = kept.devices.find((d) => d.id === id);
      if (!device) return;
      if (typeof name === 'string' && name.trim()) device.name = name.trim().slice(0, 40);
      if (LEVELS.includes(level) && level !== device.level) {
        device.level = level;
        for (const screen of here(id)) { guests.delete(screen); io.close(screen); } // it comes back by itself, as what it is now
      }
      keep();
    },
    remove({ id }) {
      kept.devices = kept.devices.filter((d) => d.id !== id);
      keep();
      part(id);
    },
  };

  return {
    status,
    has: (screen) => guests.has(screen),
    opened(screen, now) {
      time = now;
      if (!kept.on || [...guests.values()].filter((g) => !g.device).length >= WAITING) return io.close(screen);
      guests.set(screen, { device: null, since: now });
    },
    closed(screen) {
      const guest = guests.get(screen);
      if (!guest) return;
      guests.delete(screen);
      const device = kept.devices.find((d) => d.id === guest.device);
      if (!device) return;
      device.seen = Date.now();
      keep();
      changed();
    },
    // From a device that is not in yet
    knock(screen, message, now) {
      time = now;
      const keys = message.feed === 'desk';
      if (message.type === 'hello') {
        const hash = io.hash(String(message.token));
        const device = kept.devices.find((d) => d.hash === hash);
        if (device) enter(screen, device, keys);
        else refuse(screen, 'token');
      } else if (message.type === 'pair') {
        if (!pair || now > pair.until) return refuse(screen, 'late');
        if (String(message.code).replace(/\D/g, '') !== pair.code) {
          pair.tries++;
          if (pair.tries >= TRIES) {
            pair = null;
            result = 'There were too many wrong codes, so this one does not work any more';
          }
          changed();
          return refuse(screen, pair ? 'code' : 'late');
        }
        const token = io.random();
        const name = (typeof message.name === 'string' && message.name.trim().slice(0, 40)) || 'Device';
        const device = { id: Math.max(0, ...kept.devices.map((d) => d.id)) + 1, name, level: pair.level, hash: io.hash(token) };
        if (kept.devices.length >= MOST) kept.devices.shift();
        kept.devices.push(device);
        pair = null;
        result = `${name} is in`;
        enter(screen, device, keys, token);
      } else refuse(screen, 'token');
    },
    // The console could not listen after all. It is tried again every second (idle)
    shut(why) {
      listening = '';
      problem = why;
      changed();
    },
    // It wants to be forgotten
    leave(screen) {
      const guest = guests.get(screen);
      if (guest?.device) answers.remove({ id: guest.device });
      changed();
    },
    ask(message, now) {
      time = now;
      if (!Object.hasOwn(answers, message.do)) return;
      answers[message.do](message);
      changed();
    },
    idle(now) {
      time = now;
      for (const [screen, guest] of guests) if (!guest.device && now - guest.since > ENTER) refuse(screen, 'late');
      let news = listen();
      if (pair && now > pair.until) {
        pair = null;
        result = 'The code is too old. Ask for a new one';
        news = true;
      }
      if (news) changed();
    },
  };
}
