// What the buttons and faders of an executor, and the buttons in the pools, can do.

import { channelOf, rangeOf, rgbOf } from './channels.js';
import { ATTRS, FX_ATTRS, FX_ON, TYPES, typeOf } from './rig.js';
import { FX } from './effects.js';
import { timeFader, timeText } from './time.js';

// `hold` ones work for as long as they are pressed. `on` says which kinds of executor can have them.
export const BUTTONS = {
  go: { name: 'Go', icon: 'play_arrow', on: ['cues'] },
  back: { name: 'Go back', icon: 'skip_previous', on: ['cues'] },
  toggle: { name: 'On and off', icon: 'power_settings_new', on: ['cues'] },
  off: { name: 'Off', icon: 'stop', on: ['cues'] },
  flash: { name: 'Flash while held', icon: 'bolt', hold: true, on: ['cues'] },
  swap: { name: 'Swap: only this while held', icon: 'center_focus_strong', hold: true, on: ['cues'] },
  temp: { name: 'On while held, with fades', icon: 'touch_app', hold: true, on: ['cues'] },
  beats: { name: 'Seconds or beats', icon: 'music_note', on: ['fade'] },
  snap: { name: 'Snap, no fade', icon: 'keyboard_tab', on: ['fade'] },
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
// The cue list that Space goes on with: the one that was started last, of those with more than one cue
export const nextList = ({ show, running }) => show.executors.filter((x) => x.cues.length > 1 && running[x.id] && !running[x.id].off && !running[x.id].borrowed)
  .sort((a, b) => running[b.id].order - running[a.id].order)[0];
export const howOf = (preset) => preset.button ?? (['effect', 'look'].includes(preset.type) ? 'toggle' : 'select');
// The fixtures that a preset brings itself, or null when it goes to the selected ones. None at all when they were deleted.
export function fixturesOf(preset) {
  if (preset.type === 'look') return Object.keys(preset.values).map(Number);
  return preset.fixtures ?? null;
}

// What can have a fade time of its own
export const FADES = TYPES.filter((t) => !['time', 'gobo', 'look'].includes(t.id)).map((t) => t.id);
const fadeName = (of) => (of === 'all' ? 'All fades' : `${TYPES.find((t) => t.id === of).name.replace(/s$/, '')} fade`);

export const kindOfExec = (exec) => exec.kind ?? 'cues';
// From 101 on they have one big button and no fader, as in the window with buttons
export const FIRST_KEY = 101;
export const isKey = (exec) => exec.id >= FIRST_KEY;
export const MOST_BUTTONS = 4;
export const buttonsOf = (exec) => exec.buttons ?? (isKey(exec) ? ['toggle'] : EXEC_KINDS[kindOfExec(exec)].buttons);
// The selection that is gone through one by one, as { ids, at }, or null when something else was selected since
export function stepOf({ step, selection }) {
  return step && selection.length === 1 && selection[0] === step.ids[step.at] ? step : null;
}
// Which executors are over which. Within one of these the latest wins.
export const PRIORITIES = {
  high: { name: 'High: over the others', short: 'High priority', icon: 'vertical_align_top' },
  normal: { name: 'Normal: the latest is on top' },
  low: { name: 'Low: under the others', short: 'Low priority', icon: 'vertical_align_bottom' },
};
export const rankOf = (exec) => ({ high: 1, low: -1 })[exec.priority] ?? 0;
// What is not usual about where it goes, as [{ name, icon }], for a small sign on it
export const signsOf = (exec) => [
  ...(rankOf(exec) ? [{ name: PRIORITIES[exec.priority].short, icon: PRIORITIES[exec.priority].icon }] : []),
  ...(exec.brightest ? [{ name: 'The brightest wins', icon: 'brightness_high' }] : []),
  ...(exec.locked ? [{ name: 'Locked', icon: 'lock' }] : []),
];
// Whether it goes off by itself when others have taken over everything it does. A list of cues doesn't,
// unless someone says so, because it would lose its place.
export const yieldsOf = (exec) => exec.yields ?? exec.cues.length === 1;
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

// The channels of a fixture, by itself or by its number
const channelsIn = (show, fixture) => {
  const type = (typeof fixture === 'object' ? fixture : show.fixtures.find((f) => f.id === Number(fixture)))?.type;
  return show.types?.find((t) => t.id === type)?.channels ?? [];
};
// A value the way someone reads it. In a range with a name that is the name.
export function valueText(show, fixture, attr, value) {
  const range = ATTRS[attr].raw && rangeOf(channelsIn(show, fixture), attr, value);
  if (range?.[2]) return range[2];
  const { unit } = ATTRS[attr];
  return `${Math.round(value * 10) / 10}${unit}`;
}
export const attrName = (show, fixture, attr) => (attr[0] === 'x' ? channelOf(channelsIn(show, fixture), attr)?.[0] : '') || ATTRS[attr].name;
// The colour that these values give on a fixture, also when a wheel was put there by hand
export function colourIn(show, fixture, values) {
  const at = values?.wheel >= 0 && rgbOf(rangeOf(channelsIn(show, fixture), 'wheel', values.wheel)?.[3]);
  return at ? { r: at[0], g: at[1], b: at[2] } : values;
}
// The colour of a preset in the pool
export const swatchOf = (show, { any, values }) => (any ? any : colourIn(show, ...(Object.entries(values)[0] ?? [0, {}])));

// What a look or a cue holds, for reading: fixtures with the same in them share a line,
// { ids, parts: [{ type, text, colour }] }.
export function contentsOf(show, values) {
  const lines = new Map();
  for (const { id } of show.fixtures) {
    if (!values[id]) continue;
    const parts = partsOf(show, values[id], id);
    const key = JSON.stringify(parts);
    if (!lines.has(key)) lines.set(key, { ids: [], parts });
    lines.get(key).ids.push(id);
  }
  return [...lines.values()];
}
function partsOf(show, entries, id) {
  const parts = [];
  for (const { id: type } of TYPES) {
    const texts = [];
    const own = {};
    let colour = null;
    let wheel = -1;
    for (const [attr, entry] of Object.entries(entries)) {
      if (typeOf(attr) !== type) continue;
      const preset = entry?.p && show.presets.find((p) => p.id === entry.p);
      if (preset) {
        if (!texts.includes(preset.name)) texts.push(preset.name);
        if (type === 'colour') colour = preset.values[id] ? colourIn(show, id, preset.values[id]) : preset.any ?? null;
      } else if (attr in FX_ATTRS) texts.push(entry?.fx ? FX[entry.fx.shape].name : 'No effect');
      else if (!entry || entry.v === undefined) texts.push(`${attrName(show, id, attr)} let go`);
      else if (attr === 'wheel') wheel = entry.v;
      else if (type === 'colour' && attr !== 'uv') own[attr] = entry.v;
      else texts.push(`${attrName(show, id, attr)} ${valueText(show, id, attr, entry.v).replace(/%$/, ' %')}`);
    }
    if (Object.keys(own).length) {
      colour = { r: 255, g: 255, b: 255, ...colour, ...own };
      texts.push('Own colour');
    }
    if (wheel >= 0) {
      colour = colourIn(show, id, { ...colour, wheel });
      texts.push(`${attrName(show, id, 'wheel')} ${valueText(show, id, 'wheel', wheel)}`);
    }
    if (texts.length) parts.push({ type, text: texts.join(', '), ...(colour ? { colour: { r: colour.r, g: colour.g, b: colour.b } } : {}) });
  }
  return parts;
}
// What a step of an effect holds, in a few words: the presets it links to, or its values
export function stepText(show, attr, { any, values }) {
  const [main, second] = FX_ON[attr];
  const from = any ? [[0, any]] : Object.entries(values);
  const texts = from.map(([id, entries]) => {
    const { p, v } = entries[main] ?? {};
    if (p) return show.presets.find((one) => one.id === p)?.name ?? 'Deleted preset';
    if (attr === 'fxCol') return 'Own colour';
    if (attr === 'fxPos') return [v, entries[second]?.v ?? 0].map((one) => `${Math.round(one)}°`).join(' and ');
    return attr === 'fxGobo' ? `Gobo ${v}` : valueText(show, id, main, v).replace(/%$/, ' %');
  });
  const all = [...new Set(texts)];
  return all.length > 3 ? `${all.length} different` : all.join(', ') || 'Nothing';
}
// 1, 2, 3, 7 as "1–3, 7"
export function numbersText(ids) {
  const runs = [];
  for (const id of [...ids].sort((a, b) => a - b)) {
    if (runs.length && runs[runs.length - 1][1] === id - 1) runs[runs.length - 1][1] = id;
    else runs.push([id, id]);
  }
  return runs.map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a}, ${b}` : `${a}–${b}`)).join(', ');
}
