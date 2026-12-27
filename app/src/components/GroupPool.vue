<template>
  <section class="panel groups" aria-label="Groups">
    <header class="panel__head"><h2>Groups</h2></header>
    <div class="pool">
      <pool-cell
        v-for="g in state.show.groups" :key="g.id" edit edit-label="Rename" :no="g.id" :name="g.name" :note="`${g.fixtures.length} fixture${g.fixtures.length === 1 ? '' : 's'}`"
        :on="g.fixtures.length > 0 && g.fixtures.every((id) => pickedIds.has(id))"
        @tap="tapTarget('groups', g) || run('select', { ids: g.fixtures })"
        @edit="ask('Rename group', 'Name', g.name, (name) => run('rename', { kind: 'groups', id: g.id, name }))"
        @remove="confirmDelete(`group &quot;${g.name}&quot;`, () => run('remove', { kind: 'groups', id: g.id }))"
      />
      <button type="button" class="cell cell--new" @click="newGroup"><q-icon name="add" size="20px" />New group</button>
    </div>
  </section>
</template>

<script setup>
import PoolCell from './PoolCell.vue';
import { ask, confirmDelete, newGroup, pickedIds, run, state, tapTarget } from '../useConsole.js';
</script>
