// What the faders, knobs and buttons of a MIDI controller can do, and what they are called. The
// screen reads this too. What happens with them is in midi.js.

import { MOST_BUTTONS } from './desk.js';
import { KEYS_ON_PAGE } from './engine.js';
import { ATTRS, TYPES } from './rig.js';

export const MOST_WINDOWS = 9;

// `with` is what has to be picked too. A `place` can stand on a fader or be turned with a knob.
export const ACTIONS = {
  fader: { name: 'Executor fader', place: true, with: 'strip' },
  button: { name: 'Executor button', with: 'button' },
  key: { name: 'Executor in the window with buttons', with: 'key' },
  master: { name: 'Grand master', place: true },
  attr: { name: 'Value of the selected fixtures', place: true, with: 'attr' },
  speed: { name: 'Speed of all effects', place: true },
  size: { name: 'Size of all effects', place: true },
  group: { name: 'Select a group', with: 'group' },
  preset: { name: 'Preset, look, effect or fade', with: 'preset' },
  layout: { name: 'Show a layout on the screen', with: 'layout' },
  pageBack: { name: 'Page back' },
  pageNext: { name: 'Page forward' },
  tap: { name: 'Tap tempo' },
  clear: { name: 'Clear' },
  blind: { name: 'Blind: set values without the lights' },
  highlight: { name: 'Highlight the selected fixtures' },
  lowlight: { name: 'Dim the others while stepping' },
  next: { name: 'Next fixture of the selection' },
  previous: { name: 'Previous fixture of the selection' },
  whole: { name: 'The whole selection again' },
  undo: { name: 'Undo' },
  redo: { name: 'Redo' },
  effectOff: { name: 'Effects off' },
  allOff: { name: 'All executors off' },
  blackout: { name: 'Blackout' },
};
// How something that turns or slides says where it is
export const WAYS = { place: 'Fader, or knob with ends', turn: 'Endless knob', steps: 'Endless knob that sends steps' };

// A control is known by what it sends: cc:<channel>:<number>, note:<channel>:<number> or pitch:<channel>
export const canPlace = (key) => !key.startsWith('note');

const range = (count, f) => Array.from({ length: count }, (_, i) => f(i));
const strips = (first, action) => range(8, (i) => [`note:1:${first + i}`, { ...action, strip: i }]);
const knob = (i, action) => [`cc:1:${10 + i}`, { ...action, way: 'turn' }];

// The numbers are from Behringer's quick start guide. What the guide leaves out or has wrong was
// measured by others: https://github.com/jetsonhacks/xtouch-compact/blob/main/docs/hardware-observations.md
export const KNOWN = [{
  name: 'X-Touch Compact',
  is: /x-?touch compact/i,
  motors: true,
  hello: [0xc0, 0], // layer A. Without it the faders can send nonsense after the power comes on
  // Layer B sends other numbers. Both layers do the same here, because the device doesn't say which is on.
  same(kind, no) {
    if (kind === 'cc') {
      if (no >= 28 && no <= 36) return [no - 27, true];
      if (no >= 37 && no <= 52) return [no - 27, true];
      if (no >= 111 && no <= 119) return [no - 10, true];
      if (no === 64) return [27, true];
      if (no === 26 || no === 63) return null; // the pedal input: it talks also when nothing is plugged in
    }
    return kind === 'note' && no >= 55 ? [no - 55, true] : [no, false];
  },
  touch: (key) => (/^cc:1:10[1-9]$/.test(key) ? `cc:1:${key.slice(5) - 100}` : null),
  // Lights of the buttons: off, on, blinking. The guide says 0, 1, 2, but 1 is off on real ones.
  light(key, value) {
    const no = +key.split(':')[2];
    return key.startsWith('note') && no >= 16 && no <= 54 ? [0x90, no - 16, [0, 2, 3][value]] : null;
  },
  // It changes the light of a button by itself when that is let go of, and of the six by the main fader together
  relit: (key) => { const no = +key.split(':')[2]; return no >= 49 ? range(6, (i) => `note:1:${49 + i}`) : [key]; },
  ring(key, share) {
    const no = +key.split(':')[2];
    return key.startsWith('cc') && no >= 10 && no <= 25 ? [0xb0, no + 16, share === null ? 0 : 1 + Math.round(share * 12)] : null;
  },
  label(key) {
    const [kind, , text] = key.split(':');
    const no = +text;
    if (kind === 'cc') return no < 9 ? `Fader ${no}` : no === 9 ? 'Main fader' : no < 26 ? `Knob ${no - 9}` : no === 27 ? 'Foot switch' : '';
    if (no < 16) return `Push knob ${no + 1}`;
    if (no < 48) return `Button row ${Math.floor(no / 8) - 1}, number ${(no % 8) + 1}`;
    return ['Main button', 'Rewind', 'Fast forward', 'Loop', 'Record', 'Stop', 'Play'][no - 48] ?? '';
  },
  map: Object.fromEntries([
    ...range(8, (i) => [`cc:1:${i + 1}`, { do: 'fader', strip: i }]),
    ['cc:1:9', { do: 'master' }],
    ...['dim', 'pan', 'tilt', 'r', 'g', 'b', 'zoom', 'strobe'].map((attr, i) => knob(i, { do: 'attr', attr })),
    knob(8, { do: 'speed' }),
    knob(9, { do: 'size' }),
    ...strips(16, { do: 'button', button: 0 }),
    ...strips(24, { do: 'button', button: 1 }),
    ...range(8, (i) => [`note:1:${32 + i}`, { do: 'group', no: i + 1 }]),
    ...strips(40, { do: 'button', button: 2 }),
    ['note:1:48', { do: 'blackout' }],
    ['note:1:49', { do: 'pageBack' }],
    ['note:1:50', { do: 'pageNext' }],
    ['note:1:51', { do: 'tap' }],
    ['note:1:53', { do: 'clear' }],
  ]),
}];
export const knownAs = (name) => KNOWN.find((k) => k.is.test(name));

export function controlName(device, key) {
  const [kind, channel, no] = key.split(':');
  const known = knownAs(device)?.label(key);
  if (known) return known;
  const on = channel === '1' ? '' : `, channel ${channel}`;
  return kind === 'pitch' ? `Fader on channel ${channel}` : `${kind === 'cc' ? 'Control' : 'Button'} ${no}${on}`;
}

export function actionName(show, action) {
  if (!action) return 'Nothing';
  const { name, with: more } = ACTIONS[action.do];
  if (more === 'strip') return `Fader ${action.strip + 1} on the page`;
  if (more === 'key') return `Executor ${action.no} of the buttons on the page`;
  if (more === 'button') return `Button ${action.button + 1} of fader ${action.strip + 1}`;
  if (more === 'layout') return `Layout ${action.no}${action.window > 1 ? ` in window ${action.window}` : ''}`;
  if (more === 'attr') return ATTRS[action.attr].name;
  if (more === 'group') return `Group ${action.no}${named(show.groups.find((g) => g.id === action.no))}`;
  if (more === 'preset') return `${TYPES.find((t) => t.id === action.type).name} ${action.no}${named(presetOf(show, action))}`;
  return name;
}
const named = (found) => (found ? `, ${found.name}` : ' (not in this show)');
// A preset goes by its place in the pool, so a controller fits the next show too
export const presetOf = (show, { type, no }) => show.presets.filter((p) => p.type === type)[no - 1];

const whole = (value, from, to) => Number.isInteger(value) && value >= from && value <= to;
// What comes from a screen or a file is only used when it makes sense
export function isAction(key, action) {
  const what = Object.hasOwn(ACTIONS, action?.do ?? '') && ACTIONS[action.do];
  if (!what || !/^(cc|note):\d+:\d+$|^pitch:\d+$/.test(key)) return false;
  if (action.way !== undefined && !Object.hasOwn(WAYS, action.way)) return false;
  if (what.place && !canPlace(key)) return false;
  return {
    strip: () => whole(action.strip, 0, 7),
    button: () => whole(action.strip, 0, 7) && whole(action.button, 0, MOST_BUTTONS - 1),
    key: () => whole(action.no, 1, KEYS_ON_PAGE),
    attr: () => Object.hasOwn(ATTRS, action.attr),
    layout: () => whole(action.no, 1, 99) && whole(action.window, 1, MOST_WINDOWS),
    group: () => whole(action.no, 1, 9999),
    preset: () => TYPES.some((t) => t.id === action.type) && whole(action.no, 1, 9999),
  }[what.with]?.() ?? true;
}
