<template>
  <section class="executors" aria-label="Executors">
    <div class="page-keys">
      <button type="button" class="key" aria-label="Previous page" :disabled="page === 0" @click="run('page', { to: page - 1 })"><q-icon name="keyboard_arrow_up" size="24px" /></button>
      <span>Page<b>{{ page + 1 }}</b></span>
      <button type="button" class="key" aria-label="Next page" :disabled="page === pages - 1" @click="run('page', { to: page + 1 })"><q-icon name="keyboard_arrow_down" size="24px" /></button>
    </div>
    <div class="executors__strips">
      <article v-for="x in strips" :key="x.id" class="exec" :class="{ 'is-running': x.on, 'is-empty': !x.used, 'is-tool': x.used && !x.count }">
        <button type="button" class="exec__head" :aria-label="x.count ? `${x.name}, open cue list` : x.used ? `${x.name}, set up` : `Executor ${x.id}, empty`" @click="tapHead(x)">
          <span class="exec__name"><small>{{ x.id }}</small>{{ x.name || 'Empty' }}</span>
          <span class="exec__cue">{{ x.now }}</span>
          <span class="exec__next">{{ x.next }}</span>
          <i class="exec__progress" :style="{ width: `${x.progress}%` }" />
        </button>
        <div class="exec__body">
          <v-fader :model-value="x.fader.value" :label="`${x.does} of ${x.name || `executor ${x.id}`}`" :disabled="!x.used" @update:model-value="(value) => run('fader', { exec: x.id, value })" />
          <div class="exec__keys">
            <button
              v-for="(b, i) in x.buttons" :key="i" type="button" class="key" :class="[`key--${b.id}`, { 'is-down': x.flash && b.hold }]"
              :disabled="!x.used || b.id === 'none' || (b.id === 'off' && !x.on)" :aria-label="`${b.name} ${x.name}`" :title="b.name"
              @click="b.hold || run('press', { exec: x.id, button: i })"
              @pointerdown="b.hold && hold($event, x.id, i)" @pointerup="letGo" @pointercancel="letGo" @contextmenu.prevent
              @keydown.space="b.hold && !$event.repeat && run('press', { exec: x.id, button: i })" @keyup.space="b.hold && run('press', { exec: x.id, button: i, down: false })"
            ><q-icon v-if="b.icon" :name="b.icon" size="22px" /></button>
          </div>
        </div>
        <span class="exec__level">{{ x.used ? x.fader.text : '' }}</span>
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
import { now } from '../link.js';
import { computed } from 'vue';
import VFader from './VFader.vue';
import { PAGE_SIZE, pagesOf } from '../engine/engine.js';
import { BUTTONS, buttonsOf, execName, FADERS, faderOf } from '../engine/desk.js';
import { armed, cuesOf, frame, holding, run, setupOf, state, storeInto, tapTarget } from '../useConsole.js';

const page = computed(() => state.page);
const pages = computed(() => pagesOf(state.show));

const strips = computed(() => {
  void frame.value; // fades move on with every frame
  const at = now();
  return state.show.executors.slice(page.value * PAGE_SIZE, (page.value + 1) * PAGE_SIZE).map((x) => {
    const running = state.running[x.id];
    const on = !!running && !running.off;
    const count = x.cues.length;
    const cue = on ? x.cues[running.cue] : null;
    const next = count > 1 ? x.cues[on ? (running.cue + 1) % count : 0] : null;
    const share = running?.fade > 0 ? Math.min(1, (at - running.start) / running.fade) : 1;
    return {
      id: x.id, name: execName(x), count, on, used: count > 0 || !!x.kind,
      fader: faderOf(state, x),
      does: x.kind ? 'Fader' : FADERS[x.fader ?? 'level'],
      buttons: buttonsOf(x).map((id) => ({ id, ...BUTTONS[id] })),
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
  else if (!exec.kind && holding.value) storeInto(exec);
  else setupOf.value = exec.id;
}

// Buttons that work for as long as they are pressed
let held = null;
function hold(event, exec, button) {
  if (event.button) return;
  event.currentTarget.setPointerCapture(event.pointerId);
  held = { exec, button };
  run('press', held);
}
function letGo() {
  if (held) run('press', { ...held, down: false });
  held = null;
}
</script>
