<template>
  <q-layout view="hHh lpr fFf" class="console" :class="{ 'is-armed': armed, 'is-deleting': armed === 'delete' }">
    <ec-header title="Console" :logo="logo">
      <template #title>
        <ec-status-chip class="chip-show" :label="state.show.name" tone="info" />
        <ec-status-chip label="No lights connected" tone="neutral" />
      </template>
      <layout-tabs v-if="wide" />
      <q-btn flat dense no-caps class="bpm" aria-label="Tap tempo" @click="run('tap')">
        <q-icon name="touch_app" size="20px" /><b>{{ state.bpm }}</b><span class="gt-xs">BPM</span>
      </q-btn>
      <q-btn flat dense round icon="more_vert" aria-label="More">
        <q-menu>
          <q-list style="min-width: 220px">
            <ec-theme-options :model-value="theme" :labels="{ light: 'Light', dark: 'Dark', auto: 'Auto' }" @update:model-value="setTheme" />
            <q-separator />
            <q-item v-close-popup clickable @click="resetShow"><q-item-section>Load the demo show</q-item-section></q-item>
          </q-list>
        </q-menu>
      </q-btn>
    </ec-header>

    <q-page-container>
      <q-page v-if="wide" class="desk">
        <layout-node :key="layout.id" :node="layout.root" class="desk__windows" />
        <layout-bar v-if="editing" />
        <command-bar v-else />
      </q-page>
      <q-page v-else class="desk desk--small">
        <nav class="sections" aria-label="Parts of the console">
          <button v-for="s in sections" :key="s.id" type="button" :aria-pressed="section === s.id" @click="section = s.id">
            <q-icon :name="s.icon" size="20px" />{{ s.name }}
          </button>
        </nav>
        <stage-panel class="desk__stage" />
        <group-pool class="desk__groups" :class="{ 'is-away': section !== 'groups' }" />
        <preset-pool class="desk__presets" :class="{ 'is-away': section !== 'presets' }" />
        <command-bar class="desk__command" />
        <encoder-bar class="desk__values" :class="{ 'is-away': section !== 'values' }" />
        <executor-bar class="desk__faders" :class="{ 'is-away': section !== 'faders' }" />
      </q-page>
    </q-page-container>

    <store-dialog />
    <cue-list-dialog />
  </q-layout>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { ClosePopup as vClosePopup, useQuasar } from 'quasar';
import EcHeader from '@sj-tech-sweden/ui/vue/EcHeader.vue';
import EcStatusChip from '@sj-tech-sweden/ui/vue/EcStatusChip.vue';
import EcThemeOptions from '@sj-tech-sweden/ui/vue/EcThemeOptions.vue';
import logo from '@sj-tech-sweden/ui/assets/logo-mark.svg';
import StagePanel from './components/StagePanel.vue';
import GroupPool from './components/GroupPool.vue';
import PresetPool from './components/PresetPool.vue';
import CommandBar from './components/CommandBar.vue';
import EncoderBar from './components/EncoderBar.vue';
import ExecutorBar from './components/ExecutorBar.vue';
import LayoutBar from './components/LayoutBar.vue';
import LayoutNode from './components/LayoutNode.vue';
import LayoutTabs from './components/LayoutTabs.vue';
import StoreDialog from './components/StoreDialog.vue';
import CueListDialog from './components/CueListDialog.vue';
import { cancel, editing, layout } from './useLayouts.js';
import { arm, armed, resetShow, run, state } from './useConsole.js';

const $q = useQuasar();
const theme = ref('dark');
function setTheme(mode) {
  theme.value = mode;
  $q.dark.set(mode === 'auto' ? 'auto' : mode === 'dark');
}

// Layouts need room. On a phone, or a tablet standing up, one part at a time stands under the stage.
const wide = computed(() => $q.screen.width >= 900);
const sections = [
  { id: 'groups', name: 'Groups', icon: 'select_all' },
  { id: 'presets', name: 'Presets', icon: 'palette' },
  { id: 'values', name: 'Values', icon: 'tune' },
  { id: 'faders', name: 'Faders', icon: 'equalizer' },
];
const section = ref('presets');

function onKey(event) {
  if (event.key !== 'Escape' || document.querySelector('.q-dialog, .q-menu')) return;
  if (editing.value) cancel();
  else if (armed.value) arm(armed.value);
  else run('clear');
}
onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>
