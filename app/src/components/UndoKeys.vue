<template>
  <button
    type="button" class="key key--undo" :disabled="!state.canUndo && !state.canRedo" aria-label="Undo" :title="`${last ? `Undo: ${last.text}. ` : ''}Hold for the last steps`"
    @click="tap" @pointerdown="press" @pointerup="release" @pointercancel="release" @pointerleave="release" @contextmenu.prevent="show" @keydown.down.prevent="show"
  >
    <q-icon name="undo" size="20px" /><span class="wide"><b>Undo</b><small v-if="last">{{ last.text }}</small></span>
  </button>
  <button type="button" class="key key--redo" :disabled="!state.canRedo" aria-label="Redo" :title="next ? `Redo: ${next.text}` : 'Redo'" @click="travel('redo')"><q-icon name="redo" size="20px" /></button>
  <ec-dialog v-model="open" title="Last steps" close-label="Close" size="sm">
    <p class="note">Tap a step to take it back, with everything after it.</p>
    <ul class="steps">
      <li v-for="s in undone" :key="s.id"><button type="button" class="is-undone" :aria-label="`Redo: ${s.text}`" @click="go('redo', s.id)"><q-icon name="redo" size="18px" />{{ s.text }}</button></li>
      <li v-if="undone.length" class="steps__now">Now</li>
      <li v-for="s in done" :key="s.id"><button type="button" :aria-label="`Undo: ${s.text}`" @click="go('undo', s.id)"><q-icon name="undo" size="18px" />{{ s.text }}</button></li>
    </ul>
  </ec-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import { say, state, travel } from '../useConsole.js';

const HOLD = 500;
const open = ref(false);
let timer;
let used = false; // this press has opened the list, so the click that ends it does nothing

// What is from before the lock can't be changed while it is on
const done = computed(() => state.past.slice(state.kept.past).reverse()); // the last one first
const undone = computed(() => state.future.slice(state.kept.future)); // the next one last, right above "Now"
const last = computed(() => (state.canUndo ? state.past.at(-1) : null));
const next = computed(() => (state.canRedo ? state.future.at(-1) : null));

function show() {
  clearTimeout(timer);
  open.value = true;
}
function press(event) {
  used = false;
  if (event.button) return;
  timer = setTimeout(() => { used = true; show(); }, HOLD);
}
const release = () => clearTimeout(timer);
function tap() {
  if (used) used = false;
  else if (last.value) travel('undo');
  else say('Nothing to undo. Hold for the steps you can do again');
}
function go(way, id) {
  open.value = false;
  travel(way, id);
}
onBeforeUnmount(release);
</script>
