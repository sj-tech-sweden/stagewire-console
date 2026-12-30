<template>
  <div v-if="node.dir" ref="box" class="split" :class="`split--${node.dir}`">
    <template v-for="(child, i) in node.children" :key="child.id">
      <layout-node :node="child" :alone="false" :style="{ flex: `${child.size} 1 0` }" />
      <div
        v-if="i < node.children.length - 1" class="split__line" :class="{ 'is-open': editing }" role="separator" :tabindex="editing ? 0 : -1"
        :aria-orientation="node.dir === 'row' ? 'vertical' : 'horizontal'" aria-label="Move this line" :aria-valuenow="Math.round(child.size)"
        @pointerdown="grab($event, i)" @pointermove="drag" @pointerup="letGo" @pointercancel="letGo" @keydown="keyed($event, i)"
      />
    </template>
  </div>
  <div v-else class="window" :class="{ 'is-over': carried?.over === node.id && carried.id !== node.id, 'is-carried': carried?.id === node.id }" :data-window="node.id">
    <component :is="part.is" v-bind="part.props" :key="node.kind" class="window__part" :inert="editing" />
    <div v-if="editing" class="window__edit" @pointerdown="lift" @pointermove="carry" @pointerup="drop" @pointercancel="carried?.finger === $event.pointerId && (carried = null)">
      <div class="window__tools" @pointerdown.stop>
        <label><span class="sr-only">What this window shows</span>
          <select v-model="kind"><option v-for="(k, id) in KINDS" :key="id" :value="id">{{ k.name }}</option></select>
        </label>
        <button v-if="node.kind === 'clock'" type="button" class="key" aria-label="Set up this clock" title="Set up this clock">
          <q-icon name="settings" size="20px" />
          <q-menu><clock-setup v-model="clock" /></q-menu>
        </button>
        <button type="button" class="key" aria-label="Add a window to the right" title="Add a window to the right" @click="splitIt(node.id, 'row')"><q-icon name="vertical_split" size="20px" /></button>
        <button type="button" class="key" aria-label="Add a window below" title="Add a window below" @click="splitIt(node.id, 'column')"><q-icon name="horizontal_split" size="20px" /></button>
        <button type="button" class="key" aria-label="Remove this window" title="Remove this window" :disabled="alone" @click="removeIt(node.id)"><q-icon name="close" size="20px" /></button>
      </div>
      <span class="window__hint"><q-icon name="drag_indicator" size="18px" />Drag to swap</span>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import StagePanel from './StagePanel.vue';
import GroupPool from './GroupPool.vue';
import PresetPool from './PresetPool.vue';
import EncoderBar from './EncoderBar.vue';
import ExecutorBar from './ExecutorBar.vue';
import KeyWindow from './KeyWindow.vue';
import TimecodeWindow from './TimecodeWindow.vue';
import ClockWindow from './ClockWindow.vue';
import ClockSetup from './ClockSetup.vue';
import { clockOf, KINDS } from '../layout.js';
import { carried, editing, moveLine, removeIt, splitIt, swapIt } from '../useLayouts.js';

defineOptions({ name: 'LayoutNode' });
const props = defineProps({ node: { type: Object, required: true }, alone: { type: Boolean, default: true } });

const kind = computed({ get: () => props.node.kind, set: (value) => { props.node.kind = value; } }); // eslint-disable-line vue/no-mutating-props
const clock = computed({ get: () => clockOf(props.node), set: (value) => { props.node.clock = value; } }); // eslint-disable-line vue/no-mutating-props
const part = computed(() => {
  const id = props.node.kind;
  if (id === 'stage' || id === 'sheet') return { is: StagePanel, props: { asSheet: id === 'sheet' } };
  if (id === 'groups') return { is: GroupPool, props: {} };
  if (id === 'values') return { is: EncoderBar, props: {} };
  if (id === 'buttons') return { is: KeyWindow, props: {} };
  if (id === 'timecode') return { is: TimecodeWindow, props: {} };
  if (id === 'clock') return { is: ClockWindow, props: { clock: clock.value } };
  if (id === 'faders') return { is: ExecutorBar, props: {} };
  return { is: PresetPool, props: { only: id === 'presets' ? '' : id } };
});

// Lines between windows
const box = ref(null);
const grip = ref(null);
const place = (event) => (props.node.dir === 'row' ? event.clientX : event.clientY);
function grab(event, index) {
  if (!editing.value || event.button || grip.value) return;
  event.currentTarget.setPointerCapture(event.pointerId);
  grip.value = { finger: event.pointerId, index, at: place(event) };
}
function drag(event) {
  if (grip.value?.finger !== event.pointerId) return;
  const room = props.node.dir === 'row' ? box.value.clientWidth : box.value.clientHeight;
  moveLine(props.node, grip.value.index, (place(event) - grip.value.at) / room);
  grip.value.at = place(event);
}
const letGo = ({ pointerId }) => { if (grip.value?.finger === pointerId) grip.value = null; };
function keyed(event, index) {
  const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
  if (!by || !editing.value) return;
  event.preventDefault();
  moveLine(props.node, index, by * 0.02);
}

// A window that is dropped on another one changes places with it
function lift(event) {
  if (event.button || carried.value) return;
  event.currentTarget.setPointerCapture(event.pointerId);
  carried.value = { finger: event.pointerId, id: props.node.id, over: null };
}
function carry(event) {
  if (carried.value?.id !== props.node.id || carried.value.finger !== event.pointerId) return;
  const over = document.elementsFromPoint(event.clientX, event.clientY).map((e) => e.closest('[data-window]')).find(Boolean);
  carried.value = { finger: event.pointerId, id: props.node.id, over: over?.dataset.window ?? null };
}
function drop({ pointerId }) {
  if (carried.value?.finger !== pointerId) return;
  const { id, over } = carried.value ?? {};
  carried.value = null;
  if (over && over !== id) swapIt(id, over);
}
</script>
