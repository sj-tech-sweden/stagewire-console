<template>
  <section class="panel presets" aria-label="Presets">
    <header v-if="only" class="panel__head"><h2>{{ TYPES.find((t) => t.id === only).name }}</h2><i v-if="heldTypes.has(only)" class="held-dot" /></header>
    <div v-else class="types" role="tablist" aria-label="Kind of preset">
      <button v-for="t in TYPES" :key="t.id" type="button" role="tab" :aria-selected="shown === t.id" :class="{ 'is-held': heldTypes.has(t.id) }" @click="type = t.id">
        <q-icon :name="t.icon" size="20px" />{{ t.name }}
      </button>
    </div>
    <div class="pool">
      <template v-if="shown === 'effect'">
        <pool-cell
          v-for="(fx, shape) in FX" :key="shape" :name="fx.name" :icon="fxIcons[shape]" :on="activeFx.has(shape)"
          @tap="needsPick() || use('effect', { shape })"
        />
        <pool-cell name="Effects off" icon="block" @tap="needsPick() || use('effectOff')" />
      </template>
      <pool-cell
        v-for="(p, i) in presets" :key="p.id" edit :no="i + 1" :name="p.name" :on="used.has(p.id)"
        :colour="p.type === 'colour' ? rgb(p.any ?? Object.values(p.values)[0]) : ''" :icon="icons[p.type]"
        @tap="tapTarget('presets', p) || needsPick() || use('preset', { id: p.id })"
        @rename="ask('Rename preset', 'Name', p.name, (name) => run('rename', { kind: 'presets', id: p.id, name }))"
        @remove="confirmDelete(`preset &quot;${p.name}&quot;`, () => run('remove', { kind: 'presets', id: p.id }))"
      />
      <button type="button" class="cell cell--new" @click="newPreset(shown)"><q-icon name="add" size="20px" />New preset</button>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import PoolCell from './PoolCell.vue';
import { FX, FX_ATTRS, TYPES } from '../engine/rig.js';
import { ask, confirmDelete, frame, heldTypes, newPreset, rgb, run, say, state, tapTarget, type } from '../useConsole.js';

// A window for one kind of preset, or with a tab for each kind
const props = defineProps({ only: { type: String, default: '' } });
const shown = computed(() => props.only || type.value);
// The encoders follow the kind of preset that was used last
function use(command, args) {
  type.value = shown.value;
  run(command, args);
}

const fxIcons = { chase: 'linear_scale', wave: 'waves', circle: 'trip_origin', sway: 'swap_horiz', rainbow: 'gradient' };
const icons = Object.fromEntries(TYPES.map((t) => [t.id, t.icon]));
const presets = computed(() => state.show.presets.filter((p) => p.type === shown.value));

// Lit when a selected fixture has it in the programmer
const used = computed(() => new Set(state.selection.flatMap((id) => Object.values(state.programmer[id] ?? {}).map((entry) => entry?.p))));
const activeFx = computed(() => new Set(state.selection.flatMap((id) => Object.keys(FX_ATTRS).map((attr) => frame.value.out[id]?.base[attr]?.shape))));

function needsPick() {
  if (state.selection.length) return false;
  say('Select fixtures or a group first', true);
  return true;
}
</script>
