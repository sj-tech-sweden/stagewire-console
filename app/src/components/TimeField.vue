<template>
  <div class="time">
    <span class="time__label">{{ label }}</span>
    <div class="time__row">
      <q-btn-toggle
        :model-value="inBeats ? 'beats' : 'seconds'" no-caps unelevated dense toggle-color="primary" class="time__unit"
        :options="[{ label: 'Seconds', value: 'seconds' }, { label: 'Beats', value: 'beats' }]" @update:model-value="emit('update:modelValue', inOther(modelValue, state.bpm))"
      />
      <button type="button" class="key" :aria-label="`${label}, shorter`" @click="step(-1)"><q-icon name="remove" size="18px" /></button>
      <output>{{ timeText(modelValue) }}</output>
      <button type="button" class="key" :aria-label="`${label}, longer`" @click="step(1)"><q-icon name="add" size="18px" /></button>
    </div>
    <p v-if="inBeats" class="note">Follows the tempo: {{ Math.round(seconds(modelValue, state.bpm) * 100) / 100 }} s at {{ state.bpm }} BPM.</p>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { inOther, seconds, stepTime, timeText } from '../engine/time.js';
import { state } from '../useConsole.js';

const props = defineProps({ modelValue: { type: [Number, Object], required: true }, label: { type: String, required: true }, least: { type: Number, default: 0 } });
const emit = defineEmits(['update:modelValue']);
const inBeats = computed(() => typeof props.modelValue !== 'number');
// Seconds go in bigger steps when they are longer
const step = (by) => emit('update:modelValue', stepTime(props.modelValue, inBeats.value ? by : by * (props.modelValue + (by > 0 ? 0.01 : -0.01) > 2 ? 5 : 1), props.least));
</script>
