// Timecode: a clock from outside, or one of its own, and a timeline that presses the console's buttons.
// Times are kept in seconds, so a show works at any frame rate; hours, minutes, seconds and frames are
// only how they are written. It runs in the engine. What the clock is and where it comes from is kept
// per computer, the timeline is in the show.

import { fixturesOf, numbersText } from './desk.js';
import { addPoint, curveAt, cutOut, FADERS_OF, faderTarget, fromText, isCurve, lengthOf, moveOf, placeOf, thin, toText } from './curves.js';

const HOUR = 3600;
const DAY = 24 * HOUR;

// `count` is how many frames a second is written with, `real` how many there are
export const RATES = {
  23.98: { name: '23.98', count: 24, real: 24000 / 1001 },
  24: { name: '24 (film)', count: 24, real: 24 },
  25: { name: '25 (Europe)', count: 25, real: 25 },
  29.97: { name: '29.97', count: 30, real: 30000 / 1001 },
  df: { name: '29.97 drop frame', count: 30, real: 30000 / 1001, drop: true },
  30: { name: '30', count: 30, real: 30 },
};
export const SOURCES = { off: 'Off', own: 'Its own clock', mtc: 'MIDI timecode (MTC)', ltc: 'Sound timecode (LTC)' };
export const JUMPS = { latest: 'Go to what should be on there', skip: 'Do nothing, wait for the next one' };
export const LOST = { hold: 'Keep the lights as they are', off: 'Turn off what the timeline started', exec: 'Start an executor' };
export const newTimeline = () => ({ rate: '25', offset: 0, jump: 'latest', lost: 'hold', after: 0.5, events: [] });

// ── Written times ──
// Drop frame leaves out numbers 0 and 1 in the first second of every minute, but not every tenth
function labelFrames(n, { count, drop }) {
  if (!drop) return n;
  const tens = Math.floor(n / 17982);
  const rest = n % 17982;
  return n + 18 * tens + (rest > 1 ? 2 * Math.floor((rest - 2) / 1798) : 0);
}
export function secondsOf([h, m, s, f], rate) {
  const { count, real, drop } = RATES[rate];
  const minutes = h * 60 + m;
  return ((minutes * 60 + s) * count + f - (drop ? 2 * (minutes - Math.floor(minutes / 10)) : 0)) / real;
}
// `exact`: the time of an event, which is on a frame. A clock that runs shows a frame until it is over.
export function timeLabel(seconds, rate, exact = false) {
  const r = RATES[rate];
  const inDay = ((seconds % DAY) + DAY) % DAY;
  const n = labelFrames(exact ? Math.round(inDay * r.real) : Math.floor(inDay * r.real + 0.01), r);
  const two = (v) => String(v).padStart(2, '0');
  const s = Math.floor(n / r.count);
  return `${two(Math.floor(s / HOUR) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}${r.drop ? ';' : ':'}${two(n % r.count)}`;
}
// "1:02:03:04", "2:30" for minutes and seconds, or "12.5" for seconds. Null when it is no time.
export function readLabel(text, rate) {
  const parts = String(text).trim().split(/[:;]/);
  if (parts.length === 1) return /^\d+([.,]\d+)?$/.test(parts[0]) ? Number(parts[0].replace(',', '.')) : null;
  if (parts.length > 4 || !parts.every((p) => /^\d{1,2}$/.test(p))) return null;
  const numbers = parts.map(Number);
  const [h, m, s, f] = parts.length === 4 ? numbers : [...Array(3 - parts.length).fill(0), ...numbers, 0];
  if (h > 23 || m > 59 || s > 59 || f >= RATES[rate].count) return null;
  return secondsOf([h, m, s, f], rate);
}

// ── The timeline in the show ──
// An event is { id, at, do, ... } with one of these:
//   cue { exec, cue, level, fade }, off { exec, fade }, fader (curves.js), flash { exec, down, swap }, preset { of, on, ids, via },
//   hold { of, on, ids, via }: a preset on fixtures or away from them, blackout { on }, bpm { value }
export const EVENTS = { cue: 'Go to a cue', off: 'Executor off', fader: 'Move a fader', preset: 'Look or effect', hold: 'Preset on fixtures', blackout: 'Blackout', bpm: 'Tempo', flash: 'Flash' };
const targetOf = (e) => (e.do === 'fader' ? faderTarget(e) : e.do === 'flash' ? `flash ${e.exec}` : e.do === 'hold' ? 'held' : e.do === 'preset' ? `preset ${e.of}` : e.exec ? `exec ${e.exec}` : e.do);
export function eventName(show, e) {
  const exec = show.executors.find((x) => x.id === e.exec);
  const name = exec?.name || `Executor ${e.exec}`;
  switch (e.do) {
    case 'cue': return `${name}${(exec?.cues.length ?? 0) > 1 ? `, ${exec.cues[e.cue]?.name || `cue ${e.cue + 1}`}` : ''}${e.level === undefined ? '' : ` at ${Math.round(e.level)} %`}`;
    case 'off': return `${name} off`;
    case 'fader': {
      const time = lengthOf(e);
      return `${e.of ? FADERS_OF[e.of] : `${name} fader`} to ${Math.round(e.points.at(-1)[1])} %${time >= 0.05 ? ` in ${Math.round(time * 10) / 10} s` : ''}`;
    }
    case 'flash': return `${name} ${e.swap ? 'swap' : 'flash'} ${e.down ? 'down' : 'up'}`;
    case 'preset': return `${show.presets.find((p) => p.id === e.of)?.name ?? 'Deleted preset'} ${e.on ? 'on' : 'off'}`;
    case 'hold': {
      const [group, ...more] = new Set((e.ids ?? []).map((id) => e.via?.[id]));
      const who = (!more.length && show.groups.find((g) => g.id === group)?.name) || numbersText(e.ids ?? []);
      const found = show.presets.find((p) => p.id === e.of);
      return `${found?.name ?? 'Deleted preset'} ${e.on ? 'on' : 'away from'} ${who || (!e.on ? 'every fixture' : found && fixturesOf(found) ? 'its own fixtures' : 'no fixtures')}`;
    }
    case 'blackout': return `Blackout ${e.on ? 'on' : 'off'}`;
    default: return `Tempo ${e.value}`;
  }
}
const sorted = (events) => [...events].sort((a, b) => a.at - b.at || a.id - b.id);
const isEvent = (e) => e && Number.isFinite(e.at) && e.at >= 0 && e.at < DAY && Object.hasOwn(EVENTS, e.do)
  && (!['cue', 'off', 'flash'].includes(e.do) || Number.isInteger(e.exec)) && (e.do !== 'cue' || Number.isInteger(e.cue))
  && (e.do !== 'fader' || isCurve(e)) && (e.level === undefined || (e.level >= 0 && e.level <= 100)) && (e.fade === undefined || e.fade >= 0)
  && (!['preset', 'hold'].includes(e.do) || Number.isInteger(e.of)) && (e.ids === undefined || (Array.isArray(e.ids) && e.ids.every(Number.isInteger)))
  && (e.via === undefined || (!!e.via && typeof e.via === 'object')) && (e.do !== 'bpm' || Number.isFinite(e.value));

// What was saved, by any version, as a timeline that works
export function readTimeline(saved) {
  const base = newTimeline();
  if (!saved || typeof saved !== 'object') return base;
  const next = { ...base, ...saved, events: sorted((Array.isArray(saved.events) ? saved.events : []).filter(isEvent)) };
  if (!(Math.abs(next.offset) < DAY)) next.offset = 0;
  if (!(next.after >= 0.1 && next.after <= 10)) next.after = base.after;
  for (const [key, choices] of [['rate', RATES], ['jump', JUMPS], ['lost', LOST]]) if (!Object.hasOwn(choices, next[key])) next[key] = base[key];
  return next;
}

export function timecodeCommands({ state, remember }) {
  const line = () => state.show.timecode;
  return {
    // Changes the one with this id, or adds one. A recording asks for one step back only, with `quiet`, and
    // `over` lets a move take the place of older ones of the same fader.
    storeEvent({ id, quiet, over, ...event }) {
      const before = line().events.find((e) => e.id === id);
      // null takes something out of it
      const next = Object.fromEntries(Object.entries({ ...before, ...event }).filter(([, value]) => value !== null));
      if (!isEvent(next)) return 'That is not a time or an action for the timeline';
      if (!quiet) remember();
      const others = line().events.filter((e) => e !== before);
      line().events = sorted([...(over ? cutOut(others, next) : others), { ...next, id: before?.id ?? Math.max(0, ...others.map((e) => e.id)) + 1 }]);
    },
    removeEvents({ ids }) {
      remember();
      line().events = line().events.filter((e) => !ids.includes(e.id));
    },
    moveEvents({ ids, by }) {
      const moved = line().events.filter((e) => ids.includes(e.id));
      if (moved.some((e) => e.at + by < 0 || e.at + by >= DAY)) return 'That would put some of them before the start';
      remember();
      for (const e of moved) e.at = Math.round((e.at + by) * 1e4) / 1e4;
      line().events = sorted(line().events);
    },
    importEvents({ events, replace }) {
      const good = events.filter(isEvent);
      if (!good.length) return 'There is nothing for the timeline in that file';
      remember();
      const kept = replace ? [] : line().events;
      const from = Math.max(0, ...kept.map((e) => e.id));
      line().events = sorted([...kept, ...good.map((e, i) => ({ ...e, id: from + i + 1 }))]);
    },
    // { rate, offset, jump, lost, after, exec }
    setTimecode(changes) {
      const next = readTimeline({ ...line(), ...changes });
      if (Object.keys(changes).some((key) => key === 'events' || next[key] !== changes[key])) return 'That does not work for timecode';
      remember();
      Object.assign(line(), changes);
    },
  };
}
// A cue or a whole executor went away. moveCues does the ones that are left.
export function forgetCue(show, exec, cue = null) {
  show.timecode.events = show.timecode.events.filter((e) => e.exec !== exec || (cue !== null && (e.do !== 'cue' || e.cue !== cue)));
}
// The cue at i of this executor is at to(i) now
export function moveCues(show, exec, to) {
  for (const e of show.timecode.events) if (e.exec === exec && e.do === 'cue') e.cue = to(e.cue);
}
// Two executors changed places
const swappedIn = (a, b) => (id) => (id === a ? b : id === b ? a : id);
export function swapInTimeline(show, a, b) {
  const to = swappedIn(a, b);
  for (const e of [...show.timecode.events, show.timecode]) if (e.exec !== undefined) e.exec = to(e.exec);
}
// These give cues other places in the list, which is not the same as going to one
const REORDER = ['storeCue', 'editCue', 'removeCue', 'undo', 'redo'];

// ── As a file: one line per event ──
const COLUMNS = ['time', 'action', 'number', 'value', 'on', 'name'];
export function toCsv(show) {
  const { rate, events } = show.timecode;
  const cell = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = events.map((e) => {
    const more = `${e.level === undefined ? '' : ` at ${e.level}`}${e.fade === undefined ? '' : ` in ${e.fade}`}`;
    // "on 3 4g2": fixture 3, and 4 that came from group 2
    const who = () => `${e.on ? 'on' : 'off'}${(e.ids ?? []).map((id) => ` ${id}${e.via?.[id] ? `g${e.via[id]}` : ''}`).join('')}`;
    const value = { fader: () => toText(e.points), off: () => more.trim(), cue: () => `${show.executors.find((x) => x.id === e.exec)?.cues[e.cue]?.no ?? e.cue + 1}${more}`, flash: () => (e.down ? (e.swap ? 'swap' : 'down') : 'up'), preset: who, hold: who, blackout: () => (e.on ? 'on' : 'off'), bpm: () => e.value }[e.do]?.() ?? '';
    return [timeLabel(e.at, rate, true), e.do, e.exec ?? e.of ?? '', value, e.skip ? 'no' : 'yes', eventName(show, e)].map((v) => cell(String(v))).join(',');
  });
  return `${COLUMNS.join(',')}\n${lines.join('\n')}\n`;
}
// Gives { events, wrong }: the numbers of the lines that made no sense
export function fromCsv(show, text) {
  const { rate } = show.timecode;
  const events = [];
  const wrong = [];
  text.split(/\r?\n/).forEach((row, i) => {
    // drop frame is written with ";", so a time is never cut there
    if (!row.trim() || /^"?time\b/i.test(row)) return;
    const [, time, rest] = /^"?(\d{1,2}(?:[:;]\d{1,2}){3})"?\s*[,;\t](.*)$/.exec(row) ?? [];
    const [what, no, value = '', on = ''] = (rest ?? '').split(/[,;\t]/).map((v) => v.trim().replace(/^"|"$/g, '').toLowerCase());
    const at = time ? readLabel(time, rate) : null;
    // a cue can say " at 80", for its fader, and " in 0", for how long it takes
    const said = (word) => { const m = new RegExp(`\\b${word} (\\d+(?:\\.\\d+)?)`).exec(value); return m ? Number(m[1]) : undefined; };
    const extra = (keys) => Object.fromEntries(Object.entries(keys).map(([key, word]) => [key, said(word)]).filter(([, v]) => v !== undefined));
    const exec = show.executors.find((x) => x.id === Number(no));
    const pool = () => {
      const [way, ...who] = value.split(/\s+/);
      const all = who.map((one) => one.split('g').map(Number));
      const via = Object.fromEntries(all.filter(([, group]) => group));
      return { of: show.presets.find((p) => p.id === Number(no))?.id, on: way !== 'off', ...(all.length ? { ids: all.map(([id]) => id) } : {}), ...(Object.keys(via).length ? { via } : {}) };
    };
    const more = {
      cue: () => ({ exec: exec?.id, cue: exec?.cues.findIndex((c) => String(c.no) === value.split(' ')[0]), ...extra({ level: 'at', fade: 'in' }) }),
      off: () => ({ exec: exec?.id, ...extra({ fade: 'in' }) }),
      fader: () => ({ ...(Object.hasOwn(FADERS_OF, no) ? { of: no } : { exec: exec?.id }), points: fromText(value) }),
      flash: () => ({ exec: exec?.id, down: value !== 'up', ...(value === 'swap' ? { swap: true } : {}) }),
      preset: pool,
      hold: pool,
      blackout: () => ({ on: value !== 'off' }),
      bpm: () => ({ value: Number(value || NaN) }),
    }[what]?.();
    const event = { at, do: what, ...more, ...(on === 'no' ? { skip: true } : {}) };
    if (at === null || !more || !isEvent(event) || event.cue === -1) wrong.push(i + 1);
    else events.push(event);
  });
  return { events, wrong };
}

// ── MIDI timecode ──
// Eight short messages hold one time and take two frames to arrive. A long one says where a tape stands.
export function createMtc() {
  const pieces = [];
  let next = 0;
  const rateOf = (code) => ['24', '25', 'df', '30'][code];
  // Gives { at, rate, still } when it knows a time
  return function heard(bytes) {
    if (bytes[0] === 0xf0) {
      if (bytes[1] !== 0x7f || bytes[3] !== 1 || bytes[4] !== 1 || bytes.length < 10) return null;
      next = 0;
      const rate = rateOf((bytes[5] >> 5) & 3);
      return { at: secondsOf([bytes[5] & 31, bytes[6], bytes[7], bytes[8]], rate), rate, still: true };
    }
    if (bytes[0] !== 0xf1) return null;
    const piece = bytes[1] >> 4;
    // only a whole row in the right order counts, so a tape that is wound back says nothing
    next = piece === next ? next + 1 : piece === 0 ? 1 : 0;
    if (!next) return null;
    pieces[piece] = bytes[1] & 15;
    if (next < 8) return null;
    next = 0;
    const rate = rateOf((pieces[7] >> 1) & 3);
    const { real } = RATES[rate];
    const [f, s, m, h] = [0, 2, 4, 6].map((i) => pieces[i] + (pieces[i + 1] & (i === 6 ? 1 : 15)) * 16);
    return { at: secondsOf([h, m, s, f], rate) + 1.75 / real, rate };
  };
}

// Which rate a sound timecode has: it says if it drops, and how fast its frames come says the rest
export function rateOfSound(drop, perSecond, wanted) {
  if (drop) return 'df';
  if (!perSecond) return null;
  const off = (rate) => Math.abs(RATES[rate].real / perSecond - 1);
  const [best] = Object.keys(RATES).filter((r) => r !== 'df').sort((a, b) => off(a) - off(b));
  // 29.97 and 30 are close, so the one the show expects wins until it is clear
  return RATES[wanted].drop || off(wanted) > 0.0004 ? best : wanted;
}

// ── The clock and the player ──
const NEAR = 0.12; // seconds: a time that is this close is the same clock
const STEP = 0.5; // a bigger step forward is a jump

export const SEARCHED = 16; // how many channels engine/lights/ltc.h looks at to find timecode by itself
const channelOf = (v) => (Number.isInteger(v) && v > 0 && v < 255 ? v : 0); // 0 finds the one with timecode

// io: sound(wanted) -> { inputs, open, problem, channels, found, level }, saveTimecode(text). `ports` gives the names of
// the MIDI devices and `listen(name)` has one of them opened for its timecode.
export function createTimecode(io, saved, { engine, run, tell, ports = () => [], listen = () => {} }) {
  const { state } = engine;
  let set = { source: 'off', device: '', channel: 0, armed: true };
  try {
    const read = JSON.parse(saved);
    if (Object.hasOwn(SOURCES, read?.source)) set = { source: read.source, device: String(read.device ?? ''), channel: channelOf(read.channel), armed: read.armed !== false };
  } catch { /* the first time, or a damaged file */ }
  let clock = { at: 0, since: 0, running: false }; // as the source says it, without the offset
  let lock = 'none'; // 'none', 'locked', 'freewheel', 'lost' or 'still'
  let rate = null; // of the source
  let heardAt = -Infinity;
  let maybe = null; // a time that has to be confirmed by the next one
  let before = null; // how far the timeline was played, or null when it has to find its place
  let recording = false;
  let recorded = 0;
  let playing = false; // it is the timeline that runs a command now, not a hand
  let sound = { inputs: [], open: false, problem: '', channels: 0, found: 0, level: 0 };
  let looking = -Infinity; // until when a screen wants to see the inputs
  let told = '';
  let mtc = createMtc();
  const mine = new Set(); // what the timeline put on
  const curves = new Map(); // fader -> { id, from, since }: what moves it now. `since` is for one that is tried out
  const pressed = new Map(); // "fixture attribute" -> the link to a preset that was put there while recording
  let tempo = null; // the event that the tempo was recorded in last
  const moves = new Map(); // fader -> { at, points, last }: what a hand is recording
  const line = () => state.show.timecode;
  const outside = () => set.source === 'mtc' || set.source === 'ltc';

  if (set.source === 'own') { lock = 'still'; before = line().offset; }

  const place = (now) => clock.at + (clock.running ? now - clock.since : 0);
  const position = (now) => ((place(now) + line().offset) % DAY + DAY) % DAY;

  // `channels` is how many the open input has
  const soundProblem = () => sound.problem || (sound.channels && set.channel > sound.channels ? `This sound input has no channel ${set.channel}` : '');
  const status = () => ({
    type: 'timecode', ...set, at: clock.at, since: clock.since, running: clock.running, lock, rate, recording,
    ports: ports(), inputs: sound.inputs, problem: set.source === 'ltc' ? soundProblem() : '',
    channels: sound.channels, found: sound.found, level: Math.round(sound.level * 50) / 50,
  });
  function news(always) {
    const { at, since, ...rest } = status();
    const text = JSON.stringify(rest);
    if (always || text !== told) { told = text; tell(status()); }
  }

  // ── Where it is ──
  function reset() {
    settle();
    curves.clear();
    clock = { at: 0, since: 0, running: false };
    lock = 'none';
    rate = null;
    maybe = null;
    before = null;
    heardAt = -Infinity;
    recording = false;
    mtc = createMtc();
  }
  // A time from outside. One that doesn't fit is not believed until the next one agrees, unless it is `sure`.
  function sample(at, now, { still = false, sure = false } = {}) {
    if (still) {
      clock = { at, since: now, running: false };
      lock = 'still';
      heardAt = now;
      return news(true);
    }
    const off = at - place(now);
    if (clock.running && Math.abs(off) < NEAR) clock = { at: place(now) + off * 0.2, since: now, running: true };
    else if (sure || (maybe && Math.abs(at - (maybe.at + now - maybe.since)) < NEAR)) {
      clock = { at, since: now, running: true };
      maybe = null;
    } else {
      maybe = { at, since: now };
      return undefined;
    }
    heardAt = now;
    const fresh = lock !== 'locked' || Math.abs(off) >= NEAR;
    lock = 'locked';
    return fresh ? news(true) : undefined;
  }
  function silence(now) {
    if (!outside() || !clock.running) return;
    const quiet = now - heardAt;
    if (quiet > line().after) {
      clock = { at: place(now), since: now, running: false };
      lock = 'lost';
      before = null;
      if (set.armed) lost();
      news(true);
    } else if (quiet > 0.2 && lock === 'locked') {
      lock = 'freewheel';
      news(true);
    }
  }
  function lost() {
    if (line().lost === 'off') release([...mine]);
    if (line().lost === 'exec') act({ do: 'cue', exec: line().exec, cue: 0 });
  }

  // ── What happens ──
  // Puts a fader somewhere and nothing else: what it starts or stops is on the timeline by itself
  function moveTo({ exec, of }, value, command = of ? { master: 'master', speed: 'effectSpeed', size: 'effectSize' }[of] : 'fader') {
    playing = true;
    try { run(command, of ? { value } : { exec, value, still: true }); } finally { playing = false; }
  }
  function runCurves(now) {
    if (!curves.size) return;
    const at = position(now);
    // An event can be for another executor since it began, when that was moved
    const found = [...curves.values()].map((one) => [line().events.find((e) => e.id === one.id), one]).filter(([e]) => e?.do === 'fader');
    curves.clear();
    for (const [e, one] of found) curves.set(faderTarget(e), one);
    for (const [target, { id, from, since }] of [...curves]) {
      const e = line().events.find((one) => one.id === id);
      const t = since === undefined ? at - e.at : now - since;
      if (t < -NEAR || placeOf(state, e) === null) { curves.delete(target); continue; }
      const value = Math.round(curveAt(e.points, Math.max(0, t), from) * 10) / 10;
      if (value !== placeOf(state, e)) moveTo(e, value);
      if (t >= lengthOf(e)) curves.delete(target);
    }
  }
  const heldBy = ({ of, on, ids, via }) => ({ id: of, on: !!on, ids, via });
  function act(e, own = true) {
    if (e.do === 'fader') {
      const from = placeOf(state, e);
      if (from === null || moves.has(faderTarget(e))) return;
      curves.set(faderTarget(e), { id: e.id, from });
      if (own) mine.add(targetOf(e));
      return;
    }
    const exec = engine.executor(e.exec);
    const cues = exec?.cues.length ?? 0;
    if (own) mine.add(targetOf(e));
    if (e.do === 'cue' && e.cue < cues && e.level !== undefined) {
      curves.delete(`fader ${e.exec}`);
      if (exec.level !== e.level) moveTo(e, e.level, 'level');
    }
    const fade = e.fade === undefined ? {} : { fade: e.fade };
    const go = {
      cue: () => e.cue < cues && run('goto', { exec: e.exec, cue: e.cue, ...fade }),
      off: () => run('off', { exec: e.exec, ...fade }),
      flash: () => cues && run('flash', { exec: e.exec, down: !!e.down, swap: !!e.swap }),
      preset: () => run('poolOn', { id: e.of, on: !!e.on, ids: e.ids, via: e.via }),
      hold: () => run('hold', { list: [heldBy(e)] }),
      blackout: () => run('blackout', { on: !!e.on }),
      bpm: () => run('bpm', { value: e.value }),
    }[e.do];
    playing = true;
    try { go?.(); } finally { playing = false; }
  }
  const isOn = (run_) => !!run_ && !run_.off;
  function isDone(e) {
    if (e.do === 'cue') return isOn(state.running[e.exec]) && state.running[e.exec].cue === e.cue;
    if (e.do === 'off') return !isOn(state.running[e.exec]);
    if (e.do === 'flash') return !!state.running[e.exec]?.flash === !!e.down;
    if (e.do === 'preset') return isOn(state.toggles[e.of]) === !!e.on;
    if (e.do === 'blackout') return state.blackout === !!e.on;
    return state.bpm === e.value;
  }
  // Exactly these presets on fixtures, and no others
  function letGo(events) {
    playing = true;
    try { run('hold', { list: events.map(heldBy), anew: true }); } finally { playing = false; }
  }
  // Takes back what the timeline did
  function release(targets) {
    for (const target of targets) {
      if (target === 'held' && Object.keys(state.played).length) letGo([]);
      const [what, no] = target.split(' ');
      const e = { exec: { do: 'off', exec: +no }, flash: { do: 'flash', exec: +no, down: false }, preset: { do: 'preset', of: +no, on: false }, blackout: { do: 'blackout', on: false } }[what];
      if (e && !isDone(e)) act(e);
      mine.delete(target);
    }
  }
  // After a jump: everything as the last events before this place left it
  function catchUp(at) {
    const last = new Map();
    const faders = new Map(); // where each one stands here
    curves.clear();
    for (const e of line().events) {
      if (e.skip || e.at > at + 0.001) continue;
      if (e.do !== 'fader') {
        last.set(targetOf(e), e);
        if (e.do === 'cue' && e.level !== undefined) {
          const other = ['speed', 'size'].includes(engine.executor(e.exec)?.fader); // this fader is for something else
          faders.set(`${other ? 'level' : 'fader'} ${e.exec}`, { e: { exec: e.exec }, value: e.level, level: true });
        }
        continue;
      }
      const target = faderTarget(e);
      const was = faders.get(target);
      const from = !was ? placeOf(state, e) : was.e.points ? curveAt(was.e.points, e.at - was.e.at, was.from) : was.value;
      faders.set(target, { e, from, value: curveAt(e.points, at - e.at, from) });
      mine.add(target);
    }
    release([...mine].filter((target) => !last.has(target)));
    if (last.delete('held')) {
      letGo(line().events.filter((e) => e.do === 'hold' && !e.skip && e.at <= at + 0.001));
      mine.add('held');
    }
    for (const e of sorted([...last.values()])) if (!isDone(e)) act(e); else mine.add(targetOf(e));
    for (const [target, { e, from, value, level }] of faders) {
      if (moves.has(target) || placeOf(state, e) === null) continue;
      const to = Math.round(value * 10) / 10;
      if (level ? engine.executor(e.exec).level !== to : placeOf(state, e) !== to) moveTo(e, to, level ? 'level' : undefined);
      if (e.points && at - e.at < lengthOf(e)) curves.set(target, { id: e.id, from });
    }
  }
  function play(now) {
    if (set.source === 'off' || lock === 'none' || lock === 'lost') return;
    const at = position(now);
    const step = before === null ? Infinity : at - before;
    if (step <= 0 && step > -NEAR) return; // the clock was put right a little
    if (!clock.running && step < 0.002) return;
    const from = step < STEP ? before : at - 0.05;
    const jump = step < 0 || step >= STEP;
    before = at;
    if (!set.armed) return;
    if (jump && line().jump === 'skip') curves.clear();
    if (jump && line().jump === 'skip' && !clock.running) { before -= 0.001; return; } // an event right here comes when it runs
    if (jump && line().jump === 'latest') return catchUp(at);
    for (const e of [...line().events]) if (!e.skip && e.at > from + 0.0005 && e.at <= at + 0.0005) act(e);
  }

  // ── Recording: what hands change goes on the timeline ──
  const picture = () => JSON.parse(JSON.stringify({ running: state.running, toggles: state.toggles, blackout: state.blackout, bpm: state.bpm, played: state.played, held: state.blind ? state.aside : state.programmer }));
  const REST = 1; // seconds without a move, and it is over
  function draw(command, args, now) {
    const move = moveOf(command, args);
    if (!move) return;
    const { value, ...which } = move;
    if (placeOf(state, which) === null) return;
    const target = faderTarget(which);
    const at = position(now);
    const last = moves.get(target);
    if (last && (at < last.at + last.points.at(-1)[0] || at - last.at - last.points.at(-1)[0] > REST)) settle(target);
    if (!moves.has(target)) moves.set(target, { ...which, at: Math.round(at * 1000) / 1000, points: [] });
    const mine_ = moves.get(target);
    mine_.last = now;
    addPoint(mine_.points, Math.max(0, at - mine_.at), value);
  }
  // Moves that are over go on the timeline: this one, those that rest at this time, or all
  function settle(which, now) {
    for (const [target, { last, ...move }] of [...moves]) {
      if (which !== undefined && which !== target) continue;
      if (now !== undefined && now - last < REST) continue;
      moves.delete(target);
      playing = true;
      try { run('storeEvent', { do: 'fader', ...move, points: thin(move.points), over: true, quiet: recorded++ > 0 }); } finally { playing = false; }
      mine.add(target);
    }
  }
  // Presets that a hand put on fixtures, or took away. Values without a preset are not recorded, so one that
  // was turned a little afterwards stays on the timeline as the preset, until the hand lets go of it.
  function recordPresets(was, is) {
    const on = new Map();
    const off = new Map();
    const add = (map, of, id, entry) => map.set(of, (map.get(of) ?? new Map()).set(id, entry));
    const where = ({ g, ...entry }) => JSON.stringify(entry);
    for (const [id, entries] of Object.entries(is)) {
      for (const [attr, entry] of Object.entries(entries)) {
        if (!entry?.p || (was[id]?.[attr] && where(was[id][attr]) === where(entry))) continue;
        pressed.set(`${id} ${attr}`, entry);
        // an effect knows the place of the fixture in its row
        if (!on.get(entry.p)?.has(+id) || entry.i !== undefined) add(on, entry.p, +id, entry);
      }
    }
    const gone = [...pressed].filter(([key]) => !is[key.split(' ')[0]]?.[key.split(' ')[1]]);
    for (const [key] of gone) pressed.delete(key);
    for (const [key, entry] of gone) {
      const id = key.split(' ')[0];
      if (![...pressed].some(([other, { p }]) => p === entry.p && other.startsWith(`${id} `))) add(off, entry.p, +id, entry);
    }
    return [[off, false], [on, true]].flatMap(([map, way]) => [...map].map(([of, who]) => {
      const row = [...who].sort((a, b) => (a[1].i ?? 0) - (b[1].i ?? 0));
      const via = Object.fromEntries(row.filter(([, entry]) => entry.g).map(([id, entry]) => [id, entry.g]));
      return { do: 'hold', of, on: way, ids: row.map(([id]) => id), ...(Object.keys(via).length ? { via } : {}) };
    }));
  }
  function record({ was, command, args }, now) {
    draw(command, args, now);
    // A fader that leaves zero starts its executor at once, and one that comes down to zero stops it
    const byFader = moveOf(command, args) ? { fade: 0 } : null;
    const levelOf = (exec) => { const x = engine.executor(exec); return x && !byFader ? { level: Math.round(x.level * 10) / 10 } : {}; };
    const at = Math.round(position(now) * 1000) / 1000;
    const is = picture();
    const found = [];
    // One that plays on in another place was moved there, which is nothing to record
    const same = (one, other) => !!one && !!other && one.order === other.order && one.start === other.start;
    const wentOn = (run, id, runs) => Object.entries(runs).some(([other, one]) => other !== id && same(run, one));
    for (const id of new Set([...Object.keys(was.running), ...Object.keys(is.running)])) {
      const [a, b] = [was.running[id], is.running[id]];
      if (wentOn(a, id, is.running) || wentOn(b, id, was.running)) continue;
      const exec = Number(id);
      if (!!a?.flash !== !!b?.flash) found.push({ do: 'flash', exec, down: !!b?.flash, ...(b?.swap ? { swap: true } : {}) });
      else if (isOn(b) && (!isOn(a) || (a.cue !== b.cue && !REORDER.includes(command)) || a.start !== b.start)) found.push({ do: 'cue', exec, cue: b.cue, ...(isOn(a) ? {} : levelOf(exec)), ...byFader });
      else if (isOn(a) && !isOn(b)) found.push({ do: 'off', exec, ...byFader });
    }
    for (const id of new Set([...Object.keys(was.toggles), ...Object.keys(is.toggles)])) {
      if (isOn(was.toggles[id]) !== isOn(is.toggles[id])) found.push({ do: 'preset', of: Number(id), on: isOn(is.toggles[id]), ...(isOn(is.toggles[id]) ? { ids: is.toggles[id].ids, ...(Object.keys(is.toggles[id].via ?? {}).length ? { via: is.toggles[id].via } : {}) } : {}) });
    }
    // what the timeline had put on, and a hand took away
    if (Object.keys(was.played).length && !Object.keys(is.played).length) {
      for (const of of new Set(Object.values(was.played).flatMap((entries) => Object.values(entries).map((entry) => entry?.p ?? entry?.of)).filter(Boolean))) found.push({ do: 'hold', of, on: false });
    }
    found.push(...recordPresets(was.held, is.held));
    // Taps come close together and are one change
    if (was.bpm !== is.bpm) found.push({ do: 'bpm', value: is.bpm });
    if (was.blackout !== is.blackout) found.push({ do: 'blackout', on: is.blackout });
    for (const event of found) {
      playing = true;
      const same = event.do === 'bpm' && line().events.find((e) => e.id === tempo && e.do === 'bpm' && at >= e.at && at - e.at < 3);
      try {
        run('storeEvent', { ...event, ...(same ? { id: same.id } : { at }), quiet: recorded++ > 0 });
        if (event.do === 'bpm' && !same) tempo = Math.max(...line().events.map((e) => e.id));
      } finally { playing = false; }
      mine.add(targetOf(event));
    }
    // it was just done by hand, so it doesn't have to happen again
    if (found.length) before = Math.max(before ?? 0, at + 0.001);
  }

  // ── From a screen ──
  function keep() { io.saveTimecode?.(JSON.stringify(set)); }
  const wants = () => ({ on: set.source === 'ltc', name: set.device, channel: set.channel });
  const asks = {
    // Another source or input starts with finding the channel by itself
    source({ source, device = '', channel = 0 }, now) {
      if (!Object.hasOwn(SOURCES, source)) return;
      const other = source !== set.source || device !== set.device || channelOf(channel) !== set.channel;
      set = { ...set, source, device: String(device), channel: channelOf(channel) };
      if (other) reset();
      if (source === 'own' && other) { lock = 'still'; before = position(now); } // nothing happens until it runs
      clock.since = now;
      listen(source === 'mtc' ? set.device : null);
      sound = { ...sound, ...io.sound?.({ ...wants(), look: looking > now }) };
      keep();
    },
    arm({ on }, now) {
      set = { ...set, armed: !!on };
      curves.clear();
      before = clock.running ? null : position(now); // standing still, it waits for the clock
      keep();
    },
    record({ on }) {
      settle();
      recording = !!on && set.source !== 'off' && !state.locked;
      recorded = 0;
      pressed.clear();
      tempo = null;
    },
    // its own clock
    play(_, now) {
      if (set.source !== 'own' || clock.running) return;
      before = before === null ? null : before - 0.001; // so an event right here happens too
      clock = { at: clock.at, since: now, running: true };
      lock = 'locked';
    },
    pause(_, now) {
      if (set.source !== 'own') return;
      settle();
      clock = { at: place(now), since: now, running: false };
      lock = 'still';
    },
    to({ at }, now) {
      if (set.source !== 'own' || !Number.isFinite(at)) return;
      settle();
      clock = { ...clock, at: Math.min(DAY - 1, Math.max(0, at - line().offset)), since: now };
      before = null;
    },
    test({ id }, now) {
      const e = line().events.find((one) => one.id === id);
      if (e) act(e);
      if (e?.do === 'fader' && curves.has(faderTarget(e))) curves.get(faderTarget(e)).since = now;
    },
    look(_, now) {
      looking = now + 5;
      sound = { ...sound, ...io.sound?.({ ...wants(), look: true }) };
    },
  };

  return {
    status,
    position,
    wanted: () => (set.source === 'mtc' ? set.device : null),
    ask(message, now) {
      if (!Object.hasOwn(asks, message?.do)) return;
      asks[message.do](message, now);
      news(true);
    },
    midi(bytes, now) {
      if (set.source !== 'mtc') return;
      const time = mtc(bytes);
      if (!time) return;
      rate = time.rate;
      sample(time.at, now, { still: time.still, sure: true });
    },
    // Frames that were read from the sound: [[h, m, s, f, drop, frames per second, seconds ago], ...]
    ltc(frames, now) {
      if (set.source !== 'ltc') return;
      for (const [h, m, s, f, drop, perSecond, ago] of frames) {
        rate = rateOfSound(drop, perSecond, line().rate) ?? rate;
        const as = rate ?? line().rate;
        if (h > 23 || m > 59 || s > 59 || f >= RATES[as].count) continue;
        // a frame is over when all of it was read
        sample(secondsOf([h, m, s, f], as) + 1 / RATES[as].real + ago, now);
      }
    },
    frame(now) {
      silence(now);
      if (moves.size) settle(undefined, clock.running ? now : undefined);
      play(now);
      runCurves(now);
      if (set.source === 'own' && clock.running && place(now) >= DAY) asks.pause({}, now);
    },
    idle(now) {
      if (set.source === 'ltc' || looking > now) sound = { ...sound, ...io.sound?.({ ...wants(), look: looking > now }) };
      news(clock.running);
    },
    // Around every command, to record what it changed. `before()` gives what `after` needs, or null.
    before(command, args) {
      if (playing) return null;
      if (['lock', 'moveExec'].includes(command) && moves.size) settle();
      if (state.locked) recording = false;
      if (command === 'openShow') { // what is on it now belongs to another show
        settle();
        recording = false;
        curves.clear();
        mine.clear();
      }
      // A hand takes the fader over, until the next move on the timeline
      const move = moveOf(command, args);
      if (move) curves.delete(faderTarget(move));
      return recording && clock.running ? { was: picture(), command, args } : null;
    },
    after(seen, now) { if (seen) record(seen, now); },
    // Two executors changed places, and so did what the timeline started on them
    swapped({ exec, to }) {
      const other = swappedIn(exec, to);
      const targets = [...mine].map((target) => target.replace(/^(exec|flash|fader) (\d+)$/, (_, what, id) => `${what} ${other(+id)}`));
      mine.clear();
      for (const target of targets) mine.add(target);
    },
  };
}
