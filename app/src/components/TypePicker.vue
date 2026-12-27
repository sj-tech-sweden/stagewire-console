<template>
  <div class="form">
    <ec-select
      v-model="picked" outlined dense label="Fixture type" :options="options" empty-label="Nothing in the library has that name"
      :new-label="(text) => `Make &quot;${text}&quot; yourself`" @create="build"
    />
    <button v-if="!draft" type="button" class="link" @click="build('')">Not in the list? Make your own type</button>
    <q-select v-if="modes.length" v-model="mode" outlined dense emit-value map-options label="Mode, as set on the fixture" :options="modes.map((m, value) => ({ value, label: modeName(m) }))" />

    <fieldset v-if="draft" class="own">
      <legend>Your own type</legend>
      <q-input v-model="draft.model" outlined dense label="Name of the type" />
      <p>The channels in the order the fixture’s manual lists them.</p>
      <ol class="own__channels">
        <li v-for="(role, i) in draft.roles" :key="i">
          <span>{{ i + 1 }}</span>
          <select v-model="draft.roles[i]" :aria-label="`What channel ${i + 1} does`"><option v-for="(text, id) in ROLES" :key="id" :value="id">{{ text }}</option></select>
          <button type="button" class="key" :aria-label="`Remove channel ${i + 1}`" :disabled="draft.roles.length < 2" @click="draft.roles.splice(i, 1)"><q-icon name="close" size="18px" /></button>
        </li>
      </ol>
      <button type="button" class="key" :disabled="draft.roles.length >= 512" @click="draft.roles.push('')"><q-icon name="add" size="18px" />Add a channel</button>
    </fieldset>

    <p v-if="type" class="note">
      The console controls {{ controls || 'nothing on it yet' }}.
      <template v-if="pixels > 1">It has {{ pixels }} pixels, and effects can run along them.</template>
      <template v-if="missing.length">It can’t control {{ list(missing) }} yet.</template>
    </p>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue';
import EcSelect from '@sj-tech-sweden/ui/vue/EcSelect.vue';
import { libraryModes, libraryOptions } from '../library.js';
import { attrsOf, notYet, pixelsOf, ROLES, typeName } from '../engine/patch.js';
import { state } from '../useConsole.js';

const type = defineModel({ type: Object, default: null });

// The types of this show come first, then the library.
const mine = computed(() => (state.show.types ?? []).map((t) => ({ label: typeName(t), caption: `In this show. ${modeName(t)}`, value: `show ${t.id}` })));
const options = computed(() => [...mine.value, ...libraryOptions]);

const picked = ref(null);
const mode = ref(0);
const draft = ref(null);
const modes = computed(() => (typeof picked.value === 'number' ? libraryModes(picked.value) : []));
const modeName = (m) => [m.mode, `${m.channels.length} channel${m.channels.length > 1 ? 's' : ''}`].filter(Boolean).join(', ');

watch(picked, (value) => {
  mode.value = 0;
  if (value !== null) draft.value = null;
});
function build(name) {
  picked.value = null;
  draft.value = reactive({ model: name, roles: ['dim', 'r', 'g', 'b'] });
}
watch([picked, mode, draft], () => {
  if (draft.value) {
    type.value = { model: draft.value.model.trim(), own: true, channels: draft.value.roles.map((role) => [ROLES[role], role]) };
  } else if (typeof picked.value === 'number') type.value = modes.value[mode.value];
  else type.value = picked.value ? state.show.types.find((t) => `show ${t.id}` === picked.value) : null;
}, { deep: true });

const list = (names) => new Intl.ListFormat('en').format(names.map((n) => n.toLowerCase()));
const controls = computed(() => {
  const can = attrsOf(type.value.channels);
  const names = [['dim', 'dimmer'], ['r', 'colour'], ['pan', 'position'], ['gobo', 'gobo'], ['zoom', 'zoom'], ['strobe', 'strobe']].filter(([a]) => can.includes(a));
  return names.length ? list(names.map(([, name]) => name)) : '';
});
const pixels = computed(() => pixelsOf(type.value));
const missing = computed(() => notYet(type.value.channels));
</script>
