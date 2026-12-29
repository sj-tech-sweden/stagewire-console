<template>
  <div class="tc" :class="`is-${condition.tone}`">
    <output class="tc__time" aria-label="Timecode" aria-live="off">{{ label }}</output>
    <span class="tc__state" role="status"><i />{{ condition.text }}</span>
    <div class="tc__keys">
      <template v-if="timecode?.source === 'own'">
        <button type="button" class="key" aria-label="Back to the start" title="Back to the start" @click="ask('to', { at: start })"><q-icon name="skip_previous" size="22px" /></button>
        <button type="button" class="key" aria-label="One frame back" title="One frame back" @click="ask('to', { at: position - frame })"><q-icon name="chevron_left" size="22px" /></button>
        <button type="button" class="key key--go" :aria-label="timecode.running ? 'Pause' : 'Play'" @click="ask(timecode.running ? 'pause' : 'play')"><q-icon :name="timecode.running ? 'pause' : 'play_arrow'" size="24px" /></button>
        <button type="button" class="key" aria-label="One frame forward" title="One frame forward" @click="ask('to', { at: position + frame })"><q-icon name="chevron_right" size="22px" /></button>
      </template>
      <button type="button" class="key tc__arm" :aria-pressed="!!timecode?.armed" :disabled="!isUsed" @click="ask('arm', { on: !timecode.armed })">{{ timecode?.armed ? 'Armed' : 'Disarmed' }}</button>
      <button type="button" class="key tc__record" :aria-pressed="!!timecode?.recording" :disabled="!isUsed" @click="ask('record', { on: !timecode.recording })"><i />{{ timecode?.recording ? 'Recording' : 'Record' }}</button>
    </div>
    <q-slider
      v-if="timecode?.source === 'own'" class="tc__scrub" :model-value="Math.min(Math.max(position, start), end)" :min="start" :max="end" :step="0.1" color="primary" aria-label="Place on the timeline"
      :marker-labels="false" @update:model-value="(at) => ask('to', { at })"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { RATES } from '../engine/timecode.js';
import { state } from '../useConsole.js';
import { ask, condition, events, isUsed, label, position, timecode } from '../useTimecode.js';

const frame = computed(() => 1 / RATES[state.show.timecode.rate].real);
// The hour that the timeline starts in, as many shows begin at 01:00:00:00
const start = computed(() => Math.floor((events.value[0]?.at ?? 0) / 3600) * 3600);
const end = computed(() => Math.max(start.value + 60, (events.value.at(-1)?.at ?? 0) + 10));
</script>
