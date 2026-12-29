<template>
  <main class="pair">
    <form class="pair__card form" @submit.prevent="go">
      <h1>StageWire Console</h1>
      <template v-if="door.step === 'knocking'">
        <p role="status">Connecting to the console</p>
        <q-linear-progress indeterminate color="primary" />
      </template>
      <template v-else>
        <p>On the computer with the console, open the menu, choose <b>Other devices</b> and then <b>Add a device</b>. Type the code it shows.</p>
        <q-input v-model="code" outlined autofocus label="Code" inputmode="numeric" autocomplete="off" maxlength="7" input-class="pair__code" />
        <q-input v-model="name" outlined label="Name of this device" maxlength="40" />
        <p v-if="WHY[door.why]" class="problem" role="alert">{{ WHY[door.why] }}</p>
        <q-btn no-caps color="primary" size="lg" type="submit" label="Connect" :disable="code.replace(/\D/g, '').length !== 6" />
      </template>
    </form>
  </main>
</template>

<script setup>
import { ref } from 'vue';
import { door, enter, thisDevice } from '../link.js';

const WHY = {
  code: 'That is not the code. Look again, and mind that it changes every time.',
  late: 'That code does not work any more. Ask the console for a new one.',
  removed: 'This device was taken off the list. It needs a new code.',
  token: 'The console does not know this device any more. It needs a new code.',
};
const code = ref('');
const name = ref(thisDevice());
function go() {
  enter(code.value.replace(/\D/g, ''), name.value.trim());
  code.value = '';
}
</script>
