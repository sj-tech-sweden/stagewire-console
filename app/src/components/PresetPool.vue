<template>
  <section class="panel presets" aria-label="Presets">
    <header v-if="only" class="panel__head"><h2>{{ TYPES.find((t) => t.id === only).name }}</h2><i v-if="heldTypes.has(only)" class="held-dot" /></header>
    <div v-else class="types" role="tablist" aria-label="Kind of preset">
      <button v-for="t in TYPES" :key="t.id" type="button" role="tab" :aria-selected="shown === t.id" :class="{ 'is-held': heldTypes.has(t.id) }" @click="type = t.id">
        <q-icon :name="t.icon" size="20px" />{{ t.name }}
      </button>
    </div>
    <div v-if="shown === 'time'" class="fades" role="group" aria-label="What the fade time is for">
      <button v-for="of in [...FADES, 'all']" :key="of" type="button" :aria-pressed="fadeOf === of" @click="fadeOf = of">
        {{ of === 'all' ? 'All' : TYPES.find((t) => t.id === of).name }}<b v-if="of !== 'all'">{{ timeText(state.show.fades[of]) }}</b>
      </button>
    </div>
    <div class="pool">
      <pool-cell v-if="shown === 'effect'" name="Effects off" icon="block" @tap="run('effectOff')" />
      <pool-cell
        v-for="(p, i) in presets" :key="p.id" edit :no="i + 1" :name="p.name" :on="used.has(p.id)" :running="isOn(p)"
        :colour="p.type === 'colour' ? rgb(p.any ?? Object.values(p.values)[0]) : ''" :icon="iconOf(p)" :marks="marksOf(p)" :hold="!armed && howOf(p) === 'hold'"
        @tap="tapTarget('presets', p) || press(p, true)" @hold="(down) => press(p, down)" @edit="presetOf = p.id"
        @remove="confirmDelete(`preset &quot;${p.name}&quot;`, () => run('remove', { kind: 'presets', id: p.id }))"
      />
      <button type="button" class="cell cell--new" @click="newPreset(shown)"><q-icon name="add" size="20px" />{{ { look: 'New look', effect: 'New effect', time: 'New time' }[shown] ?? 'New preset' }}</button>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import PoolCell from './PoolCell.vue';
import { FADES, howOf } from '../engine/desk.js';
import { FX } from '../engine/effects.js';
import { TYPES } from '../engine/rig.js';
import { timeText } from '../engine/time.js';
import { armed, confirmDelete, effectId, fadeOf, heldTypes, newPreset, presetOf, rgb, run, state, tapTarget, type } from '../useConsole.js';

// A window for one kind of preset, or with a tab for each kind
const props = defineProps({ only: { type: String, default: '' } });
const shown = computed(() => props.only || type.value);
const presets = computed(() => state.show.presets.filter((p) => p.type === shown.value));

// The encoders follow the kind of preset that was used last
function press(p, down) {
  type.value = shown.value;
  if (p.type === 'effect') effectId.value = p.id;
  run('pressPreset', { id: p.id, down, of: fadeOf.value });
}

const iconOf = (p) => (p.type === 'effect' ? FX[Object.values(p.any)[0].shape].icon : TYPES.find((t) => t.id === p.type).icon);
// Only what is not usual for its kind is marked: a button that is held or tapped on and off, and own fixtures
const marksOf = (p) => [
  ...(p.button && p.button !== howOf({ type: p.type }) ? [{ hold: 'touch_app', toggle: 'power_settings_new', select: 'tune' }[p.button]] : []),
  ...(p.fixtures?.length ? ['lightbulb'] : []),
];

// Red when a fixture has it in the programmer, green when its button is on
const used = computed(() => new Set(Object.entries(state.programmer).flatMap(([id, entries]) => {
  const at = state.selection.length ? state.selection.includes(Number(id)) : true;
  return at ? Object.values(entries).map((entry) => entry?.p) : [];
})));
function isOn(p) {
  if (p.type === 'time') {
    const of = p.of ?? fadeOf.value;
    return (of === 'all' ? FADES : [of]).every((k) => timeText(state.show.fades[k]) === timeText(p.time));
  }
  return !!state.toggles[p.id] && !state.toggles[p.id].off;
}
</script>
