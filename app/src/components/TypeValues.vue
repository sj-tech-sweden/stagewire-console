<template>
  <div v-if="kind === 'strobe'" class="type-values">
    <ec-number-field v-for="(label, i) in ['Open at', 'Slowest strobe', 'Fastest strobe']" :key="label" outlined dense integer clearable :label="label" :labels="NUMBER" :min="0" :max="255" :model-value="values[i] ?? null" @update:model-value="(value) => set(i, value)" />
  </div>
  <div v-else-if="kind === 'dim'" class="type-values">
    <ec-number-field v-for="(label, i) in ['Dark at', 'Full at']" :key="label" outlined dense integer :label="label" :labels="NUMBER" :min="0" :max="255" :model-value="values[i]" @update:model-value="(value) => set(i, value)" />
  </div>
  <q-input v-else-if="kind === 'gobo'" outlined dense label="Value of every gobo, open first" debounce="600" :model-value="(modelValue ?? []).join(', ')" @update:model-value="gobos" />
  <q-checkbox v-else-if="kind === 'zoom'" label="255 is narrow" :model-value="modelValue === -1" @update:model-value="(on) => emit('update:modelValue', on ? -1 : null)" />
  <ec-number-field v-else-if="kind === 'rest'" outlined dense integer label="Leave it on" :labels="NUMBER" :min="0" :max="255" :model-value="restOf(modelValue)" @update:model-value="(value) => emit('update:modelValue', tidyHow(role, { rest: value, ranges: rangesOf(modelValue) }))" />
</template>

<script setup>
// What the DMX values of a channel mean, see qxf.js. The ranges of one are in RangeList.vue.
import { computed } from 'vue';
import EcNumberField from '@sj-tech-sweden/ui/vue/EcNumberField.vue';
import { RANGED, rangesOf, restOf, tidyHow } from '../engine/channels.js';
import { NUMBER } from '../useConsole.js';

const props = defineProps({ role: { type: String, required: true }, modelValue: { type: [Array, Number, Object], default: null } });
const emit = defineEmits(['update:modelValue']);
const kind = computed(() => (['strobe', 'dim', 'gobo', 'zoom'].includes(props.role) ? props.role : RANGED.includes(props.role) ? 'rest' : ''));
const values = computed(() => props.modelValue ?? (kind.value === 'strobe' ? [0, 10, 255] : [0, 255]));

function set(i, value) {
  const next = [...values.value];
  if (kind.value === 'strobe' && i && next.length < 3 && value !== null) next.splice(1, 2, i === 1 ? value : 1, i === 1 ? 255 : value);
  else next[i] = value;
  if (kind.value === 'dim') return emit('update:modelValue', String(next) === '0,255' || next.includes(null) ? null : next);
  // Without a strobe it only stays open
  const [open, slow, fast] = next;
  return emit('update:modelValue', slow === null || fast === null || slow === undefined ? [open ?? 0] : [open ?? 0, slow, fast]);
}
function gobos(text) {
  const list = (text.match(/\d+/g) ?? []).map(Number).filter((n) => n <= 255).slice(0, 20);
  emit('update:modelValue', list.length ? list : null);
}
</script>
