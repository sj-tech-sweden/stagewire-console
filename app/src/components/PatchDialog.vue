<template>
  <ec-dialog v-model="patching" size="xl" fill title="Patch" :subtitle="state.show.name" close-label="Close">
    <div class="patch" :class="{ 'has-form': adding || ids.length }">
      <section class="patch__list" aria-label="Fixtures in the show">
        <div class="patch__tools">
          <q-btn no-caps color="primary" icon="add" @click="startAdding" label="Add fixtures" />
          <q-btn no-caps flat color="primary" icon="download" @click="fromJob" label="From StageWire" />
          <q-btn no-caps flat color="primary" icon="undo" :disable="!state.canUndo" @click="undo" label="Undo" />
          <span v-for="u in used" :key="u.universe" class="patch__universe">Universe {{ u.universe }}<b>{{ u.used }} of 512</b><i><i :style="{ width: `${(u.used / 512) * 100}%` }" /></i></span>
        </div>
        <p v-if="warned.size" class="problem"><q-icon name="warning" size="18px" /> {{ warned.size }} fixtures share addresses. That is fine if they should always do the same.</p>
        <div v-if="rows.length" class="patch__table">
          <table>
            <thead><tr>
              <th><q-checkbox dense :model-value="all" aria-label="Pick all" @update:model-value="ids = all ? [] : rows.map((r) => r.id)" /></th>
              <th>No.</th><th>Name</th><th>Address</th><th class="more">Type</th><th class="more">Where</th>
            </tr></thead>
            <tbody>
              <tr v-for="r in rows" :key="r.id" :class="{ 'is-picked': ids.includes(r.id) }" @click="pick(r.id, $event)">
                <td @click.stop><q-checkbox dense :model-value="ids.includes(r.id)" :aria-label="`Pick fixture ${r.id}`" @update:model-value="toggle(r.id)" /></td>
                <td>{{ r.id }}</td>
                <td><button type="button">{{ r.name }}</button></td>
                <td :class="{ 'is-wrong': r.with || !r.patched }">{{ r.address }}<q-icon v-if="r.with" name="warning" size="16px" :title="`Shares addresses with ${r.with}`" /></td>
                <td class="more">{{ r.type }}<small>{{ r.mode }}</small></td>
                <td class="more">{{ r.place }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <ec-empty-state v-else icon="lightbulb" title="No fixtures yet" :text="`Add them from the library of ${libraryOptions.length} types, or make your own type. You don’t need a StageWire job.`" />
      </section>
      <aside v-if="adding || ids.length" class="patch__form">
        <q-btn v-if="!adding" flat no-caps dense icon="arrow_back" class="patch__back" @click="ids = []" label="All fixtures" />
        <patch-add v-if="adding" @done="adding = false" @added="added" />
        <patch-edit v-else :ids="ids" @renumbered="(id) => (ids = [id])" @arrange="arrange" />
      </aside>
    </div>
  </ec-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import EcEmptyState from '@sj-tech-sweden/ui/vue/EcEmptyState.vue';
import PatchAdd from './PatchAdd.vue';
import PatchEdit from './PatchEdit.vue';
import { addressText, clashes, sizeOf, typeIn, typeName, usage } from '../engine/patch.js';
import { libraryOptions } from '../library.js';
import { arranging, patching, run, stagewireOpen, state } from '../useConsole.js';

const ids = ref([]); // picked here, apart from what is selected on the console
const adding = ref(false);
watch(patching, (open) => {
  if (!open) return;
  ids.value = [];
  adding.value = !state.show.fixtures.length;
});
watch(() => state.show.fixtures, (fixtures) => { ids.value = ids.value.filter((id) => fixtures.some((f) => f.id === id)); }, { deep: true });

const used = computed(() => usage(state.show));
const warned = computed(() => clashes(state.show));
const rows = computed(() => state.show.fixtures.map((f) => {
  const type = typeIn(state.show, f);
  const end = f.address ? f.address + Math.max(1, sizeOf(state.show, f)) - 1 : 0;
  return {
    id: f.id, name: f.name, place: f.place, type: typeName(type), mode: type?.mode, patched: !!f.address, with: warned.value.get(f.id)?.join(', '),
    address: addressText(f) + (end > f.address ? `–${String(end).padStart(3, '0')}` : ''),
  };
}));
const all = computed(() => ids.value.length > 0 && ids.value.length === rows.value.length);

const toggle = (id) => {
  adding.value = false;
  ids.value = ids.value.includes(id) ? ids.value.filter((one) => one !== id) : [...ids.value, id];
};
// A row picks one fixture. With Shift it picks all up to that row, with Ctrl or Cmd one more.
function pick(id, event) {
  if (event.ctrlKey || event.metaKey) return toggle(id);
  adding.value = false;
  if (!event.shiftKey || !ids.value.length) return void (ids.value = [id]);
  const order = rows.value.map((r) => r.id);
  const [a, b] = [order.indexOf(ids.value[0]), order.indexOf(id)];
  const part = order.slice(Math.min(a, b), Math.max(a, b) + 1);
  ids.value = a > b ? part.reverse() : part;
}
function startAdding() {
  ids.value = [];
  adding.value = true;
}
function added(list) {
  adding.value = false;
  ids.value = list.length === 1 ? list : [];
}
function fromJob() {
  patching.value = false;
  stagewireOpen.value = true;
}
function undo() { run('undo'); }
function arrange() {
  patching.value = false;
  arranging.value = true;
}
</script>
