<template>
  <ec-side-panel v-model="open" :title="exec?.name ?? ''" subtitle="Cue list" close-label="Close" beside>
    <p v-if="shut" class="note cues__locked"><q-icon name="lock" size="18px" />{{ state.locked ? LOCKED : `Executor ${exec.id} is locked` }}</p>
    <ol class="cues">
      <li v-for="(cue, i) in exec?.cues ?? []" :key="i" :class="{ 'is-running': i === current }">
        <button type="button" class="key key--go" :aria-label="`Go to cue ${cue.no}`" @click="run('goto', { exec: exec.id, cue: i })"><q-icon name="play_arrow" size="22px" /></button>
        <span class="cues__no">{{ cue.no }}</span>
        <q-input dense borderless :readonly="shut" :model-value="cue.name" :aria-label="`Name of cue ${cue.no}`" debounce="400" @update:model-value="(name) => run('editCue', { exec: exec.id, cue: i, name })" />
        <q-input dense borderless :readonly="shut" type="number" min="0" step="0.5" class="cues__fade" :model-value="cue.fade.beats ?? cue.fade" :aria-label="`Fade time of cue ${cue.no}`" debounce="400" @update:model-value="(fade) => run('editCue', { exec: exec.id, cue: i, fade: typeof cue.fade === 'number' ? Number(fade) || 0 : { beats: Number(fade) || 0 } })" />
        <button type="button" class="key cues__unit" :disabled="shut" :aria-label="`Fade of cue ${cue.no} in ${typeof cue.fade === 'number' ? 'seconds' : 'beats'}, change`" @click="run('editCue', { exec: exec.id, cue: i, fade: inOther(cue.fade, state.bpm) })">{{ typeof cue.fade === 'number' ? 's' : 'beats' }}</button>
        <button type="button" class="key cues__times" :class="{ 'is-used': hasTimes(cue) }" :aria-expanded="timesOf === i" :aria-label="`Times of cue ${cue.no}${hasTimes(cue) ? ', has its own' : ''}`" title="Delay, and times per kind of value" @click="timesOf = timesOf === i ? null : i"><q-icon name="more_time" size="20px" /></button>
        <q-btn flat dense round :icon="opened === i ? 'expand_less' : 'expand_more'" class="ec-tap" :aria-expanded="opened === i" :aria-label="`What is in cue ${cue.no}`" title="What is in it, and what comes from before" @click="opened = opened === i ? null : i" />
        <cue-times v-if="timesOf === i" :key="`times ${exec.id}`" :exec="exec" :index="i" :shut="shut" />
        <cue-details v-if="opened === i" :key="exec.id" :exec="exec" :index="i" :shut="shut" @change="change(i)" @moved="moved" @removed="removed" />
      </li>
    </ol>
    <template #actions>
      <q-btn flat no-caps color="primary" @click="setup">Fader and buttons</q-btn>
      <q-btn outline no-caps color="primary" icon="skip_previous" :disable="current < 0" @click="run('back', { exec: exec.id })" label="Back" />
      <q-btn no-caps color="primary" icon="play_arrow" @click="run('go', { exec: exec.id })" label="Go" />
    </template>
  </ec-side-panel>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import EcSidePanel from '@sj-tech-sweden/ui/vue/EcSidePanel.vue';
import CueDetails from './CueDetails.vue';
import CueTimes from './CueTimes.vue';
import { hasTimes } from '../engine/cuetimes.js';
import { LOCKED } from '../engine/lock.js';
import { inOther } from '../engine/time.js';
import { cuesOf, run, setupOf, state } from '../useConsole.js';

const open = computed({ get: () => cuesOf.value !== null, set: (value) => { if (!value) cuesOf.value = null; } });
const exec = computed(() => state.show.executors.find((e) => e.id === cuesOf.value));
const shut = computed(() => state.locked || !!exec.value?.locked);
const current = computed(() => {
  const running = state.running[cuesOf.value];
  return running && !running.off ? running.cue : -1;
});
const opened = ref(null); // the cue that shows what is in it
const timesOf = ref(null); // and the one that shows its times
watch(cuesOf, () => { opened.value = timesOf.value = null; });
function moved(to) {
  opened.value = to;
  timesOf.value = null;
}
function setup() {
  setupOf.value = exec.value.id;
  open.value = false;
}
function change(i) {
  if (run('changeCue', { exec: exec.value.id, cue: i })) open.value = false;
}
function removed() {
  opened.value = timesOf.value = null;
  if (!exec.value.cues.length) setup(); // so it can become something else at once
}
</script>
