<template>
  <ec-dialog v-model="open" size="sm" :title="`Store in ${exec?.name ?? ''}`" :subtitle="where" close-label="Close">
    <div class="choices">
      <q-btn color="primary" no-caps @click="store('new')">Add as a new cue</q-btn>
      <q-btn outline color="primary" no-caps @click="store('merge')">Add to cue {{ cue?.no }}</q-btn>
      <q-btn outline color="primary" no-caps @click="store('overwrite')">Replace cue {{ cue?.no }}</q-btn>
      <q-checkbox v-if="hasNext" v-model="keepNext" label="Only this cue: keep the cues after it as they are" />
    </div>
  </ec-dialog>
</template>

<script setup>
import { computed, ref } from 'vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import { run, say, state, storeTo } from '../useConsole.js';

const keepNext = ref(false);
const open = computed({ get: () => storeTo.value !== null, set: (value) => { if (!value) storeTo.value = null; } });
const exec = computed(() => state.show.executors.find((e) => e.id === storeTo.value));
const index = computed(() => {
  const running = state.running[storeTo.value];
  return running && !running.off ? running.cue : (exec.value?.cues.length ?? 1) - 1;
});
const cue = computed(() => exec.value?.cues[index.value]);
const hasNext = computed(() => index.value < (exec.value?.cues.length ?? 0) - 1);
const where = computed(() => (cue.value ? `It is at cue ${cue.value.no}, ${cue.value.name}` : ''));

function store(how) {
  const name = exec.value.name;
  if (run('storeCue', { exec: exec.value.id, how, keepNext: keepNext.value && hasNext.value })) say(`Stored in ${name}. Press Clear twice to let go of the values`);
  open.value = false;
}
</script>
