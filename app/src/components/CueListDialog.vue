<template>
  <ec-side-panel v-model="open" :title="exec?.name ?? ''" subtitle="Cue list" close-label="Close" beside>
    <ol class="cues">
      <li v-for="(cue, i) in exec?.cues ?? []" :key="i" :class="{ 'is-running': i === current }">
        <button type="button" class="key key--go" :aria-label="`Go to cue ${cue.no}`" @click="run('goto', { exec: exec.id, cue: i })"><q-icon name="play_arrow" size="22px" /></button>
        <span class="cues__no">{{ cue.no }}</span>
        <q-input dense borderless :model-value="cue.name" :aria-label="`Name of cue ${cue.no}`" debounce="400" @update:model-value="(name) => run('editCue', { exec: exec.id, cue: i, name })" />
        <q-input dense borderless type="number" min="0" step="0.5" suffix="s" class="cues__fade" :model-value="cue.fade" :aria-label="`Fade time of cue ${cue.no}`" debounce="400" @update:model-value="(fade) => run('editCue', { exec: exec.id, cue: i, fade: Number(fade) || 0 })" />
        <q-btn flat dense round icon="delete_outline" class="ec-tap" :aria-label="`Delete cue ${cue.no}`" @click="confirmDelete(`cue ${cue.no}`, () => removeCue(i))" />
      </li>
    </ol>
    <template #actions>
      <q-btn flat no-caps color="primary" @click="rename">Rename</q-btn>
      <q-btn outline no-caps color="primary" icon="skip_previous" :disable="current < 0" @click="run('back', { exec: exec.id })">Back</q-btn>
      <q-btn no-caps color="primary" icon="play_arrow" @click="run('go', { exec: exec.id })">Go</q-btn>
    </template>
  </ec-side-panel>
</template>

<script setup>
import { computed } from 'vue';
import EcSidePanel from '@sj-tech-sweden/ui/vue/EcSidePanel.vue';
import { ask, confirmDelete, cuesOf, run, state } from '../useConsole.js';

const open = computed({ get: () => cuesOf.value !== null, set: (value) => { if (!value) cuesOf.value = null; } });
const exec = computed(() => state.show.executors.find((e) => e.id === cuesOf.value));
const current = computed(() => {
  const running = state.running[cuesOf.value];
  return running && !running.off ? running.cue : -1;
});
const rename = () => ask('Rename executor', 'Name', exec.value.name, (name) => run('rename', { kind: 'executors', id: exec.value.id, name }));
function removeCue(i) {
  run('removeCue', { exec: exec.value.id, cue: i });
  if (!exec.value.cues.length) open.value = false;
}
</script>
