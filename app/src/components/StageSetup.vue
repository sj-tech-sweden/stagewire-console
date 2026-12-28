<template>
  <ec-side-panel v-model="open" title="The stage" subtitle="Seen from the audience" close-label="Close" beside>
    <div class="form">
      <div class="form__row">
        <ec-number-field outlined dense suffix="m" :step="1" :decimals="1" label="Width" :labels="NUMBER" :min="LIMITS.width[0]" :max="LIMITS.width[1]" :model-value="stage.width" @update:model-value="(width) => run('stageSize', { width })" />
        <ec-number-field outlined dense suffix="m" :step="0.5" :decimals="1" label="Height" :labels="NUMBER" :min="LIMITS.height[0]" :max="LIMITS.height[1]" :model-value="stage.height" @update:model-value="(height) => run('stageSize', { height })" />
      </div>
      <p v-if="failed" class="problem" role="alert">{{ message }}</p>
      <h3>Trusses and towers</h3>
      <p v-if="!stage.trusses.length" class="note">None. Fixtures can still stand on the floor.</p>
      <section v-for="t in stage.trusses" :key="t.id" class="own" :aria-label="t.name">
        <div class="truss__head">
          <q-input outlined dense label="Name" :model-value="t.name" debounce="600" @update:model-value="(name) => set(t, { name })" />
          <q-btn flat dense round icon="delete_outline" :aria-label="`Delete ${t.name}`" @click="confirmDelete(`&quot;${t.name}&quot;`, () => run('trussRemove', { id: t.id }), 'What hangs on it stays where it is. You can undo this.')" />
        </div>
        <q-btn-toggle :model-value="t.tower" no-caps unelevated dense toggle-color="primary" class="time__unit" :options="[{ label: 'Across', value: false }, { label: 'Standing up', value: true }]" @update:model-value="(tower) => set(t, { tower })" />
        <div class="form__row">
          <ec-number-field v-if="!t.tower" outlined dense suffix="m" :step="0.5" :decimals="1" label="Length" :labels="NUMBER" :min="LIMITS.length[0]" :max="LIMITS.length[1]" :model-value="t.length" @update:model-value="(length) => set(t, { length })" />
          <ec-number-field outlined dense suffix="m" :step="0.1" :decimals="1" label="Height" :labels="NUMBER" :min="0.5" :max="stage.height" :model-value="t.z" @update:model-value="(z) => set(t, { z })" />
        </div>
        <div class="form__row">
          <ec-number-field outlined dense suffix="m" :step="0.1" :decimals="1" label="Sideways" :labels="NUMBER" :min="-stage.width / 2" :max="stage.width / 2" :model-value="t.x" @update:model-value="(x) => set(t, { x })" />
          <ec-number-field outlined dense suffix="m" :step="0.1" :decimals="1" label="Forwards" :labels="NUMBER" :min="LIMITS.y[0]" :max="LIMITS.y[1]" :model-value="t.y" @update:model-value="(y) => set(t, { y })" />
        </div>
        <p class="note">{{ hanging(t) }}</p>
      </section>
      <div class="form__buttons form__buttons--start">
        <q-btn no-caps outline color="primary" icon="add" @click="run('truss', {})" label="Truss" />
        <q-btn no-caps outline color="primary" icon="add" @click="run('truss', { tower: true })" label="Tower" />
      </div>
    </div>
    <template #actions>
      <q-btn flat no-caps color="primary" icon="open_with" @click="arrange" label="Drag them" />
      <q-btn no-caps color="primary" @click="open = false">Done</q-btn>
    </template>
  </ec-side-panel>
</template>

<script setup>
import { computed } from 'vue';
import EcNumberField from '@sj-tech-sweden/ui/vue/EcNumberField.vue';
import EcSidePanel from '@sj-tech-sweden/ui/vue/EcSidePanel.vue';
import { LIMITS } from '../engine/patch.js';
import { arranging, confirmDelete, failed, message, NUMBER, run, staging, state } from '../useConsole.js';

const open = staging;
const stage = computed(() => state.show.stage);
const set = (t, changes) => run('truss', { id: t.id, ...changes });
const hanging = (t) => {
  const count = state.show.fixtures.filter((f) => f.place === t.name).length;
  return count ? `${count} fixture${count === 1 ? '' : 's'} on it, and they move along.` : 'Nothing on it yet. The patch puts fixtures here.';
};
function arrange() {
  arranging.value = true;
  open.value = false;
}
</script>
