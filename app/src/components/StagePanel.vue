<template>
  <section class="panel stage" aria-label="Stage">
    <header class="panel__head">
      <h2>{{ sheet ? 'Fixtures' : 'Stage' }}</h2>
      <span class="stage__count" :class="{ 'is-on': state.selection.length }">{{ state.selection.length || 'None' }} selected</span>
      <q-space />
      <button type="button" class="key key--small" @click="run('select', { ids: allIds, mode: 'only' })">All</button>
      <button type="button" class="key key--small" :disabled="!state.selection.length" @click="run('select', { ids: allIds, mode: 'invert' })">Invert</button>
      <button type="button" class="key key--small" :aria-pressed="sheet" @click="sheet = !sheet">
        <q-icon name="table_rows" size="18px" />Sheet
      </button>
    </header>
    <fixture-sheet v-if="sheet" />
    <stage-view v-else />
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import FixtureSheet from './FixtureSheet.vue';
import StageView from './StageView.vue';
import { run, state } from '../useConsole.js';

const props = defineProps({ asSheet: Boolean });
const sheet = ref(props.asSheet);
const allIds = computed(() => state.show.fixtures.map((f) => f.id));
</script>
