// Screen layouts. A layout is a tree: a split has a direction and children, and a window has a kind.
// Sizes are shares of the split they are in, so a layout fits any screen and never has holes.

export const KINDS = {
  stage: { name: 'Stage', icon: 'theater_comedy' },
  sheet: { name: 'Fixture sheet', icon: 'table_rows' },
  groups: { name: 'Groups', icon: 'select_all' },
  look: { name: 'Looks', icon: 'auto_awesome' },
  presets: { name: 'Presets, all kinds', icon: 'apps' },
  dimmer: { name: 'Dimmer presets', icon: 'light_mode' },
  colour: { name: 'Colour presets', icon: 'palette' },
  position: { name: 'Position presets', icon: 'open_with' },
  gobo: { name: 'Gobo presets', icon: 'texture' },
  beam: { name: 'Beam presets', icon: 'filter_tilt_shift' },
  effect: { name: 'Effects', icon: 'autorenew' },
  time: { name: 'Fade times', icon: 'timelapse' },
  values: { name: 'Values', icon: 'tune' },
  faders: { name: 'Faders', icon: 'equalizer' },
  buttons: { name: 'Buttons', icon: 'grid_view' },
  timecode: { name: 'Timecode', icon: 'timer' },
  clock: { name: 'Clock', icon: 'schedule' },
};

// What a clock window shows. Each one has its own choices in `clock`, and one without them has the first.
export const CLOCKS = { day: 'Time of day', timecode: 'Timecode' };
export function clockOf({ clock } = {}) {
  return { shows: Object.hasOwn(CLOCKS, clock?.shows ?? '') ? clock.shows : 'day', half: clock?.half === true, seconds: clock?.seconds !== false };
}
// The time of day in words: { time, half }, where half is AM or PM on a clock of twelve hours
export function dayTime(date, { half, seconds }) {
  const two = (n) => String(n).padStart(2, '0');
  const h = date.getHours();
  const time = [half ? h % 12 || 12 : two(h), two(date.getMinutes()), ...(seconds ? [two(date.getSeconds())] : [])].join(':');
  return { time, half: half ? (h < 12 ? 'AM' : 'PM') : '' };
}

let count = 0;
const newId = () => `w${Date.now().toString(36)}${(count++).toString(36)}`;
const win = (kind, size) => ({ id: newId(), kind, size });
const split = (dir, size, ...children) => ({ id: newId(), dir, size, children });

export function standardLayouts() {
  return [
    { name: 'Busk', root: split('column', 1,
      split('row', 60, win('groups', 12), win('stage', 58), win('presets', 30)), win('values', 8), win('faders', 32)) },
    { name: 'Pools', root: split('column', 1,
      split('row', 60, win('groups', 13),
        split('column', 29, win('colour', 58), win('dimmer', 42)),
        split('column', 29, win('position', 50), win('effect', 50)),
        split('column', 29, win('stage', 55), split('row', 45, win('gobo', 58), win('beam', 42)))),
      win('values', 8), win('faders', 32)) },
    { name: 'Program', root: split('column', 1,
      split('row', 90, split('column', 62, win('sheet', 58), win('stage', 42)), split('column', 38, win('groups', 34), win('presets', 66))),
      win('values', 10)) },
    { name: 'Playback', root: split('column', 1,
      split('row', 48, win('stage', 45), win('buttons', 35), win('effect', 20)), win('faders', 52)) },
  ].map((layout) => ({ id: newId(), ...layout }));
}

export const oneWindow = () => ({ root: win('stage', 1) });

export function* windows(node) {
  if (node.kind) yield node;
  else for (const child of node.children) yield* windows(child);
}

function parentOf(node, id) {
  if (node.kind) return null;
  for (const child of node.children) {
    if (child.id === id) return node;
    const found = parentOf(child, id);
    if (found) return found;
  }
  return null;
}

// One child needs no split, and a split in the same direction joins the one around it.
function tidy(node) {
  if (node.kind) return node;
  node.children = node.children.map(tidy).flatMap((child) => {
    if (child.kind || child.dir !== node.dir) return [child];
    const total = child.children.reduce((sum, c) => sum + c.size, 0);
    return child.children.map((c) => Object.assign(c, { size: (c.size / total) * child.size }));
  });
  if (node.children.length > 1) return node;
  return Object.assign(node.children[0], { size: node.size });
}

export function find(root, id) {
  return [...windows(root)].find((w) => w.id === id);
}

// The window gives half of its room to a new one, to the right ('row') or below ('column').
export function splitWindow(layout, id, dir, kind) {
  const old = find(layout.root, id);
  const half = split(dir, old.size, { ...old, size: 50 }, win(kind, 50));
  const parent = parentOf(layout.root, id);
  if (parent) parent.children.splice(parent.children.indexOf(old), 1, half);
  else layout.root = half;
  layout.root = tidy(layout.root);
}

export function removeWindow(layout, id) {
  const parent = parentOf(layout.root, id);
  if (!parent) return;
  parent.children = parent.children.filter((child) => child.id !== id);
  layout.root = tidy(layout.root);
}

export function swapWindows(layout, a, b) {
  const [one, two] = [find(layout.root, a), find(layout.root, b)];
  if (!one || !two || one === two) return;
  [one.kind, two.kind] = [two.kind, one.kind];
  [one.clock, two.clock] = [two.clock, one.clock];
}

// Moves the line after child `index`. `share` is a part of the whole split, and both sides keep some room.
export function moveLine(node, index, share, least = 0.08) {
  const total = node.children.reduce((sum, c) => sum + c.size, 0);
  const [a, b] = [node.children[index], node.children[index + 1]];
  const both = a.size + b.size;
  const min = Math.min(least * total, both / 2);
  a.size = Math.min(both - min, Math.max(min, a.size + share * total));
  b.size = both - a.size;
}

// The list as another window left it, with the layout that is being changed in this one
export const mergeLayouts = (theirs, mine) => (theirs.some((l) => l.id === mine.id) ? theirs.map((l) => (l.id === mine.id ? mine : l)) : [...theirs, mine]);

// What was saved may come from another version, so a layout with an unknown part is left out.
export function readLayouts(text) {
  const good = (node) => !!node && node.size > 0 && (node.kind ? node.kind in KINDS
    : ['row', 'column'].includes(node.dir) && node.children?.length > 1 && node.children.every(good));
  try {
    const list = JSON.parse(text).filter((layout) => layout.name && good(layout.root));
    return list.length ? list : null;
  } catch {
    return null;
  }
}
