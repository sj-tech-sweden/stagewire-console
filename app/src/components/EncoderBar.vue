<template>
  <section class="encoders" :aria-label="{ effect: 'The effect', time: 'Fade times' }[type] ?? 'Values of the selected fixtures'">
    <template v-for="e in encoders" :key="e.id">
      <button v-if="e.more" type="button" class="encoder encoder--more" :class="{ 'is-held': e.held }" @click="type = e.to"><q-icon :name="e.to === 'beam' ? 'more_horiz' : 'arrow_back'" size="20px" />{{ e.more }}</button>
      <div
        v-else class="encoder" :class="[{ 'is-off': e.off, 'is-held': e.held, 'has-ranges': e.ranges?.length, 'is-fanned': e.fans }, `encoder--${e.id}`]"
        role="slider" :tabindex="e.off ? -1 : 0" :aria-label="e.fans ? `${e.name}, spread` : e.name" :aria-valuetext="e.text" :aria-valuenow="Math.round(e.share)" aria-valuemin="0" aria-valuemax="100" :aria-disabled="e.off"
        @pointerdown="grab($event, e)" @pointermove="drag($event)" @pointerup="grips.delete($event.pointerId)" @pointercancel="grips.delete($event.pointerId)"
        @wheel.prevent="turn(e, -Math.sign($event.deltaY))" @keydown="keyed($event, e)"
        @dblclick="letGo(e)" :title="e.held && e.attr ? 'Tap twice to let go of it' : null"
      >
        <span class="encoder__name" :title="e.name">{{ e.name }}</span>
        <output>{{ e.text }}</output>
        <button v-if="e.ranges?.length" type="button" class="encoder__pick" :aria-label="`Choose for ${e.name}`" @pointerdown.stop @keydown.stop>
          <q-icon name="expand_more" size="20px" />
          <q-menu auto-close anchor="top right" self="bottom right" max-height="60vh">
            <q-list dense class="encoder__ranges">
              <q-item v-if="e.auto" clickable :active="e.auto.on" @click="e.set(AUTO)"><q-item-section avatar><q-icon name="auto_awesome" size="18px" /></q-item-section><q-item-section>Follow the colour</q-item-section></q-item>
              <q-item v-for="r in e.ranges" :key="r[0]" clickable :active="r === e.at" @click="choose(e, r)">
                <q-item-section v-if="e.auto" avatar><i :style="{ background: halves(r[3]) }" /></q-item-section>
                <q-item-section>{{ r[2] || `${r[0]} to ${r[1]}` }}</q-item-section><q-item-section side>{{ r[0] }}</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </button>
        <span class="encoder__track"><i :style="{ width: `${e.share}%` }" /></span>
      </div>
    </template>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { AUTO, channelOf, isTouchy, middleOf, onlyChosen, rangeOf, rangesOf, wheelAt } from '../engine/channels.js';
import { attrName, FADES } from '../engine/desk.js';
import { FX } from '../engine/effects.js';
import { typeIn } from '../engine/patch.js';
import { ATTRS, has, TYPES } from '../engine/rig.js';
import { stepTime, timeFader, timeText } from '../engine/time.js';
import { confirmDo, effectId, frame, run, state, type } from '../useConsole.js';

// Each encoder has a name, a text, a share of its range and what one step does. `sweep` is the number
// of steps from one end to the other.
const encoders = computed(() => (type.value === 'effect' ? ofEffect() : type.value === 'time' ? ofFades() : ofValues()));

function ofValues() {
  const picked = state.selection.map((id) => state.show.fixtures.find((f) => f.id === id)).filter(Boolean);
  // Nine are always there. What only some fixtures have comes with the kind of preset that is in view, so
  // that all of it fits: UV and a colour wheel with colour, and the rest in place of colour and position.
  const beam = ['beam', 'gobo'].includes(type.value) && picked.some((f) => f.attrs.some((id) => ATTRS[id].some && ATTRS[id].type === 'beam'));
  const inView = (a) => (beam ? !['colour', 'position'].includes(a.type) : !a.some || a.type === 'colour');
  const have = (id) => picked.some((f) => has(f, id));
  const more = Object.keys(ATTRS).filter((id) => !inView(ATTRS[id]) && have(id) && (beam || ATTRS[id].some));
  const list = Object.entries(ATTRS).filter(([id, a]) => inView(a) && (!a.some || have(id))).map(([id, a]) => {
    const can = picked.filter((f) => has(f, id));
    // A plain value goes to fixtures of one type, the first that is selected
    const of = a.raw ? can.filter((f) => f.type === can[0].type) : can;
    const values = of.map((f) => frame.value.out[f.id].base[id]);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const show = (v) => `${high - low >= 10 ? Math.round(v) : Math.round(v * 10) / 10}`;
    const down = values[0] > values.at(-1); // read in the order of the selection
    const off = !values.length;
    const channels = a.some && typeIn(state.show, of[0])?.channels;
    const auto = id === 'wheel' && high < 0;
    const at = channels && low === high && (auto ? rangeOf(channels, id, wheelAt(channels, frame.value.out[of[0].id]).value) : rangeOf(channels, id, high));
    const back = !off && of.every((f) => state.programmer[f.id]?.[id] === null);
    const plain = back ? 'Back' : off ? '–' : show(low) === show(high) ? show(low) + a.unit : `${show(down ? high : low)} to ${show(down ? low : high)}`;
    return {
      id, attr: id, off, fans: state.fan && of.length > 1, name: a.raw ? attrName(state.show, of[0], id) : a.name,
      text: back ? plain : auto ? (at?.[2] ? `Auto: ${at[2]}` : 'Auto') : (id !== 'focus' && at?.[2]) || plain,
      at: auto ? null : at, ranges: channels ? rangesOf(channelOf(channels, id)?.[2]) : [], auto: id === 'wheel' ? { on: auto } : null,
      set: (value) => run('set', { attr: id, value: id === 'focus' ? Math.round(value / 0.255) / 10 : value }),
      share: off ? 0 : ((high - a.min) / (a.max - a.min)) * 100,
      still: channels && onlyChosen(channels, id),
      held: !off && of.some((f) => id in (state.programmer[f.id] ?? {})),
      sweep: (a.max - a.min) / a.step,
      step: (by) => run('nudge', { attr: id, by: by * a.step }),
    };
  });
  return more.length ? [...list, { id: 'more', more: beam ? 'Colour' : 'Beam and others', to: beam ? 'colour' : 'beam', held: more.some((id) => picked.some((f) => id in (state.programmer[f.id] ?? {}))) }] : list;
}

const halves = (colour) => { const [one, two] = colour?.split('/') ?? []; return two ? `linear-gradient(90deg, ${one} 50%, ${two} 50%)` : one ?? 'none'; };

// The effect that was tapped last. A change is heard everywhere it runs.
function ofEffect() {
  const effect = state.show.presets.find((p) => p.id === effectId.value);
  const fx = effect && Object.values(effect.any)[0];
  const limit = (value, max) => Math.min(max, Math.max(0, value));
  const one = (id, name, text, share, sweep, step, off = !fx) => ({ id, name, off, text: off ? '–' : text, share: off ? 0 : share, sweep, step: (by) => run('setEffect', { id: effect.id, quiet: true, ...step(by) }) });
  return [
    { id: 'which', name: 'Effect', off: true, text: effect?.name ?? 'Tap one first', share: 0 },
    one('time', 'One round', timeText(fx?.time ?? 0), timeFader(fx?.time ?? 0), 20, (by) => ({ time: stepTime(fx.time, by, 0.1) })),
    one('size', 'Size', `${fx?.size}`, fx?.size, 50, (by) => ({ size: limit(fx.size + by * 2, 100) })),
    one('spread', 'Over the fixtures', `${fx?.spread}×`, (fx?.spread ?? 0) * 25, 16, (by) => ({ spread: limit(fx.spread + by * 0.25, 4) })),
    one('width', 'On at once', fx?.width ? `${fx.width} %` : 'One', fx?.width, 20, (by) => ({ width: limit(fx.width + by * 5, 100) }), !fx || !!FX[fx.shape].steps),
  ];
}

function ofFades() {
  return FADES.map((id) => {
    const time = state.show.fades[id];
    return { id: `fade-${id}`, name: `${TYPES.find((t) => t.id === id).name} fade`, text: timeText(time), share: timeFader(time), sweep: typeof time === 'number' ? 60 : 9, step: (by) => run('setFade', { of: id, time: stepTime(time, by) }) };
  });
}

// A reset or a calibration is asked about first
function choose(e, r) {
  const go = () => e.set(middleOf(r));
  if (isTouchy(r[2])) confirmDo(`${r[2]}?`, `This sets ${e.name} on the selected fixtures at once, also when they are lit.`, 'Do it', go, true);
  else go();
}

const turn = (e, steps) => { if (!e.off && !e.still && steps) e.step(steps); };

// Drag sideways or upwards. A full sweep of the range is about 240 pixels. Every finger has its own encoder.
const grips = new Map();
function grab(event, e) {
  if (e.off || event.button || [...grips.values()].some((g) => g.id === e.id)) return;
  event.currentTarget.setPointerCapture(event.pointerId);
  grips.set(event.pointerId, { id: e.id, x: event.clientX, y: event.clientY, rest: 0 });
}
function drag(event) {
  const g = grips.get(event.pointerId);
  const e = g && encoders.value.find((item) => item.id === g.id);
  if (!e) return;
  g.rest += ((event.clientX - g.x - (event.clientY - g.y)) * e.sweep) / 240;
  Object.assign(g, { x: event.clientX, y: event.clientY });
  const steps = Math.trunc(g.rest);
  g.rest -= steps;
  turn(e, steps);
}
const letGo = (e) => { if (e.attr && e.held) run('letGo', { attr: e.attr }); };
function keyed(event, e) {
  if (['Delete', 'Backspace'].includes(event.key)) return letGo(e);
  const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key];
  if (!by) return;
  event.preventDefault();
  turn(e, by);
}
</script>
