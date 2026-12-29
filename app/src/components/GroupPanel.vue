<template>
  <ec-side-panel v-model="open" :title="group?.name ?? ''" :subtitle="group ? count(group.fixtures.length) : ''" close-label="Close" beside>
    <div v-if="group" :key="group.id" class="form members">
      <q-input outlined dense label="Name" :model-value="group.name" debounce="500" @update:model-value="(name) => name.trim() && run('setGroup', { id: group.id, name })" />

      <h3>Add fixtures</h3>
      <ec-select outlined dense label="Find a fixture" :model-value="null" :options="others" empty-label="No other fixture has that name or number" @update:model-value="(id) => id !== null && put([...group.fixtures, id])" />
      <div class="form__buttons form__buttons--start">
        <q-btn no-caps color="primary" icon="add" :disable="!fresh.length" :label="fresh.length ? `Add the ${fresh.length} selected` : 'Add the selected'" @click="put([...group.fixtures, ...fresh])" />
        <q-btn no-caps flat color="primary" :disable="!state.selection.length || same" label="Use only the selected" @click="put(state.selection)" />
      </div>
      <p class="note">{{ state.selection.length ? `${count(state.selection.length)} selected now.` : 'Or select them on the stage. This panel stays open on a big screen.' }}</p>

      <h3>In the group</h3>
<<<<<<< HEAD
      <p class="note">Cues and looks that were stored with this group change along. When its fixtures have different values there, such as positions, a new one gets none.</p>
=======
>>>>>>> origin/main
      <p v-if="!group.fixtures.length" class="note">Nothing yet.</p>
      <template v-else>
        <q-select v-if="group.fixtures.length > 1" outlined dense emit-value map-options label="Put them in order" :model-value="null" :options="ORDERS" @update:model-value="arrange" />
        <p class="note">This is the order in which Previous and Next go through them.</p>
        <ol>
          <li v-for="(f, i) in members" :key="f.id" :class="{ 'is-picked': pickedIds.has(f.id) }">
            <b>{{ f.id }}</b><span>{{ f.name }}</span>
            <q-btn flat dense round icon="arrow_upward" :disable="i === 0" :aria-label="`Move ${f.id} ${f.name} up`" @click="shift(i, -1)" />
            <q-btn flat dense round icon="arrow_downward" :disable="i === members.length - 1" :aria-label="`Move ${f.id} ${f.name} down`" @click="shift(i, 1)" />
            <q-btn flat dense round icon="close" :aria-label="`Take ${f.id} ${f.name} out of the group`" @click="put(group.fixtures.filter((id) => id !== f.id))" />
          </li>
        </ol>
      </template>
      <p v-if="failed" class="problem" role="alert">{{ message }}</p>
    </div>
    <template #actions>
      <q-btn flat no-caps color="negative" label="Delete" @click="confirmDelete(`group &quot;${group.name}&quot;`, () => run('remove', { kind: 'groups', id: group.id }))" />
<<<<<<< HEAD
      <q-btn flat no-caps color="primary" label="Select them" :disable="!group?.fixtures.length" @click="run('select', { ids: group.fixtures, mode: 'only', group: group.id })" />
=======
      <q-btn flat no-caps color="primary" label="Select them" :disable="!group?.fixtures.length" @click="run('select', { ids: group.fixtures, mode: 'only' })" />
>>>>>>> origin/main
      <q-btn no-caps color="primary" label="Done" @click="open = false" />
    </template>
  </ec-side-panel>
</template>

<script setup>
import { computed } from 'vue';
import EcSelect from '@sj-tech-sweden/ui/vue/EcSelect.vue';
import EcSidePanel from '@sj-tech-sweden/ui/vue/EcSidePanel.vue';
import { confirmDelete, failed, groupOf, message, pickedIds, run, state } from '../useConsole.js';

const ORDERS = [{ value: 'id', label: 'By number' }, { value: 'x', label: 'From left to right on the stage' }, { value: 'back', label: 'The other way round' }];

const group = computed(() => state.show.groups.find((g) => g.id === groupOf.value));
const open = computed({ get: () => !!group.value, set: (value) => { if (!value) groupOf.value = null; } });
const count = (n) => `${n} fixture${n === 1 ? '' : 's'}`;
const members = computed(() => group.value.fixtures.map((id) => state.show.fixtures.find((f) => f.id === id)).filter(Boolean));
const others = computed(() => state.show.fixtures.filter((f) => !group.value.fixtures.includes(f.id)).map((f) => ({ value: f.id, label: `${f.id} ${f.name}`, caption: f.place })));
const fresh = computed(() => state.selection.filter((id) => !group.value.fixtures.includes(id)));
const same = computed(() => state.selection.join() === group.value.fixtures.join());

const put = (fixtures) => run('setGroup', { id: group.value.id, fixtures: [...fixtures] });
function shift(i, by) {
  const list = [...group.value.fixtures];
  [list[i], list[i + by]] = [list[i + by], list[i]];
  put(list);
}
function arrange(how) {
  const list = [...members.value];
  if (how === 'back') list.reverse();
  else list.sort((a, b) => (how === 'x' ? a.pos[0] - b.pos[0] : 0) || a.id - b.id);
  put(list.map((f) => f.id));
}
</script>
