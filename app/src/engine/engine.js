// The console's own layer: programmer, presets as links, tracking cues, executors where the latest
// one wins, and effects. It runs in the browser for now, so the screen can be tried without lights.
// The same rules move into the C++ engine on top of QLC+, and the screen keeps talking to it through
// `run(command, args)` and `output()`.

import { ATTRS, FX, FX_ATTRS, has, typeOf } from './rig.js';
import { patchCommands } from './patch.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const PAGE_SIZE = 8;
const UNDO_STEPS = 40;

export function createEngine(show, { now = () => performance.now() / 1000, wrap = (state) => state } = {}) {
  // `raw` is for reading many times a second, `state` for changes the screen has to notice.
  const raw = {
    show,
    selection: [], // fixture ids, in the order they were picked
    programmer: {}, // fixture id -> attribute -> entry
    running: {}, // executor id -> { cue, prev, start, fade, order, off, flash }
    master: 100,
    blackout: false,
    bpm: 120,
    canUndo: false,
  };
  const state = wrap(raw);
  const undo = [];
  let order = 0;
  let beat = 0;
  let last = now();
  let tapped = [];

  // ── Look things up ──
  const fixture = (id) => state.show.fixtures.find((f) => f.id === id);
  const preset = (id) => state.show.presets.find((p) => p.id === id);
  const executor = (id) => state.show.executors.find((e) => e.id === id);
  const selected = () => state.selection.map(fixture).filter(Boolean);

  // An entry is { v } for a value, { p } for a link to a preset, { fx } for an effect, or null for
  // "nothing from here on". A link is read when it is used, so a changed preset changes every cue.
  function read(entry, fixtureId, attr) {
    if (!entry) return undefined;
    if (entry.p) {
      const found = raw.show.presets.find((p) => p.id === entry.p);
      return found?.values[fixtureId]?.[attr] ?? found?.any?.[attr];
    }
    return entry.fx ?? entry.v;
  }

  // What a cue looks like with everything that tracks in from the cues before it.
  function tracked(exec, cueIndex) {
    const out = {};
    for (const cue of exec.cues.slice(0, cueIndex + 1)) {
      for (const [id, entries] of Object.entries(cue.values)) out[id] = { ...out[id], ...entries };
    }
    return out;
  }

  // ── Output ──
  function mix(attr, from, to, t) {
    if (attr in FX_ATTRS) {
      if (to) return { ...to, amount: (to.amount ?? 1) * t };
      return from && t < 1 ? { ...from, amount: (from.amount ?? 1) * (1 - t) } : undefined;
    }
    if (ATTRS[attr].snap) return to;
    return from + (to - from) * t;
  }

  function output(at = now()) {
    const out = {};
    const source = {};
    for (const f of raw.show.fixtures) {
      out[f.id] = {};
      source[f.id] = {};
      for (const attr of f.attrs) out[f.id][attr] = ATTRS[attr].def;
    }

    const runs = Object.entries(raw.running).sort((a, b) => a[1].order - b[1].order);
    for (const [id, run] of runs) {
      const exec = raw.show.executors.find((e) => e.id === +id);
      if (!exec) continue;
      const level = run.flash ? 1 : exec.level / 100;
      const t = run.fade > 0 ? clamp((at - run.start) / run.fade, 0, 1) : 1;
      const target = run.off ? {} : tracked(exec, run.cue);
      const before = run.prev ?? {};
      const scale = (attr, value) => {
        if (value === undefined) return value;
        if (attr === 'dim') return value * level;
        return attr in FX_ATTRS ? { ...value, amount: level } : value;
      };
      for (const f of raw.show.fixtures) {
        const a = before[f.id] ?? {};
        const b = target[f.id] ?? {};
        for (const attr of new Set([...Object.keys(a), ...Object.keys(b)])) {
          if (!has(f, attr)) continue;
          const under = out[f.id][attr];
          const to = scale(attr, read(b[attr], f.id, attr)) ?? under;
          const from = scale(attr, read(a[attr], f.id, attr)) ?? under;
          out[f.id][attr] = mix(attr, from, to, t);
          source[f.id][attr] = 'cue';
        }
      }
    }

    for (const [id, entries] of Object.entries(raw.programmer)) {
      for (const [attr, entry] of Object.entries(entries)) {
        const value = read(entry, +id, attr);
        if (!out[id]) continue;
        source[id][attr] = 'programmer';
        if (value !== undefined) out[id][attr] = value;
        else if (attr in FX_ATTRS) out[id][attr] = undefined;
      }
    }

    for (const f of raw.show.fixtures) {
      out[f.id].base = { ...out[f.id] };
      applyEffects(out[f.id]);
      out[f.id].level = raw.blackout ? 0 : (out[f.id].dim * raw.master) / 100;
    }
    return { out, source };
  }

  function applyEffects(o) {
    const phase = (fx) => (((beat * fx.rate) / 4 - (fx.i / fx.n) * fx.spread) % 1 + 1) % 1;
    if (o.fxDim) {
      const p = phase(o.fxDim);
      const wave = o.fxDim.shape === 'chase' ? (p < Math.max(0.12, 1 / o.fxDim.n) ? 1 : 0) : 0.5 + 0.5 * Math.cos(p * 2 * Math.PI);
      const depth = (o.fxDim.size / 100) * (o.fxDim.amount ?? 1);
      o.dim *= 1 - depth + depth * wave;
    }
    if (o.fxPos) {
      const p = phase(o.fxPos) * 2 * Math.PI;
      const size = o.fxPos.size * (o.fxPos.amount ?? 1);
      o.pan += Math.sin(p) * size * (o.fxPos.shape === 'circle' ? 0.8 : 1);
      if (o.fxPos.shape === 'circle') o.tilt += Math.cos(p) * size * 0.35;
    }
    if (o.fxCol) {
      const p = phase(o.fxCol);
      const depth = (o.fxCol.size / 100) * (o.fxCol.amount ?? 1);
      ['r', 'g', 'b'].forEach((c, i) => {
        const h = (p * 6 + [0, 4, 2][i]) % 6;
        const hue = 255 * clamp(Math.abs(h - 3) - 1, 0, 1);
        o[c] = o[c] * (1 - depth) + hue * depth;
      });
    }
  }

  // Moves the effect clock on and drops executors that have finished fading out.
  function tick(at = now()) {
    beat += (Math.min(at - last, 0.5) * state.bpm) / 60;
    last = at;
    for (const [id, run] of Object.entries(state.running)) {
      if (run.off && at >= run.start + run.fade) delete state.running[id];
    }
  }

  // ── Change things ──
  function remember() {
    undo.push(clone({ show: state.show, selection: state.selection, programmer: state.programmer }));
    if (undo.length > UNDO_STEPS) undo.shift();
    state.canUndo = true;
  }

  function put(id, attr, entry) {
    if (!state.programmer[id]) state.programmer[id] = {};
    state.programmer[id][attr] = entry;
  }

  function start(id, cue, fade) {
    const exec = executor(id);
    if (!exec?.cues.length) return;
    const run = state.running[id];
    state.running[id] = {
      cue,
      prev: run && !run.off ? tracked(exec, run.cue) : null,
      start: now(),
      fade: fade ?? exec.cues[cue].fade,
      // a running list keeps its place, one that starts goes on top
      order: run && !run.off ? run.order : ++order,
      off: false,
      flash: false,
    };
  }

  function stop(id, fade = 1) {
    const run = state.running[id];
    const exec = executor(id);
    if (!run || run.off || !exec) return;
    state.running[id] = { ...run, prev: tracked(exec, run.cue), start: now(), fade, off: true, flash: false };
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

  const nextId = (list) => Math.max(0, ...list.map((item) => item.id)) + 1;

  const commands = {
    ...patchCommands({ state, remember }),

    // Another show takes over: a new one, or one from a file. Undo brings the old one back.
    openShow({ show: next }) {
      remember();
      for (const id of Object.keys(state.running)) delete state.running[id];
      state.show = next;
      state.selection = [];
      state.programmer = {};
    },
    nameShow({ name }) {
      if (!name.trim()) return 'A show needs a name';
      remember();
      state.show.name = name.trim();
    },

    select({ ids, mode = 'toggle' }) {
      const known = ids.filter(fixture);
      if (mode === 'only') state.selection = [...known];
      else if (mode === 'add') state.selection = [...new Set([...state.selection, ...known])];
      else if (mode === 'invert') state.selection = known.filter((id) => !state.selection.includes(id));
      else if (mode === 'remove') state.selection = state.selection.filter((id) => !known.includes(id));
      else {
        const all = known.every((id) => state.selection.includes(id));
        commands.select({ ids: known, mode: all ? 'remove' : 'add' });
      }
    },

    set({ attr, value, quiet }) {
      if (!quiet) remember();
      for (const f of selected()) if (has(f, attr)) put(f.id, attr, { v: clamp(value, ATTRS[attr].min, ATTRS[attr].max) });
    },

    // Turn an encoder: every selected fixture moves by the same amount from where it is.
    nudge({ attr, by }) {
      const { min, max } = ATTRS[attr];
      const base = baseValues();
      for (const f of selected()) if (has(f, attr)) put(f.id, attr, { v: clamp(Math.round((base[f.id][attr] + by) * 10) / 10, min, max) });
    },

    preset({ id }) {
      const found = preset(id);
      if (!found) return;
      remember();
      for (const f of selected()) {
        const values = found.values[f.id] ?? found.any ?? {};
        for (const attr of Object.keys(values)) if (has(f, attr)) put(f.id, attr, { p: id });
      }
    },

    effect({ shape, size, rate, spread }) {
      const attr = FX[shape].attr;
      const able = selected().filter((f) => has(f, attr));
      if (!able.length) return;
      remember();
      able.forEach((f, i) => put(f.id, attr, {
        fx: { shape, size: size ?? (attr === 'fxPos' ? 25 : 100), rate: rate ?? 1, spread: spread ?? 1, i, n: able.length },
      }));
    },

    // Size, speed or spread of the effects the selected fixtures run now.
    effectNudge({ key, by, min, max }) {
      const base = baseValues();
      for (const f of selected()) {
        for (const attr of Object.keys(FX_ATTRS)) {
          const fx = base[f.id][attr];
          if (!fx) continue;
          const { amount, ...rest } = fx;
          put(f.id, attr, { fx: { ...rest, [key]: clamp(Math.round((fx[key] + by) * 100) / 100, min, max) } });
        }
      }
    },

    effectOff() {
      remember();
      for (const f of selected()) for (const attr of Object.keys(FX_ATTRS)) if (has(f, attr)) put(f.id, attr, null);
    },

    // First press lets go of the selection, the next one of the values.
    clear() {
      if (state.selection.length) state.selection = [];
      else if (Object.keys(state.programmer).length) {
        remember();
        state.programmer = {};
      }
    },

    clearAll() {
      remember();
      state.selection = [];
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
    goto({ exec, cue }) { start(exec, cue); },
    off({ exec, fade }) { stop(exec, fade); },
    allOff() { for (const id of Object.keys(state.running)) stop(+id, 1); },

    flash({ exec, down }) {
      const run = state.running[exec];
      if (down) {
        if (run && !run.off) Object.assign(run, { flash: true });
        else {
          start(exec, 0, 0);
          if (state.running[exec]) Object.assign(state.running[exec], { flash: true, borrowed: true });
        }
      } else if (run?.flash) {
        if (run.borrowed) delete state.running[exec];
        else run.flash = false;
      }
    },

    // A fader that leaves zero starts its executor, and one that reaches zero stops it.
    level({ exec, value }) {
      const found = executor(exec);
      if (!found?.cues.length) return;
      const before = found.level;
      found.level = clamp(value, 0, 100);
      const run = state.running[exec];
      if (before === 0 && found.level > 0 && (!run || run.off)) start(exec, 0, 0);
      if (found.level === 0 && run && !run.off) stop(exec, 0);
    },

    master({ value }) { state.master = clamp(value, 0, 100); },
    blackout() { state.blackout = !state.blackout; },
    bpm({ value }) { state.bpm = clamp(Math.round(value), 30, 240); },
    tap() {
      const at = now();
      tapped = [...tapped.filter((t) => at - t < 6), at].slice(-6);
      if (tapped.length > 1 && at - tapped.at(-2) > 2) tapped = [at];
      if (tapped.length > 1) commands.bpm({ value: (60 * (tapped.length - 1)) / (at - tapped[0]) });
      beat = Math.round(beat);
    },

    storeGroup({ id, name }) {
      if (!state.selection.length) return 'Select fixtures first';
      remember();
      const found = state.show.groups.find((g) => g.id === id);
      if (found) found.fixtures = [...state.selection];
      else state.show.groups.push({ id: nextId(state.show.groups), name: name || 'New group', fixtures: [...state.selection] });
    },

    // A preset keeps one value per fixture. When all are the same, any fixture can use it.
    storePreset({ id, type, name }) {
      const picked = held(type);
      const values = {};
      const base = baseValues();
      for (const [fid, entries] of Object.entries(picked)) {
        // colour and position are stored whole, also when only one part was turned
        const whole = ['colour', 'position'].includes(type) ? Object.keys(ATTRS).filter((a) => ATTRS[a].type === type) : Object.keys(entries);
        for (const attr of whole) {
          const value = base[fid][attr];
          if (value === undefined) continue;
          const { amount, ...fx } = attr in FX_ATTRS ? value : {};
          (values[fid] ??= {})[attr] = attr in FX_ATTRS ? fx : value;
        }
      }
      const all = Object.values(values);
      if (!all.length) return 'Change something of this kind first';
      remember();
      const same = type !== 'position' && type !== 'effect' && all.every((v) => JSON.stringify(v) === JSON.stringify(all[0]));
      const found = preset(id);
      if (found) {
        if (same) Object.assign(found, { any: { ...found.any, ...all[0] }, values: {} });
        else for (const [fid, entries] of Object.entries(values)) found.values[fid] = { ...found.values[fid], ...entries };
        return;
      }
      state.show.presets.push({ id: nextId(state.show.presets), type, name: name || 'New preset', values: same ? {} : values, ...(same ? { any: all[0] } : {}) });
    },

    // how: 'new' adds a cue at the end, 'merge' adds to the current cue, 'overwrite' replaces it.
    storeCue({ exec, how = 'new', name, keepNext }) {
      const values = held();
      if (!Object.keys(values).length) return 'The programmer is empty';
      remember();
      const found = executor(exec);
      const index = state.running[exec] && !state.running[exec].off ? state.running[exec].cue : found.cues.length - 1;
      if (!found.cues.length || how === 'new') {
        const no = Math.floor(found.cues.at(-1)?.no ?? 0) + 1;
        if (!found.cues.length) Object.assign(found, { name: name || `Executor ${found.id}`, level: 100 });
        found.cues.push({ no, name: `Cue ${no}`, fade: state.show.fade, values });
        return;
      }
      const cue = found.cues[index];
      const next = found.cues[index + 1];
      if (keepNext && next) {
        // cue only: the next cue gets the values as they were, so the change ends here
        const was = tracked(found, index);
        for (const [fid, entries] of Object.entries(values)) {
          for (const attr of Object.keys(entries)) {
            if (next.values[fid] && attr in next.values[fid]) continue;
            (next.values[fid] ??= {})[attr] = clone(was[fid]?.[attr] ?? null);
          }
        }
      }
      if (how === 'overwrite') cue.values = values;
      else for (const [fid, entries] of Object.entries(values)) cue.values[fid] = { ...cue.values[fid], ...entries };
    },

    editCue({ exec, cue, name, fade }) {
      remember();
      const found = executor(exec).cues[cue];
      if (name !== undefined) found.name = name;
      if (fade !== undefined) found.fade = Math.max(0, fade);
    },
    rename({ kind, id, name }) {
      remember();
      const found = state.show[kind].find((item) => item.id === id);
      if (found) found.name = name;
    },
    remove({ kind, id }) {
      remember();
      if (kind === 'executors') {
        delete state.running[id];
        Object.assign(executor(id), { name: '', cues: [], level: 100 });
        return;
      }
      if (kind === 'presets') keepValuesOf(id);
      state.show[kind] = state.show[kind].filter((item) => item.id !== id);
    },
    removeCue({ exec, cue }) {
      const found = executor(exec);
      if (found.cues.length < 2) return commands.remove({ kind: 'executors', id: exec });
      remember();
      found.cues.splice(cue, 1);
      const run = state.running[exec];
      if (run) Object.assign(run, { cue: Math.min(run.cue, found.cues.length - 1), prev: null });
    },

    undo() {
      const step = undo.pop();
      state.canUndo = undo.length > 0;
      if (!step) return;
      Object.assign(state, step);
      for (const [id, run] of Object.entries(state.running)) {
        const count = executor(+id)?.cues.length ?? 0;
        if (!count) delete state.running[id];
        else run.cue = Math.min(run.cue, count - 1);
      }
    },
  };

  // Cues and the programmer that used a preset keep its values when it is deleted.
  function keepValuesOf(id) {
    const maps = [state.programmer, ...state.show.executors.flatMap((e) => e.cues.map((c) => c.values))];
    for (const map of maps) {
      for (const [fid, entries] of Object.entries(map)) {
        for (const [attr, entry] of Object.entries(entries)) {
          if (entry?.p !== id) continue;
          const value = clone(read(entry, +fid, attr) ?? null);
          entries[attr] = value === null ? null : attr in FX_ATTRS ? { fx: value } : { v: value };
        }
      }
    }
  }

  // Values without the movement of effects: what an encoder shows and turns from.
  function baseValues() {
    const { out } = output();
    return Object.fromEntries(raw.show.fixtures.map((f) => [f.id, out[f.id].base]));
  }

  return {
    state,
    output,
    tick,
    baseValues,
    executor,
    tracked,
    run(command, args = {}) {
      if (!commands[command]) throw new Error(`unknown command ${command}`);
      return commands[command](args);
    },
  };
}
