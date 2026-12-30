// What the keys of another program show, such as a Stream Deck with Companion: names, what is on, faders and
// what is typed. It is small and does not change its shape when the state of the engine does, so the
// other program needs none of the console's rules. A device asks for it with `feed: 'desk'` when it comes in.
//
// To it: desk { full, state, pad, timecode, executors: { id: { ... } }, groups: { ... }, presets: { ... } }. After
// the first one, with `full`, only what is different comes. Something that is gone is null. It comes every second,
// also when nothing changed. From it: command, tap { n, kind, id, button, down }, key { n, key }, again and here.

import { BUTTONS, buttonsOf, execName, FADES, faderOf, howOf, isKey, kindOfExec, numbersText, stepOf, swatchOf } from './desk.js';
import { KEYS_ON_PAGE, PAGE_SIZE, pagesOf } from './engine.js';
import { countParked } from './park.js';
import { timeText } from './time.js';

export const FEED_VERSION = 1;
const EVERY = 0.1; // seconds, at most this often
// The keys of the keypad on the screen
export const KEYS = ['store', 'edit', 'delete', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', 'thru', '+', '-', 'at', 'full', 'group', 'back', 'clear', 'enter', 'blind'];
const KINDS = ['executors', 'groups', 'presets'];

const hex = ({ r = 255, g = 255, b = 255 }) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

export function deskOf(state, pad, timecode) {
  const { show } = state;
  const executors = {};
  for (const x of show.executors) {
    const run = state.running[x.id];
    const on = !!run && !run.off;
    const cue = on ? x.cues[run.cue] : null;
    const next = x.cues.length > 1 ? x.cues[on ? (run.cue + 1) % x.cues.length : 0] : null;
    const fader = isKey(x) ? null : faderOf(state, x);
    executors[x.id] = {
      name: execName(x), used: x.cues.length > 0 || !!x.kind, kind: kindOfExec(x), on, locked: !!x.locked,
      cue: cue ? { no: cue.no, name: cue.name } : null, next: next ? { no: next.no, name: next.name } : null, cues: x.cues.map((c) => c.no),
      buttons: buttonsOf(x).map((id) => BUTTONS[id].name), ...(fader ? { fader: Math.round(fader.value * 10) / 10, text: fader.text } : {}),
    };
  }
  const groups = {};
  for (const g of show.groups) {
    groups[g.id] = { name: g.name, count: g.fixtures.length, on: g.fixtures.length > 0 && g.fixtures.every((id) => state.selection.includes(id)) };
  }
  // Which presets the programmer has, on the selected fixtures when there are some
  const used = new Set();
  for (const [id, entries] of Object.entries(state.programmer)) {
    if (state.selection.length && !state.selection.includes(+id)) continue;
    for (const entry of Object.values(entries)) if (entry?.p) used.add(entry.p);
  }
  const presets = {};
  const count = {};
  for (const p of show.presets) {
    const run = state.toggles[p.id];
    const of = p.of ?? 'colour';
    const on = p.type === 'time' ? (of === 'all' ? FADES : [of]).every((kind) => timeText(show.fades[kind]) === timeText(p.time)) : !!run && !run.off;
    count[p.type] = (count[p.type] ?? 0) + 1; // the number that the screen shows on it
    presets[p.id] = { type: p.type, no: count[p.type], name: p.name, on, used: used.has(p.id), how: howOf(p), ...(p.type === 'colour' ? { colour: hex(swatchOf(show, p)) } : {}) };
  }
  return {
    state: {
      version: FEED_VERSION, show: show.name, master: Math.round(state.master * 10) / 10, blackout: state.blackout, bpm: state.bpm, speed: state.speed, size: state.size,
      page: state.page + 1, pages: pagesOf(show), faders: PAGE_SIZE, keys: KEYS_ON_PAGE, locked: state.locked, blind: state.blind, highlight: state.highlight, lowlight: state.lowlight, parked: countParked(show),
      stepping: !!stepOf(state), selected: state.selection.length, selection: numbersText(state.selection), values: Object.keys(state.programmer).length > 0, undo: state.canUndo, redo: state.canRedo, undoText: state.past.at(-1)?.text ?? '', redoText: state.future.at(-1)?.text ?? '',
    },
    pad: { screen: false, armed: '', line: '', text: '', bad: false, asks: '', ...pad },
    timecode: { source: timecode.source, armed: timecode.armed, recording: timecode.recording, running: timecode.running, lock: timecode.lock },
    executors, groups, presets,
  };
}

// `send(screen, message)`, and `look()` gives what deskOf needs, as [state, pad, timecode]
export function createFeed({ send, look }) {
  const readers = new Set();
  let known = null; // what they have
  let dirty = false;
  let sent = -Infinity;
  let running = '';

  const whole = () => ({ type: 'desk', full: true, ...known });
  // What is different since the last time, and that is known from now on
  function news() {
    const next = deskOf(...look());
    const out = {};
    for (const part of ['state', 'pad', 'timecode']) {
      for (const [key, value] of Object.entries(next[part])) if (value !== known[part][key]) (out[part] ??= {})[key] = value;
    }
    for (const part of KINDS) {
      for (const id of new Set([...Object.keys(known[part]), ...Object.keys(next[part])])) {
        if (JSON.stringify(known[part][id]) !== JSON.stringify(next[part][id])) (out[part] ??= {})[id] = next[part][id] ?? null;
      }
    }
    known = next;
    return out;
  }
  function tell(now, always) {
    dirty = false;
    sent = now;
    const out = news();
    if (always || Object.keys(out).length) for (const screen of readers) send(screen, { type: 'desk', ...out });
  }

  return {
    has: (screen) => readers.has(screen),
    enter(screen, now) {
      if (known) tell(now, false); // so that everyone has the same
      else known = deskOf(...look());
      readers.add(screen);
      send(screen, whole());
    },
    again: (screen) => send(screen, whole()),
    leave(screen) {
      readers.delete(screen);
      if (!readers.size) known = null;
    },
    changed() { dirty = true; },
    frame(now) {
      if (!readers.size) return;
      // An executor can go off without a command
      const on = Object.keys(look()[0].running).join();
      if (on !== running) { running = on; dirty = true; }
      if (dirty && (now - sent >= EVERY || now < sent)) tell(now, false);
    },
    idle(now) { if (readers.size) tell(now, true); },
  };
}

// The command that a tap on a key stands for while nothing else is going on, or a text when there is none
export function commandOf({ show }, which) {
  const { kind, id, button = 0, down = true } = which; // not in the line above, see AGENTS.md
  if (!KINDS.includes(kind)) return 'That is not something to tap';
  const item = show[kind].find((one) => one.id === id);
  const name = { executors: 'executor', groups: 'group', presets: 'preset' }[kind];
  if (!item) return `There is no ${name} ${id}`;
  if (kind === 'groups') return down ? ['select', { ids: item.fixtures, group: id }] : null;
  if (kind === 'presets') return ['pressPreset', { id, down }];
  if (!item.cues.length && !item.kind) return down ? `Executor ${id} is empty` : null;
  if (!buttonsOf(item)[button]) return down ? `Executor ${id} has no button ${button + 1}` : null;
  return ['press', { exec: id, button, down }];
}
