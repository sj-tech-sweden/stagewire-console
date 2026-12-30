<template>
  <ec-dialog v-model="open" size="sm" :title="`Executor ${exec?.id ?? ''}`" close-label="Close">
    <div v-if="exec" class="form">
      <q-checkbox :model-value="!!exec.locked" label="Locked: it can’t be stored over, changed, moved or deleted" @update:model-value="(locked) => set({ locked })" />
      <template v-if="!exec.locked">
      <q-input outlined dense label="Name" :model-value="exec.name" :placeholder="execName(exec)" debounce="500" @update:model-value="(name) => set({ name: name.trim() })" />
      <q-select v-if="!isKey(exec)" outlined dense emit-value map-options label="What it is" :model-value="kind" :options="Object.entries(EXEC_KINDS).map(([value, k]) => ({ value, label: k.name }))" @update:model-value="become" />
      <div v-if="kind === 'cues'" class="form__buttons form__buttons--start">
        <q-btn v-if="exec.cues.length" no-caps flat color="primary" icon="format_list_numbered" @click="cues" :label="exec.cues.length === 1 ? 'Its cue' : `Its ${exec.cues.length} cues`" />
        <q-btn v-else-if="holding" no-caps outline color="primary" icon="save" @click="store" label="Store what is set now" />
        <p v-else class="note">It is empty. Set some values and use Store to fill it.</p>
      </div>
      <div v-if="exec.cues.length || exec.kind" class="form__buttons form__buttons--start">
        <q-btn no-caps flat color="primary" icon="swap_horiz" label="Move it" @click="carry(exec, 'move')" />
        <q-btn no-caps flat color="primary" icon="content_copy" label="Copy it" @click="carry(exec, 'copy')" />
      </div>
      <q-select v-if="kind === 'fade'" outlined dense emit-value map-options label="Fade time of" :model-value="exec.of" :options="[...FADES.map((value) => ({ value, label: TYPES.find((t) => t.id === value).name })), { value: 'all', label: 'Everything' }]" @update:model-value="(of) => set({ of })" />
      <q-select v-if="kind === 'cues' && !isKey(exec)" outlined dense emit-value map-options label="The fader is" :model-value="exec.fader ?? 'level'" :options="Object.entries(FADERS).map(([value, label]) => ({ value, label }))" @update:model-value="(fader) => set({ fader })" />
      <q-select v-if="kind === 'cues'" outlined dense emit-value map-options label="Priority" :model-value="exec.priority ?? 'normal'" :options="Object.entries(PRIORITIES).map(([value, p]) => ({ value, label: p.name }))" @update:model-value="(priority) => set({ priority })" />
      <time-field v-if="kind === 'cues'" label="It goes off in" :model-value="exec.offTime ?? OFF_TIME" @update:model-value="(offTime) => set({ offTime })" />
      <h3>{{ isKey(exec) ? 'Button' : 'Buttons' }}</h3>
      <div v-for="(b, i) in buttons" :key="i" class="exec-button">
        <q-select outlined dense emit-value map-options :label="isKey(exec) ? 'What it does' : `Button ${i + 1}`" :model-value="b" :options="choices" @update:model-value="(to) => set({ buttons: buttons.map((old, at) => (at === i ? to : old)) })" />
        <q-btn v-if="buttons.length > 1" flat dense round icon="close" :aria-label="`Take away button ${i + 1}`" @click="set({ buttons: buttons.filter((_, at) => at !== i) })" />
      </div>
      <div v-if="!isKey(exec) && buttons.length < MOST_BUTTONS" class="form__buttons form__buttons--start"><q-btn no-caps flat color="primary" icon="add" @click="set({ buttons: [...buttons, 'none'] })" label="Add a button" /></div>
      <q-checkbox v-if="kind === 'cues'" :model-value="!!exec.stays" label="Its fixtures stay lit when another executor swaps" @update:model-value="(stays) => set({ stays })" />
      <q-checkbox v-if="kind === 'cues'" :model-value="!!exec.brightest" label="Nothing else dims it: the brightest wins" @update:model-value="(brightest) => set({ brightest })" />
      <q-checkbox v-if="kind === 'cues' && exec.cues.length" :model-value="yieldsOf(exec)" label="Goes off when others have taken over all it does" @update:model-value="(yields) => set({ yields })" />
      </template>
    </div>
    <template #actions>
      <q-btn v-if="!exec?.locked" flat no-caps color="negative" @click="clear">Empty it</q-btn>
      <q-btn no-caps color="primary" @click="open = false">Done</q-btn>
    </template>
  </ec-dialog>
</template>

<script setup>
import { computed } from 'vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import TimeField from './TimeField.vue';
import { OFF_TIME } from '../engine/cuetimes.js';
import { BUTTONS, buttonsOf, EXEC_KINDS, execName, FADERS, FADES, isKey, kindOfExec, MOST_BUTTONS, PRIORITIES, yieldsOf } from '../engine/desk.js';
import { TYPES } from '../engine/rig.js';
import { carry, confirmDelete, cuesOf, holding, run, setupOf, state, storeInto } from '../useConsole.js';

const exec = computed(() => state.show.executors.find((x) => x.id === setupOf.value));
const open = computed({ get: () => !!exec.value, set: (value) => { if (!value) setupOf.value = null; } });
const kind = computed(() => kindOfExec(exec.value));
const choices = computed(() => Object.entries(BUTTONS).filter(([, b]) => b.on.includes(kind.value)).map(([value, b]) => ({ value, label: b.name })));
const buttons = computed(() => buttonsOf(exec.value));
const set = (changes) => run('setExec', { exec: exec.value.id, ...changes });
// Cues and something else don't go together, so the cues go when it becomes a fade fader
function become(to) {
  if (to === 'cues' || !exec.value.cues.length) return set({ kind: to });
  const { id } = exec.value;
  confirmDelete(`the cues on executor ${id}`, () => {
    run('remove', { kind: 'executors', id });
    run('setExec', { exec: id, kind: to });
  });
}
function cues() {
  cuesOf.value = exec.value.id;
  open.value = false;
}
function store() {
  const found = exec.value;
  open.value = false;
  storeInto(found);
}
const clear = () => confirmDelete(`everything on executor ${exec.value.id}`, () => {
  run('remove', { kind: 'executors', id: exec.value.id });
  open.value = false;
});
</script>
