<template>
  <q-dialog ref="dialogRef" :aria-label="title" @hide="onDialogHide">
    <q-card class="ec-dialog ec-dialog--md">
      <div class="ec-dialog__content">
        <div class="ec-dialog__head"><h2 class="ec-dialog__title">{{ title }}</h2></div>
        <div class="ec-dialog__body form moves">
          <p v-if="synced">{{ moves.length === 1 ? 'It doesn’t' : 'They don’t' }} fit on the {{ moves.length === 1 ? 'address' : 'addresses' }} from StageWire.</p>
          <p v-else>{{ moves.length === 1 ? 'With its new mode it needs' : 'With their new mode they need' }} more channels than there is room for.</p>
          <div class="patch__table">
            <table>
              <thead><tr><th>No.</th><th>Name</th><th>Now</th><th>New</th></tr></thead>
              <tbody><tr v-for="m in moves" :key="m.id"><td>{{ m.id }}</td><td>{{ m.name }}</td><td>{{ addressText(m.from) }}</td><td><b>{{ addressText(m.to) }}</b>–{{ String(m.to.address + m.size - 1).padStart(3, '0') }}</td></tr></tbody>
            </table>
          </div>
          <p class="note">Set the same {{ moves.length === 1 ? 'address on the fixture' : 'addresses on the fixtures' }} too. {{ synced ? 'StageWire gets nothing before you send it.' : '' }} {{ !sharing.length || (must && !synced) ? '' : `If you keep ${moves.length === 1 ? 'the address' : 'the addresses'}, ${sharing.length} fixtures share channels: ${listed}.` }}</p>
        </div>
        <div class="ec-dialog__actions">
          <q-btn flat no-caps :label="synced ? 'Not now' : 'Cancel'" @click="onDialogCancel" />
          <q-btn v-if="!must && !synced" flat no-caps color="primary" :label="moves.length === 1 ? 'Keep the address' : 'Keep the addresses'" @click="onDialogOK(false)" />
          <q-btn unelevated no-caps autofocus color="primary" :label="moves.length === 1 ? 'Move it' : 'Move them'" @click="onDialogOK(true)" />
        </div>
      </div>
    </q-card>
  </q-dialog>
</template>

<script setup>
// Asks before fixtures that no longer fit get other addresses. Props are what findRoom found, and `synced` when
// that is after a sync with StageWire. The answer is whether they move, and Cancel changes nothing at all.
import { computed } from 'vue';
import { useDialogPluginComponent } from 'quasar';
import { addressText } from '../engine/patch.js';

const props = defineProps({ moves: { type: Array, required: true }, sharing: { type: Array, required: true }, must: Boolean, synced: Boolean });
defineEmits([...useDialogPluginComponent.emits]);
const { dialogRef, onDialogHide, onDialogOK, onDialogCancel } = useDialogPluginComponent();
const title = computed(() => (props.moves.length === 1 ? `Move fixture ${props.moves[0].id} to a new address?` : `Move ${props.moves.length} fixtures to new addresses?`));
const listed = computed(() => props.sharing.slice(0, 8).join(', ') + (props.sharing.length > 8 ? ` and ${props.sharing.length - 8} more` : ''));
</script>
