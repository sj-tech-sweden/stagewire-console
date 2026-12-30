// The patch: which fixture is which type, on what address, and where it hangs. No StageWire job is
// needed. A type is { id, maker, model, mode, channels: [[name, role, how], ...], pixels, range } and is kept in the show,
// so a show file has everything it needs.

import { countCells, LIGHT, tidyCells } from './cells.js';
import { about, AUTO, channelOf, tidyHow } from './channels.js';
import { stepsIn } from './effects.js';
import { ATTRS } from './rig.js';

export const UNIVERSE = 512;
export const TRY_FOR = 6; // seconds that levels from the fixture editor stay without being asked for again
export const MAX_UNIVERSE = 63999; // what sACN allows

// What a channel does. The ones without a role are turned as they are, see channels.js.
export const ROLES = {
  dim: 'Dimmer', dimFine: 'Dimmer fine', strobe: 'Strobe or shutter',
  pan: 'Pan', panFine: 'Pan fine', tilt: 'Tilt', tiltFine: 'Tilt fine',
  r: 'Red', g: 'Green', b: 'Blue', w: 'White', a: 'Amber', uv: 'UV', lime: 'Lime', indigo: 'Indigo',
  c: 'Cyan', m: 'Magenta', y: 'Yellow', wheel: 'Colour wheel', gobo: 'Gobo wheel', zoom: 'Zoom',
  focus: 'Focus', prism: 'Prism', '': 'Something else',
  rFine: 'Red fine', gFine: 'Green fine', bFine: 'Blue fine', wFine: 'White fine', aFine: 'Amber fine', uvFine: 'UV fine', limeFine: 'Lime fine', indigoFine: 'Indigo fine',
  cFine: 'Cyan fine', mFine: 'Magenta fine', yFine: 'Yellow fine', zoomFine: 'Zoom fine', focusFine: 'Focus fine',
};

// What fixtures hang on. x is the middle, metres as in rig.js. A tower stands up: its z is the top.
// The floor is always there. A show has its own list, and these are the ones to start from.
export const PLACES = [
  { name: 'Back truss', x: 0, y: -2, z: 4.6, length: 10.4 },
  { name: 'Middle truss', x: 0, y: -1.5, z: 3.3, length: 8.4 },
  { name: 'Low truss', x: 0, y: -2.2, z: 2.1, length: 9 },
  { name: 'Front truss', x: 0, y: 4, z: 5.8, length: 7.2 },
];
export const FLOOR = { id: 0, name: 'Floor', x: 0, y: -2.4, z: 0.2, length: 9.6 };
export const STAGE = { width: 12, height: 6.5 }; // how much of it the picture shows
export const LIMITS = { width: [4, 40], height: [3, 15], y: [-20, 20], length: [0.5, 40] };
export const standardStage = (names = ['Back truss', 'Front truss']) => ({
  ...STAGE, trusses: PLACES.filter((p) => names.includes(p.name)).map((p, i) => ({ id: i + 1, tower: false, ...p })),
});
export const placesIn = (show) => [...show.stage.trusses, FLOOR];

const near = (a, b, by) => Math.abs(a - b) <= by;
// Is this point, seen from the audience, on it?
const isOn = (place, [x, , z]) => (place.tower ? near(x, place.x, 0.3) && z <= place.z + 0.2 && z > 0.4
  : near(z, place.z, 0.25) && near(x, place.x, place.length / 2 + 0.2));

// The values the console can control on a type. LEDs without a dimmer channel get one from the console,
// and a colour wheel whose colours are known takes colours like any other fixture.
export function attrsOf(channels) {
  const has = (role) => channels.some(([, r]) => r === role);
  const { mixes, slots, extras } = about(channels);
  const colour = mixes || slots;
  const can = {
    dim: has('dim') || LIGHT.some(has), strobe: has('strobe'), pan: has('pan'), tilt: has('tilt'),
    r: colour, g: colour, b: colour, gobo: has('gobo'), zoom: has('zoom'),
    uv: mixes && has('uv'), wheel: has('wheel'), focus: has('focus'), prism: has('prism'), ...Object.fromEntries(extras.map((_, i) => [`x${i + 1}`, true])),
  };
  return Object.keys(ATTRS).filter((attr) => can[attr]);
}
// How many parts of it light up by themselves, as on an LED bar. QLC+'s library says so for most types.
// For the others it is how often the colours come back in the channel list.
export function pixelsOf({ channels, pixels, cells }) {
  if (cells) return countCells({ channels, cells });
  const count = (role) => channels.filter(([, r]) => r === role).length;
  return pixels ?? Math.max(1, Math.min(...['r', 'g', 'b'].map(count)), Math.min(...['c', 'm', 'y'].map(count)));
}
// The places of the channels that nothing turns: more unknown ones than there are encoders for
export const leftAlone = (channels) => channels.flatMap(([, role], i) => (role === '' && !about(channels).extras.includes(i) ? [i] : []));

// How the stage picture draws it
export function kindOf(attrs, [, y, z]) {
  if (attrs.includes('pan')) return 'head';
  return z < 1 ? 'floor' : y > 2 ? 'front' : 'par';
}

const readChannel = ([name, role, how]) => {
  const next = tidyHow(role, how);
  return [name, role, ...(next === null ? [] : [next])];
};
// A type as it is kept in the show
export const readType = ({ maker = '', model, mode = '', channels, own = false, range, pixels, grid, cells }) => ({
  maker: maker.trim(), model: model.trim(), mode: mode.trim(), own, ...(range ? { range } : {}),
  ...tidyCells({ channels: channels.map(readChannel), pixels: pixelsOf({ channels, pixels, cells }), grid, cells }),
});

// What is wrong with a type, or nothing
export function badType(type) {
  if (!type?.model?.trim()) return 'The type needs a name';
  if (!type.channels?.length) return 'The type needs at least one channel';
  if (type.channels.length > UNIVERSE) return `A type can have 512 channels at most, and this one has ${type.channels.length}`;
  if (type.cells && type.cells.length !== type.channels.length) return 'The cells do not fit the channels';
  if (type.grid && type.grid.cols * type.grid.rows !== pixelsOf(type)) return `${type.grid.cols} by ${type.grid.rows} is ${type.grid.cols * type.grid.rows} cells, but ${pixelsOf(type)} of them have light`;
  return '';
}

export function typeName(type) {
  if (!type) return 'No type';
  return type.maker && !type.model.startsWith(type.maker) ? `${type.maker} ${type.model}` : type.model;
}
export const typeIn = (show, fixture) => show.types?.find((t) => t.id === fixture.type);
export const sizeOf = (show, fixture) => typeIn(show, fixture)?.channels.length ?? 0;
export const addressText = (fixture) => (fixture.address ? `${fixture.universe}.${String(fixture.address).padStart(3, '0')}` : 'Not patched');

// The channels that every patched fixture listens to
export const ranges = (show, without = []) => show.fixtures
  .filter((f) => f.address && !without.includes(f.id))
  .map((f) => ({ id: f.id, universe: f.universe, from: f.address, to: f.address + Math.max(1, sizeOf(show, f)) - 1 }));

// Fixture id -> the others that listen to some of the same channels. Two that are meant to do the
// same can share an address, so this is a warning and nothing is refused.
export function clashes(show) {
  const out = new Map();
  const all = ranges(show).sort((a, b) => a.universe - b.universe || a.from - b.from);
  all.forEach((a, i) => {
    for (const b of all.slice(i + 1)) {
      if (b.universe !== a.universe || b.from > a.to) break;
      out.set(a.id, [...(out.get(a.id) ?? []), b.id]);
      out.set(b.id, [...(out.get(b.id) ?? []), a.id]);
    }
  });
  return out;
}

// Universe -> how many of its channels are used
export function usage(show) {
  const out = new Map();
  for (const r of ranges(show)) {
    if (!out.has(r.universe)) out.set(r.universe, new Set());
    for (let c = r.from; c <= r.to; c++) out.get(r.universe).add(c);
  }
  return [...out].sort((a, b) => a[0] - b[0]).map(([universe, used]) => ({ universe, used: used.size }));
}

// The first place with room for `count` fixtures of `size` channels in a row, from this universe on.
export function freeAddress(show, size, count = 1, universe = 1) {
  const all = ranges(show);
  const need = Math.min(size * count, Math.floor(UNIVERSE / size) * size);
  for (let u = universe; ; u++) {
    let at = 1;
    for (const r of all.filter((x) => x.universe === u).sort((a, b) => a.from - b.from)) {
      if (r.from - at >= need) break;
      at = Math.max(at, r.to + 1);
    }
    if (at + need - 1 <= UNIVERSE) return { universe: u, address: at };
  }
}

// Addresses in a row. One that does not fit in the universe starts the next one.
export function inARow({ universe, address }, sizes) {
  return sizes.map((size) => {
    if (address + size - 1 > UNIVERSE) [universe, address] = [universe + 1, 1];
    const found = { universe, address };
    address += size;
    return found;
  });
}

// Fixture id -> how many channels it has after patchType, typesSave or typesReset with these arguments
export function sizesAfter(show, { ids, type, types = [] }) {
  const out = new Map();
  for (const f of show.fixtures) {
    const next = ids ? ids.includes(f.id) && type : types.find((t) => (t.id && t.id === f.type) || t.takes?.includes(f.type));
    if (next) out.set(f.id, next.channels.length);
  }
  return out;
}

// Where fixtures can go that don't fit any more with those sizes: they would go past the end of the universe, or
// listen to channels of another one that they didn't share before. Nothing is changed.
export function suggestAddresses(show, sizes) {
  const now = ranges(show).map((r) => ({ ...r, to: r.from + (sizes.get(r.id) ?? r.to - r.from + 1) - 1 }));
  return findRoom(show, now, movedSince(ranges(show), now), sharedIn(show));
}
// Those that listen to channels that they didn't listen to before
export function movedSince(before, now) {
  const old = new Map(before.map((r) => [r.id, r]));
  return new Set(now.filter((r) => {
    const was = old.get(r.id);
    return !was || r.universe !== was.universe || r.from < was.from || r.to > was.to;
  }).map((r) => r.id));
}
// Which ones share channels, as a test for two ids
export function sharedIn(show) {
  const all = clashes(show);
  return (a, b) => !!all.get(a)?.includes(b);
}

// `now` is where every fixture is, `movers` the ids that can get another address, and `shared` says of two whether they shared
// channels already. `moves` are { id, name, size, from, to }, `sharing` the ids that share channels when nothing moves,
// and `must` is true when that is no choice.
export function findRoom(show, now, movers, shared) {
  const meet = (a, b) => a.universe === b.universe && a.from <= b.to && b.from <= a.to;
  // Two on the same address with as many channels, or that come there together, are meant to do the same. This is about
  // where they are now, not about where one of them goes
  const here = new Map(now.map((r) => [r.id, r]));
  const alike = (a, b) => {
    const [one, two] = [here.get(a.id), here.get(b.id)];
    return one.universe === two.universe && one.from === two.from && (one.to === two.to || (movers.has(a.id) && movers.has(b.id)));
  };
  const clash = (a, b) => meet(a, b) && !shared(a.id, b.id) && !alike(a, b);

  // Those on the same address are meant to do the same, and stay together
  const units = new Map();
  now.forEach((r) => {
    if (!movers.has(r.id)) return;
    const key = `${r.universe}.${r.from}`;
    const unit = units.get(key);
    if (unit) unit.push(r);
    else units.set(key, [r]);
  });
  const all = [...units.values()].sort((x, y) => x[0].universe - y[0].universe || x[0].from - y[0].from);
  const wrong = (unit) => unit.some((r) => r.to > UNIVERSE || now.some((o) => o !== r && clash(r, o)));
  // What fits stays where it is
  const taken = now.filter((r) => !movers.has(r.id));
  for (const unit of all) if (!wrong(unit)) taken.push(...unit);
  const moves = [];
  // Of a row that doesn't fit the first one can stay, and the others come after it
  for (const unit of all.filter(wrong)) {
    const [{ universe, from }] = unit;
    const size = Math.max(...unit.map((r) => r.to - r.from + 1));
    if (size > UNIVERSE) return { moves: [], sharing: [], must: true };
    const stays = unit.every((r) => r.to <= UNIVERSE && !taken.some((o) => clash(r, o)));
    const to = stays ? { universe, address: from } : freeFrom(taken, size, universe, from);
    if (!to) return { moves: [], sharing: [], must: true };
    for (const r of unit) {
      taken.push({ id: r.id, universe: to.universe, from: to.address, to: to.address + r.to - r.from });
      if (!stays) moves.push({ id: r.id, name: show.fixtures.find((f) => f.id === r.id).name, size: r.to - r.from + 1, from: { universe, address: from }, to });
    }
  }
  return { moves, sharing: now.filter((r) => now.some((o) => o !== r && clash(r, o))).map((r) => r.id), must: now.some((r) => r.to > UNIVERSE) };
}
// The first room for this many channels from here on, then earlier in the same universe, then in the next ones
function freeFrom(taken, size, universe, address) {
  for (let u = universe; u <= MAX_UNIVERSE; u++) {
    const there = taken.filter((r) => r.universe === u).sort((a, b) => a.from - b.from);
    for (const start of u === universe ? [address, 1] : [1]) {
      let at = start;
      for (const r of there) if (r.to >= at && r.from < at + size) at = r.to + 1;
      if (at + size - 1 <= UNIVERSE) return { universe: u, address: at };
    }
  }
  return null;
}

export function freeNumber(show, count = 1) {
  const taken = new Set(show.fixtures.map((f) => f.id));
  const last = Math.max(0, ...taken);
  for (let id = 1; id <= last; id++) if (Array.from({ length: count }, (_, i) => id + i).every((n) => !taken.has(n))) return id;
  return last + 1;
}

// Spread over the place, and between what already hangs there. On a tower that is from top to bottom.
export function spread(show, place, count) {
  const round = (value) => Math.round(value * 10) / 10;
  const [axis, from, to] = place.tower ? [2, Math.min(0.6, place.z), place.z] : [0, place.x - place.length / 2, place.x + place.length / 2];
  const middle = (from + to) / 2;
  const room = Math.max(0, (to - from) / 2 - (place.tower ? 0 : 0.6));
  const taken = show.fixtures.filter((f) => f.place === place.name).map((f) => f.pos[axis]);
  const reach = Math.min(room, count * (place.tower ? 0.5 : 0.9));
  const row = Array.from({ length: count }, (_, i) => (count < 2 ? middle : middle - reach + (2 * reach * i) / (count - 1)));
  const free = (move) => row.every((at) => at + move >= from && at + move <= to && taken.every((t) => Math.abs(t - at - move) > 0.45));
  const move = [0, 0.3, -0.3, 0.5, -0.5, 0.7, -0.7, 1, -1, 1.5, -1.5, 2, -2, 3, -3, 4, -4, 5, -5].find(free) ?? 0;
  const at = row.map((one) => round(one + move));
  return place.tower ? at.reverse().map((z) => [place.x, place.y, z]) : at.map((x) => [x, place.y, place.z]);
}

// The commands that change the patch. Each one answers with a text when it could not do it.
export function patchCommands({ state, remember, takeRig, rememberGone, now, regroup }) {
  const get = (id) => state.show.fixtures.find((f) => f.id === id);
  const sort = () => state.show.fixtures.sort((a, b) => a.id - b.id);

  // What is wrong with these types, also for the fixtures that use them now
  function badTypes(types, at) {
    const problem = types.map(badType).find(Boolean);
    if (problem) return problem;
    for (const type of types) {
      const past = pastEnd(state.show.fixtures.filter((f) => type.id && f.type === type.id), type, at);
      if (past) return past;
    }
    return '';
  }
  // Fixtures that get another type can get another address with it, in one step: `at` is [{ id, universe, address }],
  // as suggestAddresses gives them.
  function pastEnd(fixtures, type, at = []) {
    const over = fixtures.find((f) => {
      const { address } = at.find((one) => one.id === f.id) ?? f;
      return address && address + type.channels.length - 1 > UNIVERSE;
    });
    return over ? `Fixture ${over.id} would go past address 512. Give it another address first` : '';
  }
  const badMoves = (at = []) => at.map(({ id, universe, address }) => (get(id) ? badAddress(universe, address, 1) : `Fixture ${id} is gone`)).find(Boolean) ?? '';
  function move(at = []) {
    for (const { id, universe, address } of at) Object.assign(get(id), { universe, address });
  }

  // The same type is kept once, however many fixtures use it.
  function keepType(type) {
    state.show.types ??= [];
    const known = type.id && state.show.types.find((t) => t.id === type.id);
    if (known) return known; // one that is gone by now is kept again
    const next = readType(type);
    const like = (t) => JSON.stringify([t.maker, t.model, t.mode, pixelsOf(t), t.channels, t.grid ?? null, t.cells ?? null]);
    const same = state.show.types.find((t) => like(t) === like(next));
    if (same) return same;
    const id = Math.max(0, ...state.show.types.map((t) => t.id)) + 1;
    state.show.types.push({ id, ...next });
    return state.show.types.at(-1);
  }
  // `was` is the type before it was changed. Plain values follow their channel by its name, and are forgotten
  // when it is gone or when it is another fixture, so that they never end up on a channel that means something else.
  function giveType(fixture, type, id = type.id, was) {
    const old = was ?? typeIn(state.show, fixture);
    if (old && old !== type) moveRaw(fixture.id, old.channels, was || (old.maker === type.maker && old.model === type.model) ? type.channels : []);
    fixture.type = id;
    fixture.attrs = attrsOf(type.channels);
    fixture.pixels = pixelsOf(type);
    if (type.grid) fixture.grid = type.grid;
    else delete fixture.grid;
    fixture.kind = kindOf(fixture.attrs, fixture.pos);
  }
  function moveRaw(id, from, to) {
    const raw = Object.keys(ATTRS).filter((attr) => ATTRS[attr].raw);
    const named = (channels, attr) => channelOf(channels, attr)?.slice(0, 2).join('|');
    const next = {};
    for (const attr of raw) {
      const name = named(from, attr);
      next[attr] = name === undefined ? undefined : raw.find((a) => named(to, a) === name && !Object.values(next).includes(a));
    }
    if (raw.every((attr) => next[attr] === attr || named(from, attr) === undefined)) return;
    delete state.show.parked?.[id]; // it can't stay the same
    for (const values of everyValues()) {
      if (!values[id]) continue;
      // an effect that was kept when its preset was deleted has its steps in it
      for (const step of values[id].fxCol?.fx?.steps ?? []) if (step.v.wheel >= 0) step.v.wheel = AUTO;
      const kept = Object.entries(values[id]).flatMap(([attr, entry]) => (!(attr in next) ? [[attr, entry]] : next[attr] ? [[next[attr], entry]] : []));
      if (kept.length) values[id] = Object.fromEntries(kept);
      else delete values[id];
    }
  }
  const dropUnusedTypes = () => {
    state.show.types = state.show.types.filter((t) => t.own || state.show.fixtures.some((f) => f.type === t.id));
  };
  function badAddress(universe, address, size) {
    if (!(Number.isInteger(universe) && universe >= 1 && universe <= MAX_UNIVERSE)) return `Universes go from 1 to ${MAX_UNIVERSE}`;
    if (!(Number.isInteger(address) && address >= 1 && address <= UNIVERSE)) return 'Addresses go from 1 to 512';
    if (address + size - 1 > UNIVERSE) return `It has ${size} channels, so the last address it can start on is ${UNIVERSE - size + 1}`;
    return '';
  }

  const tooFar = (row) => (row.some((at) => at.universe > MAX_UNIVERSE) ? `They don't all fit: ${MAX_UNIVERSE} is the last universe` : '');

  // Pool buttons that are on, and events on the timeline that know their fixtures
  const withFixtures = () => [...Object.values(state.toggles), ...state.show.timecode.events.filter((e) => e.ids)];
  function dropFixtures(ids) {
    const gone = new Set(ids);
    state.show.fixtures = state.show.fixtures.filter((f) => !gone.has(f.id));
    for (const g of [...state.show.groups, ...state.show.presets]) if (g.fixtures) g.fixtures = g.fixtures.filter((id) => !gone.has(id));
    for (const run of withFixtures()) run.ids = run.ids.filter((id) => !gone.has(id));
    state.selection = state.selection.filter((id) => !gone.has(id));
    for (const values of everyValues()) for (const id of ids) delete values[id];
    for (const id of ids) delete state.show.parked?.[id];
  }
  const placeKind = (f) => { f.kind = kindOf(f.attrs, f.pos); };
  // What hangs on it moves along.
  function moveTruss(old, next) {
    const hanging = state.show.fixtures.filter((f) => f.place === old.name);
    const by = [next.x - old.x, next.y - old.y, next.tower ? 0 : next.z - old.z];
    const other = next.tower !== old.tower;
    Object.assign(old, next);
    const spots = other ? spread({ fixtures: [] }, old, hanging.length) : hanging.map((f) => f.pos.map((at, i) => Math.round((at + by[i]) * 10) / 10));
    hanging.forEach((f, i) => {
      Object.assign(f, { place: old.name, pos: spots[i] });
      if (old.tower) f.pos[2] = Math.min(f.pos[2], old.z);
      placeKind(f);
    });
  }

  // Everything that names a fixture by its number, for renumbering and deleting.
  function everyValues() {
    return [state.programmer, state.aside, state.played, ...state.show.presets.map((p) => p.values), ...stepsIn(state.show).map((s) => s.values), ...state.show.executors.flatMap((e) => e.cues.map((c) => c.values)),
      ...Object.values(state.running).map((r) => r.prev).filter(Boolean)];
  }

  return {
    // The job in StageWire that this show belongs to: { id, title }, or nothing.
    stagewireJob({ job }) {
      remember();
      const { id } = state.show.stagewire ?? {};
      if (id) for (const one of [...state.show.fixtures, ...state.show.stage.trusses]) if (one.sw) one.sw.job ??= id;
      if (job) state.show.stagewire = { id: job.id, title: job.title };
      else delete state.show.stagewire;
    },
    // The rig of that job, after what was changed here went there (sync.js)
    takeRig({ rig, ...more }) {
      const problem = rig.fixtures.map((f) => badType(f.type)).find(Boolean);
      if (problem) return problem;
      remember();
      regroup(() => takeRig(state, { rig, ...more }, { keepType, giveType, placeKind, spread, dropFixtures, dropUnusedTypes, freeNumber, moveTruss }));
      sort();
    },

    patchAdd({ type, count = 1, first, name = '', universe, address, place, group }) {
      const size = type?.channels?.length;
      const problem = badType(type) || (address ? badAddress(universe, address, size) : '');
      if (problem) return problem;
      if (!(Number.isInteger(count) && count >= 1 && count <= 200)) return 'Add 1 to 200 at a time';
      if (!(Number.isInteger(first) && first >= 1)) return 'Fixture numbers start at 1';
      const ids = Array.from({ length: count }, (_, i) => first + i);
      const taken = ids.find(get);
      if (taken) return `Fixture ${taken} is there already. ${freeNumber(state.show, count)} is the first free number`;
      const at = address ? inARow({ universe, address }, ids.map(() => size)) : [];
      if (tooFar(at)) return tooFar(at);
      remember();
      const kept = keepType(type);
      const where = placesIn(state.show).find((p) => p.name === place) ?? placesIn(state.show)[0];
      const at_ = spread(state.show, where, count);
      ids.forEach((id, i) => {
        const text = name.trim() || kept.model;
        const fixture = { id, name: count > 1 ? `${text} ${i + 1}` : text, place: where.name, pos: at_[i], universe: at[i]?.universe ?? 1, address: at[i]?.address ?? null };
        giveType(fixture, kept);
        state.show.fixtures.push(fixture);
      });
      sort();
      if (group) {
        const id = Math.max(0, ...state.show.groups.map((g) => g.id)) + 1;
        state.show.groups.push({ id, name: name.trim() || kept.model, fixtures: ids });
      }
    },

    patchName({ id, name }) {
      if (!name.trim()) return 'A fixture needs a name';
      remember();
      get(id).name = name.trim();
    },

    // The name of a group, or the fixtures in it, in the order they are picked
    setGroup({ id, name, fixtures }) {
      const group = state.show.groups.find((g) => g.id === id);
      if (!group) return 'That group is gone';
      if (name !== undefined && !name.trim()) return 'The group needs a name';
      remember();
      if (name !== undefined) group.name = name.trim();
      if (fixtures) regroup(() => { group.fixtures = [...new Set(fixtures)].filter(get); });
    },

    // A new number follows into groups, presets, cues and the programmer.
    patchNumber({ id, to }) {
      if (to === id) return;
      if (!(Number.isInteger(to) && to >= 1)) return 'Fixture numbers start at 1';
      if (get(to)) return `Fixture ${to} is there already`;
      remember();
      const swap = (list) => list.map((one) => (one === id ? to : one));
      get(id).id = to;
      for (const g of [...state.show.groups, ...state.show.presets]) if (g.fixtures) g.fixtures = swap(g.fixtures);
      for (const run of withFixtures()) run.ids = swap(run.ids);
      state.selection = swap(state.selection);
      for (const via of [state.via, ...withFixtures().map((run) => run.via ?? {})]) {
        if (id in via) via[to] = via[id];
        delete via[id];
      }
      for (const values of [...everyValues(), state.show.parked ?? {}]) {
        if (!(id in values)) continue;
        values[to] = values[id];
        delete values[id];
      }
      sort();
    },

    // Several fixtures get addresses in a row, in the order of `ids`. No address takes them off. With `at` each one
    // gets its own, see findRoom.
    patchAddress({ ids, universe, address, at: own }) {
      const fixtures = ids.map(get).filter(Boolean);
      if (own) {
        const mine = own.filter(({ id }) => ids.includes(id));
        const problem = mine.map((one) => badAddress(one.universe, one.address, sizeOf(state.show, get(one.id)))).find(Boolean);
        if (problem) return problem;
        remember();
        return move(mine);
      }
      const at = address ? inARow({ universe, address }, fixtures.map((f) => Math.max(1, sizeOf(state.show, f)))) : [];
      if (address) {
        const problem = badAddress(universe, address, sizeOf(state.show, fixtures[0])) || tooFar(at);
        if (problem) return problem;
      }
      remember();
      fixtures.forEach((f, i) => Object.assign(f, at[i] ?? { address: null }));
    },

    // Values that the new type has too stay in cues and presets. The first address stays.
    patchType({ ids, type, at }) {
      const problem = badType(type) || badMoves(at) || pastEnd(ids.map(get), type, at);
      if (problem) return problem;
      remember();
      const kept = keepType(type);
      for (const id of ids) giveType(get(id), kept);
      move(at);
      dropUnusedTypes();
    },

    // Changes a type for every fixture that uses it, or keeps a new one in the show without a fixture.
    // Several at once are the modes of one fixture. `gone` are ids of types to take away. A type can have
    // `takes`, the ids of those whose fixtures get this one instead.
    typesSave({ types = [], gone = [], at }) {
      const problem = badMoves(at) || badTypes(types, at);
      if (problem) return problem;
      const takers = types.map((type) => state.show.fixtures.filter((f) => gone.includes(f.type) && type.takes?.includes(f.type)).map((f) => ({ f, was: typeIn(state.show, f) })));
      const past = takers.map((list, i) => pastEnd(list.map(({ f }) => f), types[i], at)).find(Boolean);
      if (past) return past;
      const used = state.show.fixtures.filter((f) => gone.includes(f.type) && !takers.some((list) => list.some((one) => one.f === f))).map((f) => f.id);
      if (used.length) return `Fixture ${used.slice(0, 5).join(', ')}${used.length > 5 ? ' and more' : ''} would lose its type. Give it another one first`;
      remember();
      state.show.types = (state.show.types ?? []).filter((t) => !gone.includes(t.id));
      types.forEach((type, i) => {
        const old = state.show.types.find((t) => t.id === type.id);
        const next = { ...readType(type), own: true };
        const take = (id) => { for (const { f, was } of takers[i]) giveType(f, next, id, was); };
        if (!old) {
          const { id } = keepType(next);
          state.show.types.find((t) => t.id === id).own = true;
          return take(id);
        }
        state.show.types[state.show.types.indexOf(old)] = { id: old.id, ...next };
        for (const f of state.show.fixtures) if (f.type === old.id) giveType(f, next, old.id, old);
        take(old.id);
      });
      move(at);
    },
    // Types that somebody changed are the way the library has them again. `types` are the library's, each with
    // the id of the one here, see libraryType in ../library.js.
    typesReset({ types = [], at }) {
      const mine = types.filter((type) => state.show.types?.some((t) => t.id === type.id));
      if (!mine.length) return 'This type is not in the show any more';
      const problem = badMoves(at) || badTypes(mine, at);
      if (problem) return problem;
      remember();
      for (const { id, ...type } of mine) {
        const old = state.show.types.find((t) => t.id === id);
        const users = state.show.fixtures.filter((f) => f.type === id);
        state.show.types = state.show.types.filter((t) => t !== old);
        const next = keepType({ ...type, own: false }); // the show can have the library's already
        for (const f of users) giveType(f, next, next.id, old);
      }
      move(at);
      dropUnusedTypes();
    },
    // A newer library knows more about the types in the show than it did. Nothing to undo.
    typesKnow({ types }) {
      for (const type of types) {
        const old = state.show.types.find((t) => t.id === type.id);
        if (!old || old.own || old.channels.length !== type.channels.length || badType(type)) continue;
        const next = readType(type);
        state.show.types[state.show.types.indexOf(old)] = { id: old.id, ...next };
        for (const f of state.show.fixtures) if (f.type === old.id) giveType(f, next, old.id, old);
      }
    },
    // Tries levels on one fixture without changing anything. It ends by itself when nobody asks for it
    // again, so a screen that disappears leaves no light on.
    tryOut({ id, levels }) {
      state.test = levels && get(id) ? { id, levels: levels.slice(0, UNIVERSE), until: now() + TRY_FOR } : null;
    },

    patchPlace({ ids, place }) {
      const where = placesIn(state.show).find((p) => p.name === place);
      if (!where) return 'There is no such place';
      remember();
      const fixtures = ids.map(get).filter(Boolean);
      const others = { fixtures: state.show.fixtures.filter((f) => !ids.includes(f.id)) };
      const at = spread(others, where, fixtures.length);
      fixtures.forEach((f, i) => {
        Object.assign(f, { place, pos: at[i] });
        f.kind = kindOf(f.attrs, f.pos);
      });
    },

    patchMove({ id, x, y, z, quiet }) {
      if (!quiet) remember();
      const f = get(id);
      const limit = (value, min, max) => Math.min(max, Math.max(min, Math.round(value * 10) / 10));
      const { width, height } = state.show.stage;
      f.pos = [limit(x ?? f.pos[0], -width / 2, width / 2), limit(y ?? f.pos[1], ...LIMITS.y), limit(z ?? f.pos[2], 0, height)];
      // What it hangs on now. It keeps the old one when it is still there, or when it hangs in the air.
      const places = placesIn(state.show);
      if (!places.some((p) => p.name === f.place && isOn(p, f.pos))) f.place = places.find((p) => isOn(p, f.pos))?.name ?? f.place;
      f.kind = kindOf(f.attrs, f.pos);
    },

    stageSize({ width, height }) {
      const { stage } = state.show;
      const limit = (value, [min, max]) => Math.min(max, Math.max(min, value));
      const wide = limit(width ?? stage.width, LIMITS.width);
      const high = limit(height ?? stage.height, LIMITS.height);
      const out = (name, x, z) => (Math.abs(x) > wide / 2 || z > high ? `"${name}" would be outside the picture. Move it first` : '');
      const problem = [...state.show.fixtures.map((f) => out(f.name, f.pos[0], f.pos[2])), ...stage.trusses.map((t) => out(t.name, t.x, t.z))].find(Boolean);
      if (problem) return problem;
      remember();
      Object.assign(stage, { width: wide, height: high });
    },
    // Adds a truss or a tower, or changes one. What hangs on it moves along.
    truss({ id, quiet, ...changes }) {
      const { stage } = state.show;
      const old = stage.trusses.find((t) => t.id === id);
      // a new tower goes to a side that is still free
      const side = [-1, 1].map((s) => s * (stage.width / 2 - 1)).find((x) => !stage.trusses.some((t) => t.tower && near(t.x, x, 0.5)));
      const next = { ...(old ?? { x: changes.tower ? side ?? 0 : 0, y: -2, z: Math.min(4, stage.height), length: 6, tower: false }), ...changes };
      next.name = (next.name ?? '').trim();
      if (!next.name) {
        if (old) return 'It needs a name';
        const kind = next.tower ? 'Tower' : 'Truss';
        for (let no = 1; !next.name; no++) if (!placesIn(state.show).some((p) => p.name === `${kind} ${no}`)) next.name = `${kind} ${no}`;
      }
      if (placesIn(state.show).some((p) => p.name === next.name && p !== old)) return `There is a "${next.name}" already`;
      const limit = (value, [min, max]) => Math.min(max, Math.max(min, Math.round(value * 10) / 10));
      next.x = limit(next.x, [-stage.width / 2, stage.width / 2]);
      next.y = limit(next.y, LIMITS.y);
      next.z = limit(next.z, [0.5, stage.height]);
      next.length = limit(next.length, LIMITS.length);
      if (!quiet) remember();
      if (!old) {
        stage.trusses.push({ ...next, id: Math.max(0, ...stage.trusses.map((t) => t.id)) + 1 });
        return;
      }
      moveTruss(old, next);
    },
    // The fixtures stay where they are
    trussRemove({ id }) {
      const { stage } = state.show;
      const old = stage.trusses.find((t) => t.id === id);
      if (!old) return;
      remember();
      rememberGone(state.show, 'trusses', [old]);
      stage.trusses = stage.trusses.filter((t) => t !== old);
      for (const f of state.show.fixtures) if (f.place === old.name) f.place = '';
    },

    // How it hangs: flip (first pixel to the right), flipY (upside down), panInvert, tiltInvert, turn (degrees)
    patchHang({ ids, ...hang }) {
      remember();
      for (const id of ids) Object.assign(get(id), hang);
    },

    patchRemove({ ids }) {
      remember();
      rememberGone(state.show, 'fixtures', state.show.fixtures.filter((f) => ids.includes(f.id)));
      dropFixtures(ids);
      dropUnusedTypes();
    },
  };
}
