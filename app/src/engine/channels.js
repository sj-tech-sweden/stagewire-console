// The channels that have ranges: a colour wheel, a prism, focus and everything that the console has no
// role for, such as frost, an iris or macros. What such a channel says about its values is its `how`:
//   a number: where it rests
//   { rest, ranges: [[from, to, name, colour], ...] }: that, and what the values between from and to do.
//   The colour is "#rrggbb", or "#rrggbb/#rrggbb" where half of the beam has another one.
// A range only gives values a name. Turning goes through all of them, as on a grandMA.

export const RANGED = ['wheel', 'prism', 'focus', ''];
export const EXTRAS = 12; // how many channels without a role can be turned, x1 to x12 in rig.js
export const AUTO = -1; // a colour wheel that follows the colour

export const rangesOf = (how) => how?.ranges ?? [];
export const restOf = (how) => (typeof how === 'number' ? how : how?.rest ?? 0);
export const middleOf = ([from, to]) => (from ? Math.floor((from + to) / 2) : 0);
export const rangeAt = (how, value) => rangesOf(how).find(([from, to]) => value >= from && value <= to);
export const isFine = (role) => role.endsWith('Fine');
export const coarseOf = (role) => role.replace(/Fine$/, '');

const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
// The colour of a range as red, green and blue. Half and half is what lies between them.
export function rgbOf(colour) {
  if (!colour) return null;
  const [one, two] = colour.split('/').map(parts);
  return two ? one.map((c, i) => Math.round((c + two[i]) / 2)) : one;
}

// Works something out once for each thing it is asked about. Not with a WeakMap: Qt's JavaScript crashes when it looks
// in one after a key has been cleaned away. So it forgets everything now and then instead.
const MOST = 200;
export function remembered(find) {
  const known = new Map();
  return (thing) => {
    if (!known.has(thing)) {
      if (known.size >= MOST) known.clear();
      known.set(thing, find(thing));
    }
    return known.get(thing);
  };
}

// What the console has to know about a list of channels, the same for every frame:
// { mixes, wheel, focus, prism, extras, rest, seen }. The first four are places in the list, extras are the
// places of x1, x2 and on, and rest is where values stay that nobody has touched.
export const about = remembered((channels) => {
  const all = (roles) => roles.every((role) => channels.some(([, r]) => r === role));
  const first = (role) => channels.findIndex(([, r]) => r === role);
  const coloured = ([, role, how]) => role === 'wheel' && rangesOf(how).some((r) => r[3]);
  const place = { wheel: channels.findIndex(coloured), focus: first('focus'), prism: first('prism') };
  if (place.wheel < 0) place.wheel = first('wheel');
  const mixes = all(['r', 'g', 'b']) || all(['c', 'm', 'y']);
  const extras = [];
  const seen = {};
  channels.forEach(([name, role], i) => {
    seen[role] = (seen[role] ?? 0) + 1;
    // One more gobo wheel, prism or colour wheel is turned as it is. The fine half of something unknown is not.
    const more = role === '' ? !/\bfine\b|16.?bit/i.test(name) : role in place ? i !== place[role] : role === 'gobo' && seen.gobo > 1;
    if (more && extras.length < EXTRAS) extras.push(i);
  });
  const rest = {};
  const rests = (attr, value) => { if (value) rest[attr] = value; };
  const at = (i) => channels[i]?.[2];
  rests('prism', restOf(at(place.prism)));
  if (restOf(at(place.focus))) rest.focus = Math.round(restOf(at(place.focus)) / 0.255) / 10;
  extras.forEach((i, x) => rests(`x${x + 1}`, channels[i][1] === 'gobo' ? at(i)?.[0] ?? 0 : restOf(at(i))));
  return { mixes, ...place, extras, rest, slots: coloured(channels[place.wheel] ?? ['', '']) };
});

// The channel that a value of the console turns: [name, role, how]
export function channelOf(channels, attr) {
  const { extras, ...found } = about(channels);
  return channels[attr[0] === 'x' ? extras[Number(attr.slice(1)) - 1] : found[attr]];
}
// The range that a value is in, for showing it
export function rangeOf(channels, attr, value) {
  const how = channelOf(channels, attr)?.[2];
  return Array.isArray(how) ? undefined : rangeAt(how, Math.round(attr === 'focus' ? value * 2.55 : value));
}

// Values that are not for turning through, because something would reset or lose its settings on the way.
// A channel with one of these is only set by choosing a range.
export const isTouchy = (name) => !/^no\b/i.test(name) && /\breset|calibrat|factory|\blamp\b|shut ?down/i.test(name);
export const onlyChosen = (channels, attr) => attr[0] === 'x' && rangesOf(channelOf(channels, attr)?.[2]).some((r) => isTouchy(r[2]));

// How far apart two colours look. The hue counts most, as the colours of a wheel are often paler than the
// ones of LEDs, and brightness does not, as a wheel can't dim.
function hueOf(rgb) {
  const [high, low] = [Math.max(...rgb), Math.min(...rgb)];
  if (high === low) return [0, 0];
  const [r, g, b] = rgb.map((v) => (v - low) / (high - low));
  const sixth = r === 1 ? g - b : g === 1 ? 2 + b - r : 4 + r - g;
  return [(sixth * Math.PI) / 3, (high - low) / high];
}
function apart(a, b) {
  const [[h1, s1], [h2, s2]] = [hueOf(a), hueOf(b)];
  return 0.4 * (s1 - s2) ** 2 + 4 * s1 * s2 * Math.sin((h1 - h2) / 2) ** 2;
}
// Where the colour wheel stands, and what it makes of the light: { value, colour }. By hand it stands
// where it was put. Otherwise it goes to the colour that is nearest, or stays open when the fixture
// mixes its colours in another way.
export function wheelAt(channels, o) {
  const { wheel, mixes, slots } = about(channels);
  const how = channels[wheel][2];
  if ((o.wheel ?? AUTO) >= 0) {
    const value = Math.round(o.wheel);
    return { value, colour: rgbOf(rangeAt(how, value)?.[3]) };
  }
  const want = [o.r ?? 255, o.g ?? 255, o.b ?? 255];
  if (mixes || !slots || !want.some(Boolean)) return { value: restOf(how), colour: null };
  let best = null;
  for (const range of rangesOf(how)) {
    if (!range[3] || range[3].includes('/')) continue;
    const far = apart(want, rgbOf(range[3]));
    if (!best || far < best.far) best = { far, range };
  }
  return best ? { value: middleOf(best.range), colour: rgbOf(best.range[3]) } : { value: restOf(how), colour: null };
}

// Ranges from a file, from another console or from the editor: in order, inside 0 to 255
const COLOUR = /^#[0-9a-f]{6}(\/#[0-9a-f]{6})?$/i;
export function tidyHow(role, how) {
  if (!RANGED.includes(role) || !how || typeof how !== 'object') return how ?? null;
  const byte = (v) => Math.min(255, Math.max(0, Math.round(Number(v) || 0)));
  const ranges = (Array.isArray(how.ranges) ? how.ranges : []).filter(Array.isArray).slice(0, 256).map(([from, to, name, colour]) => {
    const ends = [byte(from), byte(to)].sort((a, b) => a - b);
    return [...ends, String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 120), ...(role === 'wheel' && COLOUR.test(colour) ? [colour.toLowerCase()] : [])];
  }).sort((a, b) => a[0] - b[0]);
  const rest = byte(how.rest);
  if (!ranges.length) return rest || null;
  return { ...(rest ? { rest } : {}), ranges };
}
