<template>
  <section class="command" aria-label="Commands">
    <div v-if="look" class="changing" role="status">
      <span>Changing the look <b>{{ look.name }}</b></span>
      <button type="button" class="key key--small" @click="lookDone(false)">Cancel</button>
      <button type="button" class="key key--small changing__save" @click="lookDone(true)">Save the look</button>
    </div>
    <button type="button" class="key key--store" :aria-pressed="armed === 'store'" @click="arm('store')">Store</button>
    <button type="button" class="key key--edit" :aria-pressed="armed === 'edit'" @click="arm('edit')">Edit</button>
    <button type="button" class="key key--delete" :aria-pressed="armed === 'delete'" @click="arm('delete')">Delete</button>
    <button type="button" class="key" :class="{ 'has-values': holding }" :disabled="!holding && !state.selection.length" @click="run('clear')">Clear</button>
    <button type="button" class="key" :disabled="!state.canUndo" aria-label="Undo" @click="run('undo')"><q-icon name="undo" size="20px" /><span class="wide">Undo</span></button>
    <form class="command__line" @submit.prevent="enter">
      <label for="command-line" class="command__prompt"><q-icon name="chevron_right" size="20px" /></label>
      <input id="command-line" v-model="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Command" placeholder="1 thru 8 at 50">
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
import { arm, armed, failed, lookDone, lookOf, message, run, state, typed } from '../useConsole.js';

const text = ref('');
const look = computed(() => state.show.presets.find((p) => p.id === lookOf.value));
const holding = computed(() => Object.keys(state.programmer).length > 0);
const keys = ['7', '8', '9', 'Thru', '4', '5', '6', '+', '1', '2', '3', '-', '⌫', '0', 'Full', 'At', 'Group', 'Clear', 'Enter'];

function enter() {
  if (typed(text.value)) text.value = '';
}
function press(key) {
  if (key === 'Enter') enter();
  else if (key === '⌫') text.value = text.value.trim().replace(/(\d|[^\d\s]+)$/, '').trimEnd();
  else if (key === 'Clear') {
    if (text.value) text.value = '';
    else run('clear');
  } else text.value += /\d/.test(key) && /(^|\d)$/.test(text.value) ? key : ` ${key.toLowerCase()}`;
  text.value = text.value.trimStart();
}
</script>
