<template>
  <button
    type="button" class="cell" :class="{ 'cell--hold': hold, 'is-on': on, 'is-running': running }" :aria-pressed="on || running"
    @click="hold || emit('tap')" @pointerdown="press" @pointerup="release" @pointercancel="release" @contextmenu="hold && $event.preventDefault()"
    @keydown.space="hold && !$event.repeat && emit('hold', true)" @keyup.space="hold && emit('hold', false)"
  >
    <span class="cell__no">{{ no }}</span>
    <span v-if="marks.length" class="cell__marks"><q-icon v-for="m in marks" :key="m" :name="m" size="14px" /></span>
    <span v-if="colour" class="cell__colour" :style="{ background: colour }" />
    <q-icon v-else-if="icon" :name="icon" size="20px" class="cell__icon" />
    <span class="cell__name">{{ name }}</span>
    <small v-if="note">{{ note }}</small>
    <q-menu v-if="edit && !hold" context-menu touch-position>
      <q-list>
        <q-item v-close-popup clickable @click="emit('edit')"><q-item-section>{{ editLabel }}</q-item-section></q-item>
        <q-item v-close-popup clickable class="text-negative" @click="emit('remove')"><q-item-section>Delete</q-item-section></q-item>
      </q-list>
    </q-menu>
  </button>
</template>

<script setup>
import { onBeforeUnmount } from 'vue';
import { ClosePopup as vClosePopup } from 'quasar';

const props = defineProps({
  no: { type: [Number, String], default: '' },
  name: { type: String, required: true },
  note: { type: String, default: '' },
  colour: { type: String, default: '' },
  icon: { type: String, default: '' },
  marks: { type: Array, default: () => [] },
  on: Boolean, // held in the programmer, or selected
  running: Boolean,
  // It works for as long as it is pressed
  hold: Boolean,
  // Hold, or right-click, for a menu
  edit: Boolean,
  editLabel: { type: String, default: 'Edit' },
});
const emit = defineEmits(['tap', 'hold', 'edit', 'remove']);

const down = new Set(); // the fingers on it. The last one lets go
function press(event) {
  if (!props.hold || event.button) return;
  event.currentTarget.setPointerCapture(event.pointerId);
  down.add(event.pointerId);
  if (down.size === 1) emit('hold', true);
}
function release({ pointerId }) {
  if (down.delete(pointerId) && !down.size) emit('hold', false);
}
onBeforeUnmount(() => { if (down.size) emit('hold', false); }); // the page was turned meanwhile
</script>
