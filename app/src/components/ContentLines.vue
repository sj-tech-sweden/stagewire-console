<template>
  <ul>
    <li v-for="line in lines" :key="line.ids.join()">
      <button type="button" class="look__fixtures" :aria-pressed="line.ids.every((id) => pickedIds.has(id))" @click="run('select', { ids: line.ids, mode: 'only' })"><b>{{ numbersText(line.ids) }}</b><span>{{ namesOf(line.ids) }}</span></button>
      <q-btn v-if="of" flat dense round icon="delete_outline" :aria-label="`Take ${numbersText(line.ids)} out of the ${of}`" @click="emit('trim', { ids: line.ids })" />
      <div class="look__parts">
        <span v-for="part in line.parts" :key="part.type" class="look__part"><i v-if="part.colour" :style="{ background: rgb(part.colour) }" /><q-icon v-else :name="iconOf(part.type)" size="16px" />{{ part.text }}
          <button v-if="of" type="button" :aria-label="`Take ${part.text} away from ${numbersText(line.ids)}`" @click="emit('trim', { ids: line.ids, type: part.type })"><q-icon name="close" size="14px" /></button></span>
      </div>
    </li>
  </ul>
</template>

<script setup>
// What a look or a cue holds. A tap on a line selects its fixtures. With `of`, "look" or "cue", things can be taken out.
import { computed } from 'vue';
import { contentsOf, numbersText } from '../engine/desk.js';
import { TYPES } from '../engine/rig.js';
import { pickedIds, rgb, run, state } from '../useConsole.js';

const props = defineProps({ values: { type: Object, required: true }, of: { type: String, default: '' } });
const emit = defineEmits(['trim']);
const lines = computed(() => contentsOf(state.show, props.values));
const iconOf = (id) => TYPES.find((t) => t.id === id).icon;
// "Truss par 1" to "Truss par 4" as "Truss par"
const namesOf = (ids) => [...new Set(ids.map((id) => state.show.fixtures.find((f) => f.id === id).name.replace(/\s*\d+$/, '')))].join(', ');
</script>
