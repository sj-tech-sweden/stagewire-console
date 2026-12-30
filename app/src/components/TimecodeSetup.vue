<template>
  <div class="form">
    <h3>Where the time comes from</h3>
    <q-select outlined dense emit-value map-options label="Source" :model-value="timecode?.source ?? 'off'" :options="options(sources)" @update:model-value="(source) => ask('source', { source })" />
    <q-select v-if="timecode?.source === 'mtc'" outlined dense emit-value map-options label="MIDI device" :model-value="timecode.device" :options="names(timecode.ports, 'Choose one')" @update:model-value="(device) => ask('source', { source: 'mtc', device })" />
    <template v-if="timecode?.source === 'ltc'">
      <q-select outlined dense emit-value map-options label="Sound input" :model-value="timecode.device" :options="names(timecode.inputs, 'The usual one')" @update:model-value="(device) => ask('source', { source: 'ltc', device })" />
      <q-select outlined dense emit-value map-options label="Channel" :model-value="timecode.channel ?? 0" :options="channels" :hint="found" @update:model-value="(channel) => ask('source', { source: 'ltc', device: timecode.device, channel })" />
      <div class="tc__level" role="img" :aria-label="`Sound level ${Math.round(timecode.level * 100)} %`"><i :style="{ width: `${Math.min(100, timecode.level * 100)}%` }" /></div>
      <p class="note">The bar shows the sound that it listens to. No level at all? On a Mac, allow the microphone for StageWire Console in System Settings, under Privacy.</p>
    </template>
    <p v-if="!hosted" class="note">This is the version to click around in. The program for Mac and Windows follows MIDI timecode and sound timecode too.</p>
    <p class="note">This is kept on this computer. The rest is in the show.</p>

    <h3>In this show</h3>
    <q-select outlined dense emit-value map-options label="Frames per second" :model-value="line.rate" :options="options(rates)" @update:model-value="(rate) => set({ rate })" />
    <q-input outlined dense label="Shift the incoming time by, in seconds" hint="Use a minus to take time off: -3600 makes 01:00:00:00 the start" :model-value="line.offset" debounce="700" inputmode="text" @update:model-value="shift" />
    <q-select outlined dense emit-value map-options label="When the time jumps" :model-value="line.jump" :options="options(JUMPS)" @update:model-value="(jump) => set({ jump })" />
    <q-select outlined dense emit-value map-options label="When the time is lost" :model-value="line.lost" :options="options(LOST)" @update:model-value="lost" />
    <q-select v-if="line.lost === 'exec'" outlined dense emit-value map-options label="Which executor" :model-value="line.exec" :options="executors" @update:model-value="(exec) => set({ exec })" />
    <q-select outlined dense emit-value map-options label="It counts as lost after" :model-value="line.after" :options="[0.25, 0.5, 1, 2, 5].map((value) => ({ value, label: `${value} s` }))" @update:model-value="(after) => set({ after })" />

    <h3>As a file</h3>
    <div class="form__buttons form__buttons--start">
      <q-btn no-caps flat color="primary" icon="file_open" label="Add from a CSV file" @click="file.click()" />
      <q-btn v-if="canSave && line.events.length" no-caps flat color="primary" icon="download" label="Save as CSV" @click="saveEvents" />
    </div>
    <input ref="file" type="file" accept=".csv,text/csv" hidden aria-label="Timeline file" @change="chosen">
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { JUMPS, LOST, RATES, SEARCHED, SOURCES } from '../engine/timecode.js';
import { hosted } from '../link.js';
import { run, say, state } from '../useConsole.js';
import { ask, openEvents, saveEvents, timecode } from '../useTimecode.js';

const line = computed(() => state.show.timecode);
const set = (changes) => run('setTimecode', changes);
const options = (choices) => Object.entries(choices).map(([value, name]) => ({ value, label: name }));
const sources = hosted ? SOURCES : { off: SOURCES.off, own: SOURCES.own };
const rates = Object.fromEntries(Object.entries(RATES).sort((a, b) => a[1].real - b[1].real || a[1].count - b[1].count).map(([id, r]) => [id, r.name]));
const executors = computed(() => state.show.executors.filter((x) => x.cues.length).map((x) => ({ value: x.id, label: `${x.id} ${x.name}` })));
const names = (list, first) => [{ value: '', label: first }, ...[...new Set([...(list ?? []), timecode.value.device])].filter(Boolean).map((value) => ({ value, label: value }))];
// The engine says how many there are once the input is open. The chosen one is there anyway.
const channels = computed(() => {
  const { channels: count = 0, channel = 0 } = timecode.value;
  const all = Array.from({ length: count }, (_, i) => i + 1);
  if (channel > count) all.push(channel);
  return [{ value: 0, label: 'Find it automatically' }, ...all.map((value) => ({ value, label: `Channel ${value}` }))];
});
const found = computed(() => {
  const { channel, channels: count, found: on, lock } = timecode.value;
  if (channel) return undefined;
  if (on && lock === 'locked') return `Timecode found on channel ${on}`;
  return count > SEARCHED ? `Only looks at channels 1 to ${SEARCHED}. Choose a higher one yourself` : undefined;
});

function shift(text) {
  const offset = Number(String(text).replace(',', '.').replace('−', '-'));
  if (Number.isFinite(offset)) set({ offset });
  else say('That is not a number of seconds', true);
}
function lost(what) {
  if (what !== 'exec') return set({ lost: what });
  if (!executors.value.length) return say('Store something in an executor first', true);
  return set({ lost: what, exec: line.value.exec ?? executors.value[0].value });
}
const canSave = !window.claude; // a page on claude.ai can't hand out files
const file = ref(null);
function chosen(event) {
  const [picked] = event.target.files;
  event.target.value = '';
  if (picked) openEvents(picked);
}
// The engine only looks for sound inputs while somebody wants to see them
let looking;
onMounted(() => { ask('look'); looking = setInterval(() => ask('look'), 3000); });
onBeforeUnmount(() => clearInterval(looking));
</script>
