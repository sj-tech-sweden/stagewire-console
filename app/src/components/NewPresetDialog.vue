<template>
  <ec-dialog v-model="open" size="sm" :title="titles[naming] ?? `New ${kind} preset`" close-label="Close" form @submit="save">
    <div class="form">
      <time-field v-if="naming === 'time'" v-model="time" autofocus label="Fade time" />
      <q-input v-model="name" outlined dense :autofocus="naming !== 'time'" label="Name" :placeholder="naming === 'time' ? timeText(time) : ''" :stack-label="naming === 'time'" />
      <p v-if="naming === 'look'" class="note">It keeps the colours, positions and effects that are set now, with their fixtures. One tap brings all of it back.</p>
      <q-checkbox v-else-if="naming !== 'time'" v-model="include" :label="`Keep the ${held} fixture${held === 1 ? '' : 's'} in it, so it works without selecting`" />
    </div>
    <template #actions>
      <q-btn flat no-caps color="primary" @click="open = false">Cancel</q-btn>
      <q-btn no-caps color="primary" type="submit">Save</q-btn>
    </template>
  </ec-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import TimeField from './TimeField.vue';
import { TYPES, typeOf } from '../engine/rig.js';
import { timeText } from '../engine/time.js';
import { naming, run, say, sayLook, state } from '../useConsole.js';

const titles = { look: 'New look', time: 'New fade time' };
const open = computed({ get: () => !!naming.value, set: (value) => { if (!value) naming.value = ''; } });
const kind = computed(() => TYPES.find((t) => t.id === naming.value)?.name.toLowerCase());
const held = computed(() => Object.values(state.programmer).filter((entries) => Object.keys(entries).some((a) => typeOf(a) === naming.value)).length);
const name = ref('');
const include = ref(false);
const time = ref({ beats: 4 });
watch(naming, (type) => {
  name.value = '';
  include.value = false;
  if (type === 'time') time.value = { beats: 4 };
});

function save() {
  const text = name.value.trim();
  const type = naming.value;
  const ok = type === 'time' ? run('newTime', { name: text || timeText(time.value), time: time.value })
    : type === 'look' ? run('storeLook', { name: text })
      : run('storePreset', { type, name: text, include: include.value });
  open.value = false;
  if (ok && type === 'look') sayLook(`Saved "${state.show.presets.at(-1).name}"`, state.show.presets.at(-1));
  else if (ok && type !== 'time') say(`Saved "${state.show.presets.at(-1).name}". Press Clear twice to let go of the values`);
}
</script>
