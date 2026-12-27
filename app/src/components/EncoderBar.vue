<template>
  <section class="encoders" aria-label="Values of the selected fixtures">
    <div
      v-for="e in encoders" :key="e.id" class="encoder" :class="[{ 'is-off': e.off, 'is-held': e.held }, `encoder--${e.id}`]"
      role="slider" :tabindex="e.off ? -1 : 0" :aria-label="e.name" :aria-valuetext="e.text" :aria-valuenow="e.now" :aria-valuemin="e.min" :aria-valuemax="e.max" :aria-disabled="e.off"
      @pointerdown="grab($event, e)" @pointermove="drag($event)" @pointerup="grip = null" @pointercancel="grip = null"
      @wheel.prevent="turn(e, -Math.sign($event.deltaY) * e.step)" @keydown="keyed($event, e)"
    >
      <span class="encoder__name">{{ e.name }}</span>
      <output>{{ e.text }}</output>
      <span class="encoder__track"><i :style="{ width: `${e.share}%` }" /></span>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { ATTRS, FX_ATTRS, has } from '../engine/rig.js';
import { frame, run, state, type } from '../useConsole.js';

const EFFECT = {
  rate: { name: 'Effect speed', min: 0.25, max: 8, step: 0.25, unit: '×' },
  size: { name: 'Effect size', min: 0, max: 100, step: 1, unit: '' },
  spread: { name: 'Effect spread', min: 0, max: 4, step: 0.25, unit: '×' },
};

// With the effects in view the encoders turn those. Otherwise all values are always in the same place.
const encoders = computed(() => {
  const picked = state.selection.map((id) => state.show.fixtures.find((f) => f.id === id)).filter(Boolean);
  const effects = type.value === 'effect';
  return Object.entries(effects ? EFFECT : ATTRS).map(([id, a]) => {
    const values = effects
      ? picked.flatMap((f) => Object.keys(FX_ATTRS).map((x) => frame.value.out[f.id].base[x]?.[id])).filter((v) => v !== undefined)
      : picked.filter((f) => has(f, id)).map((f) => frame.value.out[f.id].base[id]);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const show = (v) => `${Math.round(v * (effects ? 100 : 10)) / (effects ? 100 : 10)}`;
    const off = !values.length;
    return {
      ...a,
      id,
      off,
      effects,
      now: off ? a.min : low,
      text: off ? '–' : show(low) === show(high) ? show(low) + a.unit : `${show(low)} to ${show(high)}`,
      share: off ? 0 : ((high - a.min) / (a.max - a.min)) * 100,
      held: !off && picked.some((f) => Object.keys(state.programmer[f.id] ?? {}).some((x) => (effects ? x in FX_ATTRS : x === id))),
    };
  });
});

function turn(e, by) {
  if (e.off || !by) return;
  if (e.effects) run('effectNudge', { key: e.id, by, min: e.min, max: e.max });
  else run('nudge', { attr: e.id, by });
}

// Drag sideways or upwards. A full sweep of the range is about 240 pixels.
const grip = ref(null);
function grab(event, e) {
  if (e.off || event.button) return;
  event.currentTarget.setPointerCapture(event.pointerId);
  grip.value = { id: e.id, x: event.clientX, y: event.clientY, rest: 0 };
}
function drag(event) {
  const g = grip.value;
  const e = g && encoders.value.find((item) => item.id === g.id);
  if (!e) return;
  g.rest += ((event.clientX - g.x - (event.clientY - g.y)) * (e.max - e.min)) / 240;
  Object.assign(g, { x: event.clientX, y: event.clientY });
  const steps = Math.trunc(g.rest / e.step);
  g.rest -= steps * e.step;
  turn(e, steps * e.step);
}
function keyed(event, e) {
  const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key];
  if (!by) return;
  event.preventDefault();
  turn(e, by * e.step);
}
</script>
