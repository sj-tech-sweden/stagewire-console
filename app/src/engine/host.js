// The console without a screen. The program in engine/console runs this file: it is where the show lives and the DMX levels come from. Screens connect to it, send their
// commands here and follow along with an engine of their own (src/link.js).
//
// To a screen:   snapshot { at, mine, state }, command { at, command, args }, ack { n }, sync { at, digest, beat }, lights { ... },
//                midi { devices }, moved { name, key, share }, layout { no, window }, say { text }, stagewire { step, ... }, timecode { ... }, swChanged,
//                swJobs { search, jobs }, swRig { job, graph, types, own }, swSynced { job, answer }, swOutdated, swFixtures { fixtures }, swSent { name },
//                earlier { shows } and earlierShow { file, text } (earlier.js),
//                swTaken { name, maker } and swProblem { text }, for the one that asked
// From a screen: command { n, command, args }, again {} (asks for a snapshot), lights { set }, midi { set },
//                timecode { do: 'source', 'arm', 'record', 'play', 'pause', 'to', 'test' or 'look', ... },
//                stagewire { do: 'connect', 'cancel', 'signOut', 'jobs', 'rig', 'push', 'fixtures' or 'send', ... },
//                earlier { file }, fixtures { do: 'save' or 'remove', ... } (fixtures.js), here {} every second,
//                pad { front, armed, line, text, bad, asks }: what is lit and typed on it, for a screen on this computer
// To the one of those that was used last, from the keys of another device: key { key }, tap { kind, id }. pad {} asks for what is typed.
// Other devices say who they are first, see remote.js.

import { createEngine } from './engine.js';
import { demoShow } from './demo.js';
import { isShow, readShow } from './show.js';
import { dmxOf } from './dmx.js';
import { digestOf } from './digest.js';
import { commandOf, createFeed, KEYS } from './feed.js';
import { createEarlier } from './earlier.js';
import { createFixtures } from './fixtures.js';
import { createMidi } from './midi.js';
import { goOn, keepPlaying } from './playing.js';
import { UNIVERSE } from './patch.js';
import { createRemote, PLAYBACK, SILENT } from './remote.js';
import { createStagewire } from './stagewire.js';
import { createTimecode } from './timecode.js';

const SAVE_AFTER = 1; // seconds without a change
const SAVE_ANYWAY = 10; // seconds, for hands that never rest
const SAVE_AGAIN = 10; // seconds before it tries again when writing the show failed
const SYNC_AFTER = 0.5;
const ONLY = 'This device can only play back';
const LET_GO = 2.5; // seconds without a word from a screen that holds a button
const TELL_AGAIN = 5; // seconds, while something keeps going wrong
const SAFE_AFTER = 30; // seconds that it has to run after an accident, before the next one is a new one
const DARK = 2; // seconds of zeros for a universe that nothing is patched in any more
const HOLDS = ['press', 'flash', 'pressPreset']; // the commands with a button that can be held
// What one that shows keys gets to hear (feed.js), and a device that only plays back
const FOR_KEYS = ['desk', 'ack', 'say'];
const FOR_PLAYBACK = ['snapshot', 'command', 'ack', 'sync', 'lights', 'timecode', 'say'];

// `io` is the outside: send(screen, text), save(text), lights(json) -> what the outputs do now, and
// what midi.js and stagewire.js need. `savedBefore` is the show of the last good start, for when `saved` can't be used.
// `savedPlaying` is what played when the program stopped by accident (playing.js).
export function createHost(io, saved, at, savedMidi = '', savedStagewire = '', savedTimecode = '', savedRemote = '', savedFixtures = '', savedBefore = '', savedPlaying = '') {
  let time = at;
  // An engine with a saved show, when it can at least stand still. What only goes wrong later doesn't keep it from starting.
  function startWith(text) {
    try {
      const show = JSON.parse(text);
      if (!isShow(show)) return null;
      const made = createEngine(readShow(show, demoShow), { now: () => time });
      dmxOf(made.state.show, made.output(at, { live: true }).out, null);
      return made;
    } catch {
      return null;
    }
  }
  const opened = saved ? startWith(saved) : null;
  const older = saved && !opened ? startWith(savedBefore) : null;
  const engine = opened ?? older ?? createEngine(demoShow(), { now: () => time });
  const damaged = !!saved && !opened;
  // Said to every screen on this computer until someone goes on with what is there
  let trouble = damaged ? `The last show can't be read. ${older ? 'This is how it was at the start before' : 'This is the demo show'}. The damaged file is kept as show.damaged.json` : '';
  const clock = () => Date.now() / 1000;
  // With another show than the one that played it makes no sense
  let tries = opened && savedPlaying ? goOn(engine, savedPlaying, at, clock()) : 0;
  if (tries) {
    io.savePlaying?.(keepPlaying(engine, at, clock(), tries)); // so that it isn't tried forever
    trouble = 'The console stopped by accident and started again. What played goes on';
  }
  const screens = new Set();
  const outsiders = new Map(); // screens on other devices -> 'full', 'playback', or null while they are not in
  const heard = new Map(); // screen -> when it said something last
  const held = new Map(); // screen -> the buttons it holds down, as commands
  const last = new Map(); // universe -> when it was in a frame last
  let changed = 0; // when the last command came
  let toSave = false;
  let savedAt = at;
  let unsaved = false; // writing the show failed the last time
  let toSync = false;
  let toKeep = false; // what plays changed
  let front = null; // the screen on this computer that was used last. Store, Edit and what is typed live there
  let pad = {};
  const swallowed = new Map(); // screen -> keys that were used up while they went down

  const send = (screen, message) => {
    if (feed.has(screen) ? FOR_KEYS.includes(message.type) : outsiders.get(screen) !== 'playback' || FOR_PLAYBACK.includes(message.type)) io.send(screen, JSON.stringify(message));
  };
  const everyone = (message, but) => { for (const s of screens) if (s !== but) send(s, message); };
  const snapshot = () => ({ type: 'snapshot', at: time, ...engine.snapshot() });
  const lights = () => ({ type: 'lights', ...JSON.parse(io.lights('')) });

  let timecode; // made below: it runs commands, and a command can be recorded by it
  const feed = createFeed({ send, look: () => [engine.state, { ...pad, screen: front !== null }, timecode.status()] });
  // Runs a command and lets the screens follow, all but the one that ran it already
  function run(command, args, but) {
    let problem;
    const before = engine.state.show;
    const was = timecode.before(command, args);
    try { problem = engine.run(command, args); } catch (e) { problem = String(e); }
    changed = time;
    toSync = true;
    toSave = true;
    toKeep = true;
    if (command === 'openShow' && !problem) earlier.keep(before);
    feed.changed();
    if (command === 'undo' || command === 'redo') everyone(snapshot());
    else if (!problem) everyone({ type: 'command', at: time, command, args }, but);
    if (command === 'moveExec' && !problem) timecode.swapped(args);
    timecode.after(was, time);
    return problem;
  }
  // For something that has no screen to answer to
  const runAloud = (command, args) => {
    const text = run(command, args);
    if (text) everyone({ type: 'say', text });
  };
  // The rules went wrong in a frame. It is in the engine's log, and the screens say so.
  let toldAt = -Infinity;
  function wentWrong(e, text) {
    if (time - toldAt < TELL_AGAIN) return;
    toldAt = time;
    console.error(`frame: ${e}\n${e?.stack ?? ''}`);
    everyone({ type: 'say', text });
  }
  const midi = createMidi(io, savedMidi, {
    engine,
    tell: (message) => everyone(message),
    run: runAloud,
    clock: { wanted: () => timecode.wanted(), heard: (bytes, now) => timecode.midi(bytes, now) },
  });
  timecode = createTimecode({ sound: (wanted) => JSON.parse(io.sound(JSON.stringify(wanted))), saveTimecode: (text) => io.saveTimecode(text) }, savedTimecode, { engine, run: runAloud, tell: (message) => { feed.changed(); everyone(message); }, ports: () => midi.ports(), listen: () => midi.look(time) });

  const stagewire = createStagewire(io, savedStagewire, { engine, tell: (message) => everyone(message), send: (screen, text) => { if (screens.has(screen)) io.send(screen, text); } });

  const fixtures = createFixtures(savedFixtures, { save: (text) => io.saveFixtures(text), tell: (message) => everyone(message) });

  const earlier = createEarlier(io, { tell: (message) => everyone(message) });

  const enter = (screen) => {
    screens.add(screen);
    for (const message of [snapshot(), lights(), midi.status(), stagewire.status(), timecode.status(), fixtures.status(), earlier.status()]) send(screen, message);
  };
  const remote = createRemote(io, savedRemote, {
    networks: () => (JSON.parse(io.lights('')).networks ?? []).filter((n) => n.address !== '127.0.0.1'),
    // Only this computer sees the codes and lets devices in
    tell: (message) => { for (const s of screens) if (!outsiders.has(s)) send(s, message); },
    send: (screen, message) => io.send(screen, JSON.stringify(message)),
    admit(screen, level, keys) {
      outsiders.set(screen, level);
      if (!keys) return enter(screen);
      screens.add(screen);
      feed.enter(screen, time);
    },
  });

  // Which buttons a screen holds down, so that they come up when it is gone
  function hands(screen, command, args = {}) {
    if (!HOLDS.includes(command)) return;
    const { down = true, ...which } = args;
    const mine = held.get(screen) ?? new Map();
    if (down) mine.set(`${command} ${JSON.stringify(which)}`, () => runAloud(command, { ...which, down: false }));
    else mine.delete(`${command} ${JSON.stringify(which)}`);
    held.set(screen, mine);
  }
  function letGo(screen) {
    for (const up of held.get(screen)?.values() ?? []) up();
    held.delete(screen);
  }
  function gone(screen) {
    letGo(screen);
    feed.leave(screen);
    swallowed.delete(screen);
    screens.delete(screen);
    if (front === screen) {
      front = null;
      pad = {};
      feed.changed();
      for (const s of screens) if (!outsiders.has(s)) send(s, { type: 'pad' });
    }
    heard.delete(screen);
    remote.closed(screen);
    outsiders.delete(screen);
  }

  const answers = {
    here() {},
    leave(screen) { remote.leave(screen); },
    remote(screen, message) { remote.ask(message, time); },
    command(screen, { n, command, args }) {
      if (command !== 'typesKnow') trouble = ''; // that one a screen does by itself
      hands(screen, command, args);
      send(screen, { type: 'ack', n, problem: run(command, args, screen) });
    },
    pad(screen, { front: now_, armed = '', line = '', text = '', bad = false, asks = '' }) {
      if (now_ || front === null) front = screen;
      if (front !== screen) return;
      pad = { armed: String(armed), line: String(line), text: String(text), bad: !!bad, asks: String(asks) };
      feed.changed();
    },
    // From the keys of another device. The screen does it, so it goes the same way as a key there
    key(screen, { n, key }) {
      const problem = !KEYS.includes(key) ? 'There is no such key' : front === null ? 'Open the console on its own computer first' : undefined;
      if (!problem) send(front, { type: 'key', key });
      send(screen, { type: 'ack', n, problem });
    },
    tap(screen, { n, kind, id, button = 0, down = true }) {
      const used = swallowed.get(screen) ?? new Set();
      swallowed.set(screen, used);
      const which = `${kind} ${id} ${button}`;
      // While Store, Edit or Delete is lit it is their target
      if (down && pad.armed && outsiders.get(screen) !== 'playback') {
        used.add(which);
        send(front, { type: 'tap', kind, id });
        return send(screen, { type: 'ack', n });
      }
      if (!down && used.delete(which)) return send(screen, { type: 'ack', n });
      const found = commandOf(engine.state, { kind, id, button, down });
      if (!Array.isArray(found)) return send(screen, { type: 'ack', n, problem: found ?? undefined });
      const [command, args] = found;
      if (!may(outsiders.get(screen) ?? 'full', { type: 'command', command })) return send(screen, { type: 'ack', n, problem: ONLY });
      hands(screen, command, args);
      send(screen, { type: 'ack', n, problem: run(command, args) });
    },
    midi(screen, { set }) { midi.set(set ?? {}, time); },
    stagewire(screen, message) { stagewire.message(screen, message, time); },
    timecode(screen, message) { timecode.ask(message, time); },
    fixtures(screen, message) {
      const problem = fixtures.ask(message);
      if (problem) send(screen, { type: 'say', text: problem });
    },
    earlier(screen, { file }) {
      const text = earlier.read(file);
      send(screen, text ? { type: 'earlierShow', file, text } : { type: 'say', text: 'That show can\'t be read any more' });
    },
    again(screen) { if (feed.has(screen)) feed.again(screen); else send(screen, snapshot()); },
    lights(screen, { set }) { everyone({ type: 'lights', ...JSON.parse(io.lights(JSON.stringify(set))) }); },
  };
  // What another device may ask for
  function may(level, { type, command }) {
    if (['here', 'again', 'leave'].includes(type)) return true;
    if (level === 'playback') return type === 'tap' || (type === 'command' && PLAYBACK.includes(command));
    return level === 'full' && !['remote', 'pad'].includes(type);
  }

  return {
    engine,
    damaged, // the saved show could not be used
    opened(screen, now = time, outside = false) {
      time = now;
      heard.set(screen, now);
      if (outside) {
        outsiders.set(screen, null);
        remote.opened(screen, now);
      } else {
        enter(screen);
        send(screen, remote.status());
        if (trouble) send(screen, { type: 'say', text: trouble });
      }
    },
    closed(screen, now = time) {
      time = now;
      gone(screen);
    },
    message(screen, text, now) {
      time = now;
      let message;
      try { message = JSON.parse(text); } catch { return; }
      heard.set(screen, now);
      if (!message || !Object.hasOwn(answers, message.type) && !outsiders.has(screen)) return;
      if (outsiders.has(screen)) {
        const level = outsiders.get(screen);
        if (level === null) {
          if (remote.has(screen)) remote.knock(screen, message, now);
          return;
        }
        if (!remote.has(screen) || !Object.hasOwn(answers, message.type)) return;
        if (!may(level, message)) {
          if (['command', 'key'].includes(message.type)) send(screen, { type: 'ack', n: message.n, problem: ONLY });
          return;
        }
      }
      answers[message.type](screen, message);
    },
    // What a MIDI controller sent, as [[status, data, data], ...]
    midi(name, messages, now) {
      time = now;
      midi.got(name, messages, now);
    },
    // Other controllers are there, or one could be opened or not
    devices(now) {
      time = now;
      midi.look(now);
    },
    // The console could not listen for other devices after all
    shut(why) { remote.shut(why); },
    // Times that were heard in the sound, see timecode.js
    ltc(frames, now) {
      time = now;
      timecode.ltc(JSON.parse(frames), now);
    },
    // What came back from StageWire: the answer to a request, or something on the socket
    web(id, status, text, url, now) { stagewire.web(id, status, text, url, now); },
    socket(what, text, now) { stagewire.socket(what, text, now); },
    // One frame: the levels of every universe that is patched, as [universe, ArrayBuffer, ...].
    // null when they can't be worked out: then the lights stay as they are.
    frame(now) {
      time = now;
      let out;
      let levels;
      try {
        timecode.frame(now);
        engine.tick(now);
        ({ out } = engine.output(now, { live: true }));
        levels = dmxOf(engine.state.show, out, engine.state.blackout ? null : engine.state.test);
      } catch (e) {
        wentWrong(e, 'Something in the show goes wrong, so the lights stand still. Take off what you started last, or use Undo');
        return null;
      }
      try {
        midi.feed(now, () => (engine.state.blind ? engine.output(now).out : out));
        feed.frame(now);
      } catch (e) {
        wentWrong(e, 'Something goes wrong with a controller. The lights go on');
      }
      for (const universe of levels.keys()) last.set(universe, now);
      // Lights hold what they heard last, so they are told to go dark before it is quiet
      for (const [universe, at] of last) {
        if (now - at > DARK) last.delete(universe);
        else if (!levels.has(universe)) levels.set(universe, new Uint8Array(UNIVERSE));
      }
      try { stagewire.light(levels, now); } catch (e) { wentWrong(e, 'Something goes wrong with StageWire. The lights go on'); }
      return [...levels].flatMap(([universe, levels]) => [universe, levels.buffer]);
    },
    // Now and then, when there is time: save the show and let the screens check that they agree.
    idle(now) {
      time = now;
      midi.look(now);
      stagewire.idle(now);
      remote.idle(now);
      for (const [screen, last] of [...heard]) {
        if (held.get(screen)?.size && now - last > LET_GO) letGo(screen);
        if (outsiders.has(screen) && screens.has(screen) && now - last > SILENT) {
          gone(screen);
          io.close(screen);
        }
      }
      timecode.idle(now);
      // A full disk, for one. It is tried again, and as long as it fails App.vue shows it
      const failed = !!JSON.parse(io.lights('')).unsaved;
      if (failed && !unsaved) everyone({ type: 'say', text: "The show can't be saved. Is the disk full? Keep it with Save to a file. The lights go on" });
      unsaved = failed;
      if (unsaved && now - savedAt > SAVE_AGAIN) toSave = true;
      // One thing that takes a while at a time, so that effects don't pause
      let busy = false;
      if (toSave && (now - changed > SAVE_AFTER || now - savedAt > SAVE_ANYWAY)) {
        toSave = false;
        busy = true;
        savedAt = now;
        io.save(JSON.stringify(engine.state.show));
      }
      if (tries && now - at > SAFE_AFTER) {
        tries = 0;
        toKeep = true;
      }
      if (toKeep) {
        toKeep = false;
        io.savePlaying?.(keepPlaying(engine, now, clock(), tries));
      }
      feed.idle(now);
      if (screens.size) {
        const sync = { type: 'sync', at: now, beat: engine.beat() };
        if (toSync && !busy && now - changed > SYNC_AFTER) {
          toSync = false;
          sync.digest = digestOf(engine.state);
        }
        everyone(sync);
        everyone(lights());
      }
    },
    // It is closed as it should be, so nothing goes on by itself the next time
    save() {
      io.save(JSON.stringify(engine.state.show));
      io.savePlaying?.('');
    },
  };
}
