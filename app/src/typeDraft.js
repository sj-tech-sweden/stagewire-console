// What the fixture editor works on. A mode is { id, mode, rows, grid }, and a row is one channel:
// { name, role, how, cell }, where cell is null for a channel that is for the whole fixture.

import { cellsOf, givesLight, gridOf, placeInGrid, tidyCells } from './engine/cells.js';
import { coarseOf, isFine, RANGED, rangesOf, tidyHow } from './engine/channels.js';
import { levelsOf } from './engine/dmx.js';
import { pixelsOf, ROLES } from './engine/patch.js';
import { colourFrom } from './colours.js';
import { howFrom } from './qxf.js';

// Role -> the role of a fine channel beside it, for the ones that can have it
export const FINE = Object.fromEntries(Object.keys(ROLES).filter(isFine).map((role) => [coarseOf(role), role]));
export const CELL_KINDS = {
  RGB: ['r', 'g', 'b'], RGBW: ['r', 'g', 'b', 'w'], RGBA: ['r', 'g', 'b', 'a'], RGBWA: ['r', 'g', 'b', 'w', 'a'], 'RGBWA and UV': ['r', 'g', 'b', 'w', 'a', 'uv'],
  Dimmer: ['dim'], 'Dimmer and RGB': ['dim', 'r', 'g', 'b'], 'Dimmer and RGBW': ['dim', 'r', 'g', 'b', 'w'], 'Warm and cold white': ['a', 'w'],
};

export function modeOf(type) {
  const pixels = pixelsOf(type);
  const cells = cellsOf(type, pixels);
  return {
    id: type.id, mode: type.mode ?? '', range: type.range, grid: { ...gridOf({ ...type, pixels }) },
    rows: type.channels.map(([name, role, how], i) => ({ name, role, how: how ?? null, cell: cells[i] })),
  };
}
export function typeOfMode({ maker, model }, draft) {
  const { id, mode, range, grid, rows } = draft;
  const tidy = tidyCells({
    channels: rows.map(({ name, role, how }) => [name.trim() || ROLES[role], role, ...(how === null ? [] : [how])]), cells: rows.map((r) => r.cell), grid,
  });
  return { ...(id ? { id } : {}), maker, model, mode, own: true, ...(range ? { range } : {}), ...tidy };
}
// How many cells have light, and what is wrong with the grid
export const cellCount = (mode) => new Set(mode.rows.filter((r) => r.cell !== null && givesLight(r.role) && !isFine(r.role)).map((r) => r.cell)).size;
export function gridProblem(mode) {
  const { cols, rows } = mode.grid;
  const have = cellCount(mode);
  const want = cols * rows;
  if (want === have || (want === 1 && have < 2)) return '';
  return `${cols} × ${rows} is ${want} cell${want > 1 ? 's' : ''}, but the channels light up ${have || 'none'}. Fill in the cells, or change the number`;
}
export const spotsOf = ({ grid }) => Array.from({ length: grid.cols * grid.rows }, (_, k) => placeInGrid(grid, k));

const nameOf = (role, cell) => `${ROLES[role]}${cell === null ? '' : ` ${cell + 1}`}`;
export const newRow = (role = '', cell = null) => ({ name: nameOf(role, cell), role, how: null, cell });

// The same channel with another role. Its ranges stay when that makes sense, and get colours on a wheel.
export function asRole(how, role) {
  if (!RANGED.includes(role) || !rangesOf(how).length) return null;
  return tidyHow(role, { ...how, ranges: how.ranges.map((r) => [...r.slice(0, 3), r[3] ?? colourFrom(r[2])]) });
}

// Puts new channels for the cells where the old ones began, or last. By colour: first red of every cell, then green.
export function fillCells(mode, roles, byColour = false) {
  const count = mode.grid.cols * mode.grid.rows;
  const single = count < 2;
  const from = mode.rows.findIndex((r) => r.cell !== null);
  // The colours of a plain fixture that becomes one with cells go too
  const keep = (r) => r.cell === null && !(from < 0 && givesLight(r.role) && !r.role.startsWith('dim'));
  const at = from < 0 ? mode.rows.findIndex((r) => !keep(r)) : from;
  const before = mode.rows.slice(0, at < 0 ? undefined : at).filter(keep);
  const after = at < 0 ? [] : mode.rows.slice(at).filter(keep);
  const cells = Array.from({ length: count }, (_, k) => (single ? null : k));
  const row = (role, cell) => newRow(role, cell);
  const filled = byColour ? roles.flatMap((role) => cells.map((cell) => row(role, cell))) : cells.flatMap((cell) => roles.map((role) => row(role, cell)));
  mode.rows = [...before, ...filled, ...after];
}

// A fine channel after each of these, where there is none yet
export function addFine(mode, picked) {
  mode.rows = mode.rows.flatMap((r, i) => {
    const fine = FINE[r.role];
    return picked.includes(r) && fine && mode.rows[i + 1]?.role !== fine ? [r, { ...newRow(fine, r.cell), name: `${r.name} fine` }] : [r];
  });
}

// ── Reading a list from a manual ──
const WORDS = [
  [/speed|time|curve|reset|function|program|auto|sound|music|index|rotat|spin|shake|duration|frost|iris|blade/, ''],
  [/strob|shutter/, 'strobe'], [/\bpan\b/, 'pan'], [/\btilt\b/, 'tilt'], [/gobo/, 'gobo'], [/zoom/, 'zoom'], [/focus/, 'focus'], [/prism/, 'prism'],
  [/colou?r|\bctc?\b|\bcto\b/, 'wheel'], [/\buv\b|ultra ?violet/, 'uv'], [/lime/, 'lime'], [/indigo/, 'indigo'], [/amber|warm/, 'a'],
  [/white|cold|cool/, 'w'], [/cyan/, 'c'], [/magenta/, 'm'], [/yellow/, 'y'], [/\bred\b/, 'r'], [/green/, 'g'], [/blue/, 'b'],
  [/dim|intens|master|brightness/, 'dim'], [/^macro/, ''],
];
const LETTERS = { r: 'r', g: 'g', b: 'b', w: 'w', a: 'a', c: 'c', m: 'm', y: 'y', d: 'dim' };
export function roleFrom(name) {
  const text = name.toLowerCase().replace(/[_/]/g, ' ').replace(/([a-z])(\d)/g, '$1 $2').trim();
  if (/strob/.test(text)) return 'strobe';
  const fine = /\bfine\b|16.?bit|\blsb\b/.test(text);
  const role = WORDS.find(([test]) => test.test(text))?.[1] ?? LETTERS[text.replace(/[\s\d]/g, '')] ?? '';
  return fine ? FINE[role] ?? '' : role;
}

// "RGBW", "Dimmer RGB" or "red, green, blue" as the roles of one cell, or null
function patternOf(text) {
  const roles = [];
  for (const word of text.trim().split(/[\s,+&]+|\band\b/i).filter(Boolean)) {
    if (/^(cells?|pixels?|leds?|heads?|\d+)$/i.test(word)) continue;
    const letters = word.replace(/uv$/i, '');
    if (/^[RGBWACMY]{2,6}$/i.test(letters) && /^(rgb|cmy|ww|cw|wa|aw)/i.test(letters)) roles.push(...[...letters.toLowerCase()].map((l) => LETTERS[l]), ...(letters === word ? [] : ['uv']));
    else if (roleFrom(word)) roles.push(roleFrom(word));
    else return null;
  }
  return roles.length ? roles : null;
}

// A line such as "0-10 Open", with the same start as a range has or none
const TO = String.raw`(?:[-–—…~⇔↔ó]|\.\.+|\bto\b)`;
const VALUES = new RegExp(String.raw`^\s*(\d{1,3})\s*(?:${TO}\s*(\d{1,3}))?(?![\d%]|\s*%)\s*[:=.,;)|\t ]*(.*)$`, 'i');
const INSIDE = new RegExp(String.raw`^(.*?\D)\s*\b(0{1,3}\s*${TO}\s*\d{1,3}(?![\d%]|\s*%).*)$`, 'i'); // "Strobe 0-10 Open" on one line
const rangeFrom = (min, max, text) => ({ min, max, preset: '', name: text.trim(), text: text.trim().toLowerCase() });
const nameRange = (cap, text) => Object.assign(cap, rangeFrom(cap.min, cap.max, text));

// The ranges of one channel from text, or null. A line can also start with only its first value: "10 Red".
// The name can be on the line below its values, and the heading of the channel can be above them.
export function readRanges(role, name, text) {
  const found = [];
  let whole = false; // a line with both ends
  for (const line of text.split(/\r?\n/).filter((one) => one.trim())) {
    const m = line.match(VALUES);
    if (m && Number(m[1]) < 256 && Number(m[2] ?? 0) < 256) {
      if (m[2] !== undefined && !whole) {
        if (Number(m[1]) === 0) found.length = 0;
        whole = true;
      }
      found.push([Number(m[1]), m[2], m[3]]);
    } else if (found.length && !found.at(-1)[2]) found.at(-1)[2] = line;
  }
  const caps = found.map(([from, to, what], i) => rangeFrom(from, Number(to ?? (found[i + 1]?.[0] ?? 256) - 1), what)).filter((c) => c.max >= c.min);
  // One range is not worth keeping unless it has a name
  if (!caps.length || caps.every((c) => !c.name)) return null;
  return howFrom(role, name, caps.length > 1 ? caps : [...caps, rangeFrom(255, 255, '')]);
}

const NUMBERED = /^\s*(?:ch(?:annel|an|\.)?|dmx)?\s*(\d+)(?!\w|\s*-?\s*bit)/i;
// What stands around the table on the page: its title, the names of its columns, the foot of the page and notes
const TITLE = /\b\d+\s*-?\s*ch(annels?|s)?\b.*\b(dmx|modes?|values?|functions?)\b|\bmodes?\b.*\b\d+\s*-?\s*ch(annels?|s)?\b|^\s*\d+\s*-?\s*ch(annels?|s)?\s*:?\s*$|\bdmx (values?|functions?|chart|table|traits)\b/i;
const COLOURS = /\bcolou?rs?\b.*\b(table|chart|list)\b/i; // a table apart, with the colours of a macro channel
const isTitle = (line) => TITLE.test(line) && line.match(VALUES)?.[2] === undefined;
const COLUMNS = /^[\s|]*(?:(?:dmx|channels?|ch|values?|functions?|descriptions?|percent|settings?|no|and|from|to)\b[\s.|/&]*){2,}$|^\s*(channels?|values?|functions?)\s*$/i;
const AROUND = /©|\bwww\.|\bmanual\b.*\bpage\b|^\s*page \d+|^\s*(when|note|channels? \d.*\bwill)\b|.{25,}\.\s*$/i;

// Channels from text, one on each line, as a manual has them. It may start with the number of the channel:
//   1 Master dimmer        3-26: RGB          8 x RGBW
// Lines with values under a channel, such as "0-10 Open", say what its values do. In text copied from a table
// each cell can be on a line of its own: the number, the name, the values and what they do.
export function readList(text) {
  const rows = [];
  const notes = [];
  let caps = [];
  let nameless = false; // the last channel had only its number so far
  let lines = text.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length === 1 && !/^\s*\d+\s*[-–x×]/.test(lines[0])) lines = lines[0].split(/[,;\t]/).filter((line) => line.trim());
  // With numbers, a line without one belongs to the channel above it. Without them it is the next channel.
  const numbered = lines.filter((line) => NUMBERED.test(line) && !(line.match(VALUES)?.[2])).length > 1;
  const finish = () => {
    const last = rows.at(-1);
    if (last && nameless) {
      // Only values: they say what it is
      const said = caps.find((c) => c.name)?.name ?? '';
      Object.assign(last, { name: said || `Channel ${rows.length}`, role: roleFrom(said) });
    }
    nameless = false;
    if (last && caps.length) last.how = howFrom(last.role, last.name, caps);
    caps = [];
  };
  let next = 0; // the cells that lines such as "8 x RGB" have made
  const add = (role, name, cell = null) => rows.push({ name: name || nameOf(role, cell), role, how: null, cell });
  const many = (count, roles) => {
    for (let k = 0; k < count; k++) for (const role of roles) add(role, '', next + k);
    next += count;
  };
  // Takes "0-10 Open" for the last channel, if it can't be the number of a channel
  const valuesFrom = (line) => {
    const m = line.match(VALUES);
    if (!m || !rows.length) return false;
    const min = Number(m[1]);
    const max = Number(m[2] ?? m[1]);
    const top = caps.length ? Math.max(...caps.map((c) => c.max)) : -1;
    const own = min === rows.length + 1; // it can be the next channel
    if (max > 255 || max < min) return false;
    if (m[2] === undefined ? !(min === 0 || (caps.length && min === top + 1 && !own)) : !(min === 0 || (caps.length ? min === top + 1 || (min > top && !own) : min <= rows.length))) return false;
    const there = caps.find((c) => c.min <= max && c.max >= min);
    if (!there) caps.push(rangeFrom(min, max, m[3]));
    // The same values do something else in another program
    else if (there.min === min && there.max === max && m[3]) nameRange(there, there.name ? `${there.name} / ${m[3]}` : m[3]);
    return true;
  };
  for (const line of lines) {
    if (isTitle(line) || COLUMNS.test(line) || (numbered && AROUND.test(line))) continue;
    if (valuesFrom(line)) continue;
    const number = line.match(NUMBERED)?.[1];
    const blank = caps.find((c) => !c.name);
    // The name of the channel or of its values, or the rest of a long one
    if (numbered && rows.length && (number === undefined || (blank && Number(number) !== rows.length + 1))) {
      const more = line.trim();
      const last = rows.at(-1);
      if (nameless) {
        Object.assign(last, { name: more, role: roleFrom(more) });
        nameless = false;
      } else if (blank) nameRange(blank, more);
      else if (caps.length) nameRange(caps.at(-1), `${caps.at(-1).name} ${more}`);
      else Object.assign(last, { name: `${last.name} ${more}`, role: roleFrom(`${last.name} ${more}`) });
      continue;
    }
    finish();
    const times = line.match(/^\s*(\d+)\s*[x×*]\s*(.+)$/i);
    if (times) {
      const roles = patternOf(times[2]);
      if (roles && rows.length + times[1] * roles.length <= 512) many(Number(times[1]), roles);
      else notes.push(`"${line.trim()}" was not understood`);
      continue;
    }
    let [, from, to, rest] = line.match(/^\s*(?:(?:ch(?:annel|an|\.)?|dmx)?\s*(\d+)\s*(?:(?:[-–]|to)\s*(\d+))?(?!\w|\s*-?\s*bit)\s*[:=.,;)|\t-]*)?\s*(.*)$/i);
    // The values on the line of the channel: "1 0-255 Red" or "2 Strobe 0-10 Open"
    let values = '';
    const straight = line.match(/^\s*(?:ch(?:annel|an|\.)?|dmx)?\s*(\d+)[\s|:]+(0{1,3}\s*(?:[-–—…~⇔↔ó]|\.\.+|to)\s*\d{1,3}(?![\d%]|\s*%).*)$/i);
    if (straight) [from, to, rest, values] = [straight[1], undefined, '', straight[2]];
    else if (INSIDE.test(rest)) [, rest, values] = rest.match(INSIDE);
    const name = rest.split(/\t|\||;|,(?!\s)/)[0].replace(/^"|"$/g, '').replace(/[\s:|-]+$/, '').trim();
    if (!name && from === undefined) continue;
    const start = from === undefined ? rows.length + 1 : Number(from);
    if (start > 512 || Number(to) > 512) {
      notes.push(`"${line.trim()}" is past channel 512 and was left out`);
      continue;
    }
    if (start <= rows.length) notes.push(`"${line.trim()}" has a number that was there already, so it became channel ${rows.length + 1}`);
    while (rows.length + 1 < start) add('', `Channel ${rows.length + 1}`);
    const size = to === undefined ? 1 : Math.max(1, Number(to) - start + 1);
    if (size === 1) {
      add(roleFrom(name), name);
      nameless = !name;
      if (values) valuesFrom(values);
      continue;
    }
    const roles = patternOf(name);
    if (roles && size % roles.length === 0 && size > roles.length) many(size / roles.length, roles);
    else if (roles?.length === size) roles.forEach((role) => add(role, ''));
    else for (let i = 0; i < size; i++) add(roleFrom(name), `${name} ${i + 1}`);
  }
  finish();

  // Numbers in the names tell the cells: Red 1, Green 1, Blue 1, Red 2. Without them the order does.
  if (!next) {
    const numbers = rows.map((r) => (givesLight(r.role) ? Number(r.name.replace(/\b16.?bit/i, '').match(/(\d+)(?!.*\d)/)?.[1] ?? NaN) : NaN));
    const found = [...new Set(numbers.filter((n) => !Number.isNaN(n)))].sort((a, b) => a - b);
    if (found.length > 1) rows.forEach((r, i) => { r.cell = Number.isNaN(numbers[i]) ? null : found.indexOf(numbers[i]); });
    else {
      const channels = rows.map((r) => [r.name, r.role]);
      cellsOf({ channels }, pixelsOf({ channels })).forEach((cell, i) => { rows[i].cell = cell; });
    }
  }
  if (rows.length > 512) notes.push('Only the first 512 channels were taken');
  return { rows: rows.slice(0, 512), notes };
}

// All the modes in text with the tables of a manual: [{ mode, rows, notes }]. A table begins with a title such as
// "11 Channel - DMX Values & Functions". When its numbers go on from the one before it is the same mode.
export function readModes(text) {
  const parts = [{ count: null, lines: [], last: 0 }];
  let title = null; // { count } since a title or the names of the columns came by
  let colours = null; // the lines of the table with colours
  let inColours = false;
  for (const line of text.split(/\r?\n/).filter((one) => one.trim())) {
    const above = parts.at(-1).lines.at(-1)?.match(VALUES);
    // "See the colour chart" is what a value does, also on the line below it
    const said = /^\s*\W*(see|refer)\b/i.test(line) || (above?.[2] !== undefined && !above[3]);
    if (COLOURS.test(line) && !said && line.match(VALUES)?.[2] === undefined && !NUMBERED.test(line)) {
      inColours = true;
      colours ??= [];
      continue;
    }
    if (isTitle(line) || COLUMNS.test(line)) {
      const count = isTitle(line) ? line.match(/(\d+)\s*-?\s*ch/i)?.[1] : undefined;
      if (count || !inColours) inColours = false;
      title = { count: count ? Number(count) : title?.count ?? null };
      continue;
    }
    if (inColours) {
      if (!AROUND.test(line)) colours.push(line);
      continue;
    }
    const part = parts.at(-1);
    const number = line.match(VALUES)?.[2] === undefined ? Number(line.match(NUMBERED)?.[1] ?? NaN) : NaN;
    if (title && !Number.isNaN(number)) {
      // What came before the first table is not a part of it
      if (!part.last) Object.assign(part, { count: title.count, lines: [] });
      else if (number <= part.last && number === 1) parts.push({ count: title.count, lines: [], last: 0 });
      title = null;
    }
    const now = parts.at(-1);
    if (number === now.last + 1 || (!now.last && number)) now.last = number;
    now.lines.push(line);
  }
  return parts.map(({ count, lines }) => {
    const { rows, notes } = readList(lines.join('\n'));
    if (count && rows.length && count !== rows.length) notes.unshift(`The title says ${count} channels, and ${rows.length} were found`);
    if (colours) for (const row of rows) if (row.role === 'wheel' && !rangesOf(row.how).length) row.how = readRanges('wheel', row.name, colours.join('\n'));
    return { mode: count ? `${count} channel` : '', rows, notes };
  }).filter((m) => m.rows.length);
}

// The levels that light up these cells of a type, or all of it when there are none, in a colour from 0 to 255.
export function lightUp(type, cells, [r, g, b]) {
  const pixels = pixelsOf(type);
  const on = { dim: 100, level: 100, r, g, b };
  const parts = Array.from({ length: pixels }, (_, k) => (!cells.length || cells.includes(k) ? on : { ...on, level: 0 }));
  return levelsOf(type, {}, { ...on, strobe: 0, pan: 0, tilt: 0, gobo: 0, zoom: 30, ...(pixels > 1 ? { pixels: parts } : {}) });
}
