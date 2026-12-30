// The one engine of the app, what it puts out right now, and what the operator is doing on the screen.

import { computed, nextTick, reactive, ref, shallowRef, watch } from 'vue';
import { Dialog } from 'quasar';
import EcConfirmDialog from '@sj-tech-sweden/ui/vue/EcConfirmDialog.vue';
import EcPromptDialog from '@sj-tech-sweden/ui/vue/EcPromptDialog.vue';
import { createEngine } from './engine/engine.js';
import { ask as tellEngine, connect, earlierShow, GONE, hosted, level, link, now, outside } from './link.js';
import { runCommand } from './engine/command.js';
import { darkText } from './engine/dark.js';
import { execName } from './engine/desk.js';
import { LOCKED } from './engine/lock.js';
import { demoShow } from './engine/demo.js';
import { canPlay, emptyShow, isShow, readShow } from './engine/show.js';
import { newerTypes, withLibrary } from './library.js';
import { share } from './windows.js';
import { FX_ATTRS, TYPES, typeOf } from './engine/rig.js';

const SAVED = 'stagewire-console.show.v1';

function load() {
  try {
    const show = JSON.parse(localStorage.getItem(SAVED));
    if (isShow(show)) return withLibrary(readShow(show, demoShow));
  } catch { /* no storage here, or something else in it */ }
  return demoShow();
}

export const engine = createEngine(load(), { wrap: reactive, now });
export const state = engine.state;
export const frame = shallowRef(engine.output());

export const type = ref('colour'); // the kind of preset in view
export const armed = ref(''); // 'store', 'edit', 'delete', 'move' or 'copy': the next tap picks the target
export const carrying = ref(null); // the executor that 'move' or 'copy' is about
export const line = ref(''); // what is typed on the command line
export const message = ref('');
export const failed = ref(false);
export const storeTo = ref(null); // the executor that a filled programmer is about to go into
export const setupOf = ref(null); // the executor whose fader and buttons are being set up
export const presetOf = ref(null); // the preset or effect that is open for changes
export const groupOf = ref(null); // the group that is open for changes
export const effectId = ref(null); // the effect that the encoders turn
export const fadeOf = ref('colour'); // the kind that a tap on a fade time is for
export const choosing = ref(false); // picking the shape of a new effect
export const naming = ref(''); // the kind of preset that is about to be saved
export const patching = ref(false); // the patch is open
export const devicesOpen = ref(false); // the other devices
export const staging = ref(false); // the stage and its trusses are being set up
export const lookOf = ref(null); // the look that was taken into the programmer to be changed
export const steppingOf = ref(null); // the effect that gets its steps from the stage
export const arranging = ref(false); // dragging moves fixtures instead of picking them
export const fixturesOpen = ref(false); // My fixtures
export const parkOpen = ref(false);
export const earlierOpen = ref(false); // the shows that made place for another one
export const lightsOpen = ref(false); // where the DMX goes
export const midiOpen = ref(false); // the MIDI controllers
export const stagewireOpen = ref(false); // the job in StageWire
export const cuesOf = ref(null); // the executor whose cue list is open

export const pickedIds = computed(() => new Set(state.selection));
export const heldTypes = computed(() => new Set(Object.values(state.programmer).flatMap((entries) => Object.keys(entries).map(typeOf))));

export const holding = computed(() => Object.keys(state.programmer).length > 0 || (!state.blind && Object.values(state.toggles).some((run) => !run.off)));

export function say(text, bad = false) {
  message.value = text ?? '';
  failed.value = bad && !!text;
}

// What the shared number fields say
export const NUMBER = { help: 'You can type a sum, such as 24+6', invalid: 'Not a number', range: ({ min, max }) => (max === Infinity ? `At least ${min}` : `Between ${min} and ${max}`) };

// The picture is drawn from the last frame, so it has to know a changed rig before it is drawn again.
export const refresh = () => { frame.value = engine.output(); };

// Runs a command. The engine answers with a text when it could not do it.
export function run(command, args) {
  const problem = engine.run(command, args);
  refresh();
  say(problem, true);
  return !problem;
}

// Back or forward: the last step, or all of them up to the one with this id
export function travel(way, to) {
  const list = way === 'undo' ? state.past : state.future;
  const step = to === undefined ? list.at(-1) : list.find((one) => one.id === to);
  const more = step ? list.length - 1 - list.indexOf(step) : 0;
  if (step && run(way, { to: step.id })) say(`${way === 'undo' ? 'Undone' : 'Done again'}: ${step.text}${more ? `, and ${more} more` : ''}`);
}

watch([presetOf, groupOf, staging, setupOf], () => { if (!state.locked) say(''); }); // an old problem has nothing to do with a new panel
// Both open on the same side of the screen, so one makes room for the other
watch(presetOf, (id) => { if (id !== null) groupOf.value = null; });
watch(groupOf, (id) => { if (id !== null) presetOf.value = null; });

export function typed(text) {
  const problem = link.value === 'lost' ? GONE : runCommand(engine, text);
  refresh();
  say(problem, true);
  return !problem;
}

// Enter. While Store, Edit or Delete is lit, a number is the executor that it is for, and "group 2" a group.
export function enterLine() {
  const target = armed.value && /^(group )?(\d+)$/.exec(line.value.trim().toLowerCase());
  if (!target) {
    if (typed(line.value)) line.value = '';
    return;
  }
  const kind = target[1] ? 'groups' : 'executors';
  const item = state.show[kind].find((one) => one.id === Number(target[2]));
  if (!item) return say(`There is no ${target[1] ? 'group' : 'executor'} ${target[2]}`, true);
  line.value = '';
  tapTarget(kind, item);
}
// A key of the keypad, here or on another device: see KEYS in engine/feed.js
export function padKey(key) {
  if (['store', 'edit', 'delete'].includes(key)) arm(key);
  else if (key === 'blind') blindKey();
  else if (key === 'enter') enterLine();
  else if (key === 'back') line.value = line.value.trim().replace(/([\d.]|[^\d.\s]+)$/, '').trimEnd();
  else if (key === 'clear') {
    if (line.value) line.value = '';
    else run('clear');
  } else line.value = (line.value + (/[\d.]/.test(key) && /(^|[\d.])$/.test(line.value) ? key : ` ${key}`)).trimStart();
}

// ── Keys on another device, such as a Stream Deck ──
// They change what is lit and typed here, and what they ask is asked here. That can be answered with the
// keys too, but only when a key asked it.
const asks = ref('');
let byKey = false;
// One that is on its way out has been answered
const dialog = () => [...document.querySelectorAll('.q-dialog')].filter((one) => !one.querySelector('[class*="-leave-active"]')).at(-1);
const yes = (open) => (open.querySelector('.ec-dialog__actions') ?? open.querySelector('.ec-dialog__body'))?.querySelector('.q-btn:not(.q-btn--flat, .q-btn--outline)');
function look() {
  const open = dialog();
  const title = open?.querySelector('.ec-dialog__title')?.textContent.trim();
  if (!open) byKey = false;
  asks.value = !title ? '' : byKey && yes(open) ? `${title}${title.endsWith('?') ? '' : '.'} Enter: ${yes(open).textContent.trim()}. Clear: no` : `${title}: go on at the screen`;
}
function keyed(what) {
  const editing = armed.value === 'edit'; // that opens something to work in, not a question
  what();
  byKey = !editing;
  setTimeout(look, 60); // a dialog takes a moment to be there
}
function keyFromOutside(key) {
  const open = dialog();
  if (!open) return void keyed(() => padKey(key));
  if (byKey && key === 'enter') yes(open)?.click();
  else if (byKey && key === 'clear') (open.querySelector('.ec-dialog__close') ?? open.querySelector('.ec-dialog__actions .q-btn--flat'))?.click();
  setTimeout(look, 60);
}
function tapFromOutside({ kind, id }) {
  const item = state.show[kind]?.find((one) => one.id === id);
  if (item && armed.value && !dialog()) keyed(() => tapTarget(kind, item));
}
// The engine passes it on to them. `front` says that this is the window that is used now.
function tellPad(front = false) {
  if (hosted && !outside && link.value === 'on') tellEngine('pad', { front, armed: armed.value, line: line.value, text: message.value, bad: failed.value, asks: asks.value });
}
if (hosted && !outside) {
  watch([armed, line, message, failed, asks], () => tellPad());
  for (const what of ['focus', 'pointerdown']) window.addEventListener(what, () => tellPad(true), true);
  new MutationObserver(look).observe(document.body, { childList: true });
}

// While the show is locked nothing that would change it begins
export function shut() {
  if (state.locked) say(LOCKED, true);
  return state.locked;
}

// What was open to change something closes when the show is locked, on this screen or another
const panels = [presetOf, groupOf, setupOf, storeTo, staging, patching, arranging, choosing, naming, fixturesOpen, stagewireOpen, steppingOf, earlierOpen];
watch([() => state.locked, ...panels], ([locked, ...open]) => {
  if (!locked) return;
  if (armed.value) arm(armed.value);
  if (!open.some(Boolean)) return;
  for (const panel of panels) panel.value = typeof panel.value === 'boolean' ? false : typeof panel.value === 'string' ? '' : null;
  say(LOCKED, true);
});

const titleOf = (exec) => (exec && execName(exec) ? `"${execName(exec)}"` : `executor ${exec?.id}`);
// The next tap on an executor says where this one goes: how is 'move' or 'copy'
export function carry(exec, how) {
  if (shut()) return;
  if (armed.value) arm(armed.value);
  setupOf.value = null;
  carrying.value = exec.id;
  nextTick(() => arm(how)); // after the panel, which takes the message along when it closes
}
function putDown(kind, item) {
  const [how, exec] = [armed.value, state.show.executors.find((x) => x.id === carrying.value)];
  if (kind !== 'executors') return say(`Tap an executor for ${titleOf(exec)}, or tap it again to stop`, true);
  if (exec?.id === item.id) return arm(how); // on itself: never mind
  const [name, there] = [titleOf(exec), titleOf(item)];
  const swaps = item.cues.length > 0 || !!item.kind;
  arm(how);
  if (run(how === 'move' ? 'moveExec' : 'copyExec', { exec: exec?.id, to: item.id })) say(how === 'copy' ? `Copied ${name} to executor ${item.id}` : swaps ? `${name} and ${there} changed places` : `Moved ${name} to executor ${item.id}`);
}

export function arm(mode) {
  if (!armed.value && shut()) return;
  armed.value = armed.value === mode ? '' : mode;
}
// Also when it was lit in another window
watch(armed, (mode) => {
  const verb = { store: 'Store', edit: 'Edit', delete: 'Delete' }[mode];
  const taken = state.show.executors.find((x) => x.id === carrying.value);
  if (mode === 'move') say(`Move ${titleOf(taken)}: tap where it goes, or tap it again to stop. If something is there, they change places`);
  else if (mode === 'copy') say(`Copy ${titleOf(taken)}: tap an empty executor, or tap it again to stop`);
  else say(verb ? `${verb}: tap an executor, a group or a preset` : '');
}, { flush: 'sync' });
share('carrying', carrying); // before armed, which says its name
share('armed', armed);
share('effect', effectId); // the encoders can be in another window than the effects

export function ask(title, label, initial, done) {
  Dialog.create({ component: EcPromptDialog, componentProps: { title, label, initial, okLabel: 'Save', cancelLabel: 'Cancel' } })
    .onOk((name) => done(String(name).trim()));
}

export function confirmDo(title, message, okLabel, done, danger = false) {
  Dialog.create({ component: EcConfirmDialog, componentProps: { title, message, okLabel, cancelLabel: 'Cancel', danger } }).onOk(done);
}
export const confirmDelete = (what, done, text = 'You can undo this.') => confirmDo(`Delete ${what}?`, text, 'Delete', done, true);

// A tap on a group, a preset or an executor while Store or Delete is lit. True when it was used up.
export function tapTarget(kind, item) {
  const mode = armed.value;
  if (!mode) return false;
  if (['move', 'copy'].includes(mode)) {
    putDown(kind, item);
    return true;
  }
  arm(mode);
  const kindName = { groups: 'group', presets: 'preset', executors: 'executor' }[kind];
  if (mode === 'edit') {
    if (kind === 'groups') groupOf.value = item.id;
    else if (kind === 'presets') presetOf.value = item.id;
    else setupOf.value = item.id;
  } else if (mode === 'delete') {
    if (kind === 'executors' && !item.cues.length && !item.kind) say('That executor is empty', true);
    else confirmDelete(`${kindName} "${item.name || item.id}"`, () => run('remove', { kind, id: item.id }));
  } else if (kind === 'groups') {
    if (run('storeGroup', { id: item.id })) say(`Group "${item.name}" now has ${state.selection.length} fixtures`);
  } else if (kind === 'presets') {
    if (item.type === 'effect' || item.type === 'time') say('Use Edit to change this one', true);
    else if (item.type === 'look') {
      if (run('storeLook', { id: item.id })) sayLook(`Look "${item.name}" updated`, item);
    } else if (run('storePreset', { id: item.id, type: item.type })) say(`Preset "${item.name}" updated, and every cue that uses it`);
  } else storeInto(item);
  return true;
}

// The name of an executor, or an empty button: what makes sense depends on what is in it
export function tapExec(exec) {
  if (tapTarget('executors', exec)) return;
  if (exec.cues.length) cuesOf.value = exec.id;
  else if (!exec.kind && holding.value) storeInto(exec);
  else setupOf.value = exec.id;
}

// A look is changed with the same tools that made it: its values go to the programmer and come back
export function changeLook(look) {
  if (shut()) return;
  if (armed.value) arm(armed.value);
  if (!run('editLook', { id: look.id })) return;
  presetOf.value = null;
  lookOf.value = look.id;
}
export function lookDone(keep) {
  const look = state.show.presets.find((p) => p.id === lookOf.value);
  if (keep && look && !run('storeLook', { id: look.id, only: true })) return;
  lookOf.value = null;
  run('clearAll');
  if (keep && look) sayLook(`Look "${look.name}" is changed`, look);
}

// The steps of an effect are made with the whole screen: the panel closes, and comes back at the end
export function makeSteps(effect) {
  if (shut()) return;
  if (armed.value) arm(armed.value);
  presetOf.value = null;
  steppingOf.value = effect.id;
  type.value = FX_ATTRS[Object.keys(effect.any)[0]];
}
export function addStep() {
  if (run('storeStep', { id: steppingOf.value })) say('Added what is set now. Set the next step');
}
export function stepsDone() {
  presetOf.value = steppingOf.value;
  steppingOf.value = null;
}

// Blind: values are set without the lights. With something in it, leaving asks what to do with that.
export const leaving = ref(false);
export function blindKey() {
  if (state.preview) return say('Save the cue or cancel first', true);
  if (state.blind && Object.keys(state.programmer).length) leaving.value = true;
  else run('blind');
}

// Values without a dimmer are easily stored while something else gives the light
export function sayStored(where, id) {
  const dark = darkText(state.show, state.show.executors.find((x) => x.id === id).cues.map((cue) => cue.values));
  say(dark ? `Stored in ${where}: ${dark}` : `Stored in ${where}. Press Clear twice to let go of the values`);
}
export function sayLook(what, look) {
  const dark = darkText(state.show, [look.values]);
  say(`${what}${dark ? `: ${dark}` : ''}`);
}

export function storeInto(exec) {
  if (shut()) return;
  if (exec.locked) return say(`Executor ${exec.id} is locked`, true);
  if (exec.kind) return say(`Executor ${exec.id} is a fader for something else. Pick another one`, true);
  if (!holding.value) return say('Set some values first, then store them', true);
  if (exec.cues.length) storeTo.value = exec.id;
  else ask(`Store in executor ${exec.id}`, 'Name', 'New look', (name) => {
    if (run('storeCue', { exec: exec.id, name })) sayStored(`executor ${exec.id}`, exec.id);
  });
}

export function newGroup() {
  if (shut()) return;
  if (armed.value) arm(armed.value);
  if (!state.selection.length) return say('Select fixtures first, then add a group', true);
  ask('New group', 'Name', 'New group', (name) => run('storeGroup', { name }));
}

export function newPreset(wanted) {
  if (shut()) return;
  if (armed.value) arm(armed.value);
  if (wanted === 'effect') return void (choosing.value = true);
  if (wanted === 'look' && !holding.value) return say('Set colours, positions or effects first, then keep them as a look', true);
  const kind = TYPES.find((t) => t.id === wanted).name.toLowerCase();
  if (!['look', 'time'].includes(wanted) && !heldTypes.value.has(wanted)) return say(`Change the ${kind} of some fixtures first, then add a preset`, true);
  naming.value = wanted;
}

// ── Shows ──
function change(title, okLabel, done) {
  if (shut()) return;
  Dialog.create({
    component: EcConfirmDialog,
    componentProps: { title, message: `"${state.show.name}" is replaced. ${hosted ? 'You find it again under Earlier shows.' : 'You can undo this until you close the console.'}`, okLabel, cancelLabel: 'Cancel' },
  }).onOk(done);
}
export const resetShow = () => change('Load the demo show?', 'Load demo', () => {
  run('openShow', { show: demoShow() });
  startDemo();
});
export const newShow = () => change('Start a new, empty show?', 'New show', () => {
  run('openShow', { show: emptyShow() });
  patching.value = true;
});
export const renameShow = () => shut() || ask('Rename the show', 'Name', state.show.name, (name) => run('nameShow', { name }));

export function download(name, text, type) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
export const saveFile = () => download(`${state.show.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'show'}.console.json`, JSON.stringify({ app: 'stagewire-console', version: 1, show: state.show }), 'application/json');
export async function openFile(file) {
  let show;
  try { ({ show } = JSON.parse(await file.text())); } catch { /* not our kind of file */ }
  if (!isShow(show)) return say(`"${file.name}" is not a show from this console`, true);
  openShow(show, file.name);
}
function openShow(show, name) {
  let next;
  try { next = withLibrary(readShow(show, demoShow)); } catch { /* said below */ }
  if (!next || !canPlay(next)) return say(`"${name}" can't be opened. It is damaged, or made with a newer version of the console`, true);
  change(`Open "${show.name}"?`, 'Open', () => { if (run('openShow', { show: next })) earlierOpen.value = false; });
}
// One that made place for another. The engine keeps them
export const openEarlier = ({ file }) => tellEngine('earlier', { file });
watch(earlierShow, (found) => {
  if (!found) return;
  let show;
  try { show = JSON.parse(found.text); } catch { /* said below */ }
  if (isShow(show)) openShow(show, show.name);
  else say("That show can't be read any more", true);
});

// The console program keeps the show itself
let saving;
watch(() => state.show, () => {
  if (hosted) return;
  clearTimeout(saving);
  saving = setTimeout(() => {
    try { localStorage.setItem(SAVED, JSON.stringify(state.show)); } catch { /* full or not allowed */ }
  }, 400);
}, { deep: true });

// Open in the middle of a show instead of in the dark.
function startDemo() {
  for (const exec of [1, 2, 3, 4]) engine.run('go', { exec });
}
if (!hosted) startDemo();
// A show that the program kept from an earlier version gets what the library knows now
let looked = !hosted;
connect(engine, () => {
  refresh();
  if (state.locked) return;
  if (looked || link.value !== 'on' || level.value === 'playback') return;
  looked = true;
  const types = newerTypes(state.show.types ?? []);
  if (types.length) run('typesKnow', { types });
}, say, { key: keyFromOutside, tap: tapFromOutside, pad: () => tellPad(document.hasFocus()) });

const eachFrame = [];
export const everyFrame = (what) => eachFrame.push(what);
let drawn = 0;
function loop(at) {
  requestAnimationFrame(loop);
  if (at - drawn < 30) return;
  drawn = at;
  for (const what of eachFrame) what();
  engine.tick();
  frame.value = engine.output();
}
requestAnimationFrame(loop);

export function rgb(values, dim = 1) {
  return `rgb(${['r', 'g', 'b'].map((c, i) => Math.round((values[c] ?? 255) * dim * (values.tint?.[i] ?? 1))).join(' ')})`;
}
