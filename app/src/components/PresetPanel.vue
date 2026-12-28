<template>
  <ec-side-panel v-model="open" :title="preset?.name ?? ''" :subtitle="subtitle" close-label="Close" beside>
    <div v-if="preset" :key="preset.id" class="form">
      <q-input outlined dense label="Name" :model-value="preset.name" debounce="500" @update:model-value="(name) => name.trim() && change({ name: name.trim() })" />

      <effect-fields v-if="preset.type === 'effect'" :preset="preset" />

      <template v-if="preset.type === 'time'">
        <time-field label="Fade time" :model-value="preset.time" @update:model-value="(time) => change({ time })" />
        <q-select outlined dense emit-value map-options label="It sets the fade of" :model-value="preset.of ?? ''" :options="kinds" @update:model-value="(of) => change({ of: of || null })" />
      </template>

      <template v-else>
        <div v-if="preset.type === 'look'" class="look">
          <h3>What is in it</h3>
          <p class="note">{{ count(Object.keys(preset.values).length) }}. Tap a line to select them on the stage.</p>
          <ul>
            <li v-for="line in contents" :key="line.ids.join()">
              <button type="button" class="look__fixtures" :aria-pressed="line.ids.every((id) => pickedIds.has(id))" @click="run('select', { ids: line.ids, mode: 'only' })"><b>{{ numbersText(line.ids) }}</b><span>{{ namesOf(line.ids) }}</span></button>
              <q-btn flat dense round icon="delete_outline" :aria-label="`Take ${numbersText(line.ids)} out of the look`" @click="run('trimLook', { id: preset.id, ids: line.ids })" />
              <div class="look__parts">
                <span v-for="part in line.parts" :key="part.type" class="look__part"><i v-if="part.colour" :style="{ background: rgb(part.colour) }" /><q-icon v-else :name="iconOf(part.type)" size="16px" />{{ part.text }}
                  <button type="button" :aria-label="`Take ${part.text} away from ${numbersText(line.ids)}`" @click="run('trimLook', { id: preset.id, ids: line.ids, type: part.type })"><q-icon name="close" size="14px" /></button></span>
              </div>
            </li>
          </ul>
          <div class="form__buttons form__buttons--start">
            <q-btn no-caps color="primary" icon="edit" @click="changeLook(preset)" label="Change it on the stage" />
            <q-btn no-caps flat color="primary" :disable="!holding" @click="replace">Replace with what is set now</q-btn>
          </div>
          <p v-if="failed" class="problem" role="alert">{{ message }}</p>
        </div>
        <h3>The button</h3>
        <q-select outlined dense emit-value map-options label="When you tap it" :model-value="howOf(preset)" :options="Object.entries(POOL_BUTTONS).map(([value, label]) => ({ value, label }))" @update:model-value="(button) => change({ button })" />

        <template v-if="preset.type !== 'look'">
          <q-option-group
            :model-value="preset.fixtures?.length ? 'own' : 'picked'" dense
            :options="[{ label: 'It goes to the fixtures you have selected', value: 'picked' }, { label: 'It has its own fixtures, so no selecting', value: 'own', disable: !preset.fixtures?.length && !state.selection.length }]"
            @update:model-value="(to) => change({ fixtures: to === 'own' ? [...state.selection] : null })"
          />
          <p v-if="preset.fixtures?.length" class="note">{{ count(preset.fixtures.length) }}: {{ preset.fixtures.join(', ') }}</p>
          <p v-else-if="!state.selection.length" class="note">To give it fixtures, select them on the stage or tap a group. This panel stays open.</p>
          <q-select v-if="preset.fixtures?.length" outlined dense emit-value map-options label="Take the fixtures from" :model-value="null" :options="sources" @update:model-value="(fixtures) => change({ fixtures })" />
        </template>

        <q-checkbox :model-value="preset.fade !== undefined" label="A fade time of its own" @update:model-value="(own) => change({ fade: own ? { beats: 1 } : null })" />
        <time-field v-if="preset.fade !== undefined" label="Fade" :model-value="preset.fade" @update:model-value="(fade) => change({ fade })" />
        <p v-else class="note">{{ fadeText }}</p>
      </template>
    </div>
    <template #actions>
      <q-btn flat no-caps color="negative" @click="confirmDelete(`&quot;${preset.name}&quot;`, () => run('remove', { kind: 'presets', id: preset.id }))">Delete</q-btn>
      <q-btn flat no-caps color="primary" @click="copy">Copy</q-btn>
      <q-btn no-caps color="primary" @click="open = false">Done</q-btn>
    </template>
  </ec-side-panel>
</template>

<script setup>
import { computed } from 'vue';
import EcSidePanel from '@sj-tech-sweden/ui/vue/EcSidePanel.vue';
import EffectFields from './EffectFields.vue';
import TimeField from './TimeField.vue';
import { contentsOf, FADES, howOf, numbersText, POOL_BUTTONS } from '../engine/desk.js';
import { FX, FX_KINDS } from '../engine/effects.js';
import { TYPES } from '../engine/rig.js';
import { timeText } from '../engine/time.js';
import { changeLook, confirmDelete, failed, holding, message, pickedIds, presetOf, rgb, run, say, state } from '../useConsole.js';

const preset = computed(() => state.show.presets.find((p) => p.id === presetOf.value));
const open = computed({ get: () => !!preset.value, set: (value) => { if (!value) presetOf.value = null; } });
const typeName = (id) => TYPES.find((t) => t.id === id).name;
const subtitle = computed(() => {
  if (!preset.value) return '';
  if (preset.value.type === 'effect') return `${FX_KINDS[Object.keys(preset.value.any)[0]]} effect. Changes are live, also in cues`;
  return { look: 'Look', time: 'Fade time' }[preset.value.type] ?? `${typeName(preset.value.type)} preset`;
});
const kinds = [{ value: '', label: 'The kind chosen above the buttons' }, ...FADES.map((value) => ({ value, label: typeName(value) })), { value: 'all', label: 'Everything' }];
const count = (n) => `${n} fixture${n === 1 ? '' : 's'}`;
const contents = computed(() => contentsOf(state.show, preset.value.values));
const iconOf = (id) => TYPES.find((t) => t.id === id).icon;
// "Truss par 1" to "Truss par 4" as "Truss par"
const namesOf = (ids) => [...new Set(ids.map((id) => state.show.fixtures.find((f) => f.id === id).name.replace(/\s*\d+$/, '')))].join(', ');
const sources = computed(() => [
  ...(state.selection.length ? [{ label: `Selected now (${state.selection.length})`, value: [...state.selection] }] : []),
  ...state.show.groups.map((g) => ({ label: g.name, value: [...g.fixtures] })),
]);
const fadeText = computed(() => {
  const of = preset.value.type === 'look' ? 'colour' : preset.value.type;
  return FADES.includes(of) ? `Now it uses the ${typeName(of).toLowerCase()} fade: ${timeText(state.show.fades[of]).toLowerCase()}.` : 'It snaps.';
});

const change = (changes) => run('setPreset', { id: preset.value.id, ...changes });
function replace() {
  if (run('storeLook', { id: preset.value.id })) say(`"${preset.value.name}" now holds what is set`);
}
function copy() {
  run('copyPreset', { id: preset.value.id });
  presetOf.value = state.show.presets.at(-1).id;
}
</script>
