<template>
  <div
    class="fader" :class="{ 'is-off': disabled }" role="slider" aria-orientation="vertical" :tabindex="disabled ? -1 : 0"
    :aria-label="label" :aria-valuenow="Math.round(modelValue)" aria-valuemin="0" aria-valuemax="100" :aria-disabled="disabled"
    @pointerdown="grab" @pointermove="drag" @pointerup="letGo" @pointercancel="letGo"
    @wheel.prevent="set(modelValue - Math.sign($event.deltaY) * 2)" @keydown="keyed"
  >
    <span class="fader__track"><i :style="{ height: `${modelValue}%` }" /></span>
    <span class="fader__cap" :style="{ bottom: `calc(${modelValue}% - ${modelValue / 100} * var(--cap))` }" />
  </div>
</template>

<script setup>
import { ref } from 'vue';

const props = defineProps({ modelValue: { type: Number, required: true }, label: { type: String, required: true }, disabled: Boolean });
const emit = defineEmits(['update:modelValue']);
const set = (value) => { if (!props.disabled) emit('update:modelValue', Math.min(100, Math.max(0, value))); };

// It moves with the finger from where it is, and never jumps to a touch.
const grip = ref(null);
function grab(event) {
  if (props.disabled || event.button || grip.value) return; // the first finger has it
  event.currentTarget.setPointerCapture(event.pointerId);
  grip.value = { finger: event.pointerId, y: event.clientY, from: props.modelValue, height: event.currentTarget.clientHeight - event.currentTarget.lastElementChild.offsetHeight };
}
function letGo({ pointerId }) {
  if (grip.value?.finger === pointerId) grip.value = null;
}
function drag(event) {
  if (grip.value?.finger === event.pointerId) set(grip.value.from + ((grip.value.y - event.clientY) / grip.value.height) * 100);
}
function keyed(event) {
  const to = { ArrowUp: props.modelValue + 1, ArrowDown: props.modelValue - 1, PageUp: props.modelValue + 10, PageDown: props.modelValue - 10, Home: 100, End: 0 }[event.key];
  if (to === undefined) return;
  event.preventDefault();
  set(to);
}
</script>
