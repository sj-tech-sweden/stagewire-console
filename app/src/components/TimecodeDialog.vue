<template>
  <ec-dialog v-model="timecodeOpen" size="xl" fill title="Timecode" :subtitle="state.show.name" close-label="Close">
    <div class="patch" :class="{ 'has-form': setup || ids.length }">
      <section class="patch__list" aria-label="Timeline">
        <timecode-clock />
        <div class="patch__tools">
          <q-btn no-caps color="primary" icon="add" label="Add" @click="add" />
          <q-btn no-caps flat color="primary" icon="undo" :disable="!state.canUndo" label="Undo" @click="run('undo')" />
          <q-btn no-caps flat color="primary" icon="settings" label="Source and setup" :aria-pressed="setup" @click="openSetup" />
        </div>
        <p v-if="failed && message" class="problem" role="alert">{{ message }}</p>
        <div v-if="events.length" class="patch__table">
          <table>
            <thead><tr><th><q-checkbox dense :model-value="all" aria-label="Pick all" @update:model-value="ids = all ? [] : events.map((e) => e.id)" /></th><th>Time</th><th>What happens</th></tr></thead>
            <tbody>
              <tr v-for="e in events" :key="e.id" :class="{ 'is-picked': ids.includes(e.id), 'is-next': e.id === nextId, 'is-skipped': e.skip }" @click="pick([e.id])">
                <td @click.stop><q-checkbox dense :model-value="ids.includes(e.id)" :aria-label="`Pick ${e.time}`" @update:model-value="pick(ids.includes(e.id) ? ids.filter((id) => id !== e.id) : [...ids, e.id])" /></td>
                <td>{{ e.time }}</td>
                <td><button type="button">{{ e.name }}</button><small v-if="e.id === nextId">Next</small><small v-if="e.skip">Not in use</small></td>
              </tr>
            </tbody>
          </table>
        </div>
        <ec-empty-state v-else icon="timer" title="Nothing on the timeline yet" text="Press Record, start the clock and run the show by hand: the buttons, faders and presets you use land here. Or add things one by one." />
      </section>
      <aside v-if="setup || ids.length" class="patch__form">
        <q-btn flat no-caps dense icon="arrow_back" class="patch__back" label="Timeline" @click="pick([])" />
        <timecode-setup v-if="setup" />
        <timecode-event v-else :ids="ids" @gone="pick([])" />
      </aside>
    </div>
  </ec-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import EcEmptyState from '@sj-tech-sweden/ui/vue/EcEmptyState.vue';
import TimecodeClock from './TimecodeClock.vue';
import TimecodeEvent from './TimecodeEvent.vue';
import TimecodeSetup from './TimecodeSetup.vue';
import { failed, message, run, state } from '../useConsole.js';
import { events, isUsed, nextId, position, timecodeOpen } from '../useTimecode.js';

const ids = ref([]);
const setup = ref(false);
watch(timecodeOpen, (open) => {
  if (!open) return;
  ids.value = [];
  setup.value = !isUsed.value;
});
watch(events, (list) => { ids.value = ids.value.filter((id) => list.some((e) => e.id === id)); });
const all = computed(() => ids.value.length > 0 && ids.value.length === events.value.length);
function pick(list) {
  setup.value = false;
  ids.value = list;
}
function openSetup() {
  setup.value = !setup.value;
  ids.value = [];
}
// Something that works at once, at the time of the clock. What it does is chosen next to it.
function add() {
  const known = new Set(events.value.map((e) => e.id));
  const exec = state.show.executors.find((x) => x.cues.length);
  const at = Math.round(position.value * 1000) / 1000;
  if (run('storeEvent', { at, ...(exec ? { do: 'cue', exec: exec.id, cue: 0 } : { do: 'blackout', on: true }) })) pick(events.value.filter((e) => !known.has(e.id)).map((e) => e.id));
}
</script>
