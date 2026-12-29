// The layouts on this computer. They are kept apart from the show, because they belong to the screen.
// Every window has the same list, and remembers by itself which one it shows.

import { computed, ref, watch } from 'vue';
import { wantedLayout } from './link.js';
import { mergeLayouts, moveLine, oneWindow, readLayouts, removeWindow, splitWindow, standardLayouts, swapWindows, windows } from './layout.js';
import { windowNo } from './windows.js';

const SAVED = 'stagewire-console.layouts.v1';
const SHOWN = `stagewire-console.window.${windowNo}.v1`; // of the other windows. The first one keeps it with the list
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const saved = read(SAVED);

export const layouts = ref(readLayouts(JSON.stringify(saved?.layouts)) ?? standardLayouts());
const shown = windowNo > 1 ? read(SHOWN) : saved?.current;
export const currentId = ref(layouts.value.some((l) => l.id === shown) ? shown : layouts.value[(windowNo - 1) % layouts.value.length].id);
export const layout = computed(() => layouts.value.find((l) => l.id === currentId.value) ?? layouts.value[0]);
export const editing = ref(false);
export const carried = ref(null); // the window that is being dragged onto another one: { id, over }

let before = null;
export function edit() {
  before = JSON.stringify({ layouts: layouts.value, current: currentId.value });
  editing.value = true;
}
export function done() {
  layout.value.name = layout.value.name.trim() || 'Layout';
  editing.value = false;
}
export function cancel() {
  const was = JSON.parse(before);
  layouts.value = was.layouts;
  currentId.value = layouts.value.some((l) => l.id === was.current) ? was.current : layouts.value[0].id;
  editing.value = false;
}

// A new layout opens for changes at once, and Cancel takes it away again
export function addLayout(copy) {
  edit();
  const names = layouts.value.map((l) => l.name);
  let no = 1;
  while (names.includes(`My layout ${no}`)) no++;
  layouts.value.push({ ...(copy ? JSON.parse(JSON.stringify(layout.value)) : oneWindow()), id: `l${Date.now().toString(36)}`, name: `My layout ${no}` });
  currentId.value = layouts.value.at(-1).id;
}
export function deleteLayout() {
  if (layouts.value.length < 2) return;
  layouts.value = layouts.value.filter((l) => l.id !== currentId.value);
  currentId.value = layouts.value[0].id;
}
// Puts the standard ones back as they were. Layouts with a name of their own stay.
export function restoreStandard() {
  const standard = standardLayouts();
  const own = layouts.value.filter((l) => !standard.some((s) => s.name === l.name));
  layouts.value = [...standard, ...own];
  if (!layouts.value.some((l) => l.id === currentId.value)) currentId.value = standard[0].id;
}

export const splitIt = (id, dir) => splitWindow(layout.value, id, dir, 'presets');
export const removeIt = (id) => removeWindow(layout.value, id);
export const swapIt = (a, b) => swapWindows(layout.value, a, b);
export { moveLine };

// Does this window have the pool with a tab for each kind of preset?
export const hasTabs = () => [...windows(layout.value.root)].some((w) => w.kind === 'presets');

// Saves in the first window's place what it shows, and leaves that alone from another one
watch([layouts, currentId, editing], () => {
  if (editing.value) return;
  try {
    const current = windowNo > 1 ? read(SAVED)?.current : currentId.value;
    localStorage.setItem(SAVED, JSON.stringify({ layouts: layouts.value, current }));
    if (windowNo > 1) localStorage.setItem(SHOWN, JSON.stringify(currentId.value));
  } catch { /* not allowed here */ }
}, { deep: true });

// Another window changed the list. The layout that is being changed here stays as it is.
globalThis.addEventListener?.('storage', ({ key, newValue }) => {
  const theirs = key === SAVED && readLayouts(JSON.stringify(JSON.parse(newValue)?.layouts));
  if (!theirs || JSON.stringify(theirs) === JSON.stringify(layouts.value)) return;
  if (editing.value) {
    before = JSON.stringify({ ...JSON.parse(before), layouts: theirs });
    layouts.value = mergeLayouts(theirs, layout.value);
  } else layouts.value = theirs;
  if (!layouts.value.some((l) => l.id === currentId.value)) currentId.value = layouts.value[0].id;
});

// A button on a MIDI controller asks for a layout by its place in the list
watch(wantedLayout, ({ no, window }) => {
  const found = layouts.value[no - 1];
  if (window === windowNo && found && !editing.value) currentId.value = found.id;
});
