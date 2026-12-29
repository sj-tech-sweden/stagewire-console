<template>
  <section class="panel stage" aria-label="Stage">
    <header class="panel__head">
      <template v-if="arranging && !sheet">
        <h2>Arrange</h2>
        <span class="stage__count">Drag fixtures and trusses to where they are</span>
        <q-space />
        <button type="button" class="key key--small" aria-pressed="true" @click="arranging = false">Done</button>
      </template>
      <template v-else>
        <h2>{{ sheet ? 'Fixtures' : 'Stage' }}</h2>
        <span class="stage__count" :class="{ 'is-on': state.selection.length }">{{ state.selection.length || 'None' }}<span class="stage__word"> selected</span></span>
        <q-space />
        <button type="button" class="key key--small" @click="run('select', { ids: allIds, mode: 'only' })">All</button>
        <button type="button" class="key key--small" :disabled="!state.selection.length" @click="run('select', { ids: allIds, mode: 'invert' })">Invert</button>
        <button type="button" class="key key--small key--highlight" :aria-pressed="state.highlight" aria-label="Highlight" title="Highlight the selected fixtures" @click="run('highlight')"><q-icon name="flashlight_on" size="18px" /></button>
        <button type="button" class="key key--small" :aria-pressed="parked > 0" :aria-label="parked ? `Park, ${parked} parked` : 'Park'" title="Hold fixtures as they are" @click="parkOpen = true"><q-icon name="push_pin" size="18px" /><span v-if="parked">{{ parked }}</span></button>
        <button type="button" class="key key--small" :aria-pressed="sheet" aria-label="Sheet" @click="sheet = !sheet">
          <q-icon name="table_rows" size="18px" /><span class="stage__word">Sheet</span>
        </button>
        <button type="button" class="key key--small" aria-label="Set up the stage" title="Set up the stage" @click="staging = true"><q-icon name="construction" size="18px" /></button>
      </template>
    </header>
    <div v-if="(state.highlight || step) && !arranging" class="stage__steps" role="group" aria-label="One fixture at a time">
      <button type="button" class="key key--small" :disabled="!canStep" aria-label="Previous fixture" @click="run('step', { by: -1 })"><q-icon name="chevron_left" size="20px" /></button>
      <button type="button" class="key key--small" :disabled="!canStep" aria-label="Next fixture" @click="run('step', { by: 1 })"><q-icon name="chevron_right" size="20px" /></button>
      <span class="stage__at" role="status">{{ where }}</span>
      <q-space />
      <button v-if="step" type="button" class="key key--small" :aria-label="`All ${step.ids.length} again`" @click="run('step', { by: 0 })">All {{ step.ids.length }}<span class="stage__word">again</span></button>
      <button v-if="state.highlight" type="button" class="key key--small" :aria-pressed="state.lowlight" title="Dim the others while you go through them" @click="run('lowlight')">Dim others</button>
    </div>
    <ec-empty-state v-if="!allIds.length" class="stage__empty" icon="lightbulb" title="No fixtures yet" text="Patch the fixtures you have, with or without a StageWire job."><q-btn no-caps color="primary" icon="add" @click="patching = true" label="Add fixtures" /></ec-empty-state>
    <fixture-sheet v-else-if="sheet" />
    <stage-view v-else />
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import EcEmptyState from '@sj-tech-sweden/ui/vue/EcEmptyState.vue';
import FixtureSheet from './FixtureSheet.vue';
import StageView from './StageView.vue';
import { stepOf } from '../engine/desk.js';
import { countParked } from '../engine/park.js';
import { arranging, parkOpen, patching, run, staging, state } from '../useConsole.js';

const props = defineProps({ asSheet: Boolean });
const sheet = ref(props.asSheet);
const parked = computed(() => countParked(state.show));
const step = computed(() => stepOf(state));
const canStep = computed(() => !!step.value || state.selection.length > 1);
const where = computed(() => {
  if (!step.value) return state.selection.length ? 'Highlighted' : 'Select fixtures to highlight them';
  const { ids, at } = step.value;
  return `${at + 1} of ${ids.length}: ${ids[at]} ${state.show.fixtures.find((f) => f.id === ids[at])?.name ?? ''}`;
});
const allIds = computed(() => state.show.fixtures.map((f) => f.id));
</script>
