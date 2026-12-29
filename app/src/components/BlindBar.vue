<template>
  <div v-if="state.blind" class="blind" role="status">
    <q-icon name="visibility_off" size="22px" />
    <span v-if="state.preview" class="blind__text"><b>Changing {{ cue }}</b><span class="blind__more"> It is not on the lights until you save it.</span></span>
    <span v-else class="blind__text"><b>Blind</b> What you set is not on the lights.<span class="blind__more"> Faders and buttons of executors still are, and so are changes to presets and looks in use.</span></span>
    <template v-if="state.preview">
      <q-checkbox v-if="hasNext" v-model="keepNext" dense label="Only this cue" title="Keep the cues after it as they are" />
      <button type="button" class="key key--small" @click="run('cueDone', { keep: false })">Cancel</button>
      <button type="button" class="key key--small blind__do" @click="save">Save the cue</button>
    </template>
    <button v-else type="button" class="key key--small blind__do" @click="blindKey">Leave Blind</button>
    <ec-dialog v-model="leaving" size="sm" title="Leave Blind" close-label="Close">
      <div class="form">
        <p class="note">What you set in Blind can go to the lights now, or be thrown away. What you stored is kept either way.</p>
        <time-field v-model="time" label="Bring it to the lights in" />
      </div>
      <template #actions>
        <q-btn flat no-caps color="negative" @click="leave(false)">Throw away</q-btn>
        <q-btn no-caps color="primary" @click="leave(true)">Bring to the lights</q-btn>
      </template>
    </ec-dialog>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import TimeField from './TimeField.vue';
import { execName } from '../engine/desk.js';
import { blindKey, leaving, run, say, state } from '../useConsole.js';

const time = ref(state.show.fade);
const cue = computed(() => {
  const exec = state.show.executors.find((x) => x.id === state.preview.exec);
  return `cue ${exec.cues[state.preview.cue].no} of ${execName(exec) || `executor ${exec.id}`}.`;
});
const keepNext = ref(false);
watch(() => state.preview, () => { keepNext.value = false; });
const hasNext = computed(() => !!state.preview && state.preview.cue < state.show.executors.find((x) => x.id === state.preview.exec).cues.length - 1);
function save() {
  const name = cue.value;
  if (run('cueDone', { keep: true, keepNext: keepNext.value && hasNext.value })) say(`Saved ${name}`);
}
function leave(keep) {
  leaving.value = false;
  run('blind', { on: false, keep, time: time.value });
}
</script>
