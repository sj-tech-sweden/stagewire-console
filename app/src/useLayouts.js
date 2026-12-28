// The layouts on this computer. They are kept apart from the show, because they belong to the screen.

import { computed, ref, watch } from 'vue';
import { moveLine, oneWindow, readLayouts, removeWindow, splitWindow, standardLayouts, swapWindows } from './layout.js';

const SAVED = 'stagewire-console.layouts.v1';
const saved = (() => { try { return JSON.parse(localStorage.getItem(SAVED)); } catch { return null; } })();

export const layouts = ref(readLayouts(JSON.stringify(saved?.layouts)) ?? standardLayouts());
export const currentId = ref(layouts.value.some((l) => l.id === saved?.current) ? saved.current : layouts.value[0].id);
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
  currentId.value = was.current;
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

watch([layouts, currentId, editing], () => {
  if (editing.value) return;
  try { localStorage.setItem(SAVED, JSON.stringify({ layouts: layouts.value, current: currentId.value })); } catch { /* not allowed here */ }
}, { deep: true });
