// Keeps the rig of the show and the rig of its StageWire job the same, both ways. The rig comes from
// `rigFrom` in ../stagewire.js: { job: { id, title }, stage: { width, height }, trusses, fixtures }.
//
// Every fixture and truss that is linked to one in StageWire keeps `sw`: its id there, the `job`, what
// StageWire said last (`was`) and how it was here at that moment (`mine`). So for every field it is known
// who changed it: StageWire's changes come in, those from here go there, and what was changed in both
// places is a question for the person. What was deleted here is remembered in show.stagewire.gone until
// StageWire has deleted it too. A fixture with `local` is only here, and nobody asks about it again.
// Numbers, looks and cues belong to the show and are never touched.
//
// planRig says what is different, settle turns that and the answers into what to send to StageWire
// (changesFor in ../stagewire.js) and what to give to takeRig, and takeRig brings the show up to date.

import { findRoom, FLOOR, LIMITS, movedSince, placesIn, ranges, sharedIn, sizeOf, typeIn, UNIVERSE } from './patch.js';

const spotOf = (f) => (f.pos ? f.pos.join(' ') : `on ${f.on ?? f.place ?? ''}`);
const addressOf = (f) => (f.address ? `${f.universe}.${f.address}` : '');
const fixtureWas = (f) => ({ name: f.name, address: addressOf(f), type: f.key, spot: spotOf(f) });
const trussWas = ({ name, x, y, z, length }) => ({ name, spot: [x, y, z, length].join(' ') });
const changedIn = (now, was) => Object.keys(now).filter((key) => now[key] !== was[key]);
const plain = (text) => String(text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const near = (a, b) => a.length === b.length && a.every((value, i) => Math.abs(value - b[i]) < 0.06);
const numbers = (text) => text.split(' ').map(Number);

function sumOf(text) {
  let sum = 2166136261;
  for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 16777619);
  return sum >>> 0;
}

// Something of it that StageWire's 3D view can show
const LIT = ['dim', 'r', 'g', 'b', 'w', 'a', 'lime', 'uv', 'c', 'm', 'y', 'wheel'];
const isLit = (type) => !!type && type.channels.some(([, role]) => LIT.includes(role));

// How a fixture is here, to see later whether it was changed. The library learns more about a type by
// itself, so what its channels do only counts for a type that somebody made.
export function fixtureMine(show, f) {
  const { maker = '', model = '', mode = '', channels = [], own } = typeIn(show, f) ?? {};
  const place = placesIn(show).find((p) => p.name === f.place);
  return {
    name: f.name, address: addressOf(f), spot: `${f.pos.join(' ')} @${place?.id ?? ''}`,
    type: [maker, model, mode, channels.length, own ? sumOf(JSON.stringify(channels.map((c) => c.slice(1)))) : ''].join('|'),
  };
}
const mineOf = (show, kind, one) => (kind === 'fixtures' ? fixtureMine(show, one) : trussWas(one));
const wasOf = (kind, from) => (kind === 'fixtures' ? fixtureWas(from) : trussWas(from));
const listOf = (show, kind) => (kind === 'fixtures' ? show.fixtures : show.stage.trusses);

// Is this field here the same as what StageWire says?
function agrees(show, kind, one, from, field) {
  if (field === 'name') return one.name === from.name;
  if (field === 'address') return addressOf(one) === addressOf(from);
  if (field === 'type') {
    const type = typeIn(show, one);
    // what StageWire doesn't know about a channel is no difference
    return !!type && type.channels.every(([, role], i) => !from.type.channels[i]?.[1] || from.type.channels[i][1] === role) && plain(type.maker + type.model) === plain(from.type.maker + from.type.model) && plain(type.mode) === plain(from.type.mode) && type.channels.length === from.type.channels.length;
  }
  if (kind === 'trusses') return near([one.x, one.y, one.z, one.length], [from.x, from.y, from.z, from.length]);
  const truss = show.stage.trusses.find((t) => t.name === one.place)?.sw?.id;
  return truss === from.on && (!from.pos || near(one.pos, from.pos));
}

// A show from before `mine` was kept: what is not as StageWire said was changed here
function guessed(show, kind, one) {
  const { was } = one.sw;
  const out = one.name === was.name ? [] : ['name'];
  if (kind === 'trusses') return near([one.x, one.y, one.z, one.length], numbers(was.spot)) ? out : [...out, 'spot'];
  // an address that did not fit was left out, and that is no change
  if (one.address && addressOf(one) !== was.address) out.push('address');
  const [, model, , size] = was.type.split('|');
  const type = typeIn(show, one);
  if (type && (type.channels.length !== Number(size) || !plain(type.maker + type.model).includes(plain(model)))) out.push('type');
  const on = show.stage.trusses.find((t) => t.name === one.place)?.sw?.id;
  if (was.spot.startsWith('on ') ? on && was.spot !== `on ${on}` : !near(one.pos, numbers(was.spot))) out.push('spot');
  return out;
}
const changedHere = (show, kind, one) => (one.sw.mine ? changedIn(mineOf(show, kind, one), one.sw.mine) : guessed(show, kind, one));

// The fixtures that have an address in StageWire and none here, because they don't fit there. One that
// somebody took off its address here is not among them.
export const leftOut = (show) => show.fixtures.filter((f) => f.sw?.was.address && !f.address && f.sw.mine?.address === '');

// What a sync changed about the addresses, for afterSync: `before` is the show as it was. `at` is where each fixture came,
// and `shared` whether two of them shared channels already.
const spotIn = ({ universe, from, to }) => `${universe}.${from}-${to}`;
export function landed(before, show) {
  const now = ranges(show);
  const came = movedSince(ranges(before), now);
  return { at: new Map(now.filter((r) => came.has(r.id)).map((r) => [r.id, spotIn(r)])), shared: sharedIn(before) };
}
// Other addresses for fixtures that came on top of another one with a sync, and for the ones that were left out, as
// findRoom gives them. One that got another address since then is left alone.
export function afterSync(show, { at, shared } = { at: new Map(), shared: () => false }) {
  const now = ranges(show);
  const out = leftOut(show).map((f) => {
    const [universe, from] = f.sw.was.address.split('.').map(Number);
    return { id: f.id, universe, from, to: from + sizeOf(show, f) - 1 };
  });
  const movers = new Set([...now.filter((r) => at.get(r.id) === spotIn(r)), ...out].map((r) => r.id));
  // what was left out shares nothing as long as it has no address
  const found = { ...findRoom(show, [...now, ...out], movers, shared), sharing: findRoom(show, now, movers, shared).sharing };
  // One that was left out and fits there after all, because something changed since
  for (const r of out) {
    if (!found.moves.length && found.must) break; // there is no room at all
    if (!found.moves.some((m) => m.id === r.id)) found.moves.push({ id: r.id, name: show.fixtures.find((f) => f.id === r.id).name, size: r.to - r.from + 1, from: { universe: r.universe, address: r.from }, to: { universe: r.universe, address: r.from } });
  }
  return found;
}

// What is different. Nothing is changed.
//   add, change { id, from, what }   comes from StageWire
//   send { add: ids, change { id, sw, from, what }, gone { sw, from } }   goes there
//   send.layout { id, sw, from }   StageWire doesn't know what the channels of its type do, and here it is known
//   ask { key, kind, id, sw, from, field }   changed in both places, or found by its address and called something else. `field` 'gone' was deleted there
//                                  and 'deleted' was deleted here, while the other place still has it
//   same { id, from, what }        changed in both places to the same
//   local: ids that stay here only. `extra`: every id that is not in the job
export function planRig(show, rig) {
  return { ...planOf('fixtures'), trusses: planOf('trusses') };

  function planOf(kind) {
    const list = listOf(show, kind);
    const theirs = rig[kind];
    const there = new Set(theirs.map((f) => f.sw));
    const linked = new Map(list.filter((f) => f.sw).map((f) => [f.sw.id, f]));
    const deleted = new Map((show.stagewire?.id === rig.job.id ? show.stagewire.gone ?? [] : []).filter((g) => g.kind === kind).map((g) => [g.id, g]));
    const out = { add: [], change: [], extra: [], send: { add: [], change: [], gone: [], layout: [] }, ask: [], same: [], local: [] };
    const kept = new Set();
    // `there` is in the key, so an answer is only good for what was asked
    const ask = (one) => out.ask.push({ key: `${kind}:${one.sw}:${one.field}:${sumOf(JSON.stringify(one.from ? wasOf(kind, one.from) : ''))}`, kind, ...one });
    // One that is here by hand, or for another job, is the same light when it listens to the same
    // channels, and the same truss when it has the same name
    const free = list.filter((f) => !there.has(f.sw?.id));
    const match = (f) => (kind === 'trusses' ? free.find((one) => !kept.has(one.id) && one.name === f.name)
      : free.find((one) => !kept.has(one.id) && f.address && one.address && addressOf(one) === addressOf(f) && sizeOf(show, one) === f.type.channels.length));

    for (const f of theirs) {
      const mine = linked.get(f.sw);
      if (mine) {
        kept.add(mine.id);
        const here = changedHere(show, kind, mine);
        const all = changedIn(wasOf(kind, f), mine.sw.was);
        // The layout of its type was taken away there. What the channels do is known here, so nothing is lost
        const emptied = f.bare && all.includes('type') && agrees(show, kind, mine, f, 'type');
        const news = all.filter((field) => field !== 'type' || !emptied);
        const twice = news.filter((field) => here.includes(field));
        const same = [...twice.filter((field) => agrees(show, kind, mine, f, field)), ...(emptied && !here.includes('type') ? ['type'] : [])];
        const take = news.filter((field) => !here.includes(field));
        const send = here.filter((field) => !news.includes(field));
        if (take.length) out.change.push({ id: mine.id, from: f, what: take });
        if (send.length) out.send.change.push({ id: mine.id, sw: f.sw, from: f, what: send });
        if (f.bare && !here.includes('type') && !news.includes('type') && isLit(typeIn(show, mine))) out.send.layout.push({ id: mine.id, sw: f.sw, from: f });
        if (same.length) out.same.push({ id: mine.id, from: f, what: same });
        for (const field of twice) if (!same.includes(field)) ask({ id: mine.id, sw: f.sw, from: f, field });
        continue;
      }
      const alike = match(f);
      if (alike) {
        kept.add(alike.id);
        out.change.push({ id: alike.id, from: f, what: ['link', ...(kind === 'trusses' || f.pos ? ['spot'] : [])] });
        // Which name is the right one is not known. Trusses are found by their name
        if (alike.name !== f.name) ask({ id: alike.id, sw: f.sw, from: f, field: 'name' });
      } else if (!deleted.has(f.sw)) out.add.push(f);
      else if (changedIn(wasOf(kind, f), deleted.get(f.sw).was).length) ask({ sw: f.sw, from: f, field: 'deleted' });
      else out.send.gone.push({ sw: f.sw, from: f });
    }
    for (const one of list) {
      if (kept.has(one.id)) continue;
      out.extra.push(one.id);
      if (one.local || one.tower) out.local.push(one.id); // StageWire has no towers
      else if (one.sw && (one.sw.job ?? rig.job.id) === rig.job.id && show.stagewire?.id === rig.job.id) ask({ id: one.id, sw: one.sw.id, field: 'gone' });
      else out.send.add.push(one.id);
    }
    return out;
  }
}

const both = (plan) => [plan, plan.trusses];
const some = (lists) => lists.some((list) => list.length);
// Nothing to take from StageWire, and nothing to ask
export const isEmpty = (plan) => !both(plan).some((p) => some([p.add, p.change, p.ask]));
// Something that StageWire has was changed here
export const hasChanges = (plan) => both(plan).some((p) => some([p.send.change, p.send.gone, p.send.layout]));
export const questions = (plan) => [...plan.trusses.ask, ...plan.ask];

// What to do about it. `answers` has 'here' or 'there' for the key of every question, `send` says whether
// what was changed here goes to StageWire, and `others` is for the fixtures that are only here: 'send', 'keep' or 'delete'.
// `also` are ones that were kept only here before, and go there now.
// Gives { push: { fixtures: [{ id, sw, from, what }], trusses, gone: { fixtures: [{ sw, from }], trusses } }, take }.
// `take` is for takeRig, and one without `sw` in `push` is new there.
export function settle(show, plan, { answers = {}, send = true, others = 'keep', also = [] } = {}) {
  const push = { fixtures: [], trusses: [], gone: { fixtures: [], trusses: [] } };
  const take = { keep: [], drop: { fixtures: [], trusses: [] }, back: [], local: { fixtures: [], trusses: [] } };
  const add = (kind, { id, sw, from, what }) => {
    const known = push[kind].find((one) => one.id === id);
    if (known) known.what.push(...what);
    else push[kind].push({ id, sw, from, what: [...what] });
  };
  const ALL = { fixtures: ['name', 'type', 'address', 'spot'], trusses: ['name', 'spot'] };
  if (send) {
    for (const [kind, part] of [['trusses', plan.trusses], ['fixtures', plan]]) {
      for (const one of part.send.change) add(kind, one);
      for (const one of part.send.layout) add(kind, { ...one, what: ['type'] });
      push.gone[kind].push(...part.send.gone);
    }
  }
  for (const q of questions(plan)) {
    const here = answers[q.key] === 'here';
    if (q.field === 'gone') {
      if (!here) take.drop[q.kind].push(q.id);
      else if (send) add(q.kind, { id: q.id, what: ALL[q.kind] });
      else take.local[q.kind].push(q.id);
    } else if (q.field === 'deleted') {
      if (!here) take.back.push(q.sw);
      else if (send) push.gone[q.kind].push({ sw: q.sw, from: q.from });
      else take.keep.push(`${q.sw}:deleted`);
    } else if (here) {
      take.keep.push(`${q.sw}:${q.field}`);
      if (send) add(q.kind, { ...q, what: [q.field] });
    }
  }
  for (const id of also) add('fixtures', { id, what: ALL.fixtures });
  if (others === 'send') for (const id of plan.send.add) add('fixtures', { id, what: ALL.fixtures });
  else if (others === 'delete') take.drop.fixtures.push(...plan.send.add);
  else if (others === 'keep') take.local.fixtures.push(...plan.send.add);
  // The trusses that something hangs on that StageWire has or gets go along, and no others
  for (const id of plan.trusses.send.add) {
    const { name } = show.stage.trusses.find((t) => t.id === id);
    if (push.fixtures.some((f) => f.what.includes('spot') && show.fixtures.find((one) => one.id === f.id).place === name)) add('trusses', { id, what: ALL.trusses });
  }
  return { push, take };
}
export const isNothing = (push) => !some([push.fixtures, push.trusses, push.gone.fixtures, push.gone.trusses]);
// How it was here when it was sent, for `sent` of takeRig: { kind, id, sw, mine }. `ids` are StageWire's for the new ones.
export const sentOf = (show, push) => ['trusses', 'fixtures'].flatMap((kind) => push[kind].map(({ id, sw, what }) => {
  const now = mineOf(show, kind, listOf(show, kind).find((one) => one.id === id));
  return { kind, id, sw, mine: Object.fromEntries(what.map((field) => [field, now[field]])) };
}));

const round = (value) => Math.round(value * 10) / 10;
const within = (value, [min, max]) => Math.min(max, Math.max(min, round(value)));

// `make` is what the patch uses: { keepType, giveType, placeKind, spread, dropFixtures, dropUnusedTypes, freeNumber, moveTruss }
//
// `rig` is what StageWire has now, also when something was just sent. `sent` is from sentOf. From settle: `keep`
// stays as it is here, `drop` is deleted here, `back` was deleted here and comes back, `local` stays here only.
// `remove` deletes everything that is not in the job. Without an answer StageWire's change counts.
export function takeRig(state, { rig, remove = false, sent = [], keep = [], drop = {}, back = [], local = {} }, make) {
  const { show } = state;
  const { stage } = show;
  const gone = show.stagewire?.id === rig.job.id ? show.stagewire.gone ?? [] : [];
  show.stagewire = { id: rig.job.id, title: rig.job.title, ...(gone.length ? { gone } : {}) };

  // How it was here at the last sync. A field that was changed before that was kept is not known
  const mineIn = (kind, one) => one.sw.mine ?? { ...mineOf(show, kind, one), ...Object.fromEntries(guessed(show, kind, one).map((field) => [field, null])) };
  // What was sent is settled, unless it was changed again since
  for (const { kind, id, sw, mine } of sent) {
    const one = listOf(show, kind).find((f) => f.id === id);
    const from = rig[kind].find((f) => f.sw === sw);
    if (!one || !from) continue;
    const fresh = one.sw?.id !== sw;
    // One that is found by its address: only its name was sent, and the plan below links it
    if (fresh && !('address' in mine) && kind === 'fixtures') continue;
    const was = wasOf(kind, from);
    const before = fresh ? { was, mine } : { was: one.sw.was, mine: mineIn(kind, one) };
    one.sw = { id: sw, job: rig.job.id, was: { ...before.was, ...Object.fromEntries(Object.keys(mine).map((field) => [field, was[field]])) }, mine: { ...before.mine, ...mine } };
    delete one.local;
  }
  // What stays as it is here without being sent is no news any more, and still a change
  const skip = (kind, sw, field) => keep.includes(`${sw}:${field}`) && !sent.some((s) => s.kind === kind && s.sw === sw && field in s.mine);
  for (const kind of ['trusses', 'fixtures']) {
    for (const from of rig[kind]) {
      const now = wasOf(kind, from);
      const one = listOf(show, kind).find((f) => f.sw?.id === from.sw);
      if (one) {
        const mine = mineIn(kind, one);
        const fields = Object.keys(now).filter((field) => skip(kind, from.sw, field));
        one.sw = { ...one.sw, job: rig.job.id, mine, was: { ...one.sw.was, ...Object.fromEntries(fields.map((field) => [field, now[field]])) } };
      } else if (keep.includes(`${from.sw}:deleted`)) for (const g of gone) if (g.id === from.sw) g.was = now;
    }
  }
  // Only what StageWire still has, and what was not asked back
  const left = gone.filter((g) => !back.includes(g.id) && rig[g.kind].some((f) => f.sw === g.id));
  if (left.length) show.stagewire.gone = left;
  else delete show.stagewire.gone;
  for (const f of show.fixtures.filter((one) => local.fixtures?.includes(one.id))) {
    f.local = true;
    delete f.sw;
  }
  for (const t of stage.trusses) if (local.trusses?.includes(t.id)) delete t.sw;

  const plan = planRig(show, rig);
  const named = [];
  for (const [kind, part] of [['fixtures', plan], ['trusses', plan.trusses]]) {
    for (const { id, from, what } of part.same) {
      const one = listOf(show, kind).find((f) => f.id === id);
      const now = wasOf(kind, from);
      one.sw.was = { ...one.sw.was, ...Object.fromEntries(what.map((field) => [field, now[field]])) };
    }
    // The questions that are left: StageWire's answer
    for (const { id, sw, from, field } of part.ask) {
      if (part.change.some((c) => c.id === id && c.what.includes('link')) && (keep.includes(`${sw}:${field}`) || sent.some((s) => s.kind === kind && s.sw === sw))) {
        named.push(id); // it keeps its own name, and that is a change to send later
        continue;
      }
      if (field === 'deleted') {
        part.add.push(from);
        show.stagewire.gone = show.stagewire.gone.filter((g) => g.id !== sw);
        if (!show.stagewire.gone.length) delete show.stagewire.gone;
      } else if (field !== 'gone') {
        const known = part.change.find((c) => c.id === id);
        if (known) known.what.push(field);
        else part.change.push({ id, from, what: [field] });
      }
    }
  }
  // What somebody changed here and StageWire doesn't have yet stays a change
  const open = new Map(['trusses', 'fixtures'].map((kind) => [kind, new Map((kind === 'fixtures' ? plan : plan.trusses).send.change.map((c) => [c.id, c.what]))]));
  for (const id of named) open.get('fixtures').set(id, ['name']);

  const dropped = [...(drop.fixtures ?? []), ...(remove ? plan.extra : [])];
  if (dropped.length) {
    // A group that has nothing left goes too
    const used = show.groups.filter((g) => g.fixtures.length);
    make.dropFixtures(dropped);
    show.groups = show.groups.filter((g) => g.fixtures.length || !used.includes(g));
  }

  // The picture grows when the rig needs it. It never shrinks.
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
  for (const t of stage.trusses.filter((one) => drop.trusses?.includes(one.id))) {
    stage.trusses = stage.trusses.filter((one) => one !== t);
    for (const f of show.fixtures) if (f.place === t.name) f.place = ''; // it stays where it is
  }
  for (const { id, from, what } of plan.trusses.change) {
    const mine = stage.trusses.find((t) => t.id === id);
    const next = {
      ...mine, ...(what.includes('spot') ? shapeOf(from) : {}), ...(what.includes('name') ? { name: freeName(from.name, mine) } : {}),
      sw: { ...mine.sw, id: from.sw, job: rig.job.id, was: trussWas(from) },
    };
    make.moveTruss(mine, next);
  }
  for (const from of plan.trusses.add) {
    stage.trusses.push({ id: Math.max(0, ...stage.trusses.map((t) => t.id)) + 1, tower: false, name: freeName(from.name), ...shapeOf(from), sw: { id: from.sw, job: rig.job.id, was: trussWas(from) } });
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
  const patch = (mine, { universe, address }) => { Object.assign(mine, { universe: universe || 1, address: address || null }); };

  for (const { id, from, what } of plan.change) {
    const mine = show.fixtures.find((f) => f.id === id);
    if (what.includes('name')) mine.name = from.name;
    if (what.includes('type')) make.giveType(mine, make.keepType(from.type));
    if (what.includes('address')) patch(mine, from);
    if (what.includes('spot')) put(mine, from);
    mine.sw = { ...mine.sw, id: from.sw, job: rig.job.id, was: fixtureWas(from) };
    delete mine.local;
  }
  // One with a place of its own in StageWire doesn't move there when its truss does
  const moved = new Set(plan.trusses.change.filter((c) => c.what.includes('spot')).map((c) => stage.trusses.find((t) => t.id === c.id).name));
  for (const from of rig.fixtures) {
    const mine = from.pos && show.fixtures.find((f) => f.sw?.id === from.sw);
    if (mine && moved.has(mine.place) && !open.get('fixtures').get(mine.id)?.includes('spot')) put(mine, from);
  }
  const first = make.freeNumber(show, Math.max(1, plan.add.length));
  const kinds = new Map(); // type -> the new ones of it
  plan.add.forEach((from, i) => {
    const mine = { id: first + i, name: from.name };
    patch(mine, from);
    put(mine, from);
    make.giveType(mine, make.keepType(from.type));
    mine.sw = { id: from.sw, job: rig.job.id, was: fixtureWas(from) };
    show.fixtures.push(mine);
    if (!kinds.has(from.key)) kinds.set(from.key, []);
    kinds.get(from.key).push(mine);
  });
  for (const [where, list] of waiting) {
    make.spread(show, where, list.length).forEach((pos, i) => Object.assign(list[i], { pos, place: where.name }));
  }
  for (const f of show.fixtures) if (f.sw) make.placeKind(f);
  // One that would go past the end of its universe gets no address, see leftOut. The type and the address can
  // each come from either place, so this looks at how it is now.
  for (const from of rig.fixtures) {
    const f = show.fixtures.find((one) => one.sw?.id === from.sw);
    if (!f?.address || f.address + sizeOf(show, f) - 1 <= UNIVERSE) continue;
    f.address = null;
    // that is no change to send, or StageWire would lose its address too
    if (from.address) open.get('fixtures').set(f.id, (open.get('fixtures').get(f.id) ?? []).filter((field) => field !== 'address'));
  }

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

  // How everything is now, to see later what was changed here
  for (const kind of ['trusses', 'fixtures']) {
    for (const one of listOf(show, kind)) {
      if (!one.sw || !rig[kind].some((f) => f.sw === one.sw.id)) continue;
      const fields = open.get(kind).get(one.id) ?? [];
      one.sw.mine = { ...mineOf(show, kind, one), ...Object.fromEntries(fields.map((field) => [field, one.sw.mine?.[field] ?? null])) };
    }
  }
}

// Somebody deletes a fixture or a truss that StageWire has: it goes there too, at the next sync
export function rememberGone(show, kind, list) {
  const job = show.stagewire;
  const gone = list.filter((one) => one.sw && job && (one.sw.job ?? job.id) === job.id).map(({ name, sw }) => ({ kind, id: sw.id, name, was: sw.was }));
  if (gone.length) job.gone = [...(job.gone ?? []), ...gone];
}
