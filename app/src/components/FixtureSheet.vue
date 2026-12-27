<template>
  <div class="sheet">
    <table>
      <thead>
        <tr><th>No.</th><th>Name</th><th v-for="c in columns" :key="c.id">{{ c.name }}</th></tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id" :class="{ 'is-picked': row.picked }" @click="run('select', { ids: [row.id] })">
          <td><button type="button" :aria-pressed="row.picked" :aria-label="`Select ${row.id} ${row.name}`" @click.stop="run('select', { ids: [row.id] })">{{ row.id }}</button></td>
          <td class="sheet__name">{{ row.name }}</td>
          <td v-for="cell in row.cells" :key="cell.id" :class="`from-${cell.source}`">
            <i v-if="cell.colour" :style="{ background: cell.colour }" />{{ cell.text }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { frame, pickedIds, rgb, run, state } from '../useConsole.js';
import { ATTRS, FX_ATTRS, has } from '../engine/rig.js';
import { FX } from '../engine/effects.js';

const columns = [
  { id: 'dim', name: 'Dimmer' }, { id: 'r', name: 'Colour' }, { id: 'pan', name: 'Pan' }, { id: 'tilt', name: 'Tilt' },
  { id: 'gobo', name: 'Gobo' }, { id: 'zoom', name: 'Zoom' }, { id: 'strobe', name: 'Strobe' }, { id: 'fx', name: 'Effect' },
];
const presetName = (f, attr) => {
  const entry = state.programmer[f.id]?.[attr];
  return entry?.p ? state.show.presets.find((p) => p.id === entry.p)?.name : null;
};

const rows = computed(() => state.show.fixtures.map((f) => {
  const { out, source } = frame.value;
  const base = out[f.id].base;
  return {
    id: f.id,
    name: f.name,
    picked: pickedIds.value.has(f.id),
    cells: columns.map(({ id }) => {
      if (id === 'fx') {
        const on = Object.keys(FX_ATTRS).filter((a) => base[a]);
        return { id, text: on.map((a) => FX[base[a].shape].name).join(', '), source: on.length ? 'effect' : 'default' };
      }
      if (!has(f, id)) return { id, text: '', source: 'default' };
      const from = source[f.id][id] ?? 'default';
      if (id === 'r') return { id, colour: rgb(base), text: presetName(f, 'r') ?? '', source: from };
      const value = Math.round(base[id] * 10) / 10;
      return { id, text: presetName(f, id) ?? `${value}${ATTRS[id].unit}`, source: from };
    }),
  };
}));
</script>
