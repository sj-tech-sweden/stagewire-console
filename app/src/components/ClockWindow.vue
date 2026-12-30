<template>
  <section class="panel clock" :class="isDay ? '' : `is-${condition.tone}`" :aria-label="`Clock, ${CLOCKS[clock.shows]}`">
    <div class="clock__face" :style="{ '--wide': wide }">
      <time class="clock__time">{{ isDay ? day.time : label }}<small v-if="isDay && day.half">{{ day.half }}</small></time>
      <span class="clock__name" :title="name">{{ name }}</span>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue';
import { CLOCKS, dayTime } from '../layout.js';
import { condition, isUsed, label, timecode } from '../useTimecode.js';

const props = defineProps({ clock: { type: Object, required: true } });

const isDay = computed(() => props.clock.shows === 'day');
const at = ref(new Date());
const day = computed(() => dayTime(at.value, props.clock));
// Just after every second, so that none is late or left out
let timer;
function tick() {
  at.value = new Date();
  timer = setTimeout(tick, 1005 - at.value.getMilliseconds());
}
tick();
onBeforeUnmount(() => clearTimeout(timer));

// In em: a little more than the digits, the colons and AM or PM take. An hour of one digit counts as two, so that
// a clock of twelve hours keeps its size.
const width = (digits, colons) => digits * 0.58 + colons * 0.3;
const wide = computed(() => {
  if (!isDay.value) return width(8, 3);
  return (props.clock.seconds ? width(6, 2) : width(4, 1)) + (props.clock.half ? 0.8 : 0);
});
const name = computed(() => {
  if (isDay.value) return CLOCKS.day;
  if (!isUsed.value) return 'Timecode is off';
  return `Timecode: ${condition.value.text}${timecode.value.armed ? '' : ', disarmed'}`;
});
</script>
