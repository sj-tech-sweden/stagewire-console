// Timecode: a clock from outside, or one of its own, and a timeline that presses the console's buttons.
// Times are kept in seconds, so a show works at any frame rate; hours, minutes, seconds and frames are
// only how they are written. It runs in the engine. What the clock is and where it comes from is kept
// per computer, the timeline is in the show.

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
//   cue { exec, cue }, off { exec }, flash { exec, down, swap }, preset { of, on, ids }, blackout { on }, bpm { value }
export const EVENTS = { cue: 'Go to a cue', off: 'Executor off', preset: 'Look or effect', blackout: 'Blackout', bpm: 'Tempo', flash: 'Flash' };
const targetOf = (e) => (e.do === 'flash' ? `flash ${e.exec}` : e.do === 'preset' ? `preset ${e.of}` : e.exec ? `exec ${e.exec}` : e.do);
export function eventName(show, e) {
  const exec = show.executors.find((x) => x.id === e.exec);
  const name = exec?.name || `Executor ${e.exec}`;
  switch (e.do) {
    case 'cue': return `${name}${(exec?.cues.length ?? 0) > 1 ? `, ${exec.cues[e.cue]?.name || `cue ${e.cue + 1}`}` : ''}`;
    case 'off': return `${name} off`;
    case 'flash': return `${name} ${e.swap ? 'swap' : 'flash'} ${e.down ? 'down' : 'up'}`;
    case 'preset': return `${show.presets.find((p) => p.id === e.of)?.name ?? 'Deleted preset'} ${e.on ? 'on' : 'off'}`;
    case 'blackout': return `Blackout ${e.on ? 'on' : 'off'}`;
    default: return `Tempo ${e.value}`;
  }
}
const sorted = (events) => [...events].sort((a, b) => a.at - b.at || a.id - b.id);
const isEvent = (e) => e && Number.isFinite(e.at) && e.at >= 0 && e.at < DAY && Object.hasOwn(EVENTS, e.do)
  && (!['cue', 'off', 'flash'].includes(e.do) || Number.isInteger(e.exec)) && (e.do !== 'cue' || Number.isInteger(e.cue))
  && (e.do !== 'preset' || Number.isInteger(e.of)) && (e.do !== 'bpm' || Number.isFinite(e.value));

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
    // Changes the one with this id, or adds one. A recording asks for one step back only, with `quiet`.
    storeEvent({ id, quiet, ...event }) {
      const before = line().events.find((e) => e.id === id);
      // null takes something out of it
      const next = Object.fromEntries(Object.entries({ ...before, ...event }).filter(([, value]) => value !== null));
      if (!isEvent(next)) return 'That is not a time or an action for the timeline';
      if (!quiet) remember();
      const others = line().events.filter((e) => e !== before);
      line().events = sorted([...others, { ...next, id: before?.id ?? Math.max(0, ...others.map((e) => e.id)) + 1 }]);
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
// A cue or a whole executor went away. Later cues move up one place.
export function forgetCue(show, exec, cue = null) {
  show.timecode.events = show.timecode.events.filter((e) => e.exec !== exec || (cue !== null && (e.do !== 'cue' || e.cue !== cue)));
  if (cue !== null) for (const e of show.timecode.events) if (e.exec === exec && e.do === 'cue' && e.cue > cue) e.cue--;
}

// ── As a file: one line per event ──
const COLUMNS = ['time', 'action', 'number', 'value', 'on', 'name'];
export function toCsv(show) {
  const { rate, events } = show.timecode;
  const cell = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = events.map((e) => {
    const value = { cue: () => (show.executors.find((x) => x.id === e.exec)?.cues[e.cue]?.no ?? e.cue + 1), flash: () => (e.down ? (e.swap ? 'swap' : 'down') : 'up'), preset: () => (e.on ? 'on' : 'off'), blackout: () => (e.on ? 'on' : 'off'), bpm: () => e.value }[e.do]?.() ?? '';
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
    const exec = show.executors.find((x) => x.id === Number(no));
    const more = {
      cue: () => ({ exec: exec?.id, cue: exec?.cues.findIndex((c) => String(c.no) === value) }),
      off: () => ({ exec: exec?.id }),
      flash: () => ({ exec: exec?.id, down: value !== 'up', ...(value === 'swap' ? { swap: true } : {}) }),
      preset: () => ({ of: show.presets.find((p) => p.id === Number(no))?.id, on: value !== 'off' }),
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

// io: sound(wanted) -> { inputs, open, problem, level }, saveTimecode(text). `ports` gives the names of
// the MIDI devices and `listen(name)` has one of them opened for its timecode.
export function createTimecode(io, saved, { engine, run, tell, ports = () => [], listen = () => {} }) {
  const { state } = engine;
  let set = { source: 'off', device: '', armed: true };
  try {
    const read = JSON.parse(saved);
    if (Object.hasOwn(SOURCES, read?.source)) set = { source: read.source, device: String(read.device ?? ''), armed: read.armed !== false };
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
  let sound = { inputs: [], open: false, problem: '', level: 0 };
  let looking = -Infinity; // until when a screen wants to see the inputs
  let told = '';
  let mtc = createMtc();
  const mine = new Set(); // what the timeline put on
  const line = () => state.show.timecode;
  const outside = () => set.source === 'mtc' || set.source === 'ltc';

  if (set.source === 'own') { lock = 'still'; before = line().offset; }

  const place = (now) => clock.at + (clock.running ? now - clock.since : 0);
  const position = (now) => ((place(now) + line().offset) % DAY + DAY) % DAY;

  const status = () => ({
    type: 'timecode', ...set, at: clock.at, since: clock.since, running: clock.running, lock, rate, recording,
    ports: ports(), inputs: sound.inputs, problem: set.source === 'ltc' ? sound.problem : '', level: Math.round(sound.level * 50) / 50,
  });
  function news(always) {
    const { at, since, ...rest } = status();
    const text = JSON.stringify(rest);
    if (always || text !== told) { told = text; tell(status()); }
  }

  // ── Where it is ──
  function reset() {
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
  function act(e, own = true) {
    const exec = engine.executor(e.exec);
    const cues = exec?.cues.length ?? 0;
    if (own) mine.add(targetOf(e));
    const go = {
      cue: () => e.cue < cues && run('goto', { exec: e.exec, cue: e.cue }),
      off: () => run('off', { exec: e.exec }),
      flash: () => cues && run('flash', { exec: e.exec, down: !!e.down, swap: !!e.swap }),
      preset: () => run('poolOn', { id: e.of, on: !!e.on, ids: e.ids }),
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
  // Takes back what the timeline did
  function release(targets) {
    for (const target of targets) {
      const [what, no] = target.split(' ');
      const e = { exec: { do: 'off', exec: +no }, flash: { do: 'flash', exec: +no, down: false }, preset: { do: 'preset', of: +no, on: false }, blackout: { do: 'blackout', on: false } }[what];
      if (e && !isDone(e)) act(e);
      mine.delete(target);
    }
  }
  // After a jump: everything as the last events before this place left it
  function catchUp(at) {
    const last = new Map();
    for (const e of line().events) if (!e.skip && e.at <= at + 0.001) last.set(targetOf(e), e);
    release([...mine].filter((target) => !last.has(target)));
    for (const e of sorted([...last.values()])) if (!isDone(e)) act(e); else mine.add(targetOf(e));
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
    if (jump && line().jump === 'skip' && !clock.running) { before -= 0.001; return; } // an event right here comes when it runs
    if (jump && line().jump === 'latest') return catchUp(at);
    for (const e of [...line().events]) if (!e.skip && e.at > from + 0.0005 && e.at <= at + 0.0005) act(e);
  }

  // ── Recording: what hands change goes on the timeline ──
  const picture = () => JSON.parse(JSON.stringify({ running: state.running, toggles: state.toggles, blackout: state.blackout }));
  function record(was, now) {
    const at = Math.round(position(now) * 1000) / 1000;
    const is = picture();
    const found = [];
    for (const id of new Set([...Object.keys(was.running), ...Object.keys(is.running)])) {
      const [a, b] = [was.running[id], is.running[id]];
      const exec = Number(id);
      if (!!a?.flash !== !!b?.flash) found.push({ do: 'flash', exec, down: !!b?.flash, ...(b?.swap ? { swap: true } : {}) });
      else if (isOn(b) && (!isOn(a) || a.cue !== b.cue || a.start !== b.start)) found.push({ do: 'cue', exec, cue: b.cue });
      else if (isOn(a) && !isOn(b)) found.push({ do: 'off', exec });
    }
    for (const id of new Set([...Object.keys(was.toggles), ...Object.keys(is.toggles)])) {
      if (isOn(was.toggles[id]) !== isOn(is.toggles[id])) found.push({ do: 'preset', of: Number(id), on: isOn(is.toggles[id]), ...(isOn(is.toggles[id]) ? { ids: is.toggles[id].ids } : {}) });
    }
    if (was.blackout !== is.blackout) found.push({ do: 'blackout', on: is.blackout });
    for (const event of found) {
      playing = true;
      try { run('storeEvent', { ...event, at, quiet: recorded++ > 0 }); } finally { playing = false; }
      mine.add(targetOf(event));
    }
    // it was just done by hand, so it doesn't have to happen again
    if (found.length) before = Math.max(before ?? 0, at + 0.001);
  }

  // ── From a screen ──
  function keep() { io.saveTimecode?.(JSON.stringify(set)); }
  const wants = () => ({ on: set.source === 'ltc', name: set.device });
  const asks = {
    source({ source, device = '' }, now) {
      if (!Object.hasOwn(SOURCES, source)) return;
      const other = source !== set.source || device !== set.device;
      set = { ...set, source, device: String(device) };
      if (other) reset();
      if (source === 'own' && other) { lock = 'still'; before = position(now); } // nothing happens until it runs
      clock.since = now;
      listen(source === 'mtc' ? set.device : null);
      sound = { ...sound, ...io.sound?.({ ...wants(), look: looking > now }) };
      keep();
    },
    arm({ on }, now) {
      set = { ...set, armed: !!on };
      before = clock.running ? null : position(now); // standing still, it waits for the clock
      keep();
    },
    record({ on }) {
      recording = !!on && set.source !== 'off' && !state.locked;
      recorded = 0;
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
      clock = { at: place(now), since: now, running: false };
      lock = 'still';
    },
    to({ at }, now) {
      if (set.source !== 'own' || !Number.isFinite(at)) return;
      clock = { ...clock, at: Math.min(DAY - 1, Math.max(0, at - line().offset)), since: now };
      before = null;
    },
    test({ id }) {
      const e = line().events.find((one) => one.id === id);
      if (e) act(e);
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
      play(now);
      if (set.source === 'own' && clock.running && place(now) >= DAY) asks.pause({}, now);
    },
    idle(now) {
      if (set.source === 'ltc' || looking > now) sound = { ...sound, ...io.sound?.({ ...wants(), look: looking > now }) };
      news(clock.running);
    },
    // Around every command, to record what it changed. `before()` gives what `after` needs, or null.
    before: () => {
      if (state.locked) recording = false;
      return recording && clock.running && !playing ? picture() : null;
    },
    after(was, now) { if (was) record(was, now); },
  };
}
