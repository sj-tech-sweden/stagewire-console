// The one engine of the app, what it puts out right now, and what the operator is doing on the screen.

import { computed, reactive, ref, shallowRef, watch } from 'vue';
import { Dialog } from 'quasar';
import EcConfirmDialog from '@sj-tech-sweden/ui/vue/EcConfirmDialog.vue';
import EcPromptDialog from '@sj-tech-sweden/ui/vue/EcPromptDialog.vue';
import { createEngine } from './engine/engine.js';
import { runCommand } from './engine/command.js';
import { demoShow } from './engine/demo.js';
import { TYPES, typeOf } from './engine/rig.js';

const SAVED = 'stagewire-console.show.v1';

function load() {
  try {
    const show = JSON.parse(localStorage.getItem(SAVED));
    if (show?.fixtures && show.executors) return show;
  } catch { /* no storage here, or something else in it */ }
  return demoShow();
}

export const engine = createEngine(load(), { wrap: reactive });
export const state = engine.state;
export const frame = shallowRef(engine.output());

export const type = ref('colour'); // the kind of preset in view
export const armed = ref(''); // 'store' or 'delete': the next tap picks the target
export const message = ref('');
export const failed = ref(false);
export const storeTo = ref(null); // the executor that a filled programmer is about to go into
export const cuesOf = ref(null); // the executor whose cue list is open

export const pickedIds = computed(() => new Set(state.selection));
export const heldTypes = computed(() => new Set(Object.values(state.programmer).flatMap((entries) => Object.keys(entries).map(typeOf))));

export function say(text, bad = false) {
  message.value = text ?? '';
  failed.value = bad && !!text;
}

// Runs a command. The engine answers with a text when it could not do it.
export function run(command, args) {
  const problem = engine.run(command, args);
  say(problem, true);
  return !problem;
}

export function typed(text) {
  const problem = runCommand(engine, text);
  say(problem, true);
  return !problem;
}

export function arm(mode) {
  armed.value = armed.value === mode ? '' : mode;
  say(armed.value === 'store' ? 'Store: tap an executor, a group or a preset'
    : armed.value === 'delete' ? 'Delete: tap an executor, a group or a preset' : '');
}

export function ask(title, label, initial, done) {
  Dialog.create({ component: EcPromptDialog, componentProps: { title, label, initial, okLabel: 'Save', cancelLabel: 'Cancel' } })
    .onOk((name) => done(String(name).trim()));
}

export function confirmDelete(what, done) {
  Dialog.create({
    component: EcConfirmDialog,
    componentProps: { title: `Delete ${what}?`, message: 'You can undo this.', okLabel: 'Delete', cancelLabel: 'Cancel', danger: true },
  }).onOk(done);
}

// A tap on a group, a preset or an executor while Store or Delete is lit. True when it was used up.
export function tapTarget(kind, item) {
  const mode = armed.value;
  if (!mode) return false;
  arm(mode);
  const kindName = { groups: 'group', presets: 'preset', executors: 'executor' }[kind];
  if (mode === 'delete') {
    if (kind === 'executors' && !item.cues.length) say('That executor is empty', true);
    else confirmDelete(`${kindName} "${item.name}"`, () => run('remove', { kind, id: item.id }));
  } else if (kind === 'groups') {
    if (run('storeGroup', { id: item.id })) say(`Group "${item.name}" now has ${state.selection.length} fixtures`);
  } else if (kind === 'presets') {
    if (run('storePreset', { id: item.id, type: item.type })) say(`Preset "${item.name}" updated, and every cue that uses it`);
  } else storeInto(item);
  return true;
}

export function storeInto(exec) {
  if (!Object.keys(state.programmer).length) return say('Set some values first, then store them', true);
  if (exec.cues.length) storeTo.value = exec.id;
  else ask(`Store in executor ${exec.id}`, 'Name', 'New look', (name) => {
    if (run('storeCue', { exec: exec.id, name })) say(`Stored in executor ${exec.id}. Press Clear twice to let go of the values`);
  });
}

export function newGroup() {
  if (armed.value) arm(armed.value);
  if (!state.selection.length) return say('Select fixtures first, then add a group', true);
  ask('New group', 'Name', 'New group', (name) => run('storeGroup', { name }));
}

export function newPreset(wanted) {
  if (armed.value) arm(armed.value);
  const kind = TYPES.find((t) => t.id === wanted).name.toLowerCase();
  if (!heldTypes.value.has(wanted)) return say(`Change the ${kind} of some fixtures first, then add a preset`, true);
  ask(`New ${kind} preset`, 'Name', 'New preset', (name) => run('storePreset', { type: wanted, name }));
}

export function resetShow() {
  Dialog.create({
    component: EcConfirmDialog,
    componentProps: { title: 'Load the demo show again?', message: 'Your changes to this show are lost.', okLabel: 'Load demo', cancelLabel: 'Cancel', danger: true },
  }).onOk(() => {
    for (const id of Object.keys(state.running)) delete state.running[id];
    state.show = demoShow();
    state.selection = [];
    state.programmer = {};
    startDemo();
  });
}

let saving;
watch(() => state.show, () => {
  clearTimeout(saving);
  saving = setTimeout(() => {
    try { localStorage.setItem(SAVED, JSON.stringify(state.show)); } catch { /* full or not allowed */ }
  }, 400);
}, { deep: true });

// Open in the middle of a show instead of in the dark.
function startDemo() {
  for (const exec of [1, 2, 3, 4]) engine.run('go', { exec });
}
startDemo();

let drawn = 0;
function loop(at) {
  requestAnimationFrame(loop);
  if (at - drawn < 30) return;
  drawn = at;
  engine.tick();
  frame.value = engine.output();
}
requestAnimationFrame(loop);

export function rgb(values, dim = 1) {
  return `rgb(${['r', 'g', 'b'].map((c) => Math.round((values[c] ?? 255) * dim)).join(' ')})`;
}
