<template>
  <div class="form">
    <svg class="preview" viewBox="0 0 320 64" role="img" :aria-label="bars ? 'How the effect moves over three LED bars' : 'How the effect moves over eight fixtures'"><circle v-for="(d, i) in dots" :key="i" :cx="d.x" :cy="d.y" :r="bars ? 5 : 12" :fill="d.fill" /><template v-for="(d, i) in dots" :key="`t${i}`"><text v-if="d.text" :x="d.x" :y="d.y + 5" text-anchor="middle">{{ d.text }}</text></template></svg>
    <q-select outlined dense emit-value map-options label="Shape" :model-value="fx.shape" :options="shapes" @update:model-value="(shape) => set({ shape })" />
    <step-list v-if="kind.steps" :preset="preset" />
    <ec-color-field v-if="kind.colour" outlined dense label="Colour" :labels="COLOUR" :model-value="hex" @update:model-value="setColour" />
    <time-field label="One round takes" :model-value="fx.time" :least="0.1" @update:model-value="(time) => set({ time })" />
    <label class="slide"><span>Size<b>{{ fx.size }}{{ attr === 'fxPos' && !kind.steps ? '°' : ' %' }}</b></span>
      <q-slider :model-value="fx.size" :min="0" :max="100" aria-label="Size" @update:model-value="(size) => slide({ size })" @change="end" /></label>
    <label v-if="kind.width" class="slide"><span>How much is on at once<b>{{ fx.width ? `${fx.width} %` : 'One at a time' }}</b></span>
      <q-slider :model-value="fx.width" :min="0" :max="100" :step="5" aria-label="How much is on at once" @update:model-value="(width) => slide({ width })" @change="end" /></label>
    <q-select v-if="bars" outlined dense emit-value map-options label="On LED bars and other pixels" :model-value="fx.over ?? 'line'" :options="options(OVER)" @update:model-value="(over) => set({ over })" />
    <q-select v-if="bars && matrixes" outlined dense emit-value map-options label="On matrixes" :model-value="fx.along ?? 'columns'" :options="options(ALONG)" @update:model-value="(along) => set({ along })" />
    <template v-if="fx.shape !== 'random'">
      <q-select outlined dense emit-value map-options label="Over the fixtures" :model-value="fx.spread" :options="SPREADS" @update:model-value="(spread) => set({ spread })" />
      <q-select outlined dense emit-value map-options label="Direction" :model-value="fx.dir" :options="options(DIRECTIONS)" @update:model-value="(dir) => set({ dir })" />
    </template>
    <q-select outlined dense emit-value map-options label="Move together" :model-value="fx.block" :options="BLOCKS" @update:model-value="(block) => set({ block })" />
    <q-checkbox :model-value="fx.mirror" label="Mirror it around the middle" @update:model-value="(mirror) => set({ mirror })" />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import EcColorField from '@sj-tech-sweden/ui/vue/EcColorField.vue';
import StepList from './StepList.vue';
import TimeField from './TimeField.vue';
import { ALONG, applyEffects, DIRECTIONS, FX, OVER, placesOf } from '../engine/effects.js';
import { seconds } from '../engine/time.js';
import { engine, frame, rgb, run, state } from '../useConsole.js';

const props = defineProps({ preset: { type: Object, required: true } });
const attr = computed(() => Object.keys(props.preset.any)[0]);
const fx = computed(() => props.preset.any[attr.value]);
const kind = computed(() => FX[fx.value.shape]);
const shapes = computed(() => Object.entries(FX).filter(([, f]) => f.attr === attr.value).map(([value, f]) => ({ value, label: f.name })));
const SPREADS = [{ value: 0, label: 'All at the same time' }, { value: 0.5, label: 'Half a round' }, { value: 1, label: 'One round' }, { value: 2, label: 'Two rounds' }, { value: 3, label: 'Three rounds' }];
const options = (names) => Object.entries(names).map(([value, label]) => ({ value, label }));
// Choices about pixels only show when the rig has some
const bars = computed(() => attr.value !== 'fxPos' && state.show.fixtures.some((f) => f.pixels > 1));
const matrixes = computed(() => fx.value.over !== 'whole' && state.show.fixtures.some((f) => f.grid?.rows > 1 && f.grid.cols > 1));
const BLOCKS = computed(() => {
  const one = bars.value && fx.value.over !== 'whole' ? 'pixel' : 'fixture';
  return [1, 2, 3, 4, 8].map((value) => ({ value, label: value === 1 ? `Each ${one} by itself` : `${value} ${one}s` }));
});
const COLOUR = { invalid: 'Not a colour', pick: 'Pick a colour' };

const set = (changes) => run('setEffect', { id: props.preset.id, ...changes });
// A drag on a slider is one step to undo
let sliding = false;
function slide(changes) {
  run('setEffect', { id: props.preset.id, quiet: sliding, ...changes });
  sliding = true;
}
const end = () => { sliding = false; };

const hex = computed(() => `#${fx.value.colour.map((c) => c.toString(16).padStart(2, '0')).join('')}`);
const setColour = (text) => { if (/^#[0-9a-f]{6}$/i.test(text ?? '')) set({ colour: [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16)) }); };

const dots = computed(() => {
  void frame.value;
  const rounds = ({ time }) => performance.now() / 1000 / Math.max(0.05, seconds(time, state.bpm));
  const row = bars.value ? Array(3).fill({ pixels: 8 }) : Array(8).fill({ pixels: 1 });
  // Steps have values per fixture, so the picture shows the fixtures that are in them
  const inSteps = kind.value.steps && [...new Set(fx.value.steps.flatMap((step) => Object.keys(step.values)))];
  const stepsFor = (i) => (inSteps ? { steps: engine.stepsFor(fx.value, inSteps[i % inSteps.length]) } : {});
  return placesOf(row).flatMap((place, i) => {
    const o = { dim: 100, pan: 0, tilt: 0, r: 80, g: 120, b: 255, gobo: 0, [attr.value]: { ...fx.value, ...stepsFor(i), ...place } };
    applyEffects(o, rounds, row[i]);
    const fill = (part) => rgb(part, 0.1 + (0.9 * part.dim) / 100);
    if (o.pixels) return o.pixels.map((part, k) => ({ x: 14 + i * 106 + k * 11.5, y: 32, fill: fill(part) }));
    return [{ x: 20 + i * 40 + o.pan * 0.14, y: 32 + o.tilt * 0.25, fill: fill(o), text: attr.value === 'fxGobo' ? `${o.gobo}` : '' }];
  });
});
</script>
