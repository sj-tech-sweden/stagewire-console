<template>
  <section class="executors" aria-label="Executors">
    <div class="page-keys">
      <button type="button" class="key" aria-label="Previous page" :disabled="page === 0" @click="page--"><q-icon name="keyboard_arrow_up" size="24px" /></button>
      <span>Page<b>{{ page + 1 }}</b></span>
      <button type="button" class="key" aria-label="Next page" :disabled="page === pages - 1" @click="page++"><q-icon name="keyboard_arrow_down" size="24px" /></button>
    </div>
    <div class="executors__strips">
      <article v-for="x in strips" :key="x.id" class="exec" :class="{ 'is-running': x.on, 'is-empty': !x.count }">
        <button type="button" class="exec__head" :aria-label="x.count ? `${x.name}, open cue list` : `Executor ${x.id}, empty`" @click="tapHead(x)">
          <span class="exec__name"><small>{{ x.id }}</small>{{ x.name || 'Empty' }}</span>
          <span class="exec__cue">{{ x.now }}</span>
          <span class="exec__next">{{ x.next }}</span>
          <i class="exec__progress" :style="{ width: `${x.progress}%` }" />
        </button>
        <div class="exec__body">
          <v-fader :model-value="x.level" :label="`Level of ${x.name || `executor ${x.id}`}`" :disabled="!x.count" @update:model-value="(value) => run('level', { exec: x.id, value })" />
          <div class="exec__keys">
            <button type="button" class="key key--go" :disabled="!x.count" :aria-label="`Go ${x.name}`" @click="run('go', { exec: x.id })"><q-icon name="play_arrow" size="22px" /></button>
            <button type="button" class="key" :disabled="!x.on" :aria-label="`Off ${x.name}`" @click="run('off', { exec: x.id })"><q-icon name="stop" size="22px" /></button>
            <button
              type="button" class="key key--flash" :class="{ 'is-down': x.flash }" :disabled="!x.count" :aria-label="`Flash ${x.name}`"
              @pointerdown="flash($event, x.id)" @pointerup="run('flash', { exec: x.id, down: false })" @pointercancel="run('flash', { exec: x.id, down: false })" @contextmenu.prevent
              @keydown.space.prevent="$event.repeat || run('flash', { exec: x.id, down: true })" @keyup.space.prevent="run('flash', { exec: x.id, down: false })"
            ><q-icon name="bolt" size="22px" /></button>
          </div>
        </div>
        <span class="exec__level">{{ x.count ? `${Math.round(x.level)} %` : '' }}</span>
      </article>
    </div>
    <article class="exec exec--master" :class="{ 'is-dark': state.blackout }">
      <div class="exec__head"><span class="exec__name">Master</span><span class="exec__cue">{{ state.blackout ? 'Blackout' : `${Math.round(state.master)} %` }}</span></div>
      <div class="exec__body">
        <v-fader :model-value="state.master" label="Grand master" @update:model-value="(value) => run('master', { value })" />
        <div class="exec__keys">
          <button type="button" class="key key--blackout" :aria-pressed="state.blackout" aria-label="Blackout" @click="run('blackout')"><q-icon name="power_settings_new" size="22px" /></button>
          <button type="button" class="key" aria-label="All executors off" @click="run('allOff')"><q-icon name="stop" size="22px" /></button>
        </div>
      </div>
    </article>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import VFader from './VFader.vue';
import { PAGE_SIZE } from '../engine/engine.js';
import { armed, cuesOf, frame, run, state, storeInto, tapTarget } from '../useConsole.js';

const page = ref(0);
const pages = computed(() => Math.ceil(state.show.executors.length / PAGE_SIZE));

const strips = computed(() => {
  void frame.value; // fades move on with every frame
  const at = performance.now() / 1000;
  return state.show.executors.slice(page.value * PAGE_SIZE, (page.value + 1) * PAGE_SIZE).map((x) => {
    const running = state.running[x.id];
    const on = !!running && !running.off;
    const count = x.cues.length;
    const cue = on ? x.cues[running.cue] : null;
    const next = count > 1 ? x.cues[on ? (running.cue + 1) % count : 0] : null;
    const share = running?.fade > 0 ? Math.min(1, (at - running.start) / running.fade) : 1;
    return {
      id: x.id, name: x.name, level: x.level, count, on,
      flash: running?.flash,
      now: on ? (count > 1 ? `${cue.no}  ${cue.name}` : 'On') : count ? 'Off' : '',
      next: next ? `Next: ${next.name}` : '',
      progress: !running || share >= 1 ? 0 : (running.off ? 1 - share : share) * 100,
    };
  });
});

function tapHead(x) {
  const exec = state.show.executors.find((e) => e.id === x.id);
  if (armed.value) tapTarget('executors', exec);
  else if (exec.cues.length) cuesOf.value = exec.id;
  else storeInto(exec);
}
function flash(event, exec) {
  if (event.button) return;
  event.currentTarget.setPointerCapture(event.pointerId);
  run('flash', { exec, down: true });
}
</script>
