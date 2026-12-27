<template>
  <button type="button" class="cell" :class="{ 'is-on': on }" :aria-pressed="on" @click="emit('tap')">
    <span class="cell__no">{{ no }}</span>
    <span v-if="colour" class="cell__colour" :style="{ background: colour }" />
    <q-icon v-else-if="icon" :name="icon" size="20px" class="cell__icon" />
    <span class="cell__name">{{ name }}</span>
    <small v-if="note">{{ note }}</small>
    <q-menu v-if="edit" context-menu touch-position>
      <q-list>
        <q-item v-close-popup clickable @click="emit('rename')"><q-item-section>Rename</q-item-section></q-item>
        <q-item v-close-popup clickable class="text-negative" @click="emit('remove')"><q-item-section>Delete</q-item-section></q-item>
      </q-list>
    </q-menu>
  </button>
</template>

<script setup>
import { ClosePopup as vClosePopup } from 'quasar';

defineProps({
  no: { type: [Number, String], default: '' },
  name: { type: String, required: true },
  note: { type: String, default: '' },
  colour: { type: String, default: '' },
  icon: { type: String, default: '' },
  on: Boolean,
  // Hold, or right-click, to rename and delete
  edit: Boolean,
});
const emit = defineEmits(['tap', 'rename', 'remove']);
</script>
