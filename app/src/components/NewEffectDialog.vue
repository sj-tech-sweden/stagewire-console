<template>
  <ec-dialog v-model="choosing" size="md" title="New effect" close-label="Close">
    <section v-for="(name, attr) in FX_KINDS" :key="attr" class="shapes">
      <h3>{{ name }}</h3>
      <div>
        <button v-for="(fx, shape) in shapesOf(attr)" :key="shape" type="button" class="key" @click="make(shape)"><q-icon :name="fx.icon" size="20px" />{{ fx.name }}</button>
      </div>
    </section>
  </ec-dialog>
</template>

<script setup>
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import { FX, FX_KINDS } from '../engine/effects.js';
import { choosing, presetOf, run, state } from '../useConsole.js';

const shapesOf = (attr) => Object.fromEntries(Object.entries(FX).filter(([, fx]) => fx.attr === attr));
function make(shape) {
  run('newEffect', { shape });
  choosing.value = false;
  presetOf.value = state.show.presets.at(-1).id;
}
</script>
