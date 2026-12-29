<template>
  <div class="cue cue-times">
    <table>
      <thead><tr><th scope="col">Times</th><th scope="col">Fade</th><th scope="col">Delay</th></tr></thead>
      <tbody>
        <tr v-for="row in rows" :key="row.name">
          <th scope="row"><q-icon :name="row.icon" size="18px" />{{ row.name }}</th>
          <td><time-cell v-if="row.fade" :model-value="row.own[row.fade] ?? null" :usual="row.usual" :disabled="shut" :label="`Fade of ${row.of}`" @change="(time) => set(row, row.fade, time)" /></td>
          <td><time-cell v-if="row.delay" :model-value="row.own.delay ?? null" :usual="row.kind ? cue.delay ?? 0 : 0" :disabled="shut" :label="`Delay of ${row.of}`" @change="(time) => set(row, 'delay', time)" /></td>
        </tr>
      </tbody>
    </table>
    <p class="note">What is empty goes with the whole cue.</p>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import TimeCell from './TimeCell.vue';
import { CUE_KINDS } from '../engine/cuetimes.js';
import { TYPES } from '../engine/rig.js';
import { run } from '../useConsole.js';

const props = defineProps({ exec: { type: Object, required: true }, index: { type: Number, required: true }, shut: Boolean });
const cue = computed(() => props.exec.cues[props.index]);
const rows = computed(() => [
  { name: 'Whole cue', of: 'the whole cue', icon: 'timer', own: cue.value, fade: 'fade', usual: 0, delay: true },
  ...CUE_KINDS.flatMap((kind) => {
    const { name, icon } = TYPES.find((t) => t.id === kind);
    const own = cue.value.times?.[kind] ?? {};
    const row = { kind, name, of: name.toLowerCase(), icon, own, fade: 'fade', usual: cue.value.fade, delay: true };
    if (kind === 'gobo') return [{ ...row, fade: null }]; // it jumps
    if (kind !== 'dimmer') return [row];
    return [{ ...row, name: 'Dimmer up', of: 'dimmer up' }, { ...row, name: 'Dimmer down', of: 'dimmer down', icon: 'south', fade: 'down', usual: own.fade ?? cue.value.fade, delay: false }];
  }),
]);
function set({ kind }, what, time) {
  const at = { exec: props.exec.id, cue: props.index };
  if (!kind && what === 'fade') run('editCue', { ...at, fade: time ?? 0 });
  else run('cueTime', { ...at, kind, what, time });
}
</script>
