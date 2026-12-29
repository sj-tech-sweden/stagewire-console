<template>
  <div class="curve">
    <svg viewBox="0 0 300 110" role="img" :aria-label="`From ${points[0][1]} to ${points.at(-1)[1]} percent`">
      <path d="M0 5H300M0 55H300M0 105H300" class="curve__lines" />
      <path v-if="points[0][0] > 0" :d="`M0 ${Y(points[0][1])}H${X(points[0][0])}`" class="curve__open" />
      <polyline :points="drawn" class="curve__line" />
      <circle v-for="([t, v], i) in few" :key="i" :cx="X(t)" :cy="Y(v)" r="4" />
    </svg>
    <p v-if="points[0][0] > 0" class="note">It starts from where the fader is.</p>
    <ol>
      <li v-for="([t, v], i) in points" :key="`${i} ${t} ${v}`">
        <q-input outlined dense inputmode="decimal" :model-value="t" :aria-label="`Point ${i + 1}, seconds`" suffix="s" @change="(value) => change(i, 0, value)" />
        <q-input outlined dense inputmode="decimal" :model-value="v" :aria-label="`Point ${i + 1}, percent`" suffix="%" @change="(value) => change(i, 1, value)" />
        <q-btn flat dense round icon="close" :disable="points.length < 2" :aria-label="`Delete point ${i + 1}`" @click="emit('change', points.filter((_, k) => k !== i))" />
      </li>
    </ol>
    <q-btn no-caps flat color="primary" icon="add" label="Point" @click="emit('change', [...points, [round(points.at(-1)[0] + 1), points.at(-1)[1]]])" />
  </div>
</template>

<script setup>
import { computed } from 'vue';

// [seconds, percent]
const props = defineProps({ points: { type: Array, required: true } });
const emit = defineEmits(['change']);

const long = computed(() => Math.max(props.points.at(-1)[0], 0.01));
const X = (t) => (t / long.value) * 292 + 4;
const Y = (v) => 105 - v;
const drawn = computed(() => props.points.map(([t, v]) => `${X(t)},${Y(v)}`).join(' '));
const few = computed(() => (props.points.length <= 40 ? props.points : []));
const round = (value) => Math.round(value * 1000) / 1000;
// Other points stay where they are, so one can only go as far as its neighbours
function change(i, what, text) {
  const value = Number(String(text).replace(',', '.'));
  const next = props.points.map((p) => [...p]);
  if (Number.isFinite(value) && String(text).trim()) {
    next[i][what] = what ? Math.min(100, Math.max(0, value)) : round(Math.min(next[i + 1]?.[0] ?? 80000, Math.max(next[i - 1]?.[0] ?? 0, value)));
  }
  emit('change', next);
}
</script>
