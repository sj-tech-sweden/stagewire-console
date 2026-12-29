// Parked fixtures keep sending what they sent when they were parked, whatever plays, until they are let go of.
// It is part of the show, so a new start and the next time the file is opened still have it.
//
// show.parked: fixture id -> kind of value -> { attribute: value, pixels }. What is kept is what went to the lights,
// with effects and the master in it, so the dimmer is the level that came out.

import { ATTRS, has } from './rig.js';

export const PARKS = { dimmer: 'Dimmer', colour: 'Colour', position: 'Position', gobo: 'Gobo', beam: 'Beam' };
const COLOUR = ['r', 'g', 'b'];
const NOTHING = {};
const round = (value) => Math.round(value * 100) / 100;

export const parkedIn = (show) => show.parked ?? NOTHING;
export const countParked = (show) => Object.keys(parkedIn(show)).length;
// The ones that stay lit in a blackout
export const litParked = (show) => Object.values(parkedIn(show)).filter((kinds) => kinds.dimmer?.dim > 0 || kinds.dimmer?.pixels?.some((v) => v > 0)).length;

// What a fixture sends now, for the kinds that it has. `o` is what the engine puts out for it.
export function nowOf(fixture, o, kinds) {
  const out = {};
  for (const kind of kinds) {
    const values = {};
    for (const attr of Object.keys(ATTRS)) {
      const value = attr === 'dim' ? o.level : o[attr];
      if (ATTRS[attr].type === kind && has(fixture, attr) && value !== undefined) values[attr] = round(value);
    }
    if (!Object.keys(values).length) continue;
    if (o.pixels && kind === 'dimmer') values.pixels = o.pixels.map((p) => round(p.level));
    if (o.pixels && kind === 'colour' && 'r' in values) values.pixels = o.pixels.map((p) => COLOUR.map((c) => round(p[c])));
    out[kind] = values;
  }
  return out;
}

// Everything but the light goes in before a colour wheel is worked out
export function holdValues(o, kinds) {
  for (const [kind, { pixels, ...values }] of Object.entries(kinds)) {
    if (kind === 'dimmer') continue;
    Object.assign(o, values);
    if (kind === 'colour' && 'r' in values) {
      o.pixels?.forEach((part, i) => COLOUR.forEach((c, k) => { part[c] = pixels?.[i]?.[k] ?? values[c]; }));
    }
  }
}
// and the light at the very end, after the master and blackout
export function holdLight(o, { dimmer }) {
  if (!dimmer) return;
  const { pixels, ...values } = dimmer;
  Object.assign(o, values);
  if (!('dim' in values)) return;
  o.level = values.dim;
  o.pixels?.forEach((part, i) => { part.dim = part.level = pixels?.[i] ?? values.dim; });
}

export function parkCommands({ state, remember, sent }) {
  const get = (id) => state.show.fixtures.find((f) => f.id === id);
  return {
    // Fixtures, or the selected ones, stay as they are now: one kind of value, or all of them
    park({ ids = state.selection, type } = {}) {
      if (type && !Object.hasOwn(PARKS, type)) return 'That can\'t be parked';
      const list = ids.map(get).filter(Boolean);
      if (!list.length) return 'Select fixtures first';
      const out = sent();
      const found = list.map((f) => [f.id, nowOf(f, out[f.id], type ? [type] : Object.keys(PARKS))]).filter(([, kinds]) => Object.keys(kinds).length);
      if (!found.length) return "These fixtures don't have that";
      remember();
      state.show.parked ??= {};
      for (const [id, kinds] of found) state.show.parked[id] = { ...state.show.parked[id], ...kinds };
    },
    unpark({ ids = state.selection, type, all } = {}) {
      const parked = parkedIn(state.show);
      if (!all && !ids.length) return 'Select fixtures first';
      const list = (all ? Object.keys(parked) : ids).filter((id) => parked[id] && (!type || parked[id][type]));
      if (!list.length) return all ? 'Nothing is parked' : 'These are not parked';
      remember();
      for (const id of list) {
        if (type) delete parked[id][type];
        if (!type || !Object.keys(parked[id]).length) delete parked[id];
      }
    },
  };
}
