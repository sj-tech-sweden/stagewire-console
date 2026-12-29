// Takes the rig of a StageWire job into the show, and later what changed there. The rig comes from
// `rigFrom` in ../stagewire.js: { job: { id, title }, stage: { width, height }, trusses, fixtures }.
//
// Every fixture and truss that came from StageWire keeps `sw`: its id there and what StageWire said
// last (`was`). So StageWire's changes come in, and what was changed here stays. Numbers, looks and
// cues belong to the show and are never touched.

import { FLOOR, LIMITS, placesIn, sizeOf, UNIVERSE } from './patch.js';

const spotOf = (f) => (f.pos ? f.pos.join(' ') : `on ${f.on ?? f.place ?? ''}`);
const addressOf = (f) => (f.address ? `${f.universe}.${f.address}` : '');
const fixtureWas = (f) => ({ name: f.name, address: addressOf(f), type: f.key, spot: spotOf(f) });
const trussWas = ({ name, x, y, z, length }) => ({ name, spot: [x, y, z, length].join(' ') });
const changedIn = (now, was) => Object.keys(now).filter((key) => now[key] !== was[key]);

// What taking the rig would do. Nothing is changed.
export function planRig(show, rig) {
  const there = new Set(rig.fixtures.map((f) => f.sw));
  const linked = new Map(show.fixtures.filter((f) => f.sw).map((f) => [f.sw.id, f]));
  // One that is patched here by hand, or for another job, is the same light when it listens to the same channels
  const free = show.fixtures.filter((f) => f.address && !there.has(f.sw?.id));
  const plan = { add: [], change: [], extra: [], trusses: { add: [], change: [], extra: [] } };
  const kept = new Set();
  for (const f of rig.fixtures) {
    let mine = linked.get(f.sw);
    const known = !!mine;
    mine ??= free.find((one) => !kept.has(one.id) && f.address && addressOf(one) === addressOf(f) && sizeOf(show, one) === f.type.channels.length);
    if (!mine) {
      plan.add.push(f);
      continue;
    }
    kept.add(mine.id);
    const what = known ? changedIn(fixtureWas(f), mine.sw.was) : ['link', ...(f.pos ? ['spot'] : [])];
    if (what.length) plan.change.push({ id: mine.id, from: f, what });
  }
  plan.extra = show.fixtures.filter((f) => !kept.has(f.id)).map((f) => f.id);

  const hung = new Set();
  for (const t of rig.trusses) {
    const mine = show.stage.trusses.find((one) => one.sw?.id === t.sw)
      ?? show.stage.trusses.find((one) => !hung.has(one.id) && !rig.trusses.some((r) => r.sw === one.sw?.id) && one.name === t.name);
    if (!mine) {
      plan.trusses.add.push(t);
      continue;
    }
    hung.add(mine.id);
    const what = mine.sw?.id === t.sw ? changedIn(trussWas(t), mine.sw.was) : ['link', 'spot'];
    if (what.length) plan.trusses.change.push({ id: mine.id, from: t, what });
  }
  plan.trusses.extra = show.stage.trusses.filter((t) => !hung.has(t.id)).map((t) => t.id);
  return plan;
}

export const isEmpty = (plan) => ![plan.add, plan.change, plan.trusses.add, plan.trusses.change].some((list) => list.length);

const round = (value) => Math.round(value * 10) / 10;
const within = (value, [min, max]) => Math.min(max, Math.max(min, round(value)));

// `make` is what the patch uses: { keepType, giveType, placeKind, spread, dropFixtures, dropUnusedTypes, freeNumber, moveTruss }
export function takeRig(state, { rig, remove = false }, make) {
  const { show } = state;
  const plan = planRig(show, rig);
  show.stagewire = { id: rig.job.id, title: rig.job.title };
  if (remove) {
    // A group that has nothing left goes too
    const used = show.groups.filter((g) => g.fixtures.length);
    make.dropFixtures(plan.extra);
    show.groups = show.groups.filter((g) => g.fixtures.length || !used.includes(g));
  }

  // The picture grows when the rig needs it. It never shrinks.
  const { stage } = show;
  const xs = [...rig.fixtures.filter((f) => f.pos).map((f) => Math.abs(f.pos[0])), ...rig.trusses.map((t) => Math.abs(t.x) + t.length / 2)];
  const zs = [...rig.fixtures.filter((f) => f.pos).map((f) => f.pos[2]), ...rig.trusses.map((t) => t.z)];
  stage.width = within(Math.max(stage.width, rig.stage.width, Math.ceil(2 * Math.max(0, ...xs) + 0.6)), LIMITS.width);
  stage.height = within(Math.max(stage.height, Math.ceil(Math.max(0, ...zs) + 1)), LIMITS.height);

  const freeName = (name, mine) => {
    for (let no = 1; ; no++) {
      const text = no > 1 ? `${name} ${no}` : name;
      if (!placesIn(show).some((p) => p !== mine && p.name === text)) return text;
    }
  };
  const shapeOf = (t) => ({
    x: within(t.x, [-stage.width / 2, stage.width / 2]), y: within(t.y, LIMITS.y), z: within(t.z, [0.5, stage.height]), length: within(t.length, LIMITS.length),
  });
  if (remove) stage.trusses = stage.trusses.filter((t) => !plan.trusses.extra.includes(t.id) || show.fixtures.some((f) => f.place === t.name));
  for (const { id, from, what } of plan.trusses.change) {
    const mine = stage.trusses.find((t) => t.id === id);
    const next = {
      ...mine, ...(what.includes('spot') ? shapeOf(from) : {}), ...(what.includes('name') ? { name: freeName(from.name, mine) } : {}),
      sw: { id: from.sw, was: trussWas(from) },
    };
    make.moveTruss(mine, next);
  }
  for (const from of plan.trusses.add) {
    stage.trusses.push({ id: Math.max(0, ...stage.trusses.map((t) => t.id)) + 1, tower: false, name: freeName(from.name), ...shapeOf(from), sw: { id: from.sw, was: trussWas(from) } });
  }

  const placeOf = (f) => stage.trusses.find((t) => t.sw?.id === f.on)
    ?? placesIn(show).find((p) => p.name.toLowerCase() === (f.place ?? '').toLowerCase());
  const waiting = new Map(); // place -> fixtures without a spot of their own
  const put = (mine, from) => {
    const place = placeOf(from);
    if (from.pos) {
      mine.pos = [within(from.pos[0], [-stage.width / 2, stage.width / 2]), within(from.pos[1], LIMITS.y), within(from.pos[2], [0, stage.height])];
      mine.place = place?.name ?? (mine.pos[2] < 1 ? FLOOR.name : '');
    } else {
      const where = place ?? stage.trusses[0] ?? FLOOR;
      Object.assign(mine, { place: '', pos: [where.x, where.y, where.z] });
      waiting.set(where, [...(waiting.get(where) ?? []), mine]);
    }
  };
  const patch = (mine, { universe, address, type }) => {
    const fits = address && address + type.channels.length - 1 <= UNIVERSE;
    Object.assign(mine, { universe: universe || 1, address: fits ? address : null });
  };

  for (const { id, from, what } of plan.change) {
    const mine = show.fixtures.find((f) => f.id === id);
    if (what.includes('name')) mine.name = from.name;
    if (what.includes('type')) make.giveType(mine, make.keepType(from.type));
    if (what.includes('address')) patch(mine, from);
    if (what.includes('spot')) put(mine, from);
    mine.sw = { id: from.sw, was: fixtureWas(from) };
  }
  const first = make.freeNumber(show, Math.max(1, plan.add.length));
  const kinds = new Map(); // type -> the new ones of it
  plan.add.forEach((from, i) => {
    const mine = { id: first + i, name: from.name };
    patch(mine, from);
    put(mine, from);
    make.giveType(mine, make.keepType(from.type));
    mine.sw = { id: from.sw, was: fixtureWas(from) };
    show.fixtures.push(mine);
    if (!kinds.has(from.key)) kinds.set(from.key, []);
    kinds.get(from.key).push(mine);
  });
  for (const [where, list] of waiting) {
    make.spread(show, where, list.length).forEach((pos, i) => Object.assign(list[i], { pos, place: where.name }));
  }
  for (const f of show.fixtures) if (f.sw) make.placeKind(f);

  // Every kind of fixture is a group, so there is something to pick at once. New ones join it.
  for (const [key, list] of kinds) {
    const ids = list.map((f) => f.id);
    const group = show.groups.find((g) => g.sw === key);
    if (group) group.fixtures.push(...ids);
    else if (ids.length > 1) {
      const name = rig.fixtures.find((f) => f.key === key).type.model;
      show.groups.push({ id: Math.max(0, ...show.groups.map((g) => g.id)) + 1, name, fixtures: ids, sw: key });
    }
  }
  make.dropUnusedTypes();
}
