// Fader moves on the timeline. An event { do: 'fader', at, exec or of, points } moves one fader: `exec` is the
// executor, or `of` is 'master', 'speed' or 'size'. Points are [seconds after `at`, percent]. When the first one is
// later than 0 the fader goes there from wherever it is.

import { faderOf } from './desk.js';

export const FADERS_OF = { master: 'Grand master', speed: 'Speed of effects', size: 'Size of effects' };
const COMMANDS = { fader: 'exec', level: 'exec', master: 'master', effectSpeed: 'speed', effectSize: 'size' };
const PAUSE = 0.25; // seconds: a fader that rests this long doesn't glide to its next value
const CLOSE = 0.4; // percent: what a recorded curve may be off
const MOST = 5000;

export const lengthOf = (e) => (e.do === 'fader' ? e.points.at(-1)[0] : 0);
export const faderTarget = (e) => `fader ${e.exec ?? e.of}`;
export const isCurve = ({ exec, of, points }) => (Number.isInteger(exec) || Object.hasOwn(FADERS_OF, of ?? '')) && Array.isArray(points) && points.length > 0 && points.length <= MOST
  && points.every((p, i) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && p[0] >= (i ? points[i - 1][0] : 0) && p[0] < 86400 && p[1] >= 0 && p[1] <= 100);

// Which fader a command moves and where to, or null
export function moveOf(command, args) {
  const kind = COMMANDS[command];
  if (!kind || !Number.isFinite(args?.value)) return null;
  return { ...(kind === 'exec' ? { exec: args.exec } : { of: kind }), value: Math.min(100, Math.max(0, args.value)) };
}
export function placeOf(state, { exec, of }) {
  if (of) return state[of];
  const found = state.show.executors.find((x) => x.id === exec);
  return found && (found.cues.length || found.kind) ? faderOf(state, found).value : null;
}

export function curveAt(points, t, from) {
  const i = points.findIndex(([at]) => at > t);
  if (i < 0) return points.at(-1)[1];
  const [t1, v1] = points[i];
  const [t0, v0] = i ? points[i - 1] : [0, from ?? v1];
  return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
}

// Only the points that make a difference
export function thin(points) {
  const keep = new Set([0, points.length - 1]);
  const parts = [[0, points.length - 1]];
  while (parts.length) {
    const [a, b] = parts.pop();
    const [[t0, v0], [t1, v1]] = [points[a], points[b]];
    let worst = CLOSE;
    let at = 0;
    for (let i = a + 1; i < b; i++) {
      const off = Math.abs(points[i][1] - (t1 > t0 ? v0 + ((v1 - v0) * (points[i][0] - t0)) / (t1 - t0) : v1));
      if (off > worst) [worst, at] = [off, i];
    }
    if (!at) continue;
    keep.add(at);
    parts.push([a, at], [at, b]);
  }
  return points.filter((_, i) => keep.has(i)).map(([t, v]) => [Math.round(t * 1000) / 1000, Math.round(v * 10) / 10]);
}
export function addPoint(points, t, value) {
  const last = points.at(-1);
  if (last && t - last[0] > PAUSE) points.push([t - 0.02, last[1]]);
  if (last && t <= last[0]) last[1] = value;
  else points.push([t, value]);
}

// The other moves of the same fader make room for a new one
export function cutOut(events, fresh) {
  const end = fresh.at + lengthOf(fresh);
  return events.flatMap((e) => {
    if (e.do !== 'fader' || faderTarget(e) !== faderTarget(fresh) || e.at + lengthOf(e) < fresh.at || e.at > end) return [e];
    const until = fresh.at - e.at;
    if (until <= 0) return [];
    const before = e.points.filter(([t]) => t < until);
    // one without a start of its own can't be cut in its first stretch
    return before.length ? [{ ...e, points: [...before, [Math.round(until * 1000) / 1000, Math.round(curveAt(e.points, until) * 10) / 10]] }] : [];
  });
}

export const toText = (points) => points.map(([t, v]) => `${t}=${v}`).join(' ');
export const fromText = (text) => text.split(/\s+/).filter(Boolean).map((p) => p.split('=').map(Number));
