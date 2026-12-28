// What the buttons and faders of an executor, and the buttons in the pools, can do.

import { TYPES } from './rig.js';
import { timeFader, timeText } from './time.js';

// `hold` ones work for as long as they are pressed. `on` says which kinds of executor can have them.
export const BUTTONS = {
  go: { name: 'Go', icon: 'play_arrow', on: ['cues'] },
  back: { name: 'Go back', icon: 'skip_previous', on: ['cues'] },
  toggle: { name: 'On and off', icon: 'power_settings_new', on: ['cues'] },
  off: { name: 'Off', icon: 'stop', on: ['cues'] },
  flash: { name: 'Flash while held', icon: 'bolt', hold: true, on: ['cues'] },
  temp: { name: 'On while held, with fades', icon: 'touch_app', hold: true, on: ['cues'] },
  beats: { name: 'Seconds or beats', icon: 'music_note', on: ['fade'] },
  snap: { name: 'Snap, no fade', icon: 'flash_on', on: ['fade'] },
  normal: { name: 'Back to normal', icon: 'restart_alt', on: ['speed', 'size'] },
  tap: { name: 'Tap tempo', icon: 'timer', on: ['cues', 'fade', 'speed', 'size'] },
  none: { name: 'Nothing', icon: '', on: ['cues', 'fade', 'speed', 'size'] },
};
export const EXEC_KINDS = {
  cues: { name: 'Cues or a look', buttons: ['go', 'off', 'flash'] },
  fade: { name: 'Fade time', buttons: ['beats', 'snap', 'tap'] },
  speed: { name: 'Speed of all effects', buttons: ['normal', 'tap', 'none'] },
  size: { name: 'Size of all effects', buttons: ['normal', 'none', 'none'] },
};
export const FADERS = { level: 'Level', speed: 'Speed of its effects', size: 'Size of its effects' };

export const POOL_BUTTONS = {
  select: 'Set it, as a value you can store',
  toggle: 'Tap for on, tap again for off',
  hold: 'On while it is held',
};
export const howOf = (preset) => preset.button ?? (['effect', 'look'].includes(preset.type) ? 'toggle' : 'select');
// The fixtures that a preset brings itself, or null when it goes to the selected ones
export function fixturesOf(preset) {
  if (preset.type === 'look') return Object.keys(preset.values).map(Number);
  return preset.fixtures?.length ? preset.fixtures : null;
}

// What can have a fade time of its own
export const FADES = TYPES.filter((t) => !['time', 'gobo', 'look'].includes(t.id)).map((t) => t.id);
const fadeName = (of) => (of === 'all' ? 'All fades' : `${TYPES.find((t) => t.id === of).name.replace(/s$/, '')} fade`);

export const kindOfExec = (exec) => exec.kind ?? 'cues';
export const buttonsOf = (exec) => exec.buttons ?? EXEC_KINDS[kindOfExec(exec)].buttons;
export const execName = (exec) => exec.name || { fade: () => fadeName(exec.of), speed: () => 'Effect speed', size: () => 'Effect size' }[exec.kind]?.() || '';

// A speed fader is normal in the middle, a quarter at the bottom and four times at the top.
export const speedAt = (value) => (Math.abs(value - 50) < 3 ? 1 : 2 ** ((value - 50) / 25));
const speedText = (value) => `${Math.round(speedAt(value) * 100) / 100}×`;

// Where the fader of an executor stands and what it says. A motor fader goes to the same place.
export function faderOf(state, exec) {
  const kind = kindOfExec(exec);
  if (kind === 'fade') {
    const time = state.show.fades[exec.of === 'all' ? 'colour' : exec.of];
    return { value: timeFader(time), text: timeText(time) };
  }
  if (kind === 'speed') return { value: state.speed, text: speedText(state.speed) };
  if (kind === 'size') return { value: state.size, text: `${Math.round(state.size)} %` };
  if (exec.fader === 'speed') return { value: exec.speed ?? 50, text: speedText(exec.speed ?? 50) };
  if (exec.fader === 'size') return { value: exec.size ?? 100, text: `${Math.round(exec.size ?? 100)} %` };
  return { value: exec.level, text: `${Math.round(exec.level)} %` };
}
