<template>
  <div class="form">
    <ec-select
      v-model="picked" outlined dense label="Fixture type" remote :options="found" empty-label="Nothing in the library has that name"
      :new-label="(text) => `Make &quot;${text}&quot; yourself`" @create="build" @search="(text) => { typed = text; }"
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
      <template v-if="rest">{{ rest === 1 ? 'One more channel stays' : `${rest} more channels stay` }} on {{ rest === 1 ? 'its' : 'their' }} own value.</template>
    </p>
    <button v-if="type?.id && type.own" type="button" class="link" @click="editType(type, { done: choose })">Change this type</button>
    <button v-else-if="type?.own && ownOf(type)" type="button" class="link" @click="editOwn(ownOf(type))">Change this type</button>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import EcSelect from '@sj-tech-sweden/ui/vue/EcSelect.vue';
import { libraryModes, libraryOptions } from '../library.js';
import { search } from '../search.js';
import { attrsOf, leftAlone, pixelsOf, typeName } from '../engine/patch.js';
import { state } from '../useConsole.js';
import { fixtureKey } from '../engine/fixtures.js';
import { ownFixtures } from '../link.js';
import { editOwn, editType, modesInShow, newType, openTypeFile, ownOf } from '../useTypes.js';

const type = defineModel({ type: Object, default: null });

// The types of this show come first, then My fixtures, then the library. The show may have only one mode of
// a fixture that My fixtures or the library has more of, so those come with it.
const nameOf = (t) => JSON.stringify([t.maker, t.model]);
const modesOf = (t) => {
  const own = t.own ? ownOf(t)?.types ?? [] : [];
  const inShow = modesInShow(t);
  const row = libraryOptions.find((o) => o.maker === t.maker && o.model === t.model)?.value;
  const all = [...inShow];
  for (const m of [...own, ...(row === undefined ? [] : libraryModes(row))]) if (!all.some((one) => one.mode === m.mode)) all.push(m);
  return all;
};
const mine = computed(() => [...new Map((state.show.types ?? []).map((t) => [nameOf(t), t]))].map(([value, t]) => {
  const count = modesOf(t).length;
  return { label: typeName(t), caption: `In this show. ${count > 1 ? `${count} modes` : modeName(t)}`, maker: t.maker, model: t.model, value };
}));
const kept = computed(() => ownFixtures.value.filter((f) => !(state.show.types ?? []).some((t) => t.own && fixtureKey(t) === fixtureKey(f)))
  .map((f) => ({ label: typeName(f), caption: `My fixtures. ${f.types.length > 1 ? `${f.types.length} modes` : modeName(f.types[0])}`, maker: f.maker, model: f.model, value: `own ${fixtureKey(f)}` })));
const options = computed(() => [...mine.value, ...kept.value, ...libraryOptions]);

const picked = ref(null);
const mode = ref(0);
const typed = ref('');
const found = computed(() => search(options.value, typed.value));
const modes = computed(() => {
  if (typeof picked.value === 'number') return libraryModes(picked.value);
  if (picked.value?.startsWith('own ')) return ownFixtures.value.find((f) => `own ${fixtureKey(f)}` === picked.value)?.types ?? [];
  const first = state.show.types.find((t) => nameOf(t) === picked.value);
  return first ? modesOf(first) : [];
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
  if (picked.value === nameOf(saved)) mode.value = at;
  else {
    chosen = at;
    picked.value = nameOf(saved);
  }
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
  const names = [['dim', 'dimmer'], ['r', 'colour'], ['pan', 'position'], ['gobo', 'gobo'], ['zoom', 'zoom'], ['strobe', 'strobe'], ['wheel', 'the colour wheel'], ['uv', 'UV'], ['focus', 'focus'], ['prism', 'the prism']].filter(([a]) => can.includes(a));
  return names.length ? list(names.map(([, name]) => name)) : '';
});
const pixels = computed(() => pixelsOf(type.value));
const rest = computed(() => leftAlone(type.value.channels).length);
</script>
