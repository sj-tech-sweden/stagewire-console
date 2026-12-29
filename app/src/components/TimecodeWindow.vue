<template>
  <section class="panel" aria-label="Timecode">
    <header class="panel__head"><h2>Timecode</h2><q-space /><button type="button" class="key key--small" @click="timecodeOpen = true">Edit</button></header>
    <timecode-clock v-if="isUsed" />
    <p v-else class="tc__empty">Choose under Edit where the time comes from.</p>
    <ol v-if="events.length" ref="list" class="tc__list">
      <li v-for="e in events" :key="e.id" :class="{ 'is-next': e.id === nextId, 'is-past': isUsed && e.at <= position, 'is-skipped': e.skip }"><time>{{ e.time }}</time><span>{{ e.name }}</span></li>
    </ol>
  </section>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue';
import TimecodeClock from './TimecodeClock.vue';
import { events, isUsed, nextId, position, timecodeOpen } from '../useTimecode.js';

const list = ref(null);
// The next one stays in view
watch(nextId, () => nextTick(() => {
  const row = list.value?.querySelector('.is-next');
  if (row) list.value.scrollTop = row.offsetTop - list.value.offsetTop - list.value.clientHeight / 3;
}));
</script>
