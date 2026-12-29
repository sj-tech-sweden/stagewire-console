<template>
  <section class="command" aria-label="Commands">
    <div v-if="look" class="changing" role="status">
      <span>Changing the look <b>{{ look.name }}</b></span>
      <button type="button" class="key key--small" @click="lookDone(false)">Cancel</button>
      <button type="button" class="key key--small changing__save" @click="lookDone(true)">Save the look</button>
    </div>
    <div v-else-if="stepped" class="changing" role="status">
      <span>Steps of <b>{{ stepped.name }}</b>: {{ stepCount }}</span>
      <button type="button" class="key key--small" @click="addStep">Add step</button>
      <button type="button" class="key key--small changing__save" @click="stepsDone">Done</button>
    </div>
    <button type="button" class="key key--store" :aria-pressed="armed === 'store'" @click="arm('store')">Store</button>
    <button type="button" class="key key--edit" :aria-pressed="armed === 'edit'" @click="arm('edit')">Edit</button>
    <button type="button" class="key key--delete" :aria-pressed="armed === 'delete'" @click="arm('delete')">Delete</button>
    <button type="button" class="key" :class="{ 'has-values': holding }" :disabled="!holding && !state.selection.length && !Object.keys(state.played).length" @click="run('clear')">Clear</button>
    <button type="button" class="key key--part" aria-label="Clear a part" title="Clear a part" :disabled="!kinds.length && !state.selection.length"><q-icon name="arrow_drop_up" size="24px" />
      <q-menu ref="parts" anchor="top right" self="bottom right" max-height="70vh">
        <q-list class="parts">
          <template v-if="kinds.length">
            <q-item-label header>Clear {{ state.selection.length ? 'on the selected fixtures' : 'on all fixtures' }}</q-item-label>
            <q-item v-for="k in kinds" :key="k.id" clickable @click="part('letGo', { type: k.id })"><q-item-section avatar><q-icon :name="k.icon" size="20px" /></q-item-section><q-item-section>{{ k.name }}</q-item-section></q-item>
            <q-item v-if="state.selection.length" clickable @click="part('letGo')"><q-item-section avatar><q-icon name="clear_all" size="20px" /></q-item-section><q-item-section>All of these</q-item-section></q-item>
          </template>
          <template v-if="state.selection.length">
            <q-separator v-if="kinds.length" />
            <q-item-label header>Give back in a cue: what runs underneath shows again</q-item-label>
            <q-item v-for="k in able" :key="k.id" clickable @click="part('giveBack', { type: k.id })"><q-item-section avatar><q-icon :name="k.icon" size="20px" /></q-item-section><q-item-section>{{ k.name }}</q-item-section></q-item>
          </template>
        </q-list>
      </q-menu>
    </button>
    <button type="button" class="key" :disabled="!state.canUndo" aria-label="Undo" @click="run('undo')"><q-icon name="undo" size="20px" /><span class="wide">Undo</span></button>
    <button type="button" class="key key--blind" :aria-pressed="state.blind" title="Set values without the lights" @click="blindKey">Blind</button>
    <form class="command__line" @submit.prevent="enterLine">
      <label for="command-line" class="command__prompt"><q-icon name="chevron_right" size="20px" /></label>
      <input id="command-line" v-model="line" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Command" placeholder="1 thru 8 at 50">
      <button type="button" class="command__pad" aria-label="Number keys"><q-icon name="dialpad" size="20px" />
        <q-menu anchor="top right" self="bottom right" no-focus>
          <div class="pad">
            <button v-for="k in keys" :key="k" type="button" class="key" :class="{ 'key--enter': k === 'Enter' }" @click="press(k)">{{ k }}</button>
          </div>
        </q-menu>
      </button>
    </form>
    <p class="command__message" :class="{ 'is-bad': failed }" role="status">{{ message }}</p>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import { FX_ATTRS, has, TYPES, typeOf } from '../engine/rig.js';
import { addStep, arm, armed, blindKey, enterLine, failed, line, lookDone, lookOf, message, padKey, run, state, steppingOf, stepsDone } from '../useConsole.js';

const look = computed(() => state.show.presets.find((p) => p.id === lookOf.value));
const stepped = computed(() => state.show.presets.find((p) => p.id === steppingOf.value));
const stepCount = computed(() => Object.values(stepped.value.any)[0].steps?.length ?? 0);
const holding = computed(() => Object.keys(state.programmer).length > 0);
const parts = ref(null);
// The line that was tapped can be gone after it, so the menu closes first
function part(command, args) {
  parts.value.hide();
  run(command, args);
}
// The kinds that are held, on the selected fixtures when there are some
const kinds = computed(() => {
  const on = new Set((state.selection.length ? state.selection : Object.keys(state.programmer)).flatMap((id) => Object.keys(state.programmer[id] ?? {}).map(typeOf)));
  return TYPES.filter((t) => on.has(t.id));
});
const able = computed(() => {
  const picked = state.show.fixtures.filter((f) => state.selection.includes(f.id));
  const on = new Set(picked.flatMap((f) => [...f.attrs, ...Object.keys(FX_ATTRS).filter((a) => has(f, a))].map(typeOf)));
  return TYPES.filter((t) => on.has(t.id));
});
const keys = ['7', '8', '9', 'Thru', '4', '5', '6', '+', '1', '2', '3', '-', '⌫', '0', 'Full', 'At', 'Group', 'Clear', 'Enter'];

const wires = { '⌫': 'back' };
const press = (key) => padKey(wires[key] ?? key.toLowerCase());
</script>
