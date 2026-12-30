<template>
  <pair-screen v-if="door.step !== 'in'" />
  <q-layout v-else view="hHh lpr fFf" class="console" :class="{ 'is-armed': armed, 'is-deleting': armed === 'delete', 'is-carrying': ['move', 'copy'].includes(armed), 'is-cut-off': cutOff, 'is-blind': state.blind && !only, 'is-locked': state.locked }">
    <ec-header title="Console" :logo="logo">
      <template #title>
        <ec-status-chip class="chip-show" :label="state.show.name" tone="info" />
        <button type="button" class="chip-lights" aria-haspopup="dialog" @click="lightsOpen = true"><ec-status-chip :label="lightsText.label" :tone="lightsText.tone" /></button>
      </template>
      <button v-if="unsaved" type="button" class="chip-lights" title="The show can't be saved on this computer. Tap to keep it in a file" @click="saveFile"><ec-status-chip label="Show not saved" tone="danger" /></button>
      <button v-if="wide && state.highlight" type="button" class="chip-lights" title="Turn highlight off" @click="run('highlight', { on: false })"><ec-status-chip label="Highlight on" tone="warning" /></button>
      <button v-if="wide && parkedCount" type="button" class="chip-lights" aria-haspopup="dialog" title="Parked fixtures don't follow the console" @click="parkOpen = true"><ec-status-chip :label="`${parkedCount} parked`" tone="warning" /></button>
      <button v-if="news && !first" type="button" class="chip-lights" aria-haspopup="dialog" @click="stagewireOpen = true"><ec-status-chip label="Rig changed in StageWire" tone="warning" /></button>
      <button v-else-if="wide && waiting && !first" type="button" class="chip-lights" aria-haspopup="dialog" title="What you changed in the rig is not in StageWire yet" @click="stagewireOpen = true"><ec-status-chip label="Not in StageWire yet" tone="neutral" /></button>
      <button v-if="isUsed" type="button" class="chip-lights chip-time" aria-haspopup="dialog" :title="condition.text" @click="timecodeOpen = true"><ec-status-chip :label="timecode.armed ? label : `${label} disarmed`" :tone="condition.tone" /></button>
      <layout-tabs v-if="wide && !only" />
      <q-btn v-if="wide && !only" flat dense no-caps class="patch-button" icon="cable" label="Patch" @click="patching = true" />
      <lock-key v-if="!only" />
      <q-btn flat dense no-caps class="bpm" aria-label="Tap tempo" @click="run('tap')">
        <q-icon name="touch_app" size="20px" /><b>{{ state.bpm }}</b><span class="gt-xs">BPM</span>
      </q-btn>
      <q-btn flat dense round icon="more_vert" aria-label="More">
        <q-badge v-if="newer" floating rounded color="primary" />
        <q-menu>
          <q-list style="min-width: 220px">
            <ec-theme-options :model-value="theme" :labels="{ light: 'Light', dark: 'Dark', auto: 'Auto' }" @update:model-value="setTheme" />
            <template v-if="outside">
              <q-separator />
              <q-item v-close-popup clickable @click="disconnect"><q-item-section>Disconnect this device<q-item-label caption>{{ door.name }}, {{ only ? 'playback only' : 'full control' }}</q-item-label></q-item-section></q-item>
            </template>
            <template v-if="!only">
            <q-separator />
            <template v-if="canOpen && wide">
              <q-item v-close-popup clickable @click="openAnother"><q-item-section>Open another window</q-item-section></q-item>
              <q-separator />
            </template>
            <q-item v-close-popup clickable @click="lightsOpen = true"><q-item-section>Lights and DMX</q-item-section></q-item>
            <q-item v-close-popup clickable @click="patching = true"><q-item-section>Patch</q-item-section></q-item>
            <q-item v-close-popup clickable @click="fixturesOpen = true"><q-item-section>My fixtures</q-item-section></q-item>
            <q-item v-close-popup clickable @click="staging = true"><q-item-section>Stage and trusses</q-item-section></q-item>
            <q-item v-close-popup clickable @click="stagewireOpen = true"><q-item-section>StageWire</q-item-section></q-item>
            <q-item v-close-popup clickable @click="timecodeOpen = true"><q-item-section>Timecode</q-item-section></q-item>
            <q-item v-close-popup clickable @click="midiOpen = true"><q-item-section>MIDI controllers</q-item-section></q-item>
            <q-item v-if="!outside" v-close-popup clickable @click="devicesOpen = true"><q-item-section>Other devices</q-item-section></q-item>
            <q-separator />
            <q-item v-close-popup clickable @click="newShow"><q-item-section>New show</q-item-section></q-item>
            <q-item v-close-popup clickable @click="file.click()"><q-item-section>Open a show file</q-item-section></q-item>
            <q-item v-if="earlierShows.length" v-close-popup clickable @click="earlierOpen = true"><q-item-section>Earlier shows</q-item-section></q-item>
            <q-item v-if="canSave" v-close-popup clickable @click="saveFile"><q-item-section>Save to a file</q-item-section></q-item>
            <q-item v-close-popup clickable @click="renameShow"><q-item-section>Rename the show</q-item-section></q-item>
            <q-item v-close-popup clickable @click="resetShow"><q-item-section>Load the demo show</q-item-section></q-item>
            </template>
            <q-separator />
            <q-item v-if="newer" v-close-popup clickable tag="a" :href="DOWNLOAD" target="_blank" rel="noopener"><q-item-section>Version {{ newer }} is out<q-item-label caption>Opens the download page</q-item-label></q-item-section></q-item>
            <q-item dense><q-item-section><q-item-label caption>Version {{ version }}{{ build && `, build ${build}` }}</q-item-label></q-item-section></q-item>
          </q-list>
        </q-menu>
      </q-btn>
    </ec-header>

    <q-page-container>
      <p v-if="cutOff" class="cut-off" role="alert"><q-icon name="wifi_off" size="22px" /><span><b>No connection to the console.</b> The lights stay as they are. Trying again.</span></p>
      <blind-bar v-if="!only" />
      <q-page v-if="only" class="desk desk--playback">
        <executor-bar />
        <key-window />
      </q-page>
      <q-page v-else-if="wide" class="desk">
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
        <key-window class="desk__keys" :class="{ 'is-away': section !== 'buttons' }" />
      </q-page>
    </q-page-container>

    <input ref="file" type="file" accept=".json,application/json" hidden aria-label="Show file" @change="chosen">
    <patch-dialog />
    <fixtures-dialog v-if="fixturesOpen" />
    <type-dialog v-if="draft" />
    <stage-setup />
    <lights-dialog />
    <park-dialog />
    <earlier-dialog />
    <midi-dialog />
    <devices-dialog v-if="!outside" />
    <stagewire-dialog />
    <timecode-dialog />
    <store-dialog />
    <cue-list-dialog />
    <exec-dialog />
    <preset-panel />
    <group-panel />
    <new-effect-dialog />
    <new-preset-dialog />
  </q-layout>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { ClosePopup as vClosePopup, useQuasar } from 'quasar';
import EcHeader from '@sj-tech-sweden/ui/vue/EcHeader.vue';
import EcStatusChip from '@sj-tech-sweden/ui/vue/EcStatusChip.vue';
import EcThemeOptions from '@sj-tech-sweden/ui/vue/EcThemeOptions.vue';
import logo from '@sj-tech-sweden/ui/assets/logo-mark.svg';
import BlindBar from './components/BlindBar.vue';
import LockKey from './components/LockKey.vue';
import KeyWindow from './components/KeyWindow.vue';
import StageSetup from './components/StageSetup.vue';
import StagePanel from './components/StagePanel.vue';
import GroupPool from './components/GroupPool.vue';
import PresetPool from './components/PresetPool.vue';
import CommandBar from './components/CommandBar.vue';
import EncoderBar from './components/EncoderBar.vue';
import ExecutorBar from './components/ExecutorBar.vue';
import LayoutBar from './components/LayoutBar.vue';
import LayoutNode from './components/LayoutNode.vue';
import LayoutTabs from './components/LayoutTabs.vue';
import PatchDialog from './components/PatchDialog.vue';
import FixturesDialog from './components/FixturesDialog.vue';
import TypeDialog from './components/TypeDialog.vue';
import { draft } from './useTypes.js';
import LightsDialog from './components/LightsDialog.vue';
import EarlierDialog from './components/EarlierDialog.vue';
import ParkDialog from './components/ParkDialog.vue';
import MidiDialog from './components/MidiDialog.vue';
import DevicesDialog from './components/DevicesDialog.vue';
import PairScreen from './components/PairScreen.vue';
import StagewireDialog from './components/StagewireDialog.vue';
import TimecodeDialog from './components/TimecodeDialog.vue';
import StoreDialog from './components/StoreDialog.vue';
import ExecDialog from './components/ExecDialog.vue';
import NewEffectDialog from './components/NewEffectDialog.vue';
import NewPresetDialog from './components/NewPresetDialog.vue';
import GroupPanel from './components/GroupPanel.vue';
import PresetPanel from './components/PresetPanel.vue';
import CueListDialog from './components/CueListDialog.vue';
import { listen, unlisten } from './keyboard.js';
import { editing, hasTabs, layout } from './useLayouts.js';
import { canOpen, openAnother, share } from './windows.js';
import { countParked } from './engine/park.js';
import { door, earlierShows, forget, level, lights, link, outside } from './link.js';
import { first, news, waiting } from './useStagewire.js';
import { build, DOWNLOAD, newer, version } from './useVersion.js';
import { condition, isUsed, label, timecode, timecodeOpen } from './useTimecode.js';
import { armed, confirmDelete, devicesOpen, earlierOpen, fixturesOpen, lightsOpen, midiOpen, newShow, openFile, parkOpen, patching, renameShow, resetShow, run, saveFile, stagewireOpen, staging, state, type } from './useConsole.js';

const $q = useQuasar();
const parkedCount = computed(() => countParked(state.show));
const lightsText = computed(() => {
  if (link.value === 'none') return { label: 'No lights connected', tone: 'neutral' };
  if (link.value === 'lost') return { label: 'Engine not answering', tone: 'danger' };
  const { protocol, problem, universes } = lights.value ?? {};
  if (problem) return { label: 'Lights: problem', tone: 'danger' };
  const name = { sacn: 'sACN', artnet: 'Art-Net' }[protocol];
  return name ? { label: `${name}, ${universes} universe${universes === 1 ? '' : 's'}`, tone: universes ? 'success' : 'warning' } : { label: 'Lights off', tone: 'warning' };
});
const only = computed(() => level.value === 'playback');
// Only on another device, where a lost connection is an ordinary thing
const cutOff = computed(() => outside && link.value === 'lost');
const unsaved = computed(() => link.value === 'on' && !!lights.value?.unsaved);
const disconnect = () => confirmDelete(door.value.name, forget, 'It needs a new code to come back.');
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
  { id: 'buttons', name: 'Buttons', icon: 'grid_view' },
];
const section = ref('presets');
// The encoders follow the kind of preset in view, also when the presets are in another window
share('type', type, () => wide.value && !hasTabs());

const file = ref(null);
const canSave = !window.claude; // a page on claude.ai can't hand out files
function chosen(event) {
  const [picked] = event.target.files;
  event.target.value = ''; // the same file can be opened again
  if (picked) openFile(picked);
}

onMounted(listen);
onBeforeUnmount(unlisten);
</script>
