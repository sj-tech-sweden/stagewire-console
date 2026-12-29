// The times of a cue. It has a fade for everything, and when someone set them also a delay, and times of its own
// for a kind of value: { fade, delay, times: { dimmer: { fade, down, delay }, colour: { fade, delay } } }.
// What is not there is as for the whole cue. `down` is for dimmers that go down, otherwise as `fade`.

import { typeOf } from './rig.js';
import { MOST, seconds } from './time.js';

export const CUE_KINDS = ['dimmer', 'colour', 'position', 'gobo', 'beam', 'effect'];
export const OFF_TIME = 1; // seconds, for an executor that says nothing about it

export const hasTimes = (cue) => !!cue.delay || !!cue.times;

// A time as it is kept, or null when it is not one
export function goodTime(time) {
  const inBeats = typeof time === 'object';
  const value = inBeats ? time?.beats : time;
  if (typeof value !== 'number' || !(value >= 0)) return null;
  return inBeats ? { beats: Math.min(value, MOST.beats) } : Math.min(value, MOST.seconds);
}

// How long a cue takes with these values in it, in seconds: { fade } is the whole of it, until the last value is
// there. `times` is only there when they are not all the same.
export function timingOf(cue, maps, bpm) {
  const all = seconds(cue.fade, bpm);
  if (!hasTimes(cue)) return { fade: all };
  const wait = seconds(cue.delay ?? 0, bpm);
  const kinds = new Set(maps.flatMap((values) => Object.values(values ?? {}).flatMap((entries) => Object.keys(entries).map(typeOf))));
  const times = {};
  let whole = kinds.size ? 0 : wait + all;
  for (const kind of kinds) {
    const own = cue.times?.[kind] ?? {};
    const fade = own.fade === undefined ? all : seconds(own.fade, bpm);
    const down = own.down === undefined ? fade : seconds(own.down, bpm);
    const delay = own.delay === undefined ? wait : seconds(own.delay, bpm);
    times[kind] = { fade, down, delay };
    // a gobo jumps, so only its delay counts
    whole = Math.max(whole, delay + (kind === 'gobo' ? 0 : Math.max(fade, down)));
  }
  return { fade: whole, times };
}

const share = (passed, fade) => (passed < 0 ? 0 : fade > 0 ? Math.min(1, passed / fade) : 1);

// How far something that runs is, from 0 to 1, for one value: { t, waiting }. Waiting is before its delay is over.
export function progressOf(run, attr, at, down) {
  const own = run.times?.[typeOf(attr)];
  if (!own) return { t: share(Math.max(0, at - run.start), run.fade), waiting: false };
  const passed = at - run.start - own.delay;
  return { t: share(passed, down ? own.down : own.fade), waiting: passed < 0 };
}
