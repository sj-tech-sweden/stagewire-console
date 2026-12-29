<template>
  <section class="panel keys" aria-label="Executor buttons">
    <header class="panel__head">
      <h2>Buttons</h2><q-space />
      <button type="button" class="key key--small" aria-label="Buttons, page back" :disabled="state.page === 0" @click="run('page', { to: state.page - 1 })"><q-icon name="remove" size="18px" /></button>
      <span class="stage__count">Page {{ state.page + 1 }}</span>
      <button type="button" class="key key--small" aria-label="Buttons, page forward" :disabled="state.page === pagesOf(state.show) - 1" @click="run('page', { to: state.page + 1 })"><q-icon name="add" size="18px" /></button>
    </header>
    <div class="pool">
      <pool-cell
        v-for="k in keys" :key="k.id" :edit="k.used && !only" :no="k.id" :name="k.name" :note="k.note" :marks="k.used ? [k.button.icon, ...signsOf(k.exec).map((s) => s.icon)] : []" :running="k.on" :title="k.used ? k.button.name : 'Empty'"
        :hold="k.used && !armed && !!k.button.hold" :class="{ 'is-empty': !k.used }"
        @tap="tap(k)" @hold="(down) => run('press', { exec: k.id, button: 0, down })" @edit="setupOf = k.id"
        @remove="confirmDelete(`executor &quot;${k.name}&quot;`, () => run('remove', { kind: 'executors', id: k.id }))"
      />
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import PoolCell from './PoolCell.vue';
import { BUTTONS, buttonsOf, isKey, signsOf } from '../engine/desk.js';
import { KEYS_ON_PAGE, pagesOf } from '../engine/engine.js';
import { level } from '../link.js';
import { armed, confirmDelete, run, setupOf, state, tapExec, tapTarget } from '../useConsole.js';

const only = computed(() => level.value === 'playback');
const keys = computed(() => state.show.executors.filter(isKey).slice(state.page * KEYS_ON_PAGE, (state.page + 1) * KEYS_ON_PAGE).map((x) => {
  const running = state.running[x.id];
  const on = !!running && !running.off;
  const cue = x.cues.length > 1 && x.cues[on ? running.cue : 0];
  return { id: x.id, exec: x, used: x.cues.length > 0, name: x.name || (x.cues.length ? `Executor ${x.id}` : 'Empty'), on, button: BUTTONS[buttonsOf(x)[0]], note: cue ? `${cue.no} ${cue.name}` : '' };
}));
function tap(k) {
  if (!k.used) only.value || tapExec(k.exec);
  else if (!tapTarget('executors', k.exec)) run('press', { exec: k.id, button: 0 });
}
</script>
