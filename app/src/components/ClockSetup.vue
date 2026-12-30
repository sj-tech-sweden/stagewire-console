<template>
  <div class="clock-setup">
    <fieldset>
      <legend>This clock shows</legend>
      <q-radio v-for="(text, id) in CLOCKS" :key="id" :model-value="clock.shows" :val="id" :label="text" @update:model-value="set({ shows: id })" />
    </fieldset>
    <template v-if="clock.shows === 'day'">
      <q-toggle :model-value="clock.seconds" label="Seconds" @update:model-value="(seconds) => set({ seconds })" />
      <q-toggle :model-value="clock.half" label="AM and PM" @update:model-value="(half) => set({ half })" />
    </template>
  </div>
</template>

<script setup>
import { CLOCKS } from '../layout.js';

const clock = defineModel({ type: Object, required: true });
const set = (changes) => { clock.value = { ...clock.value, ...changes }; };
</script>
