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
            <q-icon v-if="cell.parked" name="push_pin" size="14px" role="img" aria-label="Parked" /><i v-if="cell.colour" :style="{ background: cell.colour }" />{{ cell.text }}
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
import { parkedIn } from '../engine/park.js';
import { valueText } from '../engine/desk.js';
import { FX } from '../engine/effects.js';

const COLUMNS = [
  { id: 'dim', name: 'Dimmer' }, { id: 'r', name: 'Colour' }, { id: 'pan', name: 'Pan' }, { id: 'tilt', name: 'Tilt' },
  { id: 'gobo', name: 'Gobo' }, { id: 'zoom', name: 'Zoom' }, { id: 'focus', name: 'Focus' }, { id: 'prism', name: 'Prism' }, { id: 'strobe', name: 'Strobe' }, { id: 'fx', name: 'Effect' },
];
// Not every rig has these
const columns = computed(() => COLUMNS.filter(({ id }) => !ATTRS[id]?.some || state.show.fixtures.some((f) => has(f, id))));
const presetName = (f, attr) => {
  const entry = state.programmer[f.id]?.[attr];
  if (entry === null) return 'Given back';
  return entry?.p ? state.show.presets.find((p) => p.id === entry.p)?.name : null;
};

const rows = computed(() => state.show.fixtures.map((f) => {
  const { out, source } = frame.value;
  const base = out[f.id].base;
  return {
    id: f.id,
    name: f.name,
    picked: pickedIds.value.has(f.id),
    cells: columns.value.map(({ id }) => {
      if (id === 'fx') {
        const on = Object.keys(FX_ATTRS).filter((a) => base[a] && (state.preview || !parkedIn(state.show)[f.id]?.[FX_ATTRS[a]]));
        return { id, text: on.map((a) => FX[base[a].shape].name).join(', '), source: on.length ? 'effect' : 'default' };
      }
      if (!has(f, id)) return { id, text: '', source: 'default' };
      const from = source[f.id][id] ?? 'default';
      const held = parkedIn(state.show)[f.id]?.[ATTRS[id].type];
      if (held && !state.preview) return { id, parked: true, source: 'parked', ...(id === 'r' ? { colour: rgb(out[f.id]), text: '' } : { text: valueText(state.show, f, id, id === 'dim' ? out[f.id].level : out[f.id][id]) }) };
      // A colour wheel shows what is on it, not what was asked for
      if (id === 'r') return { id, colour: rgb(has(f, 'wheel') ? out[f.id] : base), text: presetName(f, 'r') ?? (base.wheel >= 0 ? valueText(state.show, f, 'wheel', base.wheel) : ''), source: base.wheel >= 0 ? source[f.id].wheel : from };
      return { id, text: presetName(f, id) ?? valueText(state.show, f, id, base[id]), source: from };
    }),
  };
}));
</script>
