<template>
  <section class="steps" aria-label="Steps">
    <ol v-if="fx.steps.length">
      <li v-for="(step, i) in fx.steps" :key="i" :class="{ 'is-open': open === i }">
        <button type="button" class="steps__what" :aria-expanded="open === i" :aria-label="`Step ${i + 1}: ${texts[i]}`" @click="open = open === i ? null : i">
          <b>{{ i + 1 }}</b><i v-if="attr === 'fxCol'" :style="{ background: swatches[i] }" /><span>{{ texts[i] }}<small>{{ lengthText(step) }}, {{ fadeText(step) }}</small></span>
        </button>
        <q-btn flat dense round icon="arrow_upward" :disable="!i" :aria-label="`Move step ${i + 1} up`" @click="move(i, i - 1)" />
        <q-btn flat dense round icon="arrow_downward" :disable="i === fx.steps.length - 1" :aria-label="`Move step ${i + 1} down`" @click="move(i, i + 1)" />
        <q-btn flat dense round icon="delete_outline" :aria-label="`Delete step ${i + 1}`" @click="remove(i)" />
        <div v-if="open === i" class="steps__more">
          <label class="slide"><span>How long it is<b>{{ lengthText(step) }}</b></span>
            <q-slider :model-value="step.len" :min="0.5" :max="8" :step="0.5" aria-label="How long it is" @update:model-value="(len) => slide(i, { len })" @change="end" /></label>
          <label v-if="attr !== 'fxGobo'" class="slide"><span>How it gets there<b>{{ fadeText(step) }}</b></span>
            <q-slider :model-value="step.fade" :min="0" :max="100" :step="5" aria-label="How it gets there" @update:model-value="(fade) => slide(i, { fade })" @change="end" /></label>
          <div class="form__buttons form__buttons--start">
            <q-btn no-caps flat color="primary" @click="store({ at: i })">Replace with what is set now</q-btn>
          </div>
          <q-select v-if="presets.length" outlined dense emit-value map-options label="Or with a preset" :model-value="null" :options="presets" @update:model-value="(p) => store({ at: i, p })" />
        </div>
      </li>
    </ol>
    <p class="note">{{ note }}</p>
    <div class="form__buttons form__buttons--start"><q-btn no-caps color="primary" icon="edit" label="Make steps on the stage" @click="makeSteps(preset)" /></div>
    <q-select v-if="presets.length" outlined dense emit-value map-options label="Add a preset as a step" :model-value="null" :options="presets" @update:model-value="(p) => store({ p })" />
    <p v-if="failed" class="problem" role="alert">{{ message }}</p>
    <q-select v-if="AROUND[attr]" outlined dense emit-value map-options :label="AROUND[attr].label" :model-value="!!fx.around" :options="AROUND[attr].options" @update:model-value="(around) => run('setEffect', { id: preset.id, around })" />
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { stepText } from '../engine/desk.js';
import { FX_ATTRS, FX_ON } from '../engine/rig.js';
import { timeText } from '../engine/time.js';
import { engine, failed, makeSteps, message, rgb, run, state } from '../useConsole.js';

const props = defineProps({ preset: { type: Object, required: true } });
const attr = computed(() => Object.keys(props.preset.any)[0]);
const fx = computed(() => props.preset.any[attr.value]);
const open = ref(null); // the step that is being changed

const AROUND = {
  fxDim: { label: 'The steps are', options: [{ value: false, label: 'Fixed levels' }, { value: true, label: 'A share of the dimmer underneath' }] },
  fxPos: { label: 'The steps are', options: [{ value: false, label: 'Fixed places' }, { value: true, label: 'A movement from where the heads point, which is step 1' }] },
};
const kind = computed(() => FX_ATTRS[attr.value]);
const isOn = computed(() => !!state.toggles[props.preset.id] && !state.toggles[props.preset.id].off);
const note = computed(() => {
  if (isOn.value) return `This effect is on, so it covers the ${kind.value} you set. Turn it off before you make steps on the stage.`;
  return `Set the ${kind.value} of the fixtures and press Add step, once for every step. Or pick presets here.`;
});
const presets = computed(() => state.show.presets.filter((p) => p.type === kind.value && [p.any, ...Object.values(p.values)].some((values) => values && FX_ON[attr.value][0] in values)).map((p) => ({ value: p.id, label: p.name })));

const texts = computed(() => fx.value.steps.map((step) => stepText(state.show, attr.value, step)));
// The colours of a step beside each other, at most six
const swatches = computed(() => {
  const ids = [...new Set(fx.value.steps.flatMap((step) => Object.keys(step.values)))];
  const perFixture = (ids.length ? ids : [0]).map((id) => engine.stepsFor(fx.value, id));
  return fx.value.steps.map((_, i) => {
    const all = [...new Set(perFixture.filter((steps) => 'r' in steps[i].v).map((steps) => rgb(steps[i].v)))].slice(0, 6);
    return all.length ? `linear-gradient(90deg, ${all.map((c, k) => `${c} ${(k * 100) / all.length}% ${((k + 1) * 100) / all.length}%`).join(', ')})` : 'none';
  });
});

// In the time of the round, so that it says how long a step really takes
function lengthText({ len }) {
  const share = len / fx.value.steps.reduce((sum, step) => sum + step.len, 0);
  const { time } = fx.value;
  const round = (value) => Math.round(value * 100) / 100;
  return timeText(typeof time === 'number' ? round(time * share) : { beats: round(time.beats * share) });
}
const fadeText = ({ fade }) => (attr.value === 'fxGobo' || !fade ? 'jumps' : fade === 100 ? 'fades all the way' : `fades for ${fade} %`);

const store = (what) => run('storeStep', { id: props.preset.id, ...what });
function move(at, to) {
  if (run('setStep', { id: props.preset.id, at, to }) && open.value === at) open.value = to;
  else open.value = null;
}
function remove(at) {
  open.value = null;
  run('removeStep', { id: props.preset.id, at });
}
// A drag on a slider is one step to undo
let sliding = false;
function slide(at, changes) {
  run('setStep', { id: props.preset.id, at, quiet: sliding, ...changes });
  sliding = true;
}
const end = () => { sliding = false; };
</script>
