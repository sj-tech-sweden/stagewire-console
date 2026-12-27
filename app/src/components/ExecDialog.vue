<template>
  <ec-dialog v-model="open" size="sm" :title="`Executor ${exec?.id ?? ''}`" close-label="Close">
    <div v-if="exec" class="form">
      <q-input outlined dense label="Name" :model-value="exec.name" :placeholder="execName(exec)" debounce="500" @update:model-value="(name) => set({ name: name.trim() })" />
      <q-select outlined dense emit-value map-options label="What it is" :model-value="kind" :options="Object.entries(EXEC_KINDS).map(([value, k]) => ({ value, label: k.name, disable: value !== 'cues' && exec.cues.length > 0 }))" @update:model-value="(to) => set({ kind: to })" />
      <p v-if="exec.cues.length" class="note">It has cues. To make it a fader for something else, delete it first.</p>
      <p v-else-if="kind === 'cues'" class="note">It is empty. Set some values and use Store to fill it.</p>
      <q-select v-if="kind === 'fade'" outlined dense emit-value map-options label="Fade time of" :model-value="exec.of" :options="[...FADES.map((value) => ({ value, label: TYPES.find((t) => t.id === value).name })), { value: 'all', label: 'Everything' }]" @update:model-value="(of) => set({ of })" />
      <q-select v-if="kind === 'cues'" outlined dense emit-value map-options label="The fader is" :model-value="exec.fader ?? 'level'" :options="Object.entries(FADERS).map(([value, label]) => ({ value, label }))" @update:model-value="(fader) => set({ fader })" />
      <h3>Buttons</h3>
      <q-select
        v-for="(b, i) in buttonsOf(exec)" :key="i" outlined dense emit-value map-options :label="['Top', 'Middle', 'Bottom'][i]" :model-value="b" :options="choices"
        @update:model-value="(to) => set({ buttons: buttonsOf(exec).map((old, at) => (at === i ? to : old)) })"
      />
    </div>
    <template #actions>
      <q-btn flat no-caps color="negative" @click="clear">Empty it</q-btn>
      <q-btn no-caps color="primary" @click="open = false">Done</q-btn>
    </template>
  </ec-dialog>
</template>

<script setup>
import { computed } from 'vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import { BUTTONS, buttonsOf, EXEC_KINDS, execName, FADERS, FADES, kindOfExec } from '../engine/desk.js';
import { TYPES } from '../engine/rig.js';
import { confirmDelete, run, setupOf, state } from '../useConsole.js';

const exec = computed(() => state.show.executors.find((x) => x.id === setupOf.value));
const open = computed({ get: () => !!exec.value, set: (value) => { if (!value) setupOf.value = null; } });
const kind = computed(() => kindOfExec(exec.value));
const choices = computed(() => Object.entries(BUTTONS).filter(([, b]) => b.on.includes(kind.value)).map(([value, b]) => ({ value, label: b.name })));
const set = (changes) => run('setExec', { exec: exec.value.id, ...changes });
const clear = () => confirmDelete(`everything on executor ${exec.value.id}`, () => {
  run('remove', { kind: 'executors', id: exec.value.id });
  open.value = false;
});
</script>
