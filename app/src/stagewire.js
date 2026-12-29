// Turns what StageWire's API says about a job into a rig the console can take (engine/sync.js):
// GET /jobs/{id}, /jobs/{id}/graph and /jobs/{id}/fixture-types.
//
// StageWire measures in centimetres from the back left corner of the stage, y towards the audience.
// The console measures in metres from the middle of the front edge of the stage, z up from the deck.

import { ROLES } from './engine/patch.js';
import { libraryModes, libraryOptions, libraryRow } from './library.js';

const ROLE_OF = {
  dimmer: 'dim', dimmer_fine: 'dimFine', red: 'r', green: 'g', blue: 'b', white: 'w', amber: 'a', lime: 'lime', uv: 'uv',
  cyan: 'c', magenta: 'm', yellow: 'y', pan: 'pan', pan_fine: 'panFine', tilt: 'tilt', tilt_fine: 'tiltFine', zoom: 'zoom',
  shutter: 'strobe', color_wheel: 'wheel', gobo_wheel: 'gobo',
};
// The ones that must be on the same channel before two channel lists can be the same mode
const TELLING = ['dim', 'r', 'g', 'b', 'c', 'm', 'y', 'pan', 'tilt', 'zoom'];

const number = (value) => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value));
const plain = (text) => String(text ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const round = (value) => Math.round(value * 10) / 10;

// The channels as StageWire's 3D view knows them. One it has no meaning for does nothing here.
function channelsOf(size, visual) {
  const channels = Array.from({ length: size }, (_, i) => [`Channel ${i + 1}`, '']);
  const cells = visual?.cells ?? [];
  const where = channels.map(() => null); // the cell of every channel
  const set = ({ offset, attribute }, cell) => {
    const role = ROLE_OF[attribute];
    if (role && offset <= size) channels[offset - 1] = [`${ROLES[role]}${cell === undefined ? '' : ` ${cell + 1}`}`, role];
    if (role && offset <= size && cell !== undefined) where[offset - 1] = cell;
  };
  (visual?.channels ?? []).forEach((c) => set(c));
  cells.forEach((cell, i) => cell.forEach((c) => set(c, i)));
  return { channels, pixels: Math.max(1, cells.length), ...(cells.length > 1 ? { cells: where } : {}) };
}

// The same type and mode in the console's own library, which knows more about it: strobe speeds,
// gobos and pixels. Never a guess: the name has to be the same, and so do the channels.
let names;
function inLibrary(maker, model, mode, size, known) {
  if (!names) {
    names = new Map();
    libraryOptions.forEach(({ value }) => {
      const row = libraryRow(value);
      for (const name of [plain(row.maker + row.model), plain(row.model)]) names.set(name, [...(names.get(name) ?? []), value]);
    });
  }
  const full = plain(maker + model);
  let rows = names.get(full) ?? [];
  if (!rows.length && !maker) rows = names.get(plain(model)) ?? [];
  if (!rows.length) rows = (names.get(plain(model)) ?? []).filter((row) => plain(libraryRow(row).maker) === plain(maker));
  if (new Set(rows.map((row) => libraryRow(row).maker)).size > 1) return null; // two makers have one of that name
  const agrees = (m) => m.channels.every(([, role], i) => !known[i][1] || known[i][1] === role || !(TELLING.includes(role) || TELLING.includes(known[i][1])));
  const modes = rows.flatMap((row) => libraryModes(row)).filter((m) => m.channels.length === size && agrees(m));
  return modes.find((m) => plain(m.mode) === plain(mode)) ?? (modes.length === 1 ? modes[0] : null);
}

function typeOf(attributes, types) {
  const type = types.find((t) => t.id === attributes.fixture_type_id);
  const mode = type?.modes.find((m) => m.id === attributes.fixture_mode_id);
  const maker = (type?.manufacturer ?? '').trim();
  const model = (type?.name || attributes.fixture_type || 'Fixture').trim();
  const modeName = (mode?.name || attributes.channel_mode || '').trim();
  const size = Math.min(512, number(mode?.footprint) || number(attributes.footprint) || number(attributes.footprint_channels) || 1);
  const { channels, pixels, cells } = channelsOf(size, mode?.visual);
  const found = inLibrary(maker, model, modeName, size, channels);
  const { pan_deg: pan, tilt_deg: tilt, beam_deg: from, beam_full_deg: to } = mode?.visual ?? {};
  const own = { maker, model, mode: modeName, channels, pixels, ...(cells ? { cells } : {}), ...(pan || tilt || (from && to) ? { range: [pan ?? 0, tilt ?? 0, to && from ? Math.min(from, to) : 0, to && from ? Math.max(from, to) : 0] } : {}) };
  // The layout is part of it, so a layout that is filled in later in StageWire comes here too
  return { type: found ?? own, key: [maker, model, modeName, size, found ? '' : channels.map(([, role]) => role).join()].join('|') };
}

export function rigFrom({ job, graph, types }) {
  const stageW = number(job.stage_width_cm) || 1000;
  const stageD = number(job.stage_height_cm) || 600;
  const deck = number(job.venue_stage_deck_height_cm) ?? 0;
  const at = (x, y) => [round((x - stageW / 2) / 100), round((y - stageD) / 100)];
  // How high the floor is there, seen from the stage: beside the stage it is the hall's own floor
  const floor = (x, y, level) => (level !== 'ground' && x >= 0 && x <= stageW && y >= 0 && y <= stageD ? 0 : -deck);
  const height = (cm) => round(Math.max(0, cm / 100));

  const points = graph.devices.filter((d) => d.kind === 'rigging_point');
  const trusses = [];
  const hooks = new Map(); // graph id -> { sw, pos } of a truss or a single point
  for (const p of points) {
    const shape = p.attributes?.plot_shape;
    const ends = Array.isArray(shape?.points) ? shape.points.map(([x, y]) => [Number(x), Number(y)]) : [];
    const [mx, my] = ends.length ? [0, 1].map((i) => ends.reduce((sum, end) => sum + end[i], 0) / ends.length) : [stageW / 2, stageD - 200];
    const trim = number(p.attributes?.trim_height_cm);
    const z = height((trim || 400) + (trim ? floor(mx, my) : 0));
    const [x, y] = at(mx, my);
    if (shape?.kind === 'point') hooks.set(p.id, { pos: [x, y, z] });
    else {
      // One that is not drawn in StageWire hangs over the stage until it is
      const length = ends.length === 2 ? Math.max(0.5, round(Math.abs(ends[1][0] - ends[0][0]) / 100)) : round(stageW / 100);
      trusses.push({ sw: p.id, name: (p.name || 'Truss').trim(), x, y, z: Math.max(0.5, z), length });
      hooks.set(p.id, { sw: p.id, z: Math.max(0.5, z) });
    }
  }

  const devices = graph.devices.filter((d) => d.attributes?.fixture_id)
    .sort((a, b) => (a.attributes.fixture_position ?? 0) - (b.attributes.fixture_position ?? 0) || (a.attributes.fixture_id < b.attributes.fixture_id ? -1 : 1));
  const fixtures = devices.map((d) => {
    const a = d.attributes;
    const hook = hooks.get(a.rigging_point_id);
    const { type, key } = typeOf(a, types);
    const fixture = { sw: a.fixture_id, name: (d.name || type.model).trim(), universe: number(a.universe) || 1, address: number(a.dmx_address), type, key, place: (a.location ?? '').trim() };
    if (hook?.sw) fixture.on = hook.sw;
    if (number(d.canvas_x_cm) !== null && number(d.canvas_y_cm) !== null) {
      const turn = ((number(d.canvas_rotation) ?? 0) * Math.PI) / 180;
      const [w, h] = [number(a.width_cm) || 40, number(a.depth_cm) || 40];
      const cx = d.canvas_x_cm + (w / 2) * Math.cos(turn) - (h / 2) * Math.sin(turn);
      const cy = d.canvas_y_cm + (w / 2) * Math.sin(turn) + (h / 2) * Math.cos(turn);
      const own = number(d.canvas_elevation_cm);
      const z = own === null && hook ? hook.z ?? hook.pos[2] : height((own ?? 0) + floor(cx, cy, d.canvas_level) + 20);
      fixture.pos = [...at(cx, cy), z];
    } else if (hook?.pos) fixture.pos = hook.pos;
    return fixture;
  });
  return { job: { id: job.id, title: job.title }, stage: { width: round(stageW / 100) }, trusses, fixtures };
}

// Fixtures that the console can't light, because nobody has said what their channels do
export const isBlank = ({ type }) => type.channels.every(([, role]) => !role);
