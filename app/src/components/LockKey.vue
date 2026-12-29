<template>
  <button
    type="button" class="lock" :class="{ 'is-held': held }" :aria-pressed="state.locked" aria-label="Lock the show" :title="state.locked ? 'Hold to unlock the show' : 'Lock the show, so nothing in it can be changed by mistake'"
    @click="tap" @pointerdown="press" @pointerup="release" @pointercancel="release" @pointerleave="release" @contextmenu.prevent
    @keydown.space="keyDown" @keydown.enter="keyDown" @keyup="release" @blur="release"
  >
    <q-icon :name="state.locked ? 'lock' : 'lock_open'" size="20px" /><span v-if="state.locked" class="gt-xs">Locked</span>
  </button>
</template>

<script setup>
import { onBeforeUnmount, ref } from 'vue';
import { LOCKED } from '../engine/lock.js';
import { run, say, state } from '../useConsole.js';

const HOLD = 1000; // the line under the lock takes as long, see console.css
const held = ref(false);
let timer;
let used = false; // this press has unlocked it, so the click that ends it does nothing

function press(event) {
  used = false;
  if (!state.locked || event.button) return;
  held.value = true;
  timer = setTimeout(() => {
    held.value = false;
    used = true;
    if (run('lock', { on: false })) say('The show can be changed again');
  }, HOLD);
}
function release() {
  clearTimeout(timer);
  held.value = false;
}
function tap() {
  if (used) used = false;
  else if (state.locked) say(LOCKED, true);
  else if (run('lock', { on: true })) say('The show is locked. Hold the lock to change it again');
}
// A key that is held repeats itself, and would lock it again
function keyDown(event) {
  if (event.repeat) return event.preventDefault();
  if (state.locked && event.key === 'Enter') event.preventDefault();
  press({ button: 0 });
}
onBeforeUnmount(release);
</script>
