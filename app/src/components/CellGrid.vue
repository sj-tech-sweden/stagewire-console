<template>
  <svg class="cell-grid" :viewBox="`0 0 ${grid.cols} ${grid.rows}`" :style="{ maxWidth: `${Math.min(grid.cols * 56, 460)}px` }" role="group" aria-label="The cells, seen from the front">
    <polyline v-if="spots.length > 1 && spots.length <= 200" :points="spots.map(([x, y]) => `${x + 0.5},${y + 0.5}`).join(' ')" />
    <g
      v-for="([x, y], k) in spots" :key="k" role="checkbox" tabindex="0" :aria-checked="picked.includes(k)" :aria-label="`Cell ${k + 1}`" :class="{ 'is-on': picked.includes(k) }" :transform="`translate(${x} ${y})`"
      @click="emit('pick', k)" @keydown.space.prevent="emit('pick', k)" @keydown.enter.prevent="emit('pick', k)"
    >
      <rect x="0.05" y="0.05" width="0.9" height="0.9" rx="0.12" />
      <text x="0.5" y="0.5" :style="{ fontSize: `${spots.length > 99 ? 0.34 : 0.4}px` }">{{ k + 1 }}</text>
    </g>
  </svg>
</template>

<script setup>
// The cells of a fixture with their numbers, and a line that follows the order they have in the fixture
import { computed } from 'vue';
import { spotsOf } from '../typeDraft.js';

const props = defineProps({ grid: { type: Object, required: true }, picked: { type: Array, default: () => [] } });
const emit = defineEmits(['pick']);
const spots = computed(() => spotsOf(props));
</script>
