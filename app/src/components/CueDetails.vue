<template>
  <div class="look cue">
    <q-input v-if="!shut" outlined dense label="Number" inputmode="decimal" class="cue__no" :model-value="number ?? cue.no" @update:model-value="(text) => { number = text; }" @blur="renumber" @keydown.enter="renumber" />
    <h3>Set in this cue</h3>
    <content-lines v-if="Object.keys(cue.values).length" :values="cue.values" :of="shut ? '' : 'cue'" @trim="(what) => run('trimCue', { exec: exec.id, cue: index, ...what, keepNext })" />
    <p v-else class="note">Nothing. It looks as the cue before it.</p>
    <template v-for="from in before" :key="from.cue">
      <h3>Comes from cue {{ exec.cues[from.cue].no }}, {{ exec.cues[from.cue].name }}</h3>
      <content-lines class="cue__from" :values="from.values" />
    </template>
    <p v-if="index && !before.length" class="note">Nothing comes from the cues before it.</p>
    <template v-if="!shut">
      <div class="form__buttons form__buttons--start">
        <q-btn no-caps color="primary" icon="edit" :aria-label="`Change what is in cue ${cue.no}`" title="Change what is in it, without the lights" label="Change it" @click="emit('change')" />
        <q-btn v-if="before.length" no-caps outline color="primary" icon="vertical_align_top" title="Changes in the cues before it stop here then" @click="block(true)" label="Block: store all of it here" />
        <q-btn v-if="repeats" no-caps outline color="primary" icon="compress" title="It changes nothing now, and changes in the cues before it come through then" @click="block(false)" label="Take out what is the same as before" />
        <q-btn no-caps flat color="negative" icon="delete_outline" :aria-label="`Delete cue ${cue.no}`" label="Delete" @click="remove" />
      </div>
      <q-checkbox v-if="hasNext" v-model="keepNext" label="When something is taken out or deleted, keep the cues after it as they are" />
    </template>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import ContentLines from './ContentLines.vue';
import { repeatsIn, trackedIn } from '../engine/tracking.js';
import { confirmDelete, run, say } from '../useConsole.js';

const props = defineProps({ exec: { type: Object, required: true }, index: { type: Number, required: true }, shut: Boolean });
const emit = defineEmits(['change', 'moved', 'removed']);
const cue = computed(() => props.exec.cues[props.index]);
const before = computed(() => trackedIn(props.exec, props.index));
const repeats = computed(() => Object.keys(repeatsIn(props.exec, props.index)).length > 0);
const hasNext = computed(() => props.index < props.exec.cues.length - 1);
const keepNext = ref(true);

const number = ref(null); // what is being typed
function renumber() {
  const text = number.value;
  number.value = null;
  if (text === null || !text.trim() || text.trim() === String(cue.value.no)) return;
  const { exec } = props;
  const found = cue.value;
  if (run('editCue', { exec: exec.id, cue: props.index, no: text.trim().replace(',', '.') })) emit('moved', exec.cues.indexOf(found));
}
function block(on) {
  const { no } = cue.value;
  if (run('blockCue', { exec: props.exec.id, cue: props.index, on })) say(on ? `Cue ${no} holds everything itself now` : `Cue ${no} only holds what it changes now`);
}
function remove() {
  const keep = keepNext.value && hasNext.value;
  confirmDelete(`cue ${cue.value.no}`, () => {
    if (run('removeCue', { exec: props.exec.id, cue: props.index, keepNext: keep })) emit('removed');
  }, `${!hasNext.value ? '' : keep ? 'The cues after it stay as they are. ' : 'What the cues after it have from this one goes away. '}You can undo this.`);
}
</script>
