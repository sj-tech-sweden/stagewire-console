<template>
  <form v-if="ids.length === 1" class="form" @submit.prevent>
    <h3>{{ event.name }}</h3>
    <div class="tc__at">
      <q-input outlined dense label="Time" :model-value="text ?? event.time" :error="text !== null && readTime() === null" error-message="Write it as 01:02:03:04" hide-bottom-space @update:model-value="(t) => (text = t)" @blur="retime" @keydown.enter="retime" />
      <q-btn flat no-caps color="primary" :disable="!isUsed" label="Now" @click="store({ at: Math.round(position * 1000) / 1000 })" />
    </div>
    <q-select outlined dense emit-value map-options label="What happens" :model-value="event.do" :options="Object.entries(EVENTS).map(([value, name]) => ({ value, label: name }))" @update:model-value="become" />
    <template v-if="event.do === 'fader'">
      <q-select outlined dense emit-value map-options label="Fader" :model-value="event.exec ?? event.of" :options="faders" @update:model-value="(which) => store(typeof which === 'number' ? { exec: which, of: null } : { of: which, exec: null })" />
      <fader-curve :points="event.points" @change="(points) => store({ points })" />
    </template>
    <q-select v-else-if="'exec' in event && event.exec" outlined dense emit-value map-options label="Executor" :model-value="event.exec" :options="executors" @update:model-value="(exec) => store({ exec, ...(event.do === 'cue' ? { cue: 0 } : {}) })" />
    <q-select v-if="event.do === 'cue' && cues.length > 1" outlined dense emit-value map-options label="Cue" :model-value="event.cue" :options="cues" @update:model-value="(cue) => store({ cue })" />
    <ec-number-field v-if="event.do === 'cue'" :key="event.id" outlined dense nullable label="Put its fader at, %" hint="Empty leaves the fader alone" :model-value="event.level ?? null" :labels="NUMBER" :min="0" :max="100" @update:model-value="(level) => store({ level })" />
    <q-toggle v-if="['cue', 'off'].includes(event.do)" :model-value="event.fade === 0" label="At once, without a fade" @update:model-value="(on) => store({ fade: on ? 0 : null })" />
    <q-select v-if="event.do === 'preset'" outlined dense emit-value map-options label="Look or effect" :model-value="event.of" :options="presets" @update:model-value="(of) => store({ of, ids: null })" />
    <template v-if="event.do === 'hold'">
      <q-select outlined dense emit-value map-options label="Preset" :model-value="event.of" :options="holdable" @update:model-value="(of) => store({ of, ...(fixturesOf(presetWith(of)) ? { ids: null, via: null } : {}) })" />
      <p v-if="fixturesOf(presetWith(event.of) ?? { values: {} }) && event.on" class="note">It brings its own fixtures.</p>
      <template v-else>
        <p class="note">{{ event.ids?.length ? `Fixtures ${numbersText(event.ids)}` : event.on ? 'No fixtures yet' : 'Every fixture' }}</p>
        <q-btn no-caps flat color="primary" :disable="!state.selection.length" label="Use the selected fixtures" @click="store(picked())" />
      </template>
    </template>
    <q-btn-toggle v-if="two" :model-value="two.value" no-caps unelevated toggle-color="primary" class="time__unit" :options="two.options" @update:model-value="two.set" />
    <q-input v-if="event.do === 'bpm'" outlined dense type="number" min="30" max="240" label="Beats per minute" :model-value="event.value" debounce="500" @update:model-value="(value) => Number(value) >= 30 && Number(value) <= 240 && store({ value: Number(value) })" />
    <q-toggle :model-value="!event.skip" label="In use" @update:model-value="(on) => store({ skip: on ? null : true })" />
    <div class="form__buttons form__buttons--start">
      <q-btn no-caps outline color="primary" icon="play_arrow" label="Try it" @click="ask('test', { id: event.id })" />
      <q-btn v-if="timecode?.source === 'own'" no-caps flat color="primary" label="Go there" @click="ask('to', { at: event.at })" />
      <q-btn no-caps flat color="negative" label="Delete" @click="remove" />
    </div>
  </form>
  <div v-else class="form">
    <h3>{{ ids.length }} picked</h3>
    <div class="tc__at">
      <q-input v-model="by" outlined dense label="Move them by, in seconds" placeholder="-0.2" inputmode="text" @keydown.enter="move" />
      <q-btn flat no-caps color="primary" :disable="!Number(by.replace(',', '.'))" label="Move" @click="move" />
    </div>
    <div class="form__buttons form__buttons--start"><q-btn no-caps flat color="negative" label="Delete them" @click="remove" /></div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import EcNumberField from '@sj-tech-sweden/ui/vue/EcNumberField.vue';
import FaderCurve from './FaderCurve.vue';
import { FADERS_OF } from '../engine/curves.js';
import { EVENTS, readLabel } from '../engine/timecode.js';
import { execName, fixturesOf, isKey, numbersText } from '../engine/desk.js';
import { NUMBER, run, say, state } from '../useConsole.js';
import { ask, events, isUsed, position, timecode } from '../useTimecode.js';

const props = defineProps({ ids: { type: Array, required: true } });
const emit = defineEmits(['gone']);
const event = computed(() => events.value.find((e) => e.id === props.ids[0]) ?? {});
const store = (changes) => run('storeEvent', { id: event.value.id, ...changes });

const text = ref(null); // the time while it is typed
watch(() => props.ids, () => { text.value = null; });
const readTime = () => readLabel(text.value, state.show.timecode.rate);
function retime() {
  if (text.value === null || readTime() === null) return;
  store({ at: readTime() });
  text.value = null;
}

const executors = computed(() => state.show.executors.filter((x) => x.cues.length || x.id === event.value.exec).map((x) => ({ value: x.id, label: `${x.id} ${x.name || 'Empty'}` })));
const faders = computed(() => [
  ...Object.entries(FADERS_OF).map(([value, label]) => ({ value, label })),
  ...state.show.executors.filter((x) => (!isKey(x) && (x.cues.length || x.kind)) || x.id === event.value.exec).map((x) => ({ value: x.id, label: `${x.id} ${x.name || execName(x)}` })),
]);
const cues = computed(() => state.show.executors.find((x) => x.id === event.value.exec)?.cues.map((c, value) => ({ value, label: `${c.no} ${c.name}` })) ?? []);
// Only the ones that know their fixtures, or that got them when it was recorded
const presets = computed(() => state.show.presets.filter((p) => ['look', 'effect'].includes(p.type) && (fixturesOf(p) || p.id === event.value.of)).map((p) => ({ value: p.id, label: p.name })));
const presetWith = (id) => state.show.presets.find((p) => p.id === id);
const holdable = computed(() => state.show.presets.filter((p) => p.type !== 'time').map((p) => ({ value: p.id, label: p.name })));
const picked = () => ({ ids: [...state.selection], via: Object.keys(state.via).length ? { ...state.via } : null });
const two = computed(() => {
  const e = event.value;
  const both = (a, b) => [{ label: a, value: true }, { label: b, value: false }];
  if (e.do === 'flash') return { value: e.down, options: both('Down', 'Up'), set: (down) => store({ down }) };
  if (e.do === 'hold') return { value: e.on, options: both('Put on', 'Take away'), set: (on) => store({ on }) };
  if (['preset', 'blackout'].includes(e.do)) return { value: e.on, options: both('On', 'Off'), set: (on) => store({ on }) };
  return null;
});
function become(what) {
  const exec = event.value.exec ?? executors.value[0]?.value;
  const of = (['preset', 'hold'].includes(event.value.do) && event.value.of) || (what === 'hold' ? holdable : presets).value[0]?.value;
  if (['cue', 'off', 'flash'].includes(what) && !exec) return say('Store something in an executor first', true);
  if (what === 'preset' && !of) return say('Make a look first, or give an effect fixtures of its own', true);
  if (what === 'hold' && !of) return say('Make a preset first', true);
  return store({ do: what, exec: null, cue: null, of: null, on: null, down: null, value: null, swap: null, ids: null, via: null, level: null, fade: null, points: null,
    ...{ cue: { exec, cue: 0 }, off: { exec }, fader: { ...(exec ? { exec } : { of: 'master' }), points: [[0, 0], [3, 100]] }, flash: { exec, down: true }, preset: { of, on: true }, hold: { of, on: true, ...(fixturesOf(presetWith(of) ?? { values: {} }) ? {} : picked()) }, blackout: { on: true }, bpm: { value: state.bpm } }[what] });
}
const by = ref('');
function move() {
  if (run('moveEvents', { ids: props.ids, by: Number(by.value.replace(',', '.')) })) by.value = '';
}
function remove() {
  if (run('removeEvents', { ids: props.ids })) emit('gone');
}
</script>
