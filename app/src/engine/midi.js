// MIDI controllers: faders, knobs and buttons that run the console's commands, and motor faders and
// lights that follow the show. It runs in the engine only, and which control does what is kept per
// computer (controls.js has the choices). A device is opened when it is switched on, not before,
// because on Windows only one program at a time can have it.

import { ACTIONS, canPlace, isAction, knownAs, presetOf } from './controls.js';
import { buttonsOf, faderOf, FIRST_KEY, stepOf } from './desk.js';
import { KEYS_ON_PAGE, pagesOf, PAGE_SIZE } from './engine.js';
import { ATTRS, has } from './rig.js';

const FEEDBACK_EVERY = 0.04; // seconds
const HANDS_OFF = 0.5; // a motor waits this long after the fader was moved by hand
const ECHO = 0.25; // what a fader sends while its motor runs is not a hand
const SETTLE = 0.3; // after opening, some devices send nonsense

// io: midiPorts() -> JSON names, midiOpen(name, on) -> false when it can't and nothing when that is not known yet, midiSend(name, bytes), saveMidi(text)
const STEPS = { next: 1, previous: -1, whole: 0 };
export function createMidi(io, saved, { engine, run, tell, clock = { wanted: () => null, heard() {} } }) {
  let settings = {};
  try { settings = JSON.parse(saved) ?? {}; } catch { /* the first time, or a damaged file */ }
  if (typeof settings !== 'object' || Array.isArray(settings)) settings = {};
  const devices = new Map(); // the ones that are plugged in
  const { state } = engine;
  let fed = 0;
  let told = '';
  let moved = null; // the control that was used last

  const setOf = (name) => {
    const known = knownAs(name);
    const own = settings[name] ?? {};
    const map = own.map ? Object.fromEntries(Object.entries(own.map).filter(([key, action]) => isAction(key, action))) : known?.map ?? {};
    return { on: own.on ?? !!known, motors: own.motors ?? !!known?.motors, channel: own.channel ?? 1, map, standard: !own.map };
  };
  const send = (d, bytes) => io.midiSend(d.name, bytes);
  // A known device has one channel for everything it is told
  const global = (d, [status, ...rest]) => send(d, [status | (d.set.channel - 1), ...rest]);

  // Forgets what the device shows, so all of it is sent again
  const fresh = (d) => { d.shown = new Map(); };

  function open(d, now) {
    const on = d.set.on || clock.wanted() === d.name;
    if (!on) d.busy = false;
    if (d.open === on && !(d.asked && !on)) return;
    const done = io.midiOpen(d.name, on);
    d.asked = on && done === undefined; // on its way, so switching it off has to be told
    d.busy = on && done === false; // tried again every second
    d.open = on && !!done;
    if (!d.open) {
      letGo(d);
      return;
    }
    fresh(d);
    d.since = now;
    if (d.set.on && d.known?.hello) global(d, d.known.hello);
  }
  // A button that was held when the device went away must not stay down
  function letGo(d) {
    for (const [, up] of d.down) up?.();
    d.down.clear();
    d.touched.clear();
  }

  // ── What the controls stand for ──
  const execAt = (strip) => state.show.executors[state.page * PAGE_SIZE + strip];
  // The executor and which of its buttons
  const buttonAt = (action) => (action.do === 'key' ? [engine.executor(FIRST_KEY + state.page * KEYS_ON_PAGE + action.no - 1), 0] : [execAt(action.strip), action.button]);
  const pickedWith = (attr) => state.selection.map((id) => state.show.fixtures.find((f) => f.id === id)).find((f) => f && has(f, attr));

  // Where something stands, from 0 to 1, or null when there is nothing to stand
  function placeOf(action, base) {
    if (action.do === 'fader') {
      const exec = execAt(action.strip);
      return exec && (exec.cues.length || exec.kind) ? faderOf(state, exec).value / 100 : null;
    }
    if (action.do !== 'attr') return state[action.do] / 100;
    const f = pickedWith(action.attr);
    const { min, max } = ATTRS[action.attr];
    return f ? (base(f.id)[action.attr] - min) / (max - min) : null;
  }
  const settled = () => { let all; return (id) => (all ??= engine.baseValues())[id]; };

  function put(action, share) {
    const value = Math.round(share * 1e4) / 100;
    if (action.do === 'fader') {
      const exec = execAt(action.strip);
      if (exec) run('fader', { exec: exec.id, value });
    } else if (action.do === 'attr') {
      const { min, max } = ATTRS[action.attr];
      if (pickedWith(action.attr)) run('set', { attr: action.attr, value: Math.round((min + share * (max - min)) * 10) / 10, quiet: true });
    } else run({ master: 'master', speed: 'effectSpeed', size: 'effectSize' }[action.do], { value });
  }

  function turn(action, by) {
    if (!by) return;
    if (action.do === 'attr') {
      if (pickedWith(action.attr)) run('nudge', { attr: action.attr, by: by * ATTRS[action.attr].step });
      return;
    }
    const at = placeOf(action);
    if (at !== null) put(action, Math.min(1, Math.max(0, at + by / 100)));
  }

  // Presses, and gives back what has to happen when it is let go of. That is about the same executor,
  // also when the page was turned in between.
  function press(action) {
    if (action.do === 'button' || action.do === 'key') {
      const [exec, button] = buttonAt(action);
      if (!exec) return undefined;
      run('press', { exec: exec.id, button });
      return () => run('press', { exec: exec.id, button, down: false });
    }
    if (action.do === 'preset') {
      const preset = presetOf(state.show, action);
      if (!preset) return undefined;
      run('pressPreset', { id: preset.id });
      return () => run('pressPreset', { id: preset.id, down: false });
    }
    if (action.do === 'group') {
      const group = state.show.groups.find((g) => g.id === action.no);
      if (group) run('select', { ids: group.fixtures, group: group.id });
    } else if (action.do === 'layout') tell({ type: 'layout', no: action.no, window: action.window });
    else if (action.do === 'pageBack' || action.do === 'pageNext') run('page', { to: state.page + (action.do === 'pageNext' ? 1 : -1) });
    else if (action.do in STEPS) run('step', { by: STEPS[action.do] });
    else run(action.do, {});
    return undefined;
  }

  // The light of a button: 0 off, 1 on, 2 blinking
  function lightOf(action, held) {
    const on = (yes) => (yes ? 1 : 0);
    const inBeat = () => on(engine.beat() % 1 < 0.2);
    const running = (exec) => !!state.running[exec.id] && !state.running[exec.id].off;
    switch (action.do) {
      case 'key':
      case 'button': {
        const [exec, button] = buttonAt(action);
        const what = exec && buttonsOf(exec)[button];
        if (what === 'tap') return inBeat();
        if (what === 'flash' || what === 'swap') return on(state.running[exec.id]?.flash && !!state.running[exec.id].swap === (what === 'swap'));
        return on(['go', 'toggle', 'temp'].includes(what) && running(exec));
      }
      case 'group': {
        const group = state.show.groups.find((g) => g.id === action.no);
        return on(group?.fixtures.length && group.fixtures.every((id) => state.selection.includes(id)));
      }
      case 'preset': {
        const run_ = state.toggles[presetOf(state.show, action)?.id];
        return on(run_ ? !run_.off : held);
      }
      case 'pageBack': return on(state.page > 0);
      case 'pageNext': return on(state.page < pagesOf(state.show) - 1);
      case 'blind': return state.blind ? 2 : 0;
      case 'highlight': return on(state.highlight);
      case 'lowlight': return on(state.lowlight);
      case 'whole': return on(stepOf(state));
      case 'tap': return inBeat();
      case 'clear': return on(state.selection.length || Object.keys(state.programmer).length || Object.keys(state.played).length);
      case 'blackout': return state.blackout ? 2 : 0;
      default: return on(held);
    }
  }

  const raw = (key, share) => Math.round(share * (key.startsWith('pitch') ? 16383 : 127));
  // The two usual ways to say one step back are 127 and 65
  const stepsOf = (value) => (value < 64 ? value : value >= 96 ? value - 128 : 64 - value);

  // ── From the device ──
  function got(d, bytes, now) {
    if (bytes[0] >= 0xf0) return clock.wanted() === d.name ? clock.heard(bytes, now) : undefined;
    if (!d.set.on) return; // only its timecode is wanted
    const [status, no, value = 0] = bytes;
    const channel = (status & 15) + 1;
    const kind = { 0x80: 'note', 0x90: 'note', 0xb0: 'cc', 0xe0: 'pitch' }[status & 0xf0];
    if (!kind || now - d.since < SETTLE) return;
    let number = no;
    if (d.known) {
      const same = d.known.same(kind, no);
      if (!same) return;
      // The other layer came on, with faders and lights as it left them
      if (kind !== 'pitch' && d.other !== same[1]) { fresh(d); d.other = same[1]; }
      number = same[0];
    }
    const key = kind === 'pitch' ? `pitch:${channel}` : `${kind}:${channel}:${number}`;
    const under = d.known?.touch?.(key);
    if (under) {
      if (value) d.touched.add(under);
      else { d.touched.delete(under); d.moved[under] = -Infinity; }
      return;
    }
    const share = kind === 'pitch' ? (no + value * 128) / 16383 : value / 127;
    const action = d.set.map[key];
    const down = kind === 'note' ? (status & 0xf0) === 0x90 && value > 0 : share >= 0.5;
    const places = action && ACTIONS[action.do].place;
    const steps = places && !canPlace(key) ? null : action?.way ?? 'place';

    if (places && steps === 'place') {
      const byHand = d.touched.has(key) || now - (d.drove[key] ?? -Infinity) > ECHO;
      if (!byHand) return;
      if (moves(d, key, action, share)) {
        put(action, share);
        d.took[key] = placeOf(action, settled());
      }
      d.shown.set(key, raw(key, share));
      d.moved[key] = now;
    } else if (places) {
      turn(action, steps === 'steps' ? stepsOf(value) : turned(d, key, value));
      d.shown.delete(key); // the device drew its ring by itself
    } else if (down !== d.down.has(key)) {
      if (down) d.down.set(key, action && press(action));
      else {
        d.down.get(key)?.();
        d.down.delete(key);
      }
      for (const lit of d.known?.relit?.(key) ?? [key]) d.shown.delete(lit);
    }
    if (kind !== 'note' || down) use(d, key, share, now);
  }

  // A fader without a motor can stand somewhere else than what it is for. It takes over when it passes there.
  function moves(d, key, action, share) {
    if (d.set.motors) return true;
    const before = d.at[key];
    d.at[key] = share;
    const now_ = placeOf(action, settled());
    if (now_ === null) return false;
    if (d.took[key] !== undefined && Math.abs(d.took[key] - now_) < 0.005) return true;
    return Math.abs(share - now_) < 0.03 || (before !== undefined && (before - now_) * (share - now_) <= 0);
  }

  // An endless knob that says 0 to 127. At the ends it repeats itself, so that is one more step.
  function turned(d, key, value) {
    const before = d.at[key];
    d.at[key] = value;
    if (before !== undefined && value !== before) return value - before;
    return value === 0 ? -1 : value === 127 ? 1 : 0;
  }

  // Lets the screens see which control was used
  function use(d, key, share, now) {
    if (moved?.key === key && moved.name === d.name && now - moved.at < 0.1) return;
    moved = { name: d.name, key, at: now };
    tell({ type: 'moved', name: d.name, key, share });
  }

  // ── To the device ──
  function show(d, key, value, how) {
    if (d.shown.get(key) === value) return;
    d.shown.set(key, value);
    how();
  }
  // `out` is what the engine puts out now
  function feed(now, view) {
    if (now - fed < FEEDBACK_EVERY && now >= fed) return;
    fed = now;
    let out;
    const base = (id) => (out ??= view())[id].base;
    for (const d of devices.values()) {
      if (!d.open || !d.set.on || now - d.since < SETTLE) continue;
      for (const [key, action] of Object.entries(d.set.map)) {
        const [kind, channel, no] = key.split(':');
        if (!ACTIONS[action.do].place) {
          const light = lightOf(action, d.down.has(key));
          show(d, key, light, () => {
            const bytes = d.known?.light(key, light);
            if (bytes) global(d, bytes);
            else if (!d.known) send(d, [(kind === 'note' ? 0x90 : 0xb0) | (channel - 1), +no, light ? 127 : 0]);
          });
        } else if ((action.way ?? 'place') !== 'place') {
          const share = d.known && placeOf(action, base);
          const bytes = d.known?.ring?.(key, share);
          if (bytes) show(d, key, bytes[2], () => global(d, bytes));
        } else if (d.set.motors && !d.touched.has(key) && now - (d.moved[key] ?? -Infinity) > HANDS_OFF) {
          const value = raw(key, placeOf(action, base) ?? 0);
          show(d, key, value, () => {
            d.drove[key] = now;
            if (kind === 'pitch') send(d, [0xe0 | (channel - 1), value & 127, value >> 7]);
            else if (d.known) global(d, [0xb0, +no, value]);
            else send(d, [0xb0 | (channel - 1), +no, value]);
          });
        }
      }
    }
  }

  // ── Devices and settings ──
  const status = () => ({
    type: 'midi',
    devices: [...new Set([...devices.keys(), ...Object.keys(settings)])].map((name) => ({ name, there: devices.has(name), busy: !!devices.get(name)?.busy, known: knownAs(name)?.name, ...setOf(name) })),
  });

  function look(now) {
    const names = JSON.parse(io.midiPorts());
    for (const [name, d] of devices) {
      if (names.includes(name)) continue;
      letGo(d);
      if (d.open) io.midiOpen(name, false);
      devices.delete(name);
    }
    for (const name of names) {
      if (devices.has(name)) {
        open(devices.get(name), now);
        continue;
      }
      const d = { name, known: knownAs(name), set: setOf(name), open: false, busy: false, other: false, since: now, down: new Map(), touched: new Set(), at: {}, took: {}, shown: new Map(), moved: {}, drove: {} };
      devices.set(name, d);
      open(d, now);
    }
    const text = JSON.stringify(status());
    if (text !== told) { told = text; tell(status()); }
  }

  // From a screen: { name, on, motors, channel }, { name, key, action } or { name, standard: true }
  function set({ name, key, action, standard, forget, ...changes }, now) {
    if (typeof name !== 'string' || (!devices.has(name) && !Object.hasOwn(settings, name))) return;
    const own = Object.hasOwn(settings, name) ? settings[name] : {};
    for (const what of ['on', 'motors']) if (typeof changes[what] === 'boolean') own[what] = changes[what];
    if (Number.isInteger(changes.channel) && changes.channel >= 1 && changes.channel <= 16) own.channel = changes.channel;
    if (standard) delete own.map;
    if (key && (!action || isAction(key, action))) {
      own.map = { ...setOf(name).map };
      if (action) own.map[key] = action;
      else delete own.map[key];
    }
    if (forget) delete settings[name];
    else Object.defineProperty(settings, name, { value: own, enumerable: true, writable: true, configurable: true });
    const d = devices.get(name);
    if (d) {
      letGo(d);
      d.set = setOf(name);
      d.took = {};
      fresh(d);
      if (d.open && d.known?.hello && changes.channel) global(d, d.known.hello);
      open(d, now);
    }
    io.saveMidi(JSON.stringify(settings));
    told = JSON.stringify(status());
    tell(status());
  }

  return {
    status,
    ports: () => [...devices.keys()],
    look,
    feed,
    set,
    got(name, messages, now) {
      const d = devices.get(name);
      if (d?.open) for (const bytes of messages) got(d, bytes, now);
    },
  };
}
