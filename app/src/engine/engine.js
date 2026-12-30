// The console's own layer: programmer, presets as links, tracking cues, executors where the latest
// one wins, and effects. It runs in the browser for now, so the screen can be tried without lights.
// The same rules move into the C++ engine on top of QLC+, and the screen keeps talking to it through
// `run(command, args)` and `output()`.

import { ATTRS, FX_ATTRS, FX_ON, has, typeOf } from './rig.js';
import { about, AUTO, onlyChosen, wheelAt } from './channels.js';
import { applyEffects, FX, newEffect, newStep, placesOf, stepsIn } from './effects.js';
import { BUTTONS, buttonsOf, execName, FADES, fixturesOf, howOf, isKey, kindOfExec, MOST_BUTTONS, PRIORITIES, rankOf, speedAt, stepOf, yieldsOf } from './desk.js';
import { stepText } from './history.js';
import { followGroups, withGroup } from './groups.js';
import { withoutGone } from './missing.js';
import { BEATS, inOther, seconds, timeAt } from './time.js';
import { LOCKED, refusal } from './lock.js';
import { holdLight, holdValues, parkCommands, parkedIn } from './park.js';
import { patchCommands } from './patch.js';
import { createPacker, peek, unpack } from './steps.js';
import { FANS, inOrder, ORDERS, partOf, sharesOf, takePart } from './selection.js';
import { rememberGone, takeRig } from './sync.js';
import { forgetCue, moveCues, swapInTimeline, timecodeCommands } from './timecode.js';
import { CUE_KINDS, goodTime, hasTimes, OFF_TIME, progressOf, timingOf } from './cuetimes.js';
import { cueNumber, keepAfter, repeatsIn, tracked } from './tracking.js';

const NONE = []; // the channels of a fixture without a type
const clone = (value) => JSON.parse(JSON.stringify(value));
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
// For what a command brings: something that is not a number would stay in the show
const within = (value, min, max) => {
  const result = clamp(value, min, max);
  if (Number.isNaN(result)) throw new Error('that is not a number');
  return result;
};

export const PAGE_SIZE = 8;
export const KEYS_ON_PAGE = 16;
export const pagesOf = (show) => Math.ceil(show.executors.filter((e) => !isKey(e)).length / PAGE_SIZE);
const TOGETHER = 0.25; // seconds between two things that are turned at the same time
const TURN = 1.5; // seconds without turning, and the next turn is a step of its own
const UNDO_STEPS = 40;
// What a colour means for these when it says nothing about them
const BESIDE = { uv: 0, wheel: AUTO };
// What highlight makes of a fixture. Where it points, its zoom and its focus stay.
const BRIGHT = { dim: 100, strobe: 0, r: 255, g: 255, b: 255, ...BESIDE, gobo: 0 };
const BUSY = 'One of its cues is being changed';
const BLIND = 'blind '; // in front of the values that are on their way in blind
const LINE = 'line '; // and of those that the timeline puts on
const DIMMED = 20; // percent, for lowlight
const RANK = 1e6; // between priorities, more than there are ever starts
const SWAPPED = 1e9; // a swap goes over everything for as long as it is held

export function createEngine(show, { now = () => performance.now() / 1000, wrap = (state) => state } = {}) {
  // `raw` is for reading many times a second, `state` for changes the screen has to notice.
  const raw = {
    show,
    selection: [], // fixture ids, in the order they were picked
    via: {}, // fixture id -> the group it was selected with, for the values that are set on it
    programmer: {}, // fixture id -> attribute -> entry
    running: {}, // executor id -> { cue, prev, start, fade, order, off, flash }
    toggles: {}, // preset id -> { ids, via, start, fade, order, off }: buttons in the pools that are on
    played: {}, // values that the timeline put on, under the programmer. Links to presets, or { of } the number of one that was deleted
    master: 100,
    blackout: false,
    bpm: 120,
    speed: 50, // of all effects, as a fader: 50 is normal
    size: 100,
    page: 0, // of the executors, the same on every screen and on motor faders
    canUndo: false,
    canRedo: false,
    past: [], // { id, text }: the steps that can be undone, the last one at the end
    future: [], // and the ones that were
    stepNo: 0, // the id of the last one
    kept: { past: 0, future: 0 }, // how many of them are from before the lock. They stay as they are while it is on
    locked: false, // nothing in the show can be changed, see lock.js
    highlight: false, // the selected fixtures are bright and white, to find and point them
    lowlight: false, // and the others in the row that is stepped through are dimmed
    blind: false, // the programmer is not on the lights
    aside: {}, // what the programmer held before that. It stays on the lights
    preview: null, // { exec, cue }: the cue that is being changed in blind, shown by itself
    step: null, // { ids, at }: a selection that is gone through one by one, see stepOf
    part: null, // { ids, via, split, block, at }: a part of a selection, such as every other one, see selection.js
    fan: '', // encoders spread values over the selection, see FANS
  };
  const state = wrap(raw);
  const undo = [];
  const redo = [];
  let order = 0;
  let beat = 0;
  let last = now();
  let tapped = [];
  // Maps, because Qt's JavaScript up to 6.11.2 mixes up an object, and crashes, when names keep coming and going in it
  const clocks = new Map(); // how many rounds every running effect has made
  const moves = new Map(); // values in the programmer that are still on their way

  // What is the same in every frame until the next command, worked out once. While a command changes things
  // nothing is kept. Only run() and restore() change the show, and what they change is forgotten here.
  const kept = new Map();
  let changing = 0;
  function keep(key, make) {
    if (changing) return make();
    if (!kept.has(key)) kept.set(key, make());
    return kept.get(key);
  }
  const holding = (exec, cue) => keep(`${exec.id} ${cue}`, () => tracked(exec, cue)); // read it only, it is used again

  // ── Look things up ──
  const fixture = (id) => state.show.fixtures.find((f) => f.id === id);
  const preset = (id) => state.show.presets.find((p) => p.id === id);
  const executor = (id) => state.show.executors.find((e) => e.id === id);
  const selected = () => state.selection.map(fixture).filter(Boolean);
  // The selected fixtures that a value can be set on. A plain channel value only makes sense on one type.
  // `turned` is for what comes from a movement and not from a choice.
  function able(attr, turned = false) {
    const all = selected().filter((f) => has(f, attr));
    if (!ATTRS[attr].raw || !all.length) return all;
    const { channels } = state.show.types.find((t) => t.id === all[0].type);
    return turned && onlyChosen(channels, attr) ? [] : all.filter((f) => f.type === all[0].type);
  }

  // An entry is { v } for a value, { p } for a link to a preset, { fx } for an effect, or null for
  // "nothing from here on". A link is read when it is used, so a changed preset changes every cue.
  // A link to an effect also has the place of the fixture and how many there are, see effects.js.
  const byId = () => new Map(raw.show.presets.map((p) => [p.id, p]));
  const presetFor = (id) => (changing ? raw.show.presets.find((p) => p.id === id) : keep('presets', byId).get(id));
  const linked = (entry) => (entry?.p ? presetFor(entry.p) : undefined);
  function read(entry, fixtureId, attr, found = linked(entry)) {
    if (!entry) return undefined;
    if (!entry.p) return entry.fx ?? entry.v; // the steps of an effect in here have their values already
    // a look holds entries of its own, which can be links to other presets
    if (found?.type === 'look') return read(found.values[fixtureId]?.[attr], fixtureId, attr);
    const value = found?.values[fixtureId]?.[attr] ?? found?.any?.[attr] ?? (found?.type === 'colour' ? BESIDE[attr] : undefined);
    return value && attr in FX_ATTRS ? { ...value, ...(FX[value.shape].steps ? { steps: stepsFor(value, fixtureId) } : {}), i: entry.i ?? 0, n: entry.n ?? 1, at: entry.at, of: entry.of, px: entry.px, id: entry.p } : value;
  }

  // The steps of an effect with the values for one fixture: its own, or the ones for any fixture. Steps that were
  // made from the stage are only for the fixtures they were made with, unless that were the same ones each time
  // and they all had the same value. In a step without this fixture `v` is empty.
  function stepsFor(fx, fixtureId) {
    const { attr } = FX[fx.shape];
    const picked = (step) => !Object.keys(step.values).length;
    let same;
    const forAll = () => {
      const made = fx.steps.filter((step) => !picked(step));
      return same ??= made.every((step) => step.any && Object.keys(step.values).join() === Object.keys(made[0].values).join());
    };
    return fx.steps.map((step) => {
      const entries = step.values[fixtureId] ?? (picked(step) || forAll() ? step.any : null) ?? {};
      const v = {};
      let found; // most steps have one preset, and looking for it takes time in every frame
      for (const a of FX_ON[attr]) {
        if (found?.id !== entries[a]?.p) found = linked(entries[a]);
        const value = read(entries[a], fixtureId, a, found);
        if (value !== undefined) v[a] = value;
      }
      return { len: step.len, fade: step.fade, v: FX_ON[attr][0] in v ? v : {} };
    });
  }

  // The links that a preset gives to these fixtures. An effect counts only the ones that can do it.
  function linksTo(found, ids) {
    const out = {};
    const attrs = (id) => {
      const own = Object.keys(found.values[id] ?? found.any ?? {});
      return found.type === 'colour' && own.includes('r') ? [...new Set([...own, ...Object.keys(BESIDE)])] : own;
    };
    for (const attr of new Set(ids.flatMap(attrs))) {
      const able = ids.filter((id) => fixture(id) && attrs(id).includes(attr) && has(fixture(id), attr));
      const row = attr in FX_ATTRS ? placesOf(able.map(fixture)) : [];
      able.forEach((id, i) => { (out[id] ??= {})[attr] = { p: found.id, ...row[i] }; });
    }
    return out;
  }

  // Values that are set on the selection remember the groups it was made with
  const fromGroups = (values, via = state.via) => Object.fromEntries(Object.entries(values).map(([id, entries]) => (
    [id, Object.fromEntries(Object.entries(entries).map(([attr, entry]) => [attr, withGroup(entry, via[id])]))])));
  // The groups that these values came from, for when they are taken up again
  function viaOf(values) {
    const via = {};
    for (const [id, entries] of Object.entries(values)) {
      const from = new Set(Object.values(entries).map((entry) => entry?.g));
      const [group] = from;
      if (from.size === 1 && group) via[id] = group;
    }
    return via;
  }
  const regroup = (change) => followGroups(state, change, linksTo);

  // ── Output ──
  // Without a preset all that it is has to be the same
  const plainEffect = ({ amount, speed, by, ...fx }) => JSON.stringify(fx);
  const sameEffect = (a, b) => !!a && a.id === b.id && a.shape === b.shape && (!!a.id || plainEffect(a) === plainEffect(b));
  function mix(attr, from, to, t, snaps = false) {
    if (attr in FX_ATTRS) {
      // one that was there already goes on, a new one grows
      if (to) return { ...to, amount: (sameEffect(from, to) ? (from.amount ?? 1) * (1 - t) : 0) + (to.amount ?? 1) * t };
      return from && t < 1 ? { ...from, amount: (from.amount ?? 1) * (1 - t) } : undefined;
    }
    if (snaps || ATTRS[attr].snap) return to;
    return from + (to - from) * t;
  }

  // Everything that runs, in the order it was started within its priority. The last one is on top.
  const placeOf = (exec, run) => run.order + rankOf(exec) * RANK;
  function layers(at, withToggles) {
    const list = [];
    for (const [id, run] of Object.entries(raw.running)) {
      const exec = raw.show.executors.find((e) => e.id === +id);
      if (!exec) continue;
      list.push({
        run, key: `x${id}`, target: run.off ? {} : holding(exec, run.cue), before: run.prev ?? {},
        order: placeOf(exec, run) + (run.swap ? SWAPPED : 0), brightest: !!exec.brightest && !run.swap,
        level: run.flash ? 1 : exec.level / 100, speed: speedAt(exec.speed ?? 50), size: (exec.size ?? 100) / 100,
      });
    }
    for (const [id, run] of withToggles ? Object.entries(raw.toggles) : []) {
      const found = raw.show.presets.find((p) => p.id === +id);
      if (!found) continue;
      const links = keep(`links ${id}`, () => linksTo(found, run.ids));
      list.push({ run, key: `t${id}`, target: run.off ? {} : links, before: run.off ? links : {}, level: 1, speed: 1, size: 1, order: run.order });
    }
    return list.sort((a, b) => a.order - b.order);
  }

  // Which values a layer gives, for each fixture: [fixture, before, target, attributes]
  const givenBy = ({ key, before, target }) => keep(`given ${key}`, () => raw.show.fixtures.flatMap((f) => {
    const [a, b] = [before[f.id] ?? {}, target[f.id] ?? {}];
    const attrs = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((attr) => has(f, attr));
    return attrs.length ? [[f, a, b, attrs]] : [];
  }));

  // While a swap is held only the fixtures in it are lit, and the ones in an executor that is kept out
  // of swaps. Null when there is none.
  function litInSwap() {
    const on = Object.entries(raw.running).filter(([, run]) => !run.off).map(([id, run]) => [raw.show.executors.find((e) => e.id === +id), run]).filter(([exec]) => exec);
    if (!on.some(([, run]) => run.swap)) return null;
    const lit = new Set();
    for (const [exec, run] of on) {
      if (!run.swap && !exec.stays) continue;
      for (const [id, entries] of Object.entries(holding(exec, run.cue))) if (Object.values(entries).some(Boolean)) lit.add(+id);
    }
    return lit;
  }

  const progress = (run, at) => (run.fade > 0 ? clamp((at - run.start) / run.fade, 0, 1) : 1);

  // settled: with the programmer's fades at their end. toggles: false leaves out the pool buttons.
  // catching: { key, values }, the executor `key` puts in `values` where it is on its way, see standing().
  // live: what goes to the lights. Without it, in blind, it is what the screen shows: with the programmer.
  function output(at = now(), { settled = false, toggles = true, live = !raw.blind, catching = null } = {}) {
    if (!live) output(at, { live: true }); // the effects on the lights keep counting
    const preview = live ? null : raw.preview;
    const out = {};
    const source = {};
    const channels = Object.fromEntries((raw.show.types ?? []).map((type) => [type.id, type.channels]));
    const kinds = {};
    for (const f of raw.show.fixtures) {
      out[f.id] = {};
      source[f.id] = {};
      const kind = kinds[f.id] = about(channels[f.type] ?? NONE);
      for (const attr of f.attrs) out[f.id][attr] = kind.rest[attr] ?? ATTRS[attr].def;
    }
    // A colour wheel would run through all the others on its way
    const jumps = (id, attr) => !kinds[id].mixes && (attr === 'r' || attr === 'g' || attr === 'b');

    // Dimmers of executors where the brightest wins, they go in when the others are done
    const least = {};
    const moving = new Set(); // the ones with an effect of their own on them
    const raise = () => {
      for (const [id, dim] of Object.entries(least)) out[id].dim = Math.max(out[id].dim, dim);
    };
    let swapped = false;
    for (const layer of preview ? [] : layers(at, toggles)) {
      const { run, key, level, speed, size, brightest } = layer;
      if (run.swap && !swapped) {
        raise();
        swapped = true;
      }
      // `still` is a value as it was on the lights, and `part` how much there was of an effect
      const scale = (attr, value, entry) => {
        if (value === undefined || entry.still) return value;
        if (attr === 'dim') return value * level;
        return attr in FX_ATTRS ? { ...value, amount: level * size * (entry.part ?? 1), speed, by: speed === 1 ? '' : key } : value;
      };
      for (const [f, a, b, attrs] of givenBy(layer)) {
        for (const attr of attrs) {
          const own = brightest && attr === 'dim';
          const under = own ? 0 : out[f.id][attr];
          const first = read(a[attr], f.id, attr);
          const then = read(b[attr], f.id, attr);
          const to = scale(attr, then, b[attr]) ?? under;
          const from = scale(attr, first, a[attr]) ?? under;
          const { t, waiting } = progressOf(run, attr, at, attr === 'dim' && to < from);
          const value = waiting ? from : mix(attr, from, to, t, jumps(f.id, attr));
          if (catching?.key === key) {
            const entry = caught(attr, a[attr], b[attr], { first, then, value, t, waiting, whole: level * size, snaps: ATTRS[attr]?.snap || jumps(f.id, attr) });
            if (entry) (catching.values[f.id] ??= {})[attr] = entry;
          }
          if (brightest && attr === 'fxDim') moving.add(f.id);
          if (own) least[f.id] = Math.max(least[f.id] ?? 0, value);
          else out[f.id][attr] = value;
          if (run.swap && ['dim', 'fxDim'].includes(attr)) delete least[f.id];
          source[f.id][attr] = 'cue';
        }
      }
    }

    if (!swapped) raise();
    // One that is not in its own place any more starts from what is seen
    if (catching?.seen) {
      for (const [id, entries] of Object.entries(catching.values)) {
        for (const attr of Object.keys(entries)) if (!(attr in FX_ATTRS) && !(attr === 'dim' && catching.brightest)) entries[attr] = { v: out[id][attr], still: true };
      }
    }
    if (catching) return null;

    // The programmer goes over everything. In blind there are two: the one on the lights and the one that is not
    const before = preview ? tracked(executor(preview.exec), preview.cue - 1) : raw.aside;
    const held = [...(preview ? [] : [[raw.played, 'cue', LINE]]), ...(!raw.blind ? [[raw.programmer, 'programmer', '']] : [[before, 'cue', ''], ...(live ? [] : [[raw.programmer, 'programmer', BLIND]])])];
    for (const [values, from, key] of held) {
      for (const [id, entries] of Object.entries(values)) {
        if (!out[id]) continue;
        for (const [attr, entry] of Object.entries(entries)) {
          if (!(attr in out[id]) && !has(raw.show.fixtures.find((f) => f.id === +id), attr)) continue;
          const value = read(entry, +id, attr);
          if (value !== undefined && ['dim', 'fxDim'].includes(attr)) delete least[id];
          source[id][attr] = from;
          const move = settled || preview ? null : moves.get(`${key}${id} ${attr}`);
          const to = value === undefined && !(attr in FX_ATTRS) ? out[id][attr] : value;
          out[id][attr] = move ? mix(attr, move.from, to, progress(move, at), jumps(id, attr)) : to;
        }
      }
    }

    const lit = preview ? null : litInSwap();
    const parked = preview ? {} : parkedIn(raw.show); // a cue that is changed is shown by itself
    for (const f of raw.show.fixtures) {
      out[f.id].base = { ...out[f.id] };
      // After `base`, so that it can't be stored or turned from
      const marked = raw.highlight && live === !raw.blind && highlight(out[f.id], f, kinds[f.id]);
      // The size of all effects goes here, so that it isn't stored with them
      for (const attr of Object.keys(FX_ATTRS)) if (out[f.id][attr] && raw.size < 100) out[f.id][attr] = { ...out[f.id][attr], amount: ((out[f.id][attr].amount ?? 1) * raw.size) / 100 };
      applyEffects(out[f.id], roundsOf, f, !kinds[f.id].mixes);
      // an effect of another one doesn't pull it down either
      if (f.id in least && !marked && !moving.has(f.id)) for (const part of [out[f.id], ...(out[f.id].pixels ?? [])]) part.dim = Math.max(part.dim, least[f.id]);
      if (parked[f.id]) holdValues(out[f.id], parked[f.id]);
      if (kinds[f.id].wheel >= 0) throughWheel(out[f.id], channels[f.type]);
      const shown = (dim) => ((live && raw.blackout) || (lit && !lit.has(f.id)) ? 0 : (dim * (preview ? 100 : raw.master)) / 100);
      for (const pixel of out[f.id].pixels ?? []) pixel.level = shown(pixel.dim);
      out[f.id].level = shown(out[f.id].dim);
      if (parked[f.id]) holdLight(out[f.id], parked[f.id]);
    }
    return { out, source };
  }

  // Where a value of an executor is on its way from entry `a` to entry `b`, as an entry to go on from. Nothing
  // when that is what runs underneath.
  function caught(attr, a, b, { first, then, value, t, waiting, whole, snaps }) {
    const [from, to] = [first === undefined ? undefined : a, then === undefined ? undefined : b];
    if (waiting) return from;
    if (attr in FX_ATTRS) {
      if (t >= 1) return to;
      return to ? { ...to, part: whole ? value.amount / whole : 1 } : from && { ...from, part: (from.part ?? 1) * (1 - t) };
    }
    if (t >= 1 || snaps) return to;
    if (t <= 0) return from;
    return from && to && !from.still ? { v: first + (then - first) * t } : { v: value, still: true };
  }

  // What an executor gives right now, to start the next cue from: also when it is still on its way.
  function standing(id) {
    const run = raw.running[id];
    if (!run) return null;
    const exec = executor(id);
    const at = now();
    if (progress(run, at) >= 1) return run.off ? null : tracked(exec, run.cue);
    const catching = { key: `x${id}`, values: {}, seen: run.off, brightest: exec.brightest };
    output(at, { live: true, catching });
    return catching.values;
  }

  function highlight(o, f, kind) {
    const on = raw.selection.includes(f.id);
    if (!on && !(raw.lowlight && stepOf(raw)?.ids.includes(f.id))) return false;
    const still = (attr) => {
      if (o[attr]) roundsOf(o[attr]); // it goes on counting, so it is still in step afterwards
      o[attr] = undefined;
    };
    still('fxDim');
    if (!on) {
      o.dim = DIMMED;
      return true;
    }
    still('fxCol');
    still('fxGobo');
    for (const [attr, value] of Object.entries(BRIGHT)) if (attr in o) o[attr] = value;
    if ('prism' in o) o.prism = kind.rest.prism ?? 0;
    return true;
  }

  // What a colour wheel makes of the colour. When that is all the fixture has, it shows the colour on the
  // wheel and not the one that was asked for. Otherwise it is one more filter: `tint`, for the picture.
  function throughWheel(o, channels) {
    const { colour } = wheelAt(channels, o);
    const { mixes } = about(channels);
    if (mixes) {
      if (colour) o.tint = colour.map((v) => v / 255);
      return;
    }
    const dark = 'r' in o && (o.wheel ?? AUTO) < 0 && !(o.r || o.g || o.b);
    const [r, g, b] = colour ?? [255, 255, 255];
    for (const part of [o, ...(o.pixels ?? [])]) Object.assign(part, dark ? { dim: 0 } : { r, g, b });
  }

  // Every effect counts its own rounds, so a change of speed goes on from where it is. A new one
  // starts in step with the beat.
  function roundsOf(fx) {
    const beats = typeof fx.time === 'number' ? 0 : fx.time.beats || BEATS[1]; // a round of nothing would stand still
    const key = `${fx.id ?? `${fx.shape} ${JSON.stringify(fx.time)}`} ${fx.by ?? ''}`;
    if (!clocks.has(key)) clocks.set(key, { rounds: beats ? beat / beats : 0 });
    return Object.assign(clocks.get(key), { beats, seconds: beats ? 0 : fx.time, speed: fx.speed ?? 1, used: true }).rounds;
  }

  // An executor goes off when later ones have taken over everything it does and have faded in, so it
  // doesn't come back by surprise when they go. What is only held for a moment takes nothing over, and
  // neither does one with another priority: that is only over it for now.
  function dropCovered(at) {
    const on = Object.entries(raw.running)
      .filter(([, run]) => !run.off && !run.flash && !run.borrowed)
      .map(([id, run]) => ({ id: +id, run, exec: raw.show.executors.find((e) => e.id === +id) }))
      .filter(({ exec }) => exec)
      .sort((a, b) => placeOf(a.exec, a.run) - placeOf(b.exec, b.run));
    const holds = on.map(({ exec, run }) => holding(exec, run.cue));
    const does = (i, f, attr) => !!holds[i][f.id]?.[attr] && has(f, attr);
    const covered = on.filter(({ exec }, i) => {
      if (!yieldsOf(exec)) return false;
      const over = on.flatMap(({ run, exec: other }, k) => (k > i && rankOf(other) === rankOf(exec) && progress(run, at) >= 1 ? [k] : []));
      if (!over.length) return false;
      const mine = raw.show.fixtures.flatMap((f) => Object.keys(holds[i][f.id] ?? {}).filter((attr) => does(i, f, attr)).map((attr) => [f, attr]));
      return mine.length > 0 && mine.every(([f, attr]) => !(attr === 'dim' && exec.brightest) && over.some((k) => does(k, f, attr) && !(attr === 'dim' && on[k].exec.brightest)));
    });
    for (const { id } of covered) delete state.running[id];
  }

  // Moves the effect clock on and drops executors that have finished fading out.
  function tick(at = now()) {
    const passed = Math.min(at - last, 0.5);
    const beats = (passed * state.bpm) / 60;
    beat += beats;
    last = at;
    for (const [key, clock] of [...clocks]) {
      if (!clock.used) clocks.delete(key);
      else clock.rounds += (clock.beats ? beats / clock.beats : passed / Math.max(0.1, clock.seconds)) * clock.speed * speedAt(raw.speed);
      clock.used = false;
    }
    if (raw.test && at >= raw.test.until) state.test = null;
    for (const [key, move] of [...moves]) if (at >= move.start + move.fade) moves.delete(key);
    for (const [id, run] of Object.entries(state.toggles)) if (run.off && at >= run.start + run.fade) delete state.toggles[id];
    for (const [id, run] of Object.entries(state.running)) {
      if (run.off && at >= run.start + run.fade) delete state.running[id];
    }
    if (Object.keys(raw.running).length > 1) dropCovered(at);
  }

  // ── Change things ──
  function remember() {
    undo.push(picture());
    if (undo.length > UNDO_STEPS) undo.shift();
    redo.length = 0;
    state.past.push({ id: ++state.stepNo, text: '' }); // run() says what it was
    if (state.past.length > UNDO_STEPS) {
      state.past.shift();
      state.kept.past = Math.max(0, state.kept.past - 1);
    }
    state.future = [];
    state.kept.future = 0;
    countSteps();
  }
  // Turning a value is one step for as long as the same hand goes on with the same fixtures
  let turned = null; // { what, step, at }, where `what` is a list: two hands can turn two things at once
  function rememberTurn(what) {
    const on = `${state.blind} ${state.selection}`;
    const passed = turned && turned.on === on && turned.step === state.past.at(-1)?.id ? now() - turned.at : Infinity;
    if (passed <= TOGETHER && !turned.what.includes(what)) {
      turned.what.push(what);
      state.past.at(-1).text = state.past.at(-1).text.replace(/^turned .+ of /, 'turned values of ');
    } else if (passed > TURN || !turned.what.includes(what)) {
      remember();
      turned = { what: [what], on, step: state.stepNo };
    }
    turned.at = now();
  }
  const pack = createPacker();
  const picture = () => pack(raw);
  function countSteps() {
    state.canUndo = state.past.length > state.kept.past;
    state.canRedo = state.future.length > state.kept.future;
  }

  // Two executors change places
  const otherOf = (pair, id) => (pair?.includes(id) ? pair[pair[0] === id ? 1 : 0] : id);
  function swapRunning([a, b]) {
    const [first, second] = [state.running[a], state.running[b]];
    for (const [id, run] of [[a, second], [b, first]]) {
      if (run) state.running[id] = run;
      else delete state.running[id];
    }
  }
  // What is on an executor, for another place. A button has no fader, so it plays at full, and what its own
  // buttons do is about where they were.
  function placedOn(id, x) {
    const next = { ...clone(x), id };
    if (isKey(next) === isKey(x)) return next;
    for (const key of ['buttons', 'fader', 'speed', 'size']) delete next[key];
    return { ...next, level: 100 };
  }
  const isUsed = (x) => x.cues.length > 0 || !!x.kind;
  const nameOf = (x) => execName(x) || `Executor ${x.id}`;
  // Why these two can't change places, or one can't go to the other
  function cantPlace(from, to) {
    if (!from || !to) return 'There is no such executor';
    if (from === to) return 'It is there already';
    if (!isUsed(from)) return `Executor ${from.id} is empty`;
    if (from.kind && isKey(to)) return `"${nameOf(from)}" needs a fader, and executor ${to.id} is only a button`;
    return undefined;
  }

  // Moving a fader is no step, so going back and forward leaves the faders where they are
  // `swapped`: these two change places in this step. Between a fader and a button nothing goes along.
  function keepFaders(next, swapped) {
    next.fades = clone(state.show.fades);
    for (const x of next.executors) {
      const is = executor(otherOf(swapped, x.id));
      if (!is?.cues.length || !x.cues.length || isKey(is) !== isKey(x)) continue;
      for (const key of ['level', 'speed', 'size']) if (key in x && key in is) x[key] = is[key];
    }
  }

  // At once, for another show
  function everythingOff() {
    for (const id of Object.keys(state.running)) stop(+id);
    commands.togglesOff();
    commands.hold({ list: [], anew: true });
  }
  function whatRuns() {
    const on = (runs) => Object.fromEntries(Object.entries(runs).filter(([, run]) => !run.off && !run.borrowed));
    const ran = clone({ running: on(raw.running), toggles: on(raw.toggles), played: raw.played });
    return Object.values(ran).some((what) => Object.keys(what).length) ? ran : null;
  }
  // Next to what was started since then
  function bringBack(ran) {
    for (const kind of ['running', 'toggles']) {
      for (const [id, run] of Object.entries(ran[kind])) if (!state[kind][id] || state[kind][id].off) state[kind][id] = { ...run, flash: false };
    }
    state.played = { ...ran.played, ...state.played };
  }
  function stopAll() {
    for (const id of Object.keys(state.running)) delete state.running[id];
    state.toggles = {};
    state.played = {};
  }

  // One or more steps back or forward
  function travel(id, { from, into, steps, others, way }) {
    const list = state[from];
    const at = id === undefined ? list.length - 1 : list.findIndex((one) => one.id === id);
    if (at < 0) return id === undefined ? undefined : 'That step is not there any more';
    if (at < state.kept[from]) return LOCKED;
    while (list.length > at && steps.length) {
      const { moved: cues, swapped, another, ran, ...packed } = steps.pop();
      const step = unpack(packed);
      others.push({ ...picture(), another, ...(cues ? { moved: cues } : {}), ...(swapped ? { swapped } : {}), ...(ran ? { ran: way === 'to' ? whatRuns() ?? ran : ran } : {}) });
      if (another) stopAll(); // what plays belongs to the show that goes away
      else keepFaders(step.show, swapped);
      state[into].push(list.pop());
      Object.assign(state, step);
      if (ran && way === 'back') bringBack(ran);
      else if (ran) everythingOff();
      if (swapped) swapRunning(swapped);
      if (cues && state.running[cues.exec]) state.running[cues.exec].cue = cues[way](state.running[cues.exec].cue);
    }
    for (const key of Object.keys(state.toggles)) if (!preset(+key)) delete state.toggles[key];
    for (const [key, run] of Object.entries(state.running)) {
      const count = executor(+key)?.cues.length ?? 0;
      if (!count) delete state.running[key];
      else run.cue = Math.min(run.cue, count - 1);
    }
    countSteps();
  }

  function put(id, attr, entry) {
    if (!state.programmer[id]) state.programmer[id] = {};
    state.programmer[id][attr] = entry;
    moves.delete(moveOf(id, attr));
  }
  const moveOf = (id, attr) => `${state.blind ? BLIND : ''}${id} ${attr}`;

  // A colour that is mixed by hand takes back a wheel that was put somewhere
  function followColour(attr) {
    if (!['r', 'g', 'b'].includes(attr)) return;
    const base = baseValues();
    for (const f of able(attr)) if (base[f.id].wheel >= 0) put(f.id, 'wheel', withGroup({ v: AUTO }, state.via[f.id]));
  }

  const fadeOf = (type, preset) => seconds(preset?.fade ?? state.show.fades[type === 'look' ? 'colour' : type] ?? 0, state.bpm);

  // Puts entries in the programmer that go there in the fade time of their kind.
  function putAll(values, preset) {
    const { out } = output();
    for (const [id, entries] of Object.entries(values)) {
      for (const [attr, entry] of Object.entries(entries)) {
        put(id, attr, entry);
        const fade = fadeOf(typeOf(attr), preset);
        if (fade > 0) moves.set(moveOf(id, attr), { from: out[id].base[attr], start: now(), fade });
      }
    }
  }

  // A pool button goes on or off. When it was still on its way it turns around from there.
  function toggle(found, on, ids, via = {}) {
    const run = state.toggles[found.id];
    const fade = fadeOf(found.type, found);
    const done = run ? progress(run, now()) : 1;
    if (on) state.toggles[found.id] = { ids: [...ids], via: { ...via }, start: now() - (run ? (1 - done) * fade : 0), fade, order: ++order, off: false };
    else if (run && !run.off) Object.assign(run, { start: now() - (1 - done) * fade, fade, off: true });
  }

  function start(id, cue, fade) {
    const exec = executor(id);
    if (!exec?.cues.length) return;
    const run = state.running[id];
    const prev = standing(id);
    state.running[id] = {
      cue,
      prev,
      start: now(),
      // the whole of it, and `times` when a kind of value has its own. A fade that is asked for is for everything
      ...(fade === undefined ? timingOf(exec.cues[cue], [prev, tracked(exec, cue)], state.bpm) : { fade }),
      // a running list keeps its place, one that starts goes on top
      order: run && !run.off ? run.order : ++order,
      off: false,
      flash: false,
    };
  }

  function stop(id, fade) {
    const run = state.running[id];
    const exec = executor(id);
    if (!run || run.off || !exec) return;
    const { times, ...rest } = run;
    state.running[id] = { ...rest, prev: standing(id), start: now(), fade: fade ?? seconds(exec.offTime ?? OFF_TIME, state.bpm), off: true, flash: false };
  }

  // The effects that were only in blind start again, as they do in an engine that never showed them.
  function leaveBlind() {
    Object.assign(state, { programmer: state.aside, aside: {}, blind: false, preview: null, highlight: false });
    for (const key of [...moves.keys()]) if (key.startsWith(BLIND)) moves.delete(key);
    for (const clock of clocks.values()) clock.used = false;
    output();
    for (const [key, clock] of [...clocks]) if (!clock.used) clocks.delete(key);
  }

  // The programmer's values, limited to one kind of preset when a type is given.
  function held(type) {
    const out = {};
    for (const [id, entries] of Object.entries(state.programmer)) {
      for (const [attr, entry] of Object.entries(entries)) {
        if (type && typeOf(attr) !== type) continue;
        (out[id] ??= {})[attr] = clone(entry);
      }
    }
    return out;
  }

  // For a cue: also what the pool buttons that are on hold, with the programmer on top.
  function everythingHeld() {
    if (state.blind) return held(); // the buttons are on the lights
    const out = {};
    const on = Object.entries(state.toggles).filter(([, run]) => !run.off).sort((a, b) => a[1].order - b[1].order);
    const all = [...on.map(([id, run]) => fromGroups(linksTo(preset(+id), run.ids), run.via ?? {})), held()];
    for (const values of all) for (const [id, entries] of Object.entries(values)) out[id] = { ...out[id], ...entries };
    return out;
  }

  // A link to a look becomes what that look holds
  function withoutLooks(values) {
    for (const [fid, entries] of Object.entries(values)) {
      for (const [attr, entry] of Object.entries(entries)) {
        const from = entry?.p && preset(entry.p);
        if (from?.type === 'look') entries[attr] = clone(from.values[fid]?.[attr] ?? null);
      }
    }
    return values;
  }

  // What a step gets from the stage: of the selected fixtures, or of all that something is set on.
  // Links to presets stay links. Null when there is nothing of this kind.
  function onStage(attr) {
    const held_ = withoutLooks(everythingHeld());
    const base = baseValues();
    const set = (id) => FX_ON[attr].some((a) => held_[id]?.[a]);
    const ids = state.selection.length ? state.selection : Object.keys(held_).map(Number).filter(set);
    const values = {};
    for (const f of ids.map(fixture).filter((one) => one && has(one, attr))) {
      values[f.id] = Object.fromEntries(FX_ON[attr].filter((a) => has(f, a)).map((a) => [a, held_[f.id]?.[a] ?? withGroup({ v: base[f.id][a] }, state.via[f.id])]));
    }
    const all = Object.values(values);
    if (!all.length) return null;
    // One value for all of them can go to any fixture. Where a head points and plain channel values can't.
    const any = {};
    for (const entries of all) for (const [a, { g, ...entry }] of Object.entries(entries)) any[a] ??= entry;
    const same = all.every((entries) => Object.entries(entries).every(([a, { g, ...entry }]) => (
      JSON.stringify(entry) === JSON.stringify(any[a]) && (entry.p || (attr !== 'fxPos' && !(ATTRS[a].raw && entry.v >= 0))))));
    return { values, ...(same ? { any } : {}) };
  }

  const stepsOf = (id) => Object.values(preset(id)?.any ?? {})[0]?.steps ?? [];

  // Cues of an executor took other places: the one at i is at to(i) now, and back(i) is the way back for undo.
  // What plays and the timeline go with them.
  function moved(exec, to, back) {
    const run = state.running[exec.id];
    if (run) run.cue = to(run.cue);
    moveCues(state.show, exec.id, to);
    undo.at(-1).moved = { exec: exec.id, to, back };
  }
  // Takes entries out of the values of a cue. `gone` says which.
  function dropFrom(cue, gone) {
    for (const [fid, entries] of Object.entries(cue.values)) {
      for (const attr of Object.keys(entries)) if (gone(fid, attr)) delete entries[attr];
      if (!Object.keys(entries).length) delete cue.values[fid];
    }
  }

  // A deleted preset can still be in the timeline, so its number is not used again while it is
  const nextPreset = () => Math.max(nextId(state.show.presets), ...state.show.timecode.events.filter((e) => ['preset', 'hold'].includes(e.do)).map((e) => (e.of ?? 0) + 1));
  const nextId = (list) => Math.max(0, ...list.map((item) => item.id)) + 1;

  const gone = (found) => `The fixtures of "${found.name}" are not in the patch any more. Use Edit to give it others`;

  const commands = {
    ...patchCommands({ state, remember, takeRig, rememberGone, now, regroup }),
    ...timecodeCommands({ state, remember }),
    ...parkCommands({ state, remember, sent: () => output(now(), { live: true }).out }),

    // Another show takes over: a new one, or one from a file. Undo brings the old one back.
    openShow({ show: next }) {
      remember();
      undo.at(-1).another = true; // with faders of its own
      stopAll();
      state.show = next;
      state.selection = [];
      state.via = {};
      state.programmer = {};
      Object.assign(state, { highlight: false, lowlight: false, step: null, part: null, blind: false, aside: {}, preview: null });
    },
    nameShow({ name }) {
      if (!name.trim()) return 'A show needs a name';
      remember();
      state.show.name = name.trim();
    },

    // `group` is the one that these fixtures are picked with, or `via` says it for each of them
    select({ ids, mode = 'toggle', group, via = {} }) {
      state.step = null;
      state.part = null;
      const known = ids.filter(fixture);
      const picks = mode === 'toggle' ? [] : known;
      if (mode === 'only' || mode === 'invert') state.via = {};
      for (const id of picks) {
        const from = ['only', 'add'].includes(mode) && (group ?? via[id]);
        if (from) state.via[id] = from;
        else delete state.via[id];
      }
      if (mode === 'only') state.selection = [...known];
      else if (mode === 'add') state.selection = [...new Set([...state.selection, ...known])];
      else if (mode === 'invert') state.selection = known.filter((id) => !state.selection.includes(id));
      else if (mode === 'remove') state.selection = state.selection.filter((id) => !known.includes(id));
      else {
        const all = known.every((id) => state.selection.includes(id));
        commands.select({ ids: known, mode: all ? 'remove' : 'add', group, via });
      }
    },

    // Into blind and out of it. What the programmer holds stays on the lights when it begins. What was made in
    // blind is thrown away at the end, or brought to the lights in `time`, or in the fade times of its kinds.
    blind({ on = !state.blind, keep, time } = {}) {
      if (on === state.blind) return;
      if (on) {
        remember();
        Object.assign(state, { aside: state.programmer, programmer: {}, blind: true, highlight: false });
        return;
      }
      const made = state.programmer;
      if (Object.keys(made).length && keep === undefined) return 'Bring the values to the lights, or throw them away';
      if (keep && state.preview) return 'Save the cue instead';
      remember();
      const { out } = output(now(), { live: true });
      leaveBlind();
      if (!keep) return;
      for (const [id, entries] of Object.entries(made)) {
        for (const [attr, entry] of Object.entries(entries)) {
          put(id, attr, entry);
          const fade = time === undefined ? fadeOf(typeOf(attr)) : seconds(time, state.bpm);
          if (fade > 0 && out[id]) moves.set(moveOf(id, attr), { from: out[id].base[attr], start: now(), fade });
        }
      }
    },
    // Takes a cue into blind, where it is shown by itself, and stores it again
    changeCue({ exec, cue }) {
      const found = executor(exec)?.cues[cue];
      if (!found) return 'That cue is not there any more';
      if (state.blind && Object.keys(state.programmer).length) return 'Store or throw away what you have in Blind first';
      remember();
      if (!state.blind) Object.assign(state, { aside: state.programmer, blind: true, highlight: false });
      state.programmer = clone(found.values);
      state.preview = { exec, cue };
      commands.select({ ids: state.show.fixtures.map((f) => f.id).filter((id) => id in found.values), mode: 'only', via: viaOf(found.values) });
    },
    // `keepNext`: the cues after it stay as they were
    cueDone({ keep, keepNext }) {
      const { preview } = state;
      if (!preview) return;
      if (keep) {
        if (!Object.keys(state.programmer).length) return 'There is nothing left in the cue. Delete it instead';
        remember();
        const found = executor(preview.exec);
        const cue = found.cues[preview.cue];
        keepAfter(found, keepNext && found.cues[preview.cue + 1], () => { cue.values = held(); });
      } else remember();
      leaveBlind();
      state.selection = [];
      state.via = {};
    },

    highlight({ on = !state.highlight } = {}) { state.highlight = !!on; },
    lowlight({ on = !state.lowlight } = {}) { state.lowlight = !!on; },
    // One fixture of the selection at a time: by 1 or -1, and 0 is all of them again
    step({ by }) {
      const now_ = stepOf(state);
      const { part } = state; // one step is still in it
      const ids = (now_?.ids ?? state.selection).filter(fixture);
      const via = now_ ? now_.via : { ...state.via };
      if (by === 0) commands.select({ ids, mode: 'only', via });
      else if (ids.length < 2) return 'Select more than one fixture first';
      else {
        const at = now_ ? ids.indexOf(state.selection[0]) + Math.sign(by) : by > 0 ? 0 : -1;
        const next = (at + ids.length) % ids.length;
        commands.select({ ids: [ids[next]], mode: 'only' });
        state.step = { ids: [...ids], at: next, via };
      }
      state.part = part;
    },
    // Puts the selected fixtures in another order. Spread values, effects and new groups follow it.
    order({ how, seed }) {
      if (!Object.hasOwn(ORDERS, how)) return 'There is no such order';
      if (state.selection.length < 2) return 'Select more than one fixture first';
      const { part } = state;
      commands.select({ ids: inOrder(how, state.selection, state.show, seed), mode: 'only', via: { ...state.via } });
      state.part = part;
    },
    // Every other one, every third, or with `block` a half: the first press takes the first part and the next
    // one the next. A split of 1 is all of them again.
    part({ split, block = false }) {
      const now_ = partOf(state);
      const ids = (now_?.ids ?? state.selection).filter(fixture);
      const via = now_ ? now_.via : { ...state.via };
      if (!(Number.isInteger(split) && split >= 1) || ids.length < Math.max(2, split)) return 'Select more fixtures first';
      const at = now_ && now_.split === split && now_.block === block ? (now_.at + 1) % split : 0;
      const part = { ids: [...ids], via, split, block, at };
      commands.select({ ids: takePart(part), mode: 'only', via });
      if (split > 1) state.part = part;
    },

    set({ attr, value, quiet }) {
      const v = within(value, ATTRS[attr].min, ATTRS[attr].max);
      if (!quiet) remember();
      else if (able(attr, true).length) rememberTurn(attr);
      const entry = () => ({ [attr]: { v } });
      putAll(fromGroups(Object.fromEntries(able(attr, quiet).map((f) => [f.id, entry()]))));
      followColour(attr);
    },

    // Turn an encoder: every selected fixture moves by the same amount from where it is. With `fan` each
    // one moves by its share of it, so what was different stays different.
    nudge({ attr, by, fan = state.fan }) {
      const { min, max, snap } = ATTRS[attr];
      const base = baseValues();
      const row = able(attr, true);
      if (!row.length) return;
      within(by, -Infinity, Infinity); // before there is a step
      rememberTurn(attr);
      const shares = fan && row.length > 1 ? sharesOf(row.length, fan) : null;
      if (shares && snap && shares.some((share) => share !== 1)) { // these have no values in between, so they go in a straight line
        const at = (i) => base[row[i].id][attr];
        const last = row.length - 1;
        const middle = fan === 'middle';
        commands.spread({ attr, from: middle ? at(Math.floor(last / 2)) : at(0) - (fan === 'ends' ? by : 0), to: at(last) + by, middle, quiet: true });
        return;
      }
      const fine = shares ? 1000 : 10; // small shares would be rounded away
      row.forEach((f, i) => put(f.id, attr, withGroup({ v: within(Math.round((base[f.id][attr] + by * (shares?.[i] ?? 1)) * fine) / fine, min, max) }, state.via[f.id])));
      followColour(attr);
    },
    // A value from one end of the selection to the other, or with `middle` from the middle to both ends
    spread({ attr, from, to, middle = false, quiet }) {
      const { min, max, snap } = ATTRS[attr];
      const [a, b] = [within(from, min, max), within(to, min, max)];
      const row = able(attr, true);
      if (!quiet) remember();
      const shares = row.length > 1 ? sharesOf(row.length, middle ? 'middle' : 'end') : [0];
      const fine = snap ? 1 : 10;
      const values = fromGroups(Object.fromEntries(row.map((f, i) => [f.id, { [attr]: { v: Math.round((a + (b - a) * shares[i]) * fine) / fine } }])));
      if (quiet) for (const [id, entries] of Object.entries(values)) put(id, attr, entries[attr]);
      else putAll(values);
      followColour(attr);
    },
    // What turning an encoder does to a selection: the same to all of them, or one of FANS
    fan({ how = '' }) {
      if (how && !Object.hasOwn(FANS, how)) return 'There is no such way to spread';
      state.fan = how;
    },

    preset({ id }) {
      const found = preset(id);
      if (!found) return;
      remember();
      const own = fixturesOf(found);
      putAll(own ? linksTo(found, own) : fromGroups(linksTo(found, state.selection)), found);
    },

    // A button in a pool. Each one does what it was set up to do; `down` false is letting go of it.
    pressPreset({ id, down = true, of = 'colour' }) {
      const found = preset(id);
      if (!found) return;
      // in blind a button must not reach the lights, but one that was held when it began can be let go of
      const letsGo = !down && howOf(found) === 'hold' && state.toggles[id];
      const how = state.blind && !letsGo ? 'select' : howOf(found);
      if (found.type === 'time') return down ? commands.setFade({ of: found.of ?? of, time: found.time }) : undefined;
      if (how === 'select') {
        if (!down) return;
        const ids = fixturesOf(found) ?? state.selection;
        if (!ids.length) return found.fixtures ? gone(found) : 'Select fixtures or a group first';
        const links = linksTo(found, ids);
        const pairs = Object.entries(links).flatMap(([fid, entries]) => Object.keys(entries).map((attr) => [fid, attr]));
        if (!pairs.length) return `These fixtures can't do "${found.name}"`;
        if (!['effect', 'look'].includes(found.type) || !pairs.every(([fid, attr]) => state.programmer[fid]?.[attr]?.p === id)) {
          remember();
          return putAll(fixturesOf(found) ? links : fromGroups(links), found);
        }
        // one that is there already goes off again
        remember();
        for (const [fid, attr] of pairs) delete state.programmer[fid][attr];
        for (const [fid, entries] of Object.entries(state.programmer)) if (!Object.keys(entries).length) delete state.programmer[fid];
        return;
      }
      const run = state.toggles[id];
      const on = !!run && !run.off;
      if (how === 'hold' ? !down : on && down) return toggle(found, false);
      if (!down || on) return;
      const ids = fixturesOf(found) ?? state.selection;
      if (!ids.length) return found.fixtures ? gone(found) : `Select fixtures first, or give "${found.name}" fixtures of its own`;
      if (!Object.keys(linksTo(found, ids)).length) return `These fixtures can't do "${found.name}"`;
      toggle(found, true, ids, fixturesOf(found) ? {} : state.via);
    },
    // On or off, whatever its button does: the timeline and a controller that knows what it wants
    poolOn({ id, on, ids, via }) {
      const found = preset(id);
      if (!found) return;
      const run = state.toggles[id];
      if (on === (!!run && !run.off)) return;
      const which = (fixturesOf(found) ?? ids ?? []).filter(fixture);
      if (!on) toggle(found, false);
      else if (which.length) toggle(found, true, which, fixturesOf(found) ? {} : via);
      else return `"${found.name}" has no fixtures`;
    },
    // Presets that the timeline puts on fixtures or takes away again: a list of { id, on, ids, via }, where no
    // `ids` is every fixture. `anew` begins with nothing, for after a jump.
    hold({ list, anew }) {
      const was = state.played;
      const next = anew ? {} : clone(was);
      const { out } = output();
      for (const { id, on, ids, via = {} } of list) {
        const found = preset(id);
        if (on && found) {
          const own = fixturesOf(found);
          const links = linksTo(found, own ?? ids ?? []);
          for (const [fid, entries] of Object.entries(own ? links : fromGroups(links, via))) next[fid] = { ...next[fid], ...entries };
        } else if (!on) {
          for (const fid of ids ?? Object.keys(next)) {
            const left = Object.entries(next[fid] ?? {}).filter(([, entry]) => (entry?.p ?? entry?.of) !== id);
            if (left.length) next[fid] = Object.fromEntries(left);
            else delete next[fid];
          }
        }
      }
      state.played = next;
      for (const key of [...moves.keys()]) if (key.startsWith(LINE) && !next[key.split(' ')[1]]?.[key.split(' ')[2]]) moves.delete(key);
      for (const [fid, entries] of Object.entries(next)) {
        for (const [attr, entry] of Object.entries(entries)) {
          if (JSON.stringify(was[fid]?.[attr]) === JSON.stringify(entry)) continue;
          const key = `${LINE}${fid} ${attr}`;
          const fade = fadeOf(typeOf(attr), preset(entry.p));
          if (fade > 0 && out[fid]) moves.set(key, { from: out[fid].base[attr], start: now(), fade });
          else moves.delete(key);
        }
      }
    },
    togglesOff({ type } = {}) {
      for (const id of Object.keys(state.toggles)) if (!type || preset(+id)?.type === type) toggle(preset(+id), false);
    },

    // How a pool button behaves: { name, button, fixtures, fade, of, time }
    setPreset({ id, ...changes }) {
      remember();
      const found = preset(id);
      if ('button' in changes) toggle(found, false);
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === undefined) delete found[key];
        else found[key] = clone(value);
      }
    },

    newEffect({ shape, name }) {
      remember();
      state.show.presets.push({ id: nextPreset(), type: 'effect', name: name || FX[shape].name, values: {}, any: { [FX[shape].attr]: newEffect(shape) } });
    },
    newTime({ name, time }) {
      remember();
      state.show.presets.push({ id: nextPreset(), type: 'time', name, time: clone(time), values: {} });
    },
    copyPreset({ id }) {
      remember();
      state.show.presets.push({ ...clone(preset(id)), id: nextPreset(), name: `${preset(id).name} copy` });
    },
    // Changes an effect everywhere it is used. The shape stays of the same kind, so cues keep working.
    setEffect({ id, quiet, ...changes }) {
      const found = preset(id);
      const [attr] = Object.keys(found.any);
      if (changes.shape && FX[changes.shape].attr !== attr) return 'Make a new effect for that';
      // at the end of its range an encoder turns on without changing anything
      if (quiet && Object.entries(changes).every(([key, value]) => JSON.stringify(found.any[attr][key]) === JSON.stringify(value))) return;
      if (quiet) rememberTurn(`effect ${id} ${Object.keys(changes)}`); // an encoder or a slider
      else remember();
      const fx = found.any[attr];
      if (changes.shape && !!FX[changes.shape].steps !== !!FX[fx.shape].steps) {
        const { size, steps, around } = newEffect(changes.shape); // degrees and percent are not the same
        Object.assign(fx, { size }, steps && !fx.steps ? { steps, around } : {});
      }
      Object.assign(fx, changes);
    },

    // A step gets its values: those of preset `p`, or what is on stage now. Without `at` it is a new one at the end.
    storeStep({ id, at, p }) {
      const found = preset(id);
      const [attr] = Object.keys(found?.any ?? {});
      const fx = found?.any?.[attr];
      if (!FX[fx?.shape]?.steps) return 'This effect has no steps of its own';
      const old = fx.steps[at];
      if (at !== undefined && !old) return 'That step is not there any more';
      let what;
      if (p) {
        const from = preset(p);
        const has_ = (values) => values && FX_ON[attr][0] in values;
        if (from?.type !== FX_ATTRS[attr] || ![from.any, ...Object.values(from.values)].some(has_)) return `Pick a ${FX_ATTRS[attr]} preset`;
        what = { any: Object.fromEntries(FX_ON[attr].map((a) => [a, { p }])), values: {} };
      } else {
        what = onStage(attr);
        if (!what) return `Set the ${FX_ATTRS[attr]} of some fixtures first, or select them`;
      }
      remember();
      const { len, fade } = old ?? { ...newStep(fx.shape), fade: fx.steps.at(-1)?.fade ?? newStep(fx.shape).fade };
      if (old) fx.steps[at] = { ...what, len, fade };
      else fx.steps.push({ ...what, len, fade });
    },
    // { len, fade }, or `to`: another place in the row
    setStep({ id, at, quiet, len, fade, to }) {
      const steps = stepsOf(id);
      const step = steps[at];
      if (!step) return 'That step is not there any more';
      if (!quiet) remember();
      if (len !== undefined) step.len = clamp(len, 0.25, 16);
      if (fade !== undefined) step.fade = clamp(fade, 0, 100);
      if (to !== undefined) steps.splice(clamp(to, 0, steps.length - 1), 0, ...steps.splice(at, 1));
    },
    removeStep({ id, at }) {
      const steps = stepsOf(id);
      if (!steps[at]) return 'That step is not there any more';
      remember();
      steps.splice(at, 1);
    },

    // Takes effects off the selected fixtures, and every effect button that is on.
    effectOff() {
      remember();
      if (!state.blind) commands.togglesOff({ type: 'effect' });
      const under = () => output(now(), { toggles: state.blind }).out;
      for (const f of selected()) for (const attr of Object.keys(FX_ATTRS)) if (state.programmer[f.id]) delete state.programmer[f.id][attr];
      const left = under();
      for (const f of selected()) for (const attr of Object.keys(FX_ATTRS)) if (left[f.id].base[attr]) put(f.id, attr, null);
      for (const [fid, entries] of Object.entries(state.programmer)) if (!Object.keys(entries).length) delete state.programmer[fid];
    },

    // How long new values of a kind take: seconds, or { beats }.
    setFade({ of, time }) {
      for (const type of of === 'all' ? FADES : [of]) state.show.fades[type] = clone(time);
    },
    effectSpeed({ value }) { state.speed = within(value, 0, 100); },
    effectSize({ value }) { state.size = within(value, 0, 100); },

    // First press lets go of the selection, the next one of the values, and then of what the timeline put on.
    clear() {
      if (state.selection.length) Object.assign(state, { selection: [], via: {} });
      else if (Object.keys(state.programmer).length) {
        remember();
        state.programmer = {};
      } else if (!state.blind) commands.hold({ list: [], anew: true }); // what the timeline holds is on the lights
    },

    // Takes values out of the programmer: one attribute, one kind or all, of the selected fixtures, or of
    // every fixture when none is selected.
    letGo({ attr, type } = {}) {
      const ids = (state.selection.length ? state.selection : Object.keys(state.programmer)).map(String);
      const gone = ids.flatMap((id) => Object.keys(state.programmer[id] ?? {}).filter((a) => (attr ? a === attr : !type || typeOf(a) === type)).map((a) => [id, a]));
      if (!gone.length) return 'There is nothing to let go of';
      remember();
      for (const [id, a] of gone) {
        delete state.programmer[id][a];
        moves.delete(moveOf(id, a));
        if (!Object.keys(state.programmer[id]).length) delete state.programmer[id];
      }
    },
    // Sets "nothing from here on" for the selected fixtures. In a cue it gives the light back to what runs underneath.
    giveBack({ type } = {}) {
      if (!state.selection.length) return 'Select fixtures first';
      const all = selected().flatMap((f) => [...Object.keys(ATTRS), ...Object.keys(FX_ATTRS)].filter((a) => (!type || typeOf(a) === type) && has(f, a)).map((a) => [f.id, a]));
      if (!all.length) return "These fixtures don't have that";
      remember();
      for (const [id, a] of all) put(id, a, null);
    },

    clearAll() {
      remember();
      state.selection = [];
      state.via = {};
      state.programmer = {};
    },

    go({ exec }) {
      const run = state.running[exec];
      const count = executor(exec)?.cues.length ?? 0;
      start(exec, run && !run.off ? (run.cue + 1) % count : 0);
    },
    back({ exec }) {
      const run = state.running[exec];
      const count = executor(exec)?.cues.length ?? 0;
      if (run && !run.off) start(exec, (run.cue - 1 + count) % count);
    },
    // Everything on an executor strip: what a button or fader does is set up per executor. A MIDI
    // controller and Companion use the same two commands.
    press({ exec, button, down = true }) {
      const x = executor(exec);
      const what = buttonsOf(x)[button];
      if (!BUTTONS[what]?.hold && !down) return;
      const run = state.running[exec];
      const on = !!run && !run.off;
      const fade = x.of === 'all' ? 'colour' : x.of;
      return {
        go: () => commands.go({ exec }),
        back: () => commands.back({ exec }),
        toggle: () => (on ? stop(exec) : start(exec, 0)),
        off: () => stop(exec),
        flash: () => commands.flash({ exec, down }),
        swap: () => commands.flash({ exec, down, swap: true }),
        temp: () => {
          if (down && !on) {
            start(exec, 0);
            if (state.running[exec]) state.running[exec].borrowed = true;
          } else if (!down && run?.borrowed) stop(exec, seconds(x.offTime ?? x.cues[run.cue].fade, state.bpm));
        },
        beats: () => commands.setFade({ of: x.of, time: inOther(state.show.fades[fade], state.bpm) }),
        snap: () => commands.setFade({ of: x.of, time: typeof state.show.fades[fade] === 'number' ? 0 : { beats: 0 } }),
        normal: () => (x.kind === 'speed' ? commands.effectSpeed({ value: 50 }) : commands.effectSize({ value: 100 })),
        tap: () => commands.tap(),
      }[what]?.();
    },
    fader({ exec, value, still }) {
      const x = executor(exec);
      const kind = kindOfExec(x);
      const now_ = state.show.fades[x.of === 'all' ? 'colour' : x.of];
      if (kind === 'fade') commands.setFade({ of: x.of, time: timeAt(within(value, 0, 100), typeof now_ !== 'number') });
      else if (kind === 'speed') commands.effectSpeed({ value });
      else if (kind === 'size') commands.effectSize({ value });
      else if (x.fader === 'speed' || x.fader === 'size') x[x.fader] = within(value, 0, 100);
      else commands.level({ exec, value, still });
    },
    // { kind, of, fader, buttons, name, stays, yields, priority, brightest, locked, offTime }
    setExec({ exec, ...changes }) {
      const x = executor(exec);
      if (changes.kind && changes.kind !== 'cues' && x.cues.length) return `"${x.name}" has cues. Use an empty executor for this, or delete it first`;
      if (changes.buttons && !(changes.buttons.length >= 1 && changes.buttons.length <= (isKey(x) ? 1 : MOST_BUTTONS))) return `An executor has 1 to ${MOST_BUTTONS} buttons`;
      if (changes.priority && !Object.hasOwn(PRIORITIES, changes.priority)) return 'There is no such priority';
      if ('offTime' in changes && goodTime(changes.offTime) === null) return 'That is not a time';
      if (changes.kind && changes.kind !== 'cues' && isKey(x)) return 'This one has no fader';
      remember();
      if (changes.kind && changes.kind !== kindOfExec(x)) for (const key of ['buttons', 'of', 'fader']) delete x[key];
      Object.assign(x, clone(changes));
      if (kindOfExec(x) === 'fade') x.of ??= 'colour';
      if (x.kind === 'cues') delete x.kind;
      if (x.priority === 'normal') delete x.priority;
      if (!x.brightest) delete x.brightest;
      if (!x.locked) delete x.locked;
      if ('fader' in changes) for (const key of ['speed', 'size']) if (x.fader !== key) delete x[key];
    },

    goto({ exec, cue, fade }) { start(exec, cue, fade); },
    off({ exec, fade }) { stop(exec, fade); },
    allOff() {
      const ran = whatRuns();
      if (ran) {
        remember();
        undo.at(-1).ran = ran; // one press too many should not cost the show
      }
      everythingOff();
    },

    // A swap is a flash that also takes the light off everything else.
    flash({ exec, down, swap = false }) {
      const run = state.running[exec];
      if (down) {
        if (run && !run.off) Object.assign(run, { flash: true, swap });
        else {
          start(exec, 0, 0);
          if (state.running[exec]) Object.assign(state.running[exec], { flash: true, swap, borrowed: true });
        }
      } else if (run?.flash) {
        if (run.borrowed) delete state.running[exec];
        else Object.assign(run, { flash: false, swap: false });
      }
    },

    // A fader that leaves zero starts its executor, and one that reaches zero stops it, unless it is only to
    // stand somewhere: `still`.
    level({ exec, value, still }) {
      const found = executor(exec);
      if (!found?.cues.length) return;
      const before = found.level;
      found.level = within(value, 0, 100);
      if (still) return;
      const run = state.running[exec];
      if (before === 0 && found.level > 0 && (!run || run.off)) start(exec, 0, 0);
      if (found.level === 0 && run && !run.off) stop(exec, 0);
    },

    page({ to }) { state.page = within(to, 0, pagesOf(state.show) - 1); },

    master({ value }) { state.master = within(value, 0, 100); },
    blackout({ on = !state.blackout }) { state.blackout = on; },
    bpm({ value }) { state.bpm = within(Math.round(value), 30, 240); },
    tap() {
      const at = now();
      tapped = [...tapped.filter((t) => at - t < 6), at].slice(-6);
      if (tapped.length > 1 && at - tapped.at(-2) > 2) tapped = [at];
      if (tapped.length > 1) commands.bpm({ value: (60 * (tapped.length - 1)) / (at - tapped[0]) });
      const by = Math.round(beat) - beat;
      beat += by;
      for (const clock of clocks.values()) if (clock.beats) clock.rounds += by / clock.beats;
    },

    storeGroup({ id, name }) {
      if (!state.selection.length) return 'Select fixtures first';
      remember();
      const found = state.show.groups.find((g) => g.id === id);
      if (found) regroup(() => { found.fixtures = [...state.selection]; });
      else state.show.groups.push({ id: nextId(state.show.groups), name: name || 'New group', fixtures: [...state.selection] });
    },

    // A look keeps everything that is held now, colours and effects and all, with its fixtures. Links
    // to presets stay links, so a changed colour or effect changes the look too.
    // `only`: just what is in the programmer, for a look that was taken there to be changed.
    storeLook({ id, name, only }) {
      const values = only ? held() : everythingHeld();
      if (!Object.keys(values).length) return 'Set some values or start an effect first';
      const found = preset(id);
      withoutLooks(values);
      remember();
      if (found) found.values = values;
      else state.show.presets.push({ id: nextPreset(), type: 'look', name: name || 'New look', values });
    },

    // Puts what a look holds in the programmer, with its fixtures selected, so it can be changed there.
    editLook({ id }) {
      const found = preset(id);
      remember();
      if (!state.blind) toggle(found, false);
      state.programmer = {};
      for (const key of [...moves.keys()]) if (key.startsWith(BLIND) === state.blind) moves.delete(key);
      for (const [fid, entries] of Object.entries(found.values)) if (fixture(+fid)) state.programmer[fid] = clone(entries);
      state.selection = state.show.fixtures.map((f) => f.id).filter((fid) => fid in state.programmer);
      state.via = viaOf(state.programmer);
    },
    // Takes fixtures out of a look, or one kind of value of them.
    trimLook({ id, ids, type }) {
      const { values } = preset(id);
      const left = clone(values);
      for (const fid of ids) {
        for (const attr of Object.keys(left[fid] ?? {})) if (!type || typeOf(attr) === type) delete left[fid][attr];
        if (left[fid] && !Object.keys(left[fid]).length) delete left[fid];
      }
      if (!Object.keys(left).length) return 'That is all there is in it. Delete the look instead';
      remember();
      preset(id).values = left;
      if (state.toggles[id]) state.toggles[id].ids = fixturesOf(preset(id));
    },

    // A preset keeps one value per fixture. When all are the same, any fixture can use it.
    storePreset({ id, type, name, include }) {
      const picked = held(type);
      const values = {};
      const base = baseValues();
      for (const [fid, found] of Object.entries(picked)) {
        // what is given back has no value to keep
        const entries = Object.fromEntries(Object.entries(found).filter(([, entry]) => entry));
        if (!Object.keys(entries).length) continue;
        // colour and position are stored whole, also when only one part was turned
        const whole = ['colour', 'position'].includes(type) ? Object.keys(ATTRS).filter((a) => ATTRS[a].type === type) : Object.keys(entries);
        for (const attr of whole) {
          const value = base[fid][attr];
          if (value === undefined) continue;
          (values[fid] ??= {})[attr] = value;
        }
      }
      const all = Object.values(values);
      if (!all.length) return 'Change something of this kind first';
      remember();
      // Something that one fixture does not have at all is no difference
      const any = Object.assign({}, ...all);
      const plain = (attr, value) => ATTRS[attr]?.raw && !(attr === 'wheel' && value < 0);
      const same = type !== 'position' && all.every((v) => Object.entries(v).every(([attr, value]) => !plain(attr, value) && JSON.stringify(value) === JSON.stringify(any[attr])));
      const found = preset(id);
      if (found) {
        // The others keep a value of their own
        if (same && !Object.keys(found.values).some((fid) => !values[fid])) Object.assign(found, { any: { ...found.any, ...any }, values: {} });
        else for (const [fid, entries] of Object.entries(values)) found.values[fid] = { ...found.values[fid], ...entries };
        // One that brings its own fixtures brings the new ones too
        if (found.fixtures) {
          found.fixtures = [...new Set([...found.fixtures, ...Object.keys(values).map(Number)])];
          if (state.toggles[id]) state.toggles[id].ids = fixturesOf(found);
        }
        return;
      }
      state.show.presets.push({ id: nextPreset(), type, name: name || 'New preset', values: same ? {} : values, ...(same ? { any } : {}), ...(include ? { fixtures: Object.keys(values).map(Number) } : {}) });
    },

    // how: 'new' adds a cue at the end, or in between with a number (`no`), 'merge' adds to the current cue,
    // 'overwrite' replaces it. `keepNext`: only this cue, the ones after it stay as they were.
    storeCue({ exec, how = 'new', name, no, keepNext }) {
      const values = everythingHeld();
      const found = executor(exec);
      if (!Object.keys(values).length) return 'The programmer is empty';
      if (found.kind) return `Executor ${exec} is a fader for something else. Pick another one`;
      const { cues } = found;
      if (!cues.length || how === 'new') {
        const number = no === undefined ? Math.floor(cues.at(-1)?.no ?? 0) + 1 : cueNumber(no);
        if (number === null) return 'A cue has a number such as 2 or 1.5';
        if (cues.some((c) => c.no === number)) return `There is a cue ${number} already`;
        const place = cues.filter((c) => c.no < number).length;
        const next = cues[place];
        if (next && state.preview?.exec === exec) return BUSY;
        remember();
        if (!cues.length) Object.assign(found, { name: name || `Executor ${found.id}`, level: 100 });
        keepAfter(found, keepNext && next, () => cues.splice(place, 0, { no: number, name: `Cue ${number}`, fade: state.show.fade, values }));
        if (next) moved(found, (i) => (i >= place ? i + 1 : i), (i) => (i > place ? i - 1 : i));
        return;
      }
      remember();
      const index = state.running[exec] && !state.running[exec].off ? state.running[exec].cue : cues.length - 1;
      const cue = cues[index];
      keepAfter(found, keepNext && cues[index + 1], () => {
        if (how === 'overwrite') cue.values = values;
        else for (const [fid, entries] of Object.entries(values)) cue.values[fid] = { ...cue.values[fid], ...entries };
      });
    },

    // A new number can also give it another place in the list
    editCue({ exec, cue, name, fade, no }) {
      const list = executor(exec);
      const found = list.cues[cue];
      const others = list.cues.filter((_, i) => i !== cue);
      const number = no === undefined ? found.no : cueNumber(no);
      if (number === null) return 'A cue has a number such as 2 or 1.5';
      if (no !== undefined && others.some((c) => c.no === number)) return `There is a cue ${number} already`;
      const place = no === undefined ? cue : others.filter((c) => c.no < number).length;
      if (place !== cue && state.preview?.exec === exec) return BUSY;
      remember();
      if (name !== undefined) found.name = name;
      if (fade !== undefined) found.fade = typeof fade === 'number' ? Math.max(0, fade) : { beats: Math.max(0, fade.beats) };
      if (no !== undefined && found.name === `Cue ${found.no}`) found.name = `Cue ${number}`;
      found.no = number;
      if (place === cue) return;
      list.cues.splice(cue, 1);
      list.cues.splice(place, 0, found);
      const from = (a, b) => (i) => (i === a ? b : i > a && i <= b ? i - 1 : i < a && i >= b ? i + 1 : i);
      moved(list, from(cue, place), from(place, cue));
    },
    // One of the times of a cue. For the whole cue that is its `delay`. For a kind of value `fade`, `delay`, and
    // `down` for dimmers that go down. Without a `time` it is as for the whole cue again.
    cueTime({ exec, cue, kind, what, time = null }) {
      const found = executor(exec).cues[cue];
      if (kind ? !CUE_KINDS.includes(kind) || !['fade', 'delay', ...(kind === 'dimmer' ? ['down'] : [])].includes(what) : what !== 'delay') return 'A cue has no such time';
      const value = time === null ? null : goodTime(time);
      if (time !== null && value === null) return 'That is not a time';
      remember();
      const { times = {} } = found;
      const place = kind ? times[kind] ??= {} : found;
      if (value === null) delete place[what];
      else place[what] = value;
      if (kind && !Object.keys(place).length) delete times[kind];
      if (Object.keys(times).length) found.times = times;
      else delete found.times;
      if (!hasTimes(found)) delete found.delay;
    },
    // Takes fixtures out of a cue, or one kind of value of them. What comes from the cues before shows again.
    trimCue({ exec, cue, ids, type, keepNext }) {
      if (state.preview?.exec === exec) return BUSY;
      const list = executor(exec);
      const found = list.cues[cue];
      const gone = (fid, attr) => ids.includes(+fid) && (!type || typeOf(attr) === type);
      if (!cue && Object.entries(found.values).every(([fid, entries]) => Object.keys(entries).every((attr) => gone(fid, attr)))) return 'That is all there is in it. Delete the cue instead';
      remember();
      keepAfter(list, keepNext && list.cues[cue + 1], () => dropFrom(found, gone));
    },
    // Stores everything that tracks in, so changes in the cues before it stop here. Or the other way, with
    // `on: false`: takes out what is the same as before. Neither changes the light.
    blockCue({ exec, cue, on = true }) {
      if (state.preview?.exec === exec) return BUSY;
      const list = executor(exec);
      const same = repeatsIn(list, cue);
      if (!on && !Object.keys(same).length) return 'Nothing in it is the same as before';
      remember();
      if (on) list.cues[cue].values = clone(tracked(list, cue));
      else dropFrom(list.cues[cue], (fid, attr) => !!same[fid] && attr in same[fid]);
    },
    rename({ kind, id, name }) {
      remember();
      const found = state.show[kind].find((item) => item.id === id);
      if (found) found.name = name;
    },
    remove({ kind, id }) {
      if (kind === 'executors' && state.preview?.exec === id) return BUSY;
      remember();
      if (kind === 'executors') {
        forgetCue(state.show, id);
        delete state.running[id];
        const at = state.show.executors.indexOf(executor(id));
        state.show.executors[at] = { id, name: '', cues: [], level: 100 };
        return;
      }
      if (kind === 'presets') {
        keepValuesOf(id);
        delete state.toggles[id];
      }
      const drop = () => { state.show[kind] = state.show[kind].filter((item) => item.id !== id); };
      if (kind === 'groups') regroup(drop);
      else drop();
    },
    // Puts what is on an executor somewhere else. When that is used, the two change places. What plays goes on, and
    // the timeline goes along.
    moveExec({ exec, to }) {
      const [from, other] = [executor(exec), executor(to)];
      const problem = cantPlace(from, other) ?? (other.kind && isKey(from) ? cantPlace(other, from) : undefined);
      if (problem) return problem;
      if ([exec, to].includes(state.preview?.exec)) return BUSY;
      if ([exec, to].some((id) => state.running[id]?.flash || state.running[id]?.borrowed)) return 'Let go of its button first';
      remember();
      undo.at(-1).swapped = [exec, to];
      const list = state.show.executors;
      const [here, there] = [placedOn(exec, other), placedOn(to, from)];
      list[list.indexOf(from)] = here;
      list[list.indexOf(other)] = there;
      swapRunning([exec, to]);
      swapInTimeline(state.show, exec, to);
    },
    // The same on another executor as well, with cues of its own. Never over something else.
    copyExec({ exec, to }) {
      const [from, other] = [executor(exec), executor(to)];
      const problem = cantPlace(from, other);
      if (problem) return problem;
      if (isUsed(other)) return `Executor ${to} is used. Choose an empty one`;
      remember();
      const { locked, ...copy } = placedOn(to, from);
      state.show.executors[state.show.executors.indexOf(other)] = copy;
    },
    // `keepNext`: what the next cue had from this one is stored in it
    removeCue({ exec, cue, keepNext }) {
      if (state.preview?.exec === exec) return BUSY;
      const found = executor(exec);
      if (found.cues.length < 2) return commands.remove({ kind: 'executors', id: exec });
      remember();
      keepAfter(found, keepNext && found.cues[cue + 1], () => found.cues.splice(cue, 1));
      forgetCue(state.show, exec, cue);
      const run = state.running[exec];
      if (run?.cue === cue) run.prev = null;
      const last = found.cues.length - 1;
      moved(found, (i) => Math.min(i > cue ? i - 1 : i, last), (i) => (i >= cue ? i + 1 : i));
    },

    lock({ on }) {
      if (on && state.preview) return 'Save the cue or cancel first';
      state.locked = !!on;
      state.kept = on ? { past: state.past.length, future: state.future.length } : { past: 0, future: 0 };
      countSteps();
    },

    // The last step, or everything back to and with the step `to`. redo is the same way forward.
    undo({ to } = {}) {
      return travel(to, { from: 'past', into: 'future', steps: undo, others: redo, way: 'back' });
    },
    redo({ to } = {}) {
      return travel(to, { from: 'future', into: 'past', steps: redo, others: undo, way: 'to' });
    },
  };

  // Cues and the programmer that used a preset keep its values when it is deleted.
  function keepValuesOf(id) {
    const maps = [state.programmer, state.aside, state.played, ...state.show.presets.filter((p) => p.type === 'look' && p.id !== id).map((p) => p.values), ...state.show.executors.flatMap((e) => e.cues.map((c) => c.values))];
    for (const step of stepsIn(state.show)) {
      maps.push(step.values);
      const links = Object.entries(step.any ?? {}).filter(([, entry]) => entry.p === id).map(([a]) => a);
      if (!links.length) continue;
      const { any, values } = preset(id);
      // with values per fixture in it every fixture gets its own
      if (Object.keys(values).length) for (const f of state.show.fixtures) if (!step.values[f.id] && (any || values[f.id])) step.values[f.id] = Object.fromEntries(links.filter((a) => has(f, a)).map((a) => [a, { p: id }]));
      for (const a of links) {
        const value = any && (any[a] ?? BESIDE[a]);
        if (value === undefined) delete step.any[a];
        else step.any[a] = { v: value };
      }
      if (!Object.keys(step.any).length) delete step.any;
    }
    for (const map of maps) {
      for (const [fid, entries] of Object.entries(map)) {
        for (const [attr, entry] of Object.entries(entries)) {
          if (entry?.p !== id) continue;
          const { id: gone, ...fx } = attr in FX_ATTRS ? read(entry, +fid, attr) ?? {} : {};
          const value = attr in FX_ATTRS ? (fx.shape ? clone(fx) : null) : clone(read(entry, +fid, attr) ?? null);
          entries[attr] = value === null ? null : withGroup(attr in FX_ATTRS ? { fx: value } : { v: value }, entry.g);
          // the timeline takes it away by its number later
          if (map !== state.played) continue;
          if (value === null) delete entries[attr];
          else entries[attr].of = id;
        }
      }
    }
  }

  // Values without the movement of effects: what an encoder shows and turns from.
  function baseValues() {
    const { out } = output(now(), { settled: true });
    return Object.fromEntries(raw.show.fixtures.map((f) => [f.id, out[f.id].base]));
  }

  return {
    state,
    output,
    tick,
    baseValues,
    stepsFor,
    executor,
    tracked,
    // Everything another engine needs to go on from here
    // `without` are parts of the state that are not needed. The show takes a while to copy
    snapshot: (without = []) => clone({ state: without.length ? Object.fromEntries(Object.entries(raw).filter(([key]) => !without.includes(key))) : raw, order, beat, clocks: Object.fromEntries(clocks), moves: Object.fromEntries(moves), turned }),
    restore(from) {
      for (const [key, value] of Object.entries(from.state)) state[key] = value;
      kept.clear();
      undo.length = redo.length = 0; // those are at the other end
      ({ order, beat, turned = null } = from);
      for (const [mine, theirs] of [[clocks, from.clocks], [moves, from.moves]]) {
        mine.clear();
        for (const [key, value] of Object.entries(theirs)) mine.set(key, value);
      }
      last = now();
    },
    beat: () => beat,
    // Goes in step with another engine's beat
    follow(theirs) {
      const by = theirs - beat;
      beat = theirs;
      for (const clock of clocks.values()) if (clock.beats) clock.rounds += (by / clock.beats) * clock.speed * speedAt(raw.speed);
    },
    run(command, args = {}) {
      if (!commands[command]) throw new Error(`unknown command ${command}`);
      const no = raw.stepNo;
      changing += 1;
      try {
        const locked = refusal(raw, command, args);
        if (locked) return locked;
        const { problem, args: known } = withoutGone(raw, command, args);
        return problem ?? commands[command](known);
      } finally {
        changing -= 1;
        kept.clear();
        if (raw.stepNo > no) for (const one of state.past) if (!one.text) one.text = stepText(command, args, peek(undo.at(-1)), raw);
      }
    },
  };
}
