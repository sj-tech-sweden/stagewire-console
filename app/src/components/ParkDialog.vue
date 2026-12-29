<template>
  <ec-dialog v-model="parkOpen" title="Park" close-label="Close" size="sm">
    <div class="form">
      <p class="note">Parked fixtures stay exactly as they are now. Cues, effects, the master and blackout don't change them.</p>
      <h3>{{ picked ? `Park ${picked} selected` : 'Select fixtures to park them' }}</h3>
      <div class="park__kinds" role="group" aria-label="What to park">
        <button type="button" class="key" :disabled="!picked" @click="run('park')">Everything</button>
        <button v-for="(name, type) in PARKS" :key="type" type="button" class="key" :disabled="!picked" @click="run('park', { type })">{{ name }}</button>
      </div>
      <template v-if="rows.length">
        <h3>Parked</h3>
        <ul class="park__list">
          <li v-for="row in rows" :key="row.id">
            <div><b>{{ row.id }} {{ row.name }}</b><small>{{ row.what }}</small></div>
            <q-btn flat no-caps label="Unpark" :aria-label="`Unpark ${row.id} ${row.name}`" @click="run('unpark', { ids: [row.id] })" />
          </li>
        </ul>
      </template>
      <p v-else class="note">Nothing is parked.</p>
    </div>
    <template v-if="rows.length" #actions>
      <q-btn no-caps color="primary" label="Unpark all" @click="run('unpark', { all: true })" />
    </template>
  </ec-dialog>
</template>

<script setup>
import { computed } from 'vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import { PARKS, parkedIn } from '../engine/park.js';
import { parkOpen, run, state } from '../useConsole.js';

const picked = computed(() => state.selection.length);
const rows = computed(() => state.show.fixtures.filter((f) => parkedIn(state.show)[f.id]).map((f) => {
  const kinds = parkedIn(state.show)[f.id];
  const names = Object.keys(PARKS).filter((k) => kinds[k]).map((k) => (k === 'dimmer' && 'dim' in kinds.dimmer ? `Dimmer ${Math.round(kinds.dimmer.dim)} %` : PARKS[k]));
  return { id: f.id, name: f.name, what: names.join(', ') };
}));
</script>
