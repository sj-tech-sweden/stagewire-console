<template>
  <div class="ranges">
    <div class="ranges__head">
      <h4>What the values do</h4>
      <q-btn no-caps flat dense color="primary" icon="content_paste" label="Paste from the manual" :aria-pressed="pasting" @click="pasting = !pasting" />
      <q-btn no-caps flat dense color="primary" icon="add" label="Range" :disable="full" @click="add" />
    </div>
    <p v-if="role === 'wheel'" class="note">Give every colour on the wheel its colour. Colour presets then turn the wheel to the one that is nearest. Leave it empty where the wheel turns or does something else.</p>
    <form v-if="pasting" class="form" @submit.prevent="paste">
      <q-input v-model="text" type="textarea" outlined autofocus rows="4" label="Ranges, one on each line" :placeholder="role === 'wheel' ? '0-9 Open\n10-19 Red\n20-29 Dark blue' : '0-9 Off\n10-255 Slow to fast'" />
      <div class="form__buttons"><q-btn flat no-caps color="primary" label="Cancel" @click="pasting = false" /><q-btn no-caps color="primary" type="submit" label="Use these" :disable="!text.trim()" /></div>
      <p v-if="problem" class="problem">{{ problem }}</p>
    </form>
    <ul v-if="ranges.length">
      <li v-for="(r, i) in ranges" :key="i" :class="{ 'is-tried': trying && level !== null && level >= r[0] && level <= r[1] }">
        <ec-number-field outlined dense integer label="From" :labels="NUMBER" :min="0" :max="255" :model-value="r[0]" @update:model-value="(value) => value !== null && change(i, { 0: value })" />
        <ec-number-field outlined dense integer label="To" :labels="NUMBER" :min="0" :max="255" :model-value="r[1]" @update:model-value="(value) => value !== null && change(i, { 1: value })" />
        <q-input class="ranges__name" outlined dense label="Name" debounce="400" maxlength="120" :model-value="r[2]" @update:model-value="(value) => change(i, { 2: value ?? '' })" />
        <template v-if="role === 'wheel'">
          <button v-for="which in half(r, 0) ? [0, 1] : [0]" :key="which" type="button" class="ranges__colour" :class="{ 'is-none': !half(r, which) }" :style="{ background: half(r, which) }" :aria-label="`${which ? 'Other half' : 'Colour'} of range ${i + 1}: ${half(r, which) ?? 'none'}`" :title="which ? 'The other half, for two colours at once' : 'The colour'">
            <q-icon v-if="!half(r, which)" :name="which ? 'contrast' : 'palette'" size="20px" />
            <q-menu anchor="bottom right" self="top right"><ec-color-picker class="ranges__picker" :model-value="half(r, which)" :presets="PRESETS" :clear-label="which ? 'One colour' : 'No colour'" @update:model-value="(value) => paint(i, which, value)" /></q-menu>
          </button>
        </template>
        <q-btn v-if="trying" flat round icon="lightbulb" :aria-label="`Try range ${i + 1}`" title="Show it on the fixture" @click="emit('try', middleOf(r))" />
        <q-btn flat round icon="delete_outline" :aria-label="`Delete range ${i + 1}`" @click="save(ranges.filter((_, k) => k !== i))" />
      </li>
    </ul>
    <p v-if="mixed" class="problem">{{ mixed }}</p>
  </div>
</template>

<script setup>
// The ranges of a channel, see engine/channels.js. The colours of a wheel are what colour presets go by.
import { computed, ref } from 'vue';
import EcColorPicker from '@sj-tech-sweden/ui/vue/EcColorPicker.vue';
import EcNumberField from '@sj-tech-sweden/ui/vue/EcNumberField.vue';
import { middleOf, rangesOf, restOf, tidyHow } from '../engine/channels.js';
import { readRanges } from '../typeDraft.js';
import { NUMBER } from '../useConsole.js';

const props = defineProps({ role: { type: String, required: true }, name: { type: String, default: '' }, modelValue: { type: [Object, Number], default: null }, trying: Boolean, level: { type: Number, default: null } });
const emit = defineEmits(['update:modelValue', 'try']);
const PRESETS = ['#ffffff', '#ffb46b', '#cfe2ff', '#ff0000', '#ff7000', '#ffa500', '#ffff00', '#b0ff00', '#00ff00', '#00e0c8', '#00ffff', '#0000ff', '#5a00ff', '#9000ff', '#ff00ff', '#ff69b4'];

const ranges = computed(() => rangesOf(props.modelValue));
const save = (next) => emit('update:modelValue', tidyHow(props.role, { rest: restOf(props.modelValue), ranges: next }));
const change = (at, parts) => save(ranges.value.map((r, i) => (i === at ? Object.assign([...r], parts) : r)));
const half = (range, which) => range[3]?.split('/')[which] ?? null;
function paint(at, which, value) {
  const both = [half(ranges.value[at], 0), half(ranges.value[at], 1)];
  both[which] = value;
  change(at, { 3: both.filter(Boolean).join('/') });
}
// After the last one, or in the upper half of it when that goes to the end
const last = computed(() => ranges.value.at(-1));
const full = computed(() => ranges.value.length >= 256 || (last.value?.[0] === 255));
function add() {
  if (!last.value) return save([[0, 255, 'Range 1']]);
  const name = `Range ${ranges.value.length + 1}`;
  if (last.value[1] < 255) return save([...ranges.value, [last.value[1] + 1, 255, name]]);
  const middle = Math.floor((last.value[0] + 255) / 2);
  return save([...ranges.value.slice(0, -1), Object.assign([...last.value], { 1: middle }), [middle + 1, 255, name]]);
}
const mixed = computed(() => {
  const at = ranges.value.findIndex((r, i) => i && r[0] <= ranges.value[i - 1][1]);
  return at < 0 ? '' : `${ranges.value[at][0]} is in two ranges. The first one counts`;
});

const pasting = ref(false);
const text = ref('');
const problem = ref('');
function paste() {
  const how = readRanges(props.role, props.name, text.value);
  problem.value = rangesOf(how).length ? '' : 'Write them as "0-9 Open", with one on each line';
  if (problem.value) return;
  emit('update:modelValue', how);
  text.value = '';
  pasting.value = false;
}
</script>
