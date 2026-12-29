<template>
  <span class="tcell" :class="{ 'is-set': modelValue !== null }">
    <input
      :value="text ?? shown" :placeholder="String(value(usual))" :disabled="disabled" type="text" inputmode="decimal" autocomplete="off" :aria-label="`${label}, in ${inBeats ? 'beats' : 'seconds'}`"
      @focus="$event.target.select()" @input="text = $event.target.value" @blur="done" @keydown.enter="done"
    >
    <button type="button" :disabled="disabled || modelValue === null" :aria-label="`${label} in ${inBeats ? 'beats' : 'seconds'}, change`" @click="emit('change', inOther(modelValue, state.bpm))">{{ inBeats ? 'beats' : 's' }}</button>
  </span>
</template>

<script setup>
// A time in a table. Empty is `usual`, which is shown in grey.
import { computed, ref } from 'vue';
import { inOther, readTime } from '../engine/time.js';
import { state } from '../useConsole.js';

const props = defineProps({ modelValue: { type: [Number, Object], default: null }, usual: { type: [Number, Object], default: 0 }, label: { type: String, required: true }, disabled: Boolean });
const emit = defineEmits(['change']);
const value = (time) => (typeof time === 'number' ? time : time.beats);
const inBeats = computed(() => typeof (props.modelValue ?? props.usual) !== 'number');
const shown = computed(() => (props.modelValue === null ? '' : String(value(props.modelValue))));
const text = ref(null); // what is being typed
function done() {
  const typed = text.value;
  text.value = null;
  if (typed === null || typed.trim() === shown.value) return;
  if (!typed.trim()) return emit('change', null);
  const time = readTime(typed, inBeats.value);
  if (time !== null) emit('change', time);
}
</script>
