// Times are a number of seconds, or { beats } that follow the tapped tempo.

export const BEATS = [0, 0.25, 0.5, 1, 2, 4, 8, 16, 32];
export const MOST_SECONDS = 10; // at the top of a fade fader

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const parts = { 0.25: '¼', 0.5: '½' };
const nearest = (beats) => BEATS.reduce((best, b, i) => (Math.abs(b - beats) < Math.abs(BEATS[best] - beats) ? i : best), 0);

export const seconds = (time, bpm) => (typeof time === 'number' ? time : ((time?.beats ?? 0) * 60) / bpm);

export function timeText(time) {
  if (!time || time.beats === 0) return 'Snap';
  if (typeof time === 'number') return `${time} s`;
  return `${parts[time.beats] ?? time.beats} beat${time.beats > 1 ? 's' : ''}`;
}

// The same length in the other unit, as near as a step comes
export function inOther(time, bpm) {
  if (typeof time !== 'number') return Math.round(seconds(time, bpm) * 10) / 10;
  return { beats: BEATS[Math.max(time > 0 ? 1 : 0, nearest((time * bpm) / 60))] }; // a short time is still a time
}

// A fader from 0 to 100. Seconds are finer at the bottom, beats go in steps.
export const timeAt = (value, inBeats) => (inBeats ? { beats: BEATS[Math.round((clamp(value, 0, 100) / 100) * (BEATS.length - 1))] }
  : Math.round(MOST_SECONDS * (value / 100) ** 2 * 10) / 10);
export const timeFader = (time) => (typeof time === 'number' ? Math.sqrt(clamp(time / MOST_SECONDS, 0, 1)) * 100
  : (nearest(time?.beats ?? 0) / (BEATS.length - 1)) * 100);

// One step up or down, as on an encoder
export function stepTime(time, by, least = 0) {
  if (typeof time === 'number') return clamp(Math.round((time + by * 0.1) * 10) / 10, least, 60);
  return { beats: BEATS[clamp(nearest(time.beats) + by, least ? 1 : 0, BEATS.length - 1)] };
}

export const MOST = { seconds: 60, beats: 64 };
// What someone types: "2", "0.5", "0,5" or ".5". Null when it is not a time.
export function readTime(text, inBeats, least = 0) {
  const clean = String(text).trim().replace(',', '.');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(clean)) return null;
  const value = Math.round(clamp(Number(clean), inBeats && least ? 0.25 : least, inBeats ? MOST.beats : MOST.seconds) * 100) / 100;
  return inBeats ? { beats: value } : value;
}
