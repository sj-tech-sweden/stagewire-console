<template>
  <ec-dialog v-model="open" size="sm" :title="`Store in ${exec?.name ?? ''}`" :subtitle="where" close-label="Close">
    <div class="choices">
      <div class="choices__new">
        <q-btn color="primary" no-caps @click="store('new')">Add as a new cue</q-btn>
        <q-input v-model="number" outlined dense label="Number" inputmode="decimal" title="A number in between, such as 1.5, puts it there" @keydown.enter="store('new')" />
      </div>
      <q-btn outline color="primary" no-caps @click="store('merge')">Add to cue {{ cue?.no }}</q-btn>
      <q-btn outline color="primary" no-caps @click="store('overwrite')">Replace cue {{ cue?.no }}</q-btn>
      <q-checkbox v-if="hasNext || between" v-model="keepNext" label="Only this cue: keep the cues after it as they are" />
      <p v-if="failed" class="problem" role="alert">{{ message }}</p>
    </div>
  </ec-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import { failed, message, run, say, state, storeTo } from '../useConsole.js';

const keepNext = ref(false);
const open = computed({ get: () => storeTo.value !== null, set: (value) => { if (!value) storeTo.value = null; } });
const exec = computed(() => state.show.executors.find((e) => e.id === storeTo.value));
const index = computed(() => {
  const running = state.running[storeTo.value];
  return running && !running.off ? running.cue : (exec.value?.cues.length ?? 1) - 1;
});
const cue = computed(() => exec.value?.cues[index.value]);
const hasNext = computed(() => index.value < (exec.value?.cues.length ?? 0) - 1);
const last = computed(() => exec.value?.cues.at(-1)?.no ?? 0);
const number = ref('');
watch(storeTo, () => { number.value = String(Math.floor(last.value) + 1); });
const no = computed(() => number.value.trim().replace(',', '.'));
const between = computed(() => Number(no.value) > 0 && Number(no.value) < last.value);
const where = computed(() => (cue.value ? `It is at cue ${cue.value.no}, ${cue.value.name}` : ''));

function store(how) {
  const name = exec.value.name;
  if (!run('storeCue', { exec: exec.value.id, how, keepNext: keepNext.value && (how === 'new' ? between.value : hasNext.value), ...(how === 'new' ? { no: no.value } : {}) })) return;
  open.value = false;
  say(`Stored in ${name}. Press Clear twice to let go of the values`);
}
</script>
