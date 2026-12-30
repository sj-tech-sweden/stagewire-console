<template>
  <div class="form">
    <h3>{{ one ? `${one.id} ${one.name}` : `${ids.length} fixtures` }}</h3>
    <p v-if="one" class="note">{{ typeText }}{{ sameType?.own && canReset(sameType) ? '. Changed from the library' : '' }}</p>

    <template v-if="one">
      <div class="form__row">
        <ec-number-field :key="`n${one.id}`" outlined dense integer label="Number" :labels="NUMBER" :min="1" :model-value="one.id" @update:model-value="number" />
        <q-input :key="`t${one.id}`" outlined dense label="Name" :model-value="one.name" debounce="500" @update:model-value="(name) => change('patchName', { id: one.id, name })" />
      </div>
    </template>

    <div class="form__row">
      <ec-number-field v-model="universe" outlined dense integer label="Universe" :labels="NUMBER" :min="1" :max="MAX_UNIVERSE" />
      <ec-number-field v-model="address" outlined dense integer :label="one ? 'Address' : 'First address'" :labels="NUMBER" :min="1" :max="512" />
    </div>
    <div class="form__buttons form__buttons--start">
      <q-btn no-caps outline color="primary" @click="change('patchAddress', { ids, universe, address })">{{ one ? 'Set address' : 'Address in a row' }}</q-btn>
      <q-btn no-caps flat color="primary" @click="nextFree">Next free</q-btn>
      <q-btn no-caps flat color="primary" :disable="!fixtures.some((f) => f.address)" @click="change('patchAddress', { ids, address: null })">Unpatch</q-btn>
    </div>
    <p v-if="problem" class="problem" role="alert">{{ problem }}</p>

    <q-select outlined dense label="Where" :options="placesIn(state.show).map((p) => p.name)" :model-value="shared('place')" @update:model-value="(place) => change('patchPlace', { ids, place })" />
    <div v-if="one" class="form__row form__row--three">
      <ec-number-field
        v-for="(axis, i) in AXES" :key="`${axis.id}${one.id}`" outlined dense suffix="m" :step="0.1" :decimals="1" :label="axis.name" :labels="NUMBER" :min="axis.min" :max="axis.max"
        :model-value="one.pos[i]" @update:model-value="(value) => change('patchMove', { id: one.id, [axis.id]: value })"
      />
    </div>
    <q-checkbox v-if="fixtures.some((f) => f.pixels > 1)" label="Turned around, so left and right change places" :model-value="fixtures.every((f) => f.flip)" @update:model-value="(flip) => change('patchHang', { ids, flip })" />
    <q-checkbox v-if="fixtures.some((f) => f.grid?.rows > 1)" label="Upside down, so top and bottom change places" :model-value="fixtures.every((f) => f.flipY)" @update:model-value="(flipY) => change('patchHang', { ids, flipY })" />
    <template v-if="fixtures.some((f) => f.attrs.includes('pan'))">
      <q-select outlined dense emit-value map-options label="Pan zero points" :options="TURNS" :model-value="shared('turn') ?? 0" @update:model-value="(turn) => change('patchHang', { ids, turn })" />
      <div class="form__row">
        <q-checkbox label="Turn pan the other way" :model-value="fixtures.every((f) => f.panInvert)" @update:model-value="(panInvert) => change('patchHang', { ids, panInvert })" />
        <q-checkbox label="Turn tilt the other way" :model-value="fixtures.every((f) => f.tiltInvert)" @update:model-value="(tiltInvert) => change('patchHang', { ids, tiltInvert })" />
      </div>
    </template>
    <q-btn no-caps flat color="primary" icon="open_with" class="form__left" @click="emit('arrange')" label="Drag them on the stage instead" />

    <template v-if="changing">
      <type-picker v-model="type" />
      <p v-if="misfit" class="problem" role="alert">{{ misfit }}</p>
      <div class="form__buttons">
        <q-btn flat no-caps color="primary" @click="changing = false">Cancel</q-btn>
        <q-btn no-caps color="primary" :disable="!type" @click="setType">Use this type</q-btn>
      </div>
    </template>
    <div v-else class="form__buttons form__buttons--start">
      <q-btn no-caps outline color="primary" @click="startType">Change type</q-btn>
      <q-btn v-if="sameType" no-caps outline color="primary" @click="editType(sameType, { fixture: one?.id ?? ids[0] })">Edit type</q-btn>
      <q-btn v-if="sameType?.own && canReset(sameType)" no-caps outline color="primary" @click="resetType(sameType)">Reset type</q-btn>
      <q-btn no-caps outline color="negative" icon="delete_outline" @click="remove" label="Delete" />
    </div>

    <details v-if="channels.length">
      <summary>Channels</summary>
      <ol class="channels">
        <li v-for="([text], i) in channels" :key="i">
          <span>{{ one.address ? one.address + i : i + 1 }}</span>{{ text }}<i v-if="alone.includes(i)">not controlled</i>
        </li>
      </ol>
    </details>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import EcNumberField from '@sj-tech-sweden/ui/vue/EcNumberField.vue';
import TypePicker from './TypePicker.vue';
import { freeAddress, leftAlone, LIMITS, MAX_UNIVERSE, placesIn, sizeOf, typeIn, typeName } from '../engine/patch.js';
import { changeTypes } from '../changeTypes.js';
import { NUMBER, confirmDelete, engine, refresh, state } from '../useConsole.js';
import { canReset, editType, resetType } from '../useTypes.js';

const props = defineProps({ ids: { type: Array, required: true } });
const emit = defineEmits(['arrange', 'renumbered']);
const TURNS = [[0, 'To the audience'], [90, 'To the right'], [180, 'To the back'], [-90, 'To the left']].map(([value, label]) => ({ value, label }));
const AXES = computed(() => [
  { id: 'x', name: 'Sideways', min: -state.show.stage.width / 2, max: state.show.stage.width / 2 },
  { id: 'y', name: 'Forwards', min: LIMITS.y[0], max: LIMITS.y[1] },
  { id: 'z', name: 'Height', min: 0, max: state.show.stage.height },
]);

const fixtures = computed(() => props.ids.map((id) => state.show.fixtures.find((f) => f.id === id)).filter(Boolean));
const one = computed(() => (fixtures.value.length === 1 ? fixtures.value[0] : null));
const shared = (key) => (fixtures.value.every((f) => f[key] === fixtures.value[0]?.[key]) ? fixtures.value[0]?.[key] : null);
const channels = computed(() => (one.value && typeIn(state.show, one.value)?.channels) || []);
const typeText = computed(() => {
  const found = typeIn(state.show, one.value);
  return found ? `${typeName(found)}${found.mode ? `, ${found.mode}` : ''}${one.value.pixels > 1 ? `, ${one.value.pixels} cells${found.grid?.rows > 1 ? ` (${found.grid.cols} by ${found.grid.rows})` : ''}` : ''}` : 'No type';
});
const sameType = computed(() => (shared('type') ? typeIn(state.show, fixtures.value[0]) : null));
const alone = computed(() => leftAlone(channels.value));

const universe = ref(1);
const address = ref(1);
const problem = ref('');
const misfit = ref(''); // why the picked type can't be used, said beside its button
const changing = ref(false);
const type = ref(null);
watch(type, () => { misfit.value = ''; }); // that was about another one
watch(() => [props.ids.join(), fixtures.value[0]?.universe, fixtures.value[0]?.address], ([ids], before) => {
  if (ids !== before?.[0]) {
    problem.value = '';
    changing.value = false;
  }
  universe.value = fixtures.value[0]?.universe ?? 1;
  address.value = fixtures.value[0]?.address ?? 1;
}, { immediate: true });

function change(command, args) {
  problem.value = engine.run(command, args) ?? '';
  refresh();
  return !problem.value;
}
function number(to) {
  if (change('patchNumber', { id: one.value.id, to })) emit('renumbered', to);
}
function nextFree() {
  const sizes = fixtures.value.map((f) => Math.max(1, sizeOf(state.show, f)));
  const others = { ...state.show, fixtures: state.show.fixtures.filter((f) => !props.ids.includes(f.id)) };
  change('patchAddress', { ids: props.ids, ...freeAddress(others, Math.max(...sizes), sizes.length, universe.value) });
}
// Nothing is picked yet, and the type of the last time may be gone from the show
function startType() {
  misfit.value = '';
  type.value = null;
  changing.value = true;
}
function setType() {
  problem.value = '';
  changeTypes('patchType', { ids: props.ids, type: type.value }, (wrong) => {
    misfit.value = wrong;
    if (!wrong) changing.value = false;
  });
}
function remove() {
  confirmDelete(one.value ? `fixture ${one.value.id}, also from groups, presets and cues` : `${props.ids.length} fixtures, also from groups, presets and cues`, () => change('patchRemove', { ids: props.ids }));
}
</script>
