<template>
  <form class="form" @submit.prevent="add">
    <h3>Add fixtures</h3>
    <type-picker v-model="type" />
    <div class="form__row">
      <ec-number-field v-model="count" outlined dense integer live label="How many" :labels="NUMBER" :min="1" :max="200" />
      <ec-number-field v-model="first" outlined dense integer label="First number" :labels="NUMBER" :min="1" @update:model-value="own.first = true" />
    </div>
    <q-input v-model="name" outlined dense label="Name" :placeholder="type?.model ?? ''" :hint="count > 1 ? 'They get 1, 2, 3 after the name' : undefined" />
    <div class="form__row">
      <ec-number-field v-model="universe" outlined dense integer label="Universe" :labels="NUMBER" :min="1" :max="MAX_UNIVERSE" @update:model-value="own.address = true" />
      <ec-number-field v-model="address" outlined dense integer label="Address" :labels="NUMBER" :min="1" :max="512" @update:model-value="own.address = true" />
    </div>
    <p v-if="type" class="note">{{ size }} channel{{ size > 1 ? 's' : '' }} each{{ last ? `, up to address ${last}` : '' }}.</p>
    <q-select v-model="place" outlined dense label="Where they hang" :options="placesIn(state.show).map((p) => p.name)" />
    <q-checkbox v-model="group" label="Make a group of them" />
    <p v-if="problem" class="problem" role="alert">{{ problem }}</p>
    <div class="form__buttons">
      <q-btn flat no-caps color="primary" @click="emit('done')">Cancel</q-btn>
      <q-btn no-caps color="primary" type="submit" :disable="!type">Add {{ count > 1 ? `${count} fixtures` : 'fixture' }}</q-btn>
    </div>
  </form>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue';
import EcNumberField from '@sj-tech-sweden/ui/vue/EcNumberField.vue';
import TypePicker from './TypePicker.vue';
import { addressText, freeAddress, freeNumber, inARow, MAX_UNIVERSE, placesIn } from '../engine/patch.js';
import { NUMBER, engine, refresh, state } from '../useConsole.js';

const emit = defineEmits(['done', 'added']);
const type = ref(null);
const count = ref(1);
const first = ref(1);
const name = ref('');
const universe = ref(1);
const address = ref(1);
const place = ref(placesIn(state.show)[0].name);
const group = ref(true);
const problem = ref('');
const own = reactive({ first: false, address: false }); // typed by hand, so it is not suggested any more

const size = computed(() => type.value?.channels.length ?? 1);
const last = computed(() => {
  const at = inARow({ universe: universe.value, address: address.value }, Array(count.value).fill(size.value)).at(-1);
  return at && addressText({ universe: at.universe, address: at.address + size.value - 1 });
});
watch([count, size], () => {
  problem.value = '';
  if (!own.first) first.value = freeNumber(state.show, count.value);
  if (!own.address && size.value <= 512) ({ universe: universe.value, address: address.value } = freeAddress(state.show, size.value, count.value));
}, { immediate: true });

function add() {
  problem.value = engine.run('patchAdd', {
    type: type.value, count: count.value, first: first.value, name: name.value, universe: universe.value, address: address.value, place: place.value, group: group.value,
  }) ?? '';
  refresh();
  if (!problem.value) emit('added', Array.from({ length: count.value }, (_, i) => first.value + i));
}
</script>
