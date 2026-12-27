<template>
  <section class="panel stage" aria-label="Stage">
    <header class="panel__head">
      <template v-if="arranging && !sheet">
        <h2>Arrange</h2>
        <span class="stage__count">Drag fixtures to where they hang</span>
        <q-space />
        <button type="button" class="key key--small" aria-pressed="true" @click="arranging = false">Done</button>
      </template>
      <template v-else>
        <h2>{{ sheet ? 'Fixtures' : 'Stage' }}</h2>
        <span class="stage__count" :class="{ 'is-on': state.selection.length }">{{ state.selection.length || 'None' }} selected</span>
        <q-space />
        <button type="button" class="key key--small" @click="run('select', { ids: allIds, mode: 'only' })">All</button>
        <button type="button" class="key key--small" :disabled="!state.selection.length" @click="run('select', { ids: allIds, mode: 'invert' })">Invert</button>
        <button type="button" class="key key--small" :aria-pressed="sheet" @click="sheet = !sheet">
          <q-icon name="table_rows" size="18px" />Sheet
        </button>
      </template>
    </header>
    <ec-empty-state v-if="!allIds.length" class="stage__empty" icon="lightbulb" title="No fixtures yet" text="Patch the fixtures you have, with or without a StageWire job."><q-btn no-caps color="primary" icon="add" @click="patching = true">Add fixtures</q-btn></ec-empty-state>
    <fixture-sheet v-else-if="sheet" />
    <stage-view v-else />
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import EcEmptyState from '@sj-tech-sweden/ui/vue/EcEmptyState.vue';
import FixtureSheet from './FixtureSheet.vue';
import StageView from './StageView.vue';
import { arranging, patching, run, state } from '../useConsole.js';

const props = defineProps({ asSheet: Boolean });
const sheet = ref(props.asSheet);
const allIds = computed(() => state.show.fixtures.map((f) => f.id));
</script>
