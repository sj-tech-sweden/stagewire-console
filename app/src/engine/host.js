// The console without a screen. The C++ program in engine/console runs this file in Qt's JavaScript
// engine: it is where the show lives and the DMX levels come from. Screens connect to it, send their
// commands here and follow along with an engine of their own (src/link.js).
//
// To a screen:   snapshot { at, mine, state }, command { at, command, args }, ack { n }, sync { at, digest, beat }, lights { ... },
//                midi { devices }, moved { name, key, share }, say { text }, stagewire { step, ... }, swChanged,
//                swJobs { jobs }, swRig { job, graph, types } and swProblem { text }, for the one that asked
// From a screen: command { n, command, args }, again {} (asks for a snapshot), lights { set }, midi { set },
//                stagewire { do: 'connect', 'cancel', 'signOut', 'jobs' or 'rig', ... }

import './old-js.js';
import { createEngine } from './engine.js';
import { demoShow } from './demo.js';
import { isShow, readShow } from './show.js';
import { dmxOf } from './dmx.js';
import { digestOf } from './digest.js';
import { createMidi } from './midi.js';
import { createStagewire } from './stagewire.js';

const SAVE_AFTER = 1; // seconds without a change
const SAVE_ANYWAY = 10; // seconds, for hands that never rest
const SYNC_AFTER = 0.5;

// `io` is the outside: send(screen, text), save(text), lights(json) -> what the outputs do now, and
// what midi.js and stagewire.js need.
export function createHost(io, saved, at, savedMidi = '', savedStagewire = '') {
  let time = at;
  let show;
  try { show = JSON.parse(saved); } catch { /* a first start, or a damaged file */ }
  const engine = createEngine(isShow(show) ? readShow(show, demoShow) : demoShow(), { now: () => time });
  const screens = new Set();
  let changed = 0; // when the last command came
  let toSave = false;
  let savedAt = at;
  let toSync = false;

  const send = (screen, message) => io.send(screen, JSON.stringify(message));
  const everyone = (message, but) => { for (const s of screens) if (s !== but) send(s, message); };
  const snapshot = () => ({ type: 'snapshot', at: time, ...engine.snapshot() });
  const lights = () => ({ type: 'lights', ...JSON.parse(io.lights('')) });

  // Runs a command and lets the screens follow, all but the one that ran it already
  function run(command, args, but) {
    let problem;
    try { problem = engine.run(command, args); } catch (e) { problem = String(e); }
    changed = time;
    toSync = true;
    toSave = true;
    if (command === 'undo') everyone(snapshot());
    else if (!problem) everyone({ type: 'command', at: time, command, args }, but);
    return problem;
  }
  const midi = createMidi(io, savedMidi, {
    engine,
    tell: (message) => everyone(message),
    run(command, args) {
      const text = run(command, args);
      if (text) everyone({ type: 'say', text });
    },
  });

  const stagewire = createStagewire(io, savedStagewire, { engine, tell: (message) => everyone(message), send: (screen, text) => { if (screens.has(screen)) io.send(screen, text); } });

  const answers = {
    command(screen, { n, command, args }) { send(screen, { type: 'ack', n, problem: run(command, args, screen) }); },
    midi(screen, { set }) { midi.set(set ?? {}, time); },
    stagewire(screen, message) { stagewire.message(screen, message, time); },
    again(screen) { send(screen, snapshot()); },
    lights(screen, { set }) { everyone({ type: 'lights', ...JSON.parse(io.lights(JSON.stringify(set))) }); },
  };

  return {
    engine,
    opened(screen) {
      screens.add(screen);
      send(screen, snapshot());
      send(screen, lights());
      send(screen, midi.status());
      send(screen, stagewire.status());
    },
    closed(screen) { screens.delete(screen); },
    message(screen, text, now) {
      time = now;
      let message;
      try { message = JSON.parse(text); } catch { return; }
      if (Object.hasOwn(answers, message?.type)) answers[message.type](screen, message);
    },
    // What a MIDI controller sent, as [[status, data, data], ...]
    midi(name, messages, now) {
      time = now;
      midi.got(name, messages, now);
    },
    // What came back from StageWire: the answer to a request, or something on the socket
    web(id, status, text, url, now) { stagewire.web(id, status, text, url, now); },
    socket(what, text, now) { stagewire.socket(what, text, now); },
    // One frame: the levels of every universe that is patched, as [universe, ArrayBuffer, ...]
    frame(now) {
      time = now;
      engine.tick(now);
      const { out } = engine.output(now);
      midi.feed(now, out);
      const levels = dmxOf(engine.state.show, out);
      stagewire.light(levels, now);
      return [...levels].flatMap(([universe, levels]) => [universe, levels.buffer]);
    },
    // Now and then, when there is time: save the show and let the screens check that they agree.
    idle(now) {
      time = now;
      midi.look(now);
      stagewire.idle(now);
      if (toSave && (now - changed > SAVE_AFTER || now - savedAt > SAVE_ANYWAY)) {
        toSave = false;
        savedAt = now;
        io.save(JSON.stringify(engine.state.show));
      }
      if (screens.size) {
        const sync = { type: 'sync', at: now, beat: engine.beat() };
        if (toSync && now - changed > SYNC_AFTER) {
          toSync = false;
          sync.digest = digestOf(engine.state);
        }
        everyone(sync);
        everyone(lights());
      }
    },
    save() { io.save(JSON.stringify(engine.state.show)); },
  };
}
