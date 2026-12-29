// QLC+'s fixture files (.qxf): one fixture with its modes. Reading gives types that the patch can take,
// writing makes a file that QLC+ and this console can read. The library is made with the same
// rules, see engine/make-library.js.
//
// A channel is [name, role, how]. A role says which of the console's values drives it. How says what its
// values mean, where that is not simply 0 to 255 (engine/dmx.js):
//   dim: [lowest, highest] when only a part of the channel dims
//   strobe: [open, slowest, fastest], or [open] when it can't strobe
//   gobo: the value of every gobo, open first
//   zoom: -1 when it goes from wide to narrow
//   wheel, prism, focus and everything without a role: where it rests and its ranges, see engine/channels.js

import { colourFrom } from './colours.js';
import { cellsOf, givesLight, gridOf, placeInGrid, tidyCells } from './engine/cells.js';
import { EXTRAS, RANGED, rangesOf, restOf, tidyHow } from './engine/channels.js';
import { leftAlone, pixelsOf } from './engine/patch.js';

// ── XML, as much of it as these files use ──
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (text) => text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, name) => {
  if (name[0] !== '#') return ENTITIES[name] ?? all;
  const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : all;
});
const escape = (text) => String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

class Tag {
  constructor(name, attrs) { Object.assign(this, { name, attrs, tags: [], text: '' }); }
  get(name) { return this.attrs[name]; }
  all(name) { return this.tags.filter((t) => t.name === name); }
  one(name) { return this.tags.find((t) => t.name === name); }
  textOf(name) { return this.one(name)?.text ?? ''; }
}
export function readXml(text) {
  const top = new Tag('', {});
  const open = [top];
  const parts = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<![^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (const [, raw, end, name, attrs, single, words] of text.matchAll(parts)) {
    const now = open.at(-1);
    if (raw !== undefined) now.text += raw;
    else if (words !== undefined) now.text += unescape(words);
    else if (end) {
      if (open.length < 2 || now.name !== end) throw new Error('This file is damaged');
      open.pop();
    } else if (name) {
      const tag = new Tag(name, Object.fromEntries([...attrs.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, key, a, b]) => [key, unescape(a ?? b)])));
      now.tags.push(tag);
      if (!single) open.push(tag);
    }
  }
  if (open.length > 1) throw new Error('This file is damaged');
  return top;
}

// ── What a channel does ──
const PRESETS = {
  IntensityMasterDimmer: 'dim', IntensityDimmer: 'dim', IntensityMasterDimmerFine: 'dimFine', IntensityDimmerFine: 'dimFine',
  PositionPan: 'pan', PositionPanFine: 'panFine', PositionTilt: 'tilt', PositionTiltFine: 'tiltFine',
  IntensityRed: 'r', IntensityGreen: 'g', IntensityBlue: 'b', IntensityWhite: 'w', IntensityAmber: 'a',
  IntensityUV: 'uv', IntensityLime: 'lime', IntensityIndigo: 'indigo',
  IntensityCyan: 'c', IntensityMagenta: 'm', IntensityYellow: 'y',
  ColorWheel: 'wheel', ColorMacro: 'wheel', GoboWheel: 'gobo',
  ShutterStrobeSlowFast: 'strobe', ShutterStrobeFastSlow: 'strobe',
  BeamZoomSmallBig: 'zoom', BeamZoomBigSmall: 'zoom', BeamFocusNearFar: 'focus', BeamFocusFarNear: 'focus',
};
const COLOURS = { Red: 'r', Green: 'g', Blue: 'b', White: 'w', Amber: 'a', UV: 'uv', Lime: 'lime', Indigo: 'indigo', Cyan: 'c', Magenta: 'm', Yellow: 'y' };
for (const [name, role] of Object.entries(COLOURS)) PRESETS[`Intensity${name}Fine`] = `${role}Fine`;
Object.assign(PRESETS, { BeamZoomFine: 'zoomFine', BeamFocusFine: 'focusFine' });
const GROUPS = { Colour: 'wheel', Gobo: 'gobo', Shutter: 'strobe', Prism: 'prism' };
const LEDS = Object.values(COLOURS);

function roleOf(channel) {
  const preset = channel.get('Preset');
  if (preset) return PRESETS[preset] ?? '';
  const name = channel.get('Name') ?? '';
  // QLC+ files these under Shutter too
  if (/iris|blade|framing|duration/i.test(name)) return '';
  const group = channel.one('Group');
  if (!group) return '';
  const kind = group.text.trim();
  const fine = group.get('Byte') === '1';
  if (kind === 'Pan' || kind === 'Tilt') return kind.toLowerCase() + (fine ? 'Fine' : '');
  const half = (role) => (role && fine ? `${role}Fine` : role);
  if (kind === 'Intensity') return half(COLOURS[channel.textOf('Colour').trim()] ?? (/dim|intens|master/i.test(name) ? 'dim' : ''));
  if (kind === 'Beam') return half(/zoom/i.test(name) ? 'zoom' : /focus/i.test(name) ? 'focus' : '');
  if (fine) return '';
  // The first gobo wheel, not its rotation
  if (kind === 'Gobo' && /rot|spin|speed|shake/i.test(name)) return '';
  return GROUPS[kind] ?? '';
}

const howOf = (channel, role) => howFrom(role, channel.get('Name') ?? '', channel.all('Capability').map((c) => (
  { min: Number(c.get('Min')), max: Number(c.get('Max')), preset: c.get('Preset') ?? '', name: c.text.trim(), text: c.text.trim().toLowerCase(), colours: [c.get('Res1'), c.get('Res2')].filter((one) => /^#[0-9a-f]{6}$/i.test(one ?? '')) })), channel.get('Preset') ?? '', channel.get('Default') === undefined ? null : Number(channel.get('Default')) || 0);

// `caps` are the ranges of a channel, { min, max, name, preset, colours }, and `text` is the name in small letters.
// `said` is where the channel rests, or null when the file does not say.
export function howFrom(role, name, caps, preset = '', said = null) {
  const rest = restFrom(role, name, caps, preset, said);
  if (!RANGED.includes(role) || caps.length < 2) return rest;
  return tidyHow(role, { rest, ranges: caps.map((c) => [c.min, c.max, c.name, ...(role === 'wheel' ? [c.colours?.length ? [...new Set(c.colours)].join('/') : slotColour(c, caps)] : [])]) });
}
// Where the beam goes past the wheel it is white, whatever that is called
const NOTHING = /^(no func|not used|no effect|off$)/;
function slotColour(c, caps) {
  if (!NOTHING.test(c.text)) return colourFrom(c.text);
  return caps.find((one) => NOTHING.test(one.text)) === c && !caps.some((one) => colourFrom(one.text) === '#ffffff' || one.colours?.[0]?.toLowerCase() === '#ffffff') ? '#ffffff' : null;
}

function restFrom(role, name, caps, preset, said) {
  const rest = said ?? 0;

  const find = (test) => caps.find(test);
  const middle = (c) => (c.min ? Math.floor((c.min + c.max) / 2) : 0);

  if (role === 'dim') {
    const part = find((c) => /dim|intens|0 ?%? ?(-|to|→|\.+) ?100/.test(c.text) && !c.text.includes('strobe') && c.max - c.min > 60);
    return part && (part.min > 1 || part.max < 254) ? [part.min, part.max] : null;
  }
  if (role === 'strobe') {
    if (preset) return preset === 'ShutterStrobeFastSlow' ? [0, 255, 1] : null;
    const isOpen = find((c) => ['ShutterOpen', 'LampOn'].includes(c.preset) && !/clos|blackout/.test(c.text))
      ?? find((c) => !c.preset && /\bopen$|^open|no func|no strob|nothing|^off|led on|light on|always on/.test(c.text));
    const slow = find((c) => ['StrobeSlowToFast', 'StrobeFreqRange'].includes(c.preset)) ?? find((c) => c.preset === 'StrobeFastToSlow')
      ?? find((c) => !c.preset && c.text.includes('strob') && !/random|sound|no strob/.test(c.text) && c.max - c.min > 20);
    let open = 0;
    if (isOpen) open = middle(isOpen);
    else { // not said
      const closed = find((c) => c.preset === 'ShutterClose' || /clos|blackout/.test(c.text));
      if (closed?.min === 0 && slow?.max !== 255) open = 255;
    }
    if (!slow) return [open];
    const back = slow.preset === 'StrobeFastToSlow' || /fast.*slow/.test(slow.text);
    return back ? [open, slow.max, slow.min] : [open, slow.min, slow.max];
  }
  if (role === 'gobo') {
    const isOpen = (c) => /open|no gobo|no func/.test(c.text);
    const slots = caps.filter((c) => c.preset === 'GoboMacro' || (!c.preset && !/shak|rot|scroll|spin|rainbow|rotat|speed/.test(c.text)));
    slots.sort((a, b) => isOpen(b) - isOpen(a) || a.min - b.min);
    return slots.length ? slots.slice(0, 20).map(middle) : null;
  }
  if (role === 'zoom') {
    const cap = caps.length === 1 ? caps[0] : null;
    return preset === 'BeamZoomBigSmall' || (cap && (cap.preset === 'BigToSmall' || /(wide|big|max).*(narrow|small|min)/.test(cap.text))) ? -1 : null;
  }
  if (role === 'pan' || role === 'tilt' || role.endsWith('Fine') || LEDS.includes(role)) return null;
  if (preset === 'ShutterIrisMinToMax') return 255;
  if (/iris/i.test(name) && !preset) {
    const opened = find((c) => c.text.includes('open') && !/clos|puls|min/.test(c.text));
    const opening = find((c) => /(clos|min|small).*(open|max|big)/.test(c.text));
    return (opened ? opened.min : opening ? opening.max : rest) || null;
  }
  if (said === null && role === 'wheel') return find((c) => /open|no func/.test(c.text))?.min || null;
  if (said === null && role === 'prism') return find((c) => c.preset === 'PrismEffectOff' || /open|no prism|no func|\boff\b|\bout\b|without/.test(c.text))?.min || null;
  return rest || null;
}

function described(channel) {
  const role = roleOf(channel);
  const how = howOf(channel, role);
  return [channel.get('Name') ?? '', role, ...(how === null ? [] : [how])];
}

// Degrees: [pan, tilt, zoom from, zoom to]. The first one that says wins.
function rangeOf(physicals) {
  const out = [0, 0, 0, 0];
  for (const found of physicals) {
    const [focus, lens] = [found.one('Focus'), found.one('Lens')];
    [focus?.get('PanMax'), focus?.get('TiltMax'), lens?.get('DegreesMin'), lens?.get('DegreesMax')]
      .forEach((value, i) => { out[i] ||= Math.round((Number(value) || 0) * 10) / 10; });
  }
  if (out[3] <= out[2]) out[2] = out[3] = 0;
  return out;
}
// Kilos and watts, the first ones that are said
function loadOf(physicals) {
  const first = (tag, key) => physicals.map((p) => Number(p.one(tag)?.get(key))).find((value) => value > 0);
  return { weight: first('Dimensions', 'Weight'), power: first('Technical', 'PowerConsumption') };
}
const physicalsIn = (tag) => tag.tags.flatMap((t) => (t.name === 'Physical' ? [t] : t.name === 'Mode' ? physicalsIn(t) : []));

// Heads that share all their channels are one light, and a head without light is none. A channel that
// several heads share is for the fixture as a whole.
function headsOf(mode, channels) {
  const heads = new Map();
  for (const head of mode.all('Head')) {
    const own = [...new Set(head.all('Channel').map((c) => Number(c.text)))].filter((i) => i < channels.length).sort((a, b) => a - b);
    if (own.some((i) => givesLight(channels[i][1]))) heads.set(own.join(), own);
  }
  const list = [...heads.values()];
  return {
    count: list.length,
    shared: channels.some((_, i) => list.filter((own) => own.includes(i)).length > 1 && list.some((own) => !own.includes(i))),
    cells: channels.map((_, i) => {
      const in_ = list.flatMap((own, k) => (own.includes(i) ? [k] : []));
      return in_.length === 1 ? in_[0] : null;
    }),
  };
}

// { maker, model, kind, channels, range, modes: [{ name, order, more, notes }], notes }. `more` is what a
// type needs besides its channels: how many pixels, their grid and their cells, and its own range.
export function readFixture(text) {
  const root = readXml(text.replace(/^\ufeff/, '')).one('FixtureDefinition');
  if (!root) throw new Error('This is not a QLC+ fixture file');
  const tags = root.all('Channel');
  const channels = tags.map(described);
  const index = new Map(tags.map((c, i) => [c.get('Name'), i]));
  const notes = new Set();
  const modes = [];
  const range = rangeOf(physicalsIn(root));
  for (const mode of root.all('Mode')) {
    const inside = mode.all('Channel').sort((a, b) => Number(a.get('Number')) - Number(b.get('Number')));
    if (!inside.length) continue;
    const name = mode.get('Name') ?? '';
    const lost = inside.filter((c) => !index.has(c.text)).map((c) => c.text);
    if (lost.length) {
      notes.add(`The mode "${name}" was left out, because "${lost[0]}" is not among the file’s channels`);
      continue;
    }
    if (inside.length > 512) {
      notes.add(`The mode "${name}" was left out, because it has more than 512 channels`);
      continue;
    }
    const order = inside.map((c) => index.get(c.text));
    const own = order.map((i) => channels[i]);
    const { count, cells, shared } = headsOf(mode, own);
    const layout = [mode, root].map((tag) => tag.one('Physical')?.one('Layout')).find(Boolean);
    const [cols, rows] = [Number(layout?.get('Width')) || 1, Number(layout?.get('Height')) || 1];
    if (shared) notes.add(`In "${name}" some cells share channels. Those channels are for the whole fixture here`);
    const { pixels, grid, cells: needed } = tidyCells({ channels: own, cells: count > 1 ? cells : own.map(() => null), grid: { cols, rows } });
if (pixels > 1 && rows > 1 && cols * rows !== pixels) notes.add(`"${name}" says ${cols} by ${rows} cells but has ${pixels}, so they are in one row here`);
    const turns = rangeOf([...physicalsIn(mode), ...physicalsIn(root)]);
    modes.push({
      name, order,
      more: { ...(pixels > 1 ? { pixels } : {}), ...(grid ? { grid } : {}), ...(needed ? { cells: needed } : {}), ...(String(turns) === String(range) ? {} : { range: turns }) },
    });
  }
  const most = Math.max(0, ...modes.map((m) => leftAlone(m.order.map((i) => channels[i])).length));
  if (most) notes.add(`The console can turn ${EXTRAS} channels that it has no name for. ${most === 1 ? 'One more stays' : `${most} more stay`} on the value to leave it on`);
  return { maker: root.textOf('Manufacturer'), model: root.textOf('Model'), kind: root.textOf('Type'), channels, range, modes, notes: [...notes], ...loadOf(physicalsIn(root)) };
}

// The types in a file, one for each mode, and what to know about them
export function typesFrom(text) {
  const { maker, model, channels, range, modes, notes, weight, power } = readFixture(text);
  if (!model.trim() || !modes.length) throw new Error('There is no fixture with channels in this file');
  return {
    notes, weight, power,
    types: modes.map((m) => ({
      maker, model, mode: m.name, own: true, channels: m.order.map((i) => [...channels[i]]), pixels: 1, ...(range.some(Boolean) ? { range } : {}), ...m.more,
    })),
  };
}

// ── Writing ──
const PRESET_OF = {
  dim: 'IntensityMasterDimmer', dimFine: 'IntensityMasterDimmerFine', pan: 'PositionPan', panFine: 'PositionPanFine', tilt: 'PositionTilt', tiltFine: 'PositionTiltFine',
  ...Object.fromEntries(Object.entries(COLOURS).map(([name, role]) => [role, `Intensity${name}`])),
  ...Object.fromEntries(Object.entries(COLOURS).map(([name, role]) => [`${role}Fine`, `Intensity${name}Fine`])),
  strobe: 'ShutterStrobeSlowFast', zoom: 'BeamZoomSmallBig', zoomFine: 'BeamZoomFine', focus: 'BeamFocusNearFar', focusFine: 'BeamFocusFine',
};
const cap = (min, max, text, preset, colours = []) => `  <Capability Min="${min}" Max="${max}"${preset ? ` Preset="${preset}"` : ''}${colours.map((c, i) => ` Res${i + 1}="${c}"`).join('')}>${escape(text)}</Capability>`;
const GROUP_OF = { wheel: 'Colour', prism: 'Prism', focus: 'Beam', '': 'Nothing' };
const capOf = ([from, to, name, colour]) => {
  const colours = colour?.split('/') ?? [];
  return cap(from, to, name, ['', 'ColorMacro', 'ColorDoubleMacro'][colours.length], colours);
};

function channelXml([name, role, how], inCell) {
  const lines = (group, caps, rest) => [
    ` <Channel Name="${escape(name)}"${rest !== undefined ? ` Default="${rest}"` : ''}>`, `  <Group Byte="0">${group}</Group>`, ...caps, ' </Channel>',
  ];
  const known = how !== undefined && how !== null;
  if (role === 'dim' && known) return lines('Intensity', [cap(how[0], how[1], 'Dimmer 0 - 100%')]);
  if (role === 'strobe' && known) {
    const [open, slow, fast] = how;
    const flash = slow === undefined ? [] : [slow <= fast ? cap(slow, fast, 'Strobe slow to fast', 'StrobeSlowToFast') : cap(fast, slow, 'Strobe fast to slow', 'StrobeFastToSlow')];
    return lines('Shutter', [cap(open, open, 'Open', 'ShutterOpen'), ...flash]);
  }
  if (role === 'gobo') {
    if (!known) return lines('Gobo', [cap(0, 255, 'Gobos or their speed, not known')]);
    // Reading sorts them by value, and the ones that are called open come first
    const open = how.findLastIndex((value, i) => value > how[i + 1]);
    return lines('Gobo', how.map((value, i) => cap(value, value, i && i > open ? `Gobo ${i}` : 'Open', 'GoboMacro')));
  }
  if (rangesOf(how).length) return lines(GROUP_OF[role], rangesOf(how).map(capOf), restOf(how));
  if (role === 'wheel') return lines('Colour', [cap(0, 255, 'Colours')], restOf(how));
  if (role === 'prism') return lines('Prism', [cap(0, 255, 'Prism')], restOf(how));
  const preset = role === 'zoom' && how === -1 ? 'BeamZoomBigSmall' : inCell && role.startsWith('dim') ? PRESET_OF[role].replace('Master', '') : PRESET_OF[role];
  if (preset) return [` <Channel Name="${escape(name)}"${typeof how === 'number' && how > 0 ? ` Default="${how}"` : ''} Preset="${preset}"/>`];
  return lines('Nothing', [cap(0, 255, name || 'Not known')], restOf(how));
}

// QLC+ finds the role of these in the name
const nameFor = ([name, role, how]) => {
  if (role === 'dim' && how && !/dim|intens|master/i.test(name)) return `${name} dimmer`;
  if (role === 'focus' && rangesOf(how).length && !/focus/i.test(name)) return `${name} focus`;
  if (role === 'gobo' && /rot|spin|speed|shake/i.test(name)) return 'Gobo wheel';
  if (role === 'strobe' && how && /iris|blade|framing|duration/i.test(name)) return 'Strobe';
  return name.trim() || 'Channel';
};

const physicalXml = ([pan, tilt, from, to] = [0, 0, 0, 0], roles, deep, { weight, power }) => [
  '<Bulb Type="" Lumens="0" ColourTemperature="0"/>', `<Dimensions Weight="${weight || 0}" Width="0" Height="0" Depth="0"/>`, `<Lens Name="Other" DegreesMin="${from}" DegreesMax="${to}"/>`,
  `<Focus Type="${roles.has('pan') ? 'Head' : 'Fixed'}" PanMax="${Math.round(pan)}" TiltMax="${Math.round(tilt)}"/>`, `<Technical PowerConsumption="${Math.round(power || 0)}" DmxConnector="Other"/>`,
].map((line) => `${' '.repeat(2 + deep)}${line}`);

// A file with all of these types as modes of one fixture
export function writeFixture(types, load = {}) {
  const first = types[0];
  const roles = new Set(types.flatMap((t) => t.channels.map(([, role]) => role)));
  const notes = new Set();
  const channels = new Map(); // name -> what it is, the same one is used in every mode that has it
  const modes = types.map((type, n) => {
    const pixels = pixelsOf(type);
    const cells = cellsOf(type, pixels);
    const used = new Set();
    const names = type.channels.map(([name, role, how], i) => {
      const wanted = nameFor([name, role, how]);
      const same = JSON.stringify([role, how ?? null]);
      let text = wanted;
      const free = () => !used.has(text) && (!channels.has(text) || channels.get(text).same === same);
      if (!free() && cells[i] !== null) text = `${wanted} ${cells[i] + 1}`;
      for (let no = 2; !free(); no++) text = `${wanted} ${no}`;
      used.add(text);
      channels.set(text, { same, channel: [text, role, how], inCell: cells[i] !== null });
      return text;
    });
    // QLC+ has one order, row by row from the top left, so the heads are written in that order
    const grid = gridOf({ ...type, pixels });
    const place = (k) => { const [col, row] = placeInGrid(grid, k); return row * grid.cols + col; };
    const heads = pixels < 2 ? [] : Array.from({ length: pixels }, (_, k) => k).sort((a, b) => place(a) - place(b));
    if (heads.some((k, i) => k !== i)) notes.add('QLC+ counts cells row by row from the top left, so the cells have other numbers in the file. They light up in the same places');
    return [
      ` <Mode Name="${escape(type.mode || `${type.channels.length} channels`)}${types.some((t, i) => i < n && t.mode === type.mode) ? ` (${n + 1})` : ''}">`,
      '  <Physical>', ...physicalXml(type.range, roles, 1, load), `   <Layout Width="${grid.cols}" Height="${grid.rows}"/>`, '  </Physical>',
      ...names.map((name, i) => `  <Channel Number="${i}">${escape(name)}</Channel>`),
      ...heads.flatMap((k) => ['  <Head>', ...cells.flatMap((cell, i) => (cell === k ? [`   <Channel>${i}</Channel>`] : [])), '  </Head>']),
      ' </Mode>',
    ];
  });
  const most = Math.max(...types.map(pixelsOf));
  const kind = roles.has('pan') ? 'Moving Head' : most > 1 ? 'LED Bar (Pixels)' : roles.has('r') || roles.has('c') ? 'Color Changer' : roles.has('dim') ? 'Dimmer' : 'Other';
  if (!first.maker) notes.add('The type has no maker, so the file says "Own"');
  const text = [
    '<?xml version="1.0" encoding="UTF-8"?>', '<!DOCTYPE FixtureDefinition>', '<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">',
    ' <Creator>', '  <Name>StageWire Console</Name>', '  <Version>1</Version>', '  <Author></Author>', ' </Creator>',
    ` <Manufacturer>${escape(first.maker || 'Own')}</Manufacturer>`, ` <Model>${escape(first.model)}</Model>`, ` <Type>${kind}</Type>`,
    ...[...channels.values()].flatMap(({ channel, inCell }) => channelXml(channel, inCell)),
    ...modes.flat(),
    ' <Physical>', ...physicalXml(types.find((t) => t.range)?.range, roles, 0, load), ' </Physical>', '</FixtureDefinition>', '',
  ].join('\n');
  return { text, notes: [...notes], name: `${[first.maker || 'Own', first.model].join('-').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}.qxf` };
}
