<template>
  <div class="form">
    <ec-select
      v-model="picked" outlined dense label="Fixture type" :options="options" empty-label="Nothing in the library has that name"
      :new-label="(text) => `Make &quot;${text}&quot; yourself`" @create="build"
    />
    <div class="type-links">
      <button type="button" class="link" @click="build('')">Make your own type</button>
      <button type="button" class="link" @click="file.click()">Open a QLC+ fixture file</button>
      <input ref="file" type="file" accept=".qxf" hidden @change="read" />
    </div>
    <q-select v-if="modes.length > 1 || modes[0]?.mode" v-model="mode" outlined dense emit-value map-options label="Mode, as set on the fixture" :options="modes.map((m, value) => ({ value, label: modeName(m) }))" />

    <p v-if="type" class="note">
      The console controls {{ controls || 'nothing on it yet' }}.
      <template v-if="pixels > 1">It has {{ pixels }} cells{{ type.grid?.rows > 1 ? `, ${type.grid.cols} by ${type.grid.rows}` : '' }}, and effects can run along them.</template>
      <template v-if="missing.length">It can’t control {{ list(missing) }} yet.</template>
    </p>
    <button v-if="type?.id && type.own" type="button" class="link" @click="editType(type, { done: choose })">Change this type</button>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import EcSelect from '@sj-tech-sweden/ui/vue/EcSelect.vue';
import { libraryModes, libraryOptions } from '../library.js';
import { attrsOf, notYet, pixelsOf, typeName } from '../engine/patch.js';
import { state } from '../useConsole.js';
import { editType, modesInShow, newType, openTypeFile } from '../useTypes.js';

const type = defineModel({ type: Object, default: null });

// The types of this show come first, then the library.
const nameOf = (t) => JSON.stringify([t.maker, t.model]);
const mine = computed(() => [...new Map((state.show.types ?? []).map((t) => [nameOf(t), t]))].map(([value, t]) => {
  const count = modesInShow(t).length;
  return { label: typeName(t), caption: `In this show. ${count > 1 ? `${count} modes` : modeName(t)}`, value };
}));
const options = computed(() => [...mine.value, ...libraryOptions]);

const picked = ref(null);
const mode = ref(0);
const modes = computed(() => {
  if (typeof picked.value === 'number') return libraryModes(picked.value);
  return picked.value ? state.show.types.filter((t) => nameOf(t) === picked.value) : [];
});
const modeName = (m) => [m.mode, `${m.channels.length} channel${m.channels.length > 1 ? 's' : ''}`].filter(Boolean).join(', ');

let chosen = 0;
watch(picked, () => {
  mode.value = chosen;
  chosen = 0;
}, { flush: 'sync' });
watch([picked, mode, modes], () => { type.value = modes.value[mode.value] ?? null; });

// A type that was just saved is the one to use
function choose(saved) {
  if (!saved) return;
  const at = state.show.types.filter((t) => nameOf(t) === nameOf(saved)).findIndex((t) => t.id === saved.id);
  chosen = at;
  if (picked.value === nameOf(saved)) mode.value = at;
  picked.value = nameOf(saved);
  type.value = modes.value[at];
}
const build = (name) => newType(name, choose);
const file = ref(null);
function read(event) {
  const [found] = event.target.files;
  event.target.value = '';
  if (found) openTypeFile(found, choose);
}

const list = (names) => new Intl.ListFormat('en').format(names.map((n) => n.toLowerCase()));
const controls = computed(() => {
  const can = attrsOf(type.value.channels);
  const names = [['dim', 'dimmer'], ['r', 'colour'], ['pan', 'position'], ['gobo', 'gobo'], ['zoom', 'zoom'], ['strobe', 'strobe']].filter(([a]) => can.includes(a));
  return names.length ? list(names.map(([, name]) => name)) : '';
});
const pixels = computed(() => pixelsOf(type.value));
const missing = computed(() => notYet(type.value.channels));
</script>
