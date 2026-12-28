<template>
  <section class="encoders" :aria-label="{ effect: 'The effect', time: 'Fade times' }[type] ?? 'Values of the selected fixtures'">
    <div
      v-for="e in encoders" :key="e.id" class="encoder" :class="[{ 'is-off': e.off, 'is-held': e.held }, `encoder--${e.id}`]"
      role="slider" :tabindex="e.off ? -1 : 0" :aria-label="e.name" :aria-valuetext="e.text" :aria-valuenow="Math.round(e.share)" aria-valuemin="0" aria-valuemax="100" :aria-disabled="e.off"
      @pointerdown="grab($event, e)" @pointermove="drag($event)" @pointerup="grip = null" @pointercancel="grip = null"
      @wheel.prevent="turn(e, -Math.sign($event.deltaY))" @keydown="keyed($event, e)"
    >
      <span class="encoder__name">{{ e.name }}</span>
      <output>{{ e.text }}</output>
      <span class="encoder__track"><i :style="{ width: `${e.share}%` }" /></span>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { FADES } from '../engine/desk.js';
import { ATTRS, has, TYPES } from '../engine/rig.js';
import { stepTime, timeFader, timeText } from '../engine/time.js';
import { effectId, frame, run, state, type } from '../useConsole.js';

// Each encoder has a name, a text, a share of its range and what one step does. `sweep` is the number
// of steps from one end to the other.
const encoders = computed(() => (type.value === 'effect' ? ofEffect() : type.value === 'time' ? ofFades() : ofValues()));

function ofValues() {
  const picked = state.selection.map((id) => state.show.fixtures.find((f) => f.id === id)).filter(Boolean);
  return Object.entries(ATTRS).map(([id, a]) => {
    const values = picked.filter((f) => has(f, id)).map((f) => frame.value.out[f.id].base[id]);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const show = (v) => `${Math.round(v * 10) / 10}`;
    const off = !values.length;
    return {
      id, off, name: a.name,
      text: off ? '–' : show(low) === show(high) ? show(low) + a.unit : `${show(low)} to ${show(high)}`,
      share: off ? 0 : ((high - a.min) / (a.max - a.min)) * 100,
      held: !off && picked.some((f) => id in (state.programmer[f.id] ?? {})),
      sweep: (a.max - a.min) / a.step,
      step: (by) => run('nudge', { attr: id, by: by * a.step }),
    };
  });
}

// The effect that was tapped last. A change is heard everywhere it runs.
function ofEffect() {
  const effect = state.show.presets.find((p) => p.id === effectId.value);
  const fx = effect && Object.values(effect.any)[0];
  const limit = (value, max) => Math.min(max, Math.max(0, value));
  const one = (id, name, text, share, sweep, step) => ({ id, name, off: !fx, text: fx ? text : '–', share: fx ? share : 0, sweep, step: (by) => run('setEffect', { id: effect.id, quiet: true, ...step(by) }) });
  return [
    { id: 'which', name: 'Effect', off: true, text: effect?.name ?? 'Tap one first', share: 0 },
    one('time', 'One round', timeText(fx?.time ?? 0), timeFader(fx?.time ?? 0), 20, (by) => ({ time: stepTime(fx.time, by, 0.1) })),
    one('size', 'Size', `${fx?.size}`, fx?.size, 50, (by) => ({ size: limit(fx.size + by * 2, 100) })),
    one('spread', 'Over the fixtures', `${fx?.spread}×`, (fx?.spread ?? 0) * 25, 16, (by) => ({ spread: limit(fx.spread + by * 0.25, 4) })),
    one('width', 'On at once', fx?.width ? `${fx.width} %` : 'One', fx?.width, 20, (by) => ({ width: limit(fx.width + by * 5, 100) })),
  ];
}

function ofFades() {
  return FADES.map((id) => {
    const time = state.show.fades[id];
    return { id: `fade-${id}`, name: `${TYPES.find((t) => t.id === id).name} fade`, text: timeText(time), share: timeFader(time), sweep: typeof time === 'number' ? 60 : 9, step: (by) => run('setFade', { of: id, time: stepTime(time, by) }) };
  });
}

const turn = (e, steps) => { if (!e.off && steps) e.step(steps); };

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
  g.rest += ((event.clientX - g.x - (event.clientY - g.y)) * e.sweep) / 240;
  Object.assign(g, { x: event.clientX, y: event.clientY });
  const steps = Math.trunc(g.rest);
  g.rest -= steps;
  turn(e, steps);
}
function keyed(event, e) {
  const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key];
  if (!by) return;
  event.preventDefault();
  turn(e, by);
}
</script>
