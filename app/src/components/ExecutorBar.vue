<template>
  <section class="executors" aria-label="Executors">
    <div class="page-keys">
      <button type="button" class="key" aria-label="Next page" :disabled="page === pages - 1" @click="run('page', { to: page + 1 })"><q-icon name="keyboard_arrow_up" size="24px" /></button>
      <span>Page<b>{{ page + 1 }}</b></span>
      <button type="button" class="key" aria-label="Previous page" :disabled="page === 0" @click="run('page', { to: page - 1 })"><q-icon name="keyboard_arrow_down" size="24px" /></button>
    </div>
    <div class="executors__strips">
      <article v-for="x in strips" :key="x.id" class="exec" :class="{ 'is-running': x.on, 'is-empty': !x.used, 'is-tool': x.used && !x.count }">
        <button type="button" class="exec__head" :aria-label="x.count ? `${x.name}, open cue list` : x.used ? `${x.name}, set up` : `Executor ${x.id}, empty`" @click="tapHead(x)">
          <span class="exec__name"><small>{{ x.id }}</small>{{ x.name || 'Empty' }}</span>
          <span class="exec__cue">{{ x.now }}</span>
          <span class="exec__next">{{ x.next }}</span>
          <i class="exec__progress" :style="{ width: `${x.progress}%` }" />
        </button>
        <span v-if="!x.used && only" class="exec__empty" />
        <button v-else-if="!x.used" type="button" class="exec__empty" :aria-label="`Set up executor ${x.id}`" @click="setupOf = x.id"><q-icon name="tune" size="20px" />Set up</button>
        <div v-else class="exec__body">
          <v-fader :model-value="x.fader.value" :label="`${x.does} of ${x.name || `executor ${x.id}`}`" @update:model-value="(value) => run('fader', { exec: x.id, value })" />
          <div class="exec__keys" :class="{ 'is-double': x.buttons.length > 3 }">
            <button
              v-for="(b, i) in x.buttons" :key="i" type="button" class="key" :class="[`key--${b.id}`, { 'is-down': x.down === b.id }]"
              :disabled="b.id === 'none' || (b.id === 'off' && !x.on)" :aria-label="`${b.name} ${x.name}`" :title="b.name"
              @click="b.hold || run('press', { exec: x.id, button: i })"
              @pointerdown="b.hold && hold($event, x.id, i)" @contextmenu.prevent
              @keydown.space="b.hold && !$event.repeat && run('press', { exec: x.id, button: i })" @keyup.space="b.hold && run('press', { exec: x.id, button: i, down: false })"
            ><q-icon v-if="b.icon" :name="b.icon" size="22px" /></button>
          </div>
        </div>
        <div v-if="x.used" class="exec__level">
          <span>{{ x.fader.text }}</span>
          <span v-if="x.signs.length" class="exec__signs"><q-icon v-for="s in x.signs" :key="s.icon" :name="s.icon" size="16px" :title="s.name" :aria-label="s.name" role="img" /></span>
          <button v-if="!only" type="button" :aria-label="`Set up ${x.name || `executor ${x.id}`}`" title="Fader and buttons" @click="setupOf = x.id"><q-icon name="tune" size="16px" /></button>
        </div>
      </article>
    </div>
    <article class="exec exec--master" :class="{ 'is-dark': state.blackout }">
      <div class="exec__head"><span class="exec__name">Master</span><span class="exec__cue">{{ state.blackout ? (stays ? `${stays} stay on` : 'Blackout') : `${Math.round(state.master)} %` }}</span></div>
      <div class="exec__body">
        <v-fader :model-value="state.master" label="Grand master" @update:model-value="(value) => run('master', { value })" />
        <div class="exec__keys">
          <button type="button" class="key key--blackout" :aria-pressed="state.blackout" :aria-label="stays ? `Blackout, ${stays} parked stay on` : 'Blackout'" :title="stays ? `${stays} parked stay on` : 'Blackout'" @click="run('blackout')"><q-icon name="power_settings_new" size="22px" /><q-icon v-if="stays" name="push_pin" size="16px" /></button>
          <button type="button" class="key key--alloff" aria-label="All executors off" title="Stops all executors, looks and effects" @click="allOff"><q-icon name="stop_circle" size="22px" /><small>All off</small></button>
        </div>
      </div>
    </article>
  </section>
</template>

<script setup>
import { level, now } from '../link.js';
import { computed, onBeforeUnmount } from 'vue';
import VFader from './VFader.vue';
import { PAGE_SIZE, pagesOf } from '../engine/engine.js';
import { BUTTONS, buttonsOf, execName, FADERS, faderOf, signsOf } from '../engine/desk.js';
import { litParked } from '../engine/park.js';
import { frame, run, say, setupOf, state, tapExec } from '../useConsole.js';

const page = computed(() => state.page);
const stays = computed(() => litParked(state.show));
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
      signs: count ? signsOf(x) : [],
      fader: faderOf(state, x),
      does: x.kind ? 'Fader' : FADERS[x.fader ?? 'level'],
      buttons: buttonsOf(x).map((id) => ({ id, ...BUTTONS[id] })),
      down: running?.flash && (running.swap ? 'swap' : 'flash'),
      now: on ? (count > 1 ? `${cue.no}  ${cue.name}` : 'On') : count ? 'Off' : '',
      next: next ? `Next: ${next.name}` : '',
      progress: !running || share >= 1 ? 0 : (running.off ? 1 - share : share) * 100,
    };
  });
});

const only = computed(() => level.value === 'playback');
function allOff() {
  if (run('allOff') && !only.value) say('Everything is off. Undo brings it back');
}
const tapHead = (x) => only.value || tapExec(state.show.executors.find((e) => e.id === x.id));

// Buttons that work for as long as they are pressed
const held = new Map(); // which finger holds what
const isHeld = ({ exec, button }) => [...held.values()].some((one) => one.exec === exec && one.button === button);
function hold(event, exec, button) {
  if (event.button) return;
  event.currentTarget.setPointerCapture(event.pointerId);
  const more = isHeld({ exec, button });
  held.set(event.pointerId, { exec, button });
  if (!more) run('press', { exec, button });
}
function letGo({ pointerId }) {
  const what = held.get(pointerId);
  held.delete(pointerId);
  if (what && !isHeld(what)) run('press', { ...what, down: false });
}
// Heard by the whole window, because the button is gone when somebody turns the page meanwhile
const ENDS = ['pointerup', 'pointercancel'];
for (const end of ENDS) window.addEventListener(end, letGo);
onBeforeUnmount(() => {
  for (const end of ENDS) window.removeEventListener(end, letGo);
  for (const pointerId of [...held.keys()]) letGo({ pointerId });
});
</script>
