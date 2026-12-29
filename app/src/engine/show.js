// What a show starts with, and reading one that an older version saved.

import { dmxOf } from './dmx.js';
import { createEngine } from './engine.js';
import { FX, newEffect } from './effects.js';
import { FIRST_KEY } from './desk.js';
import { newTimeline, readTimeline } from './timecode.js';
import { attrsOf, PLACES, pixelsOf, standardStage } from './patch.js';

const NO_FADES = { dimmer: 0, colour: 0, position: 0, beam: 0, effect: 0 };

function standardEffects() {
  const effect = (name, shape, more) => ({ type: 'effect', name, values: {}, any: { [FX[shape].attr]: { ...newEffect(shape), ...more } } });
  return [
    effect('Chase', 'chase', { time: { beats: 4 } }),
    effect('Two and two', 'chase', { block: 2, time: { beats: 2 } }),
    effect('Wave', 'wave'),
    effect('Runner', 'chase', { width: 15, time: { beats: 2 } }),
    effect('Sparkle', 'random', { width: 30, time: { beats: 2 } }),
    effect('Pulse', 'fall', { spread: 0, time: { beats: 1 } }),
    effect('Circle', 'circle'),
    effect('Side to side', 'sway'),
    effect('Up and down', 'nod', { size: 15, spread: 0 }),
    effect('Rainbow', 'rainbow', { time: { beats: 8 } }),
    effect('White jump', 'swap', { time: { beats: 2 } }),
  ];
}
const standardTimes = () => [['Snap', 0], ['½ s', 0.5], ['1 s', 1], ['3 s', 3], ['1 beat', { beats: 1 }], ['2 beats', { beats: 2 }], ['4 beats', { beats: 4 }], ['8 beats', { beats: 8 }]]
  .map(([name, time]) => ({ type: 'time', name, time, values: {} }));

// Presets that suit any fixture, so a new show does not start with empty pools.
export function standardPresets() {
  const any = (type, name, values) => ({ type, name, values: {}, any: values });
  return [
    ...[['Full', 100], ['75 %', 75], ['Half', 50], ['25 %', 25], ['Zero', 0]].map(([name, dim]) => any('dimmer', name, { dim })),
    any('dimmer', 'Strobe', { dim: 100, strobe: 10 }),
    any('dimmer', 'Strobe off', { strobe: 0 }),
    ...[
      ['White', 255, 255, 255], ['Warm', 255, 176, 92], ['Amber', 255, 120, 0], ['Red', 255, 0, 0],
      ['Pink', 255, 50, 140], ['Magenta', 255, 0, 230], ['Purple', 130, 20, 255], ['Blue', 0, 40, 255],
      ['Cyan', 0, 210, 255], ['Mint', 60, 255, 170], ['Green', 0, 255, 40], ['Yellow', 255, 215, 0],
    ].map(([name, r, g, b]) => any('colour', name, { r, g, b })),
    ...[['Narrow', 6], ['Medium', 20], ['Wide', 42]].map(([name, zoom]) => any('beam', name, { zoom })),
    any('gobo', 'Open', { gobo: 0 }),
    ...standardEffects(),
    ...standardTimes(),
  ].map((preset, i) => ({ id: i + 1, ...preset }));
}

// Two pages of eight with a fader, and two of sixteen that are only a button
const empty = (count, first) => Array.from({ length: count }, (_, i) => ({ id: first + i, name: '', level: 100, cues: [] }));
export const noExecutors = () => [...empty(16, 1), ...empty(32, FIRST_KEY)];

export function emptyShow(name = 'New show') {
  return { name, fade: 2, fades: { ...NO_FADES }, types: [], stage: standardStage(), fixtures: [], groups: [], presets: standardPresets(), executors: noExecutors(), timecode: newTimeline() };
}

export const isShow = (show) => [show?.fixtures, show?.groups, show?.presets, show?.executors].every(Array.isArray);

// Whether everything in a show can be played. Tries it on an engine of its own, so nothing reaches the lights.
// A file can be damaged, or come from a newer version with things in it that this one doesn't know.
export function canPlay(show) {
  try {
    const engine = createEngine(JSON.parse(JSON.stringify(show)), { now: () => 0 });
    const look = () => dmxOf(engine.state.show, engine.output(0).out, null);
    look();
    for (const { id, cues } of show.executors) {
      cues.forEach((_, cue) => { engine.run('goto', { exec: id, cue, fade: 0 }); look(); });
      engine.run('off', { exec: id, fade: 0 });
      engine.tick(0);
    }
    const ids = show.fixtures.map((f) => f.id);
    for (const { id, type } of show.presets) {
      if (type === 'time') continue;
      engine.run('hold', { list: [{ id, on: true, ids, via: {} }], anew: true });
      look();
    }
    return true;
  } catch {
    return false;
  }
}

// Shows from before effects could be edited keep their speed as rounds per bar.
function withEffects(show) {
  if (show.fades) return show;
  const now = (fx) => (fx.time ? fx : { ...newEffect(fx.shape), size: fx.size, spread: fx.spread, time: { beats: 4 / fx.rate }, i: fx.i, n: fx.n });
  const next = JSON.parse(JSON.stringify(show));
  for (const { cues } of next.executors) {
    for (const cue of cues) for (const entries of Object.values(cue.values)) for (const entry of Object.values(entries)) if (entry?.fx) entry.fx = now(entry.fx);
  }
  for (const preset of next.presets.filter((p) => p.type === 'effect')) {
    const { i, n, ...fx } = now(Object.values(Object.values(preset.values)[0] ?? preset.any)[0]);
    Object.assign(preset, { any: { [FX[fx.shape].attr]: fx }, values: {} });
  }
  let id = Math.max(0, ...next.presets.map((p) => p.id));
  next.presets.push(...[...standardEffects(), ...standardTimes()].map((p) => ({ id: ++id, ...p })));
  return { ...next, fades: { ...NO_FADES } };
}

// Shows from before there was a patch hold the demo rig, so they get the demo's patch.
export function readShow(show, demo) {
  const patched = show.types ? show : { ...show, types: demo().types, fixtures: show.fixtures.map((f) => ({ ...demo().fixtures.find((d) => d.id === f.id), ...f })) };
  const next = withEffects(patched);
  // and the ones from before pixels
  const count = (f) => f.pixels ?? pixelsOf(next.types.find((t) => t.id === f.type) ?? { channels: [] });
  // and from before all channels could be controlled
  const attrs = (f) => { const type = next.types.find((t) => t.id === f.type); return type ? attrsOf(type.channels) : f.attrs; };
  // and from before the stage could be set up, and before there were executors that are only a button
  const used = PLACES.filter((p) => next.fixtures.some((f) => f.place === p.name)).map((p) => p.name);
  const stage = next.stage ?? standardStage(used.length ? used : undefined);
  const executors = [...next.executors, ...noExecutors().filter((e) => !next.executors.some((x) => x.id === e.id))];
  return { ...next, stage, executors, timecode: readTimeline(next.timecode), fixtures: next.fixtures.map((f) => ({ ...f, attrs: attrs(f), pixels: count(f) })) };
}
