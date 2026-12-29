<template>
  <ec-dialog v-model="midiOpen" title="MIDI controllers" close-label="Close" size="md">
    <div v-if="!hosted" class="form">
      <p>This is the version to click around in. It can’t reach any controllers.</p>
      <p>The console program for Mac and Windows works with MIDI faders, knobs and buttons. The X-Touch Compact is set up already.</p>
    </div>
    <p v-else-if="link === 'lost'" class="problem" role="alert">The engine does not answer.</p>
    <ec-empty-state v-else-if="!midi.length" icon="tune" title="No controller found" text="Plug one in. It shows up here by itself." />
    <div v-else class="form midi">
      <section v-for="d in midi" :key="d.name" class="form midi__device" :aria-label="d.name">
        <header class="midi__head">
          <h3>{{ d.name }}</h3>
          <ec-status-chip :label="!d.there ? 'Not plugged in' : d.busy ? 'Taken' : d.on ? 'On' : 'Off'" :tone="!d.there || d.busy ? 'warning' : d.on ? 'success' : 'neutral'" />
          <q-toggle :model-value="d.on" :label="d.on ? 'In use' : 'Use it'" @update:model-value="(on) => set(d, { on })" />
        </header>
        <p v-if="d.busy" class="problem" role="alert">Another program is using it. Close that one, and it works here a moment later.</p>
        <template v-if="d.on">
          <div v-if="pickedOf(d)" class="midi__one form">
            <b role="status">{{ controlName(d.name, pickedOf(d)) }}</b>
            <q-select outlined dense emit-value map-options label="What it does" :model-value="actionOf(d)?.do ?? ''" :options="choices(d)" @update:model-value="(what) => assign(d, what ? fresh(what) : null)" />
            <div v-if="actionOf(d) && more(d)" class="form__row">
              <q-select v-if="['strip', 'button'].includes(more(d))" outlined dense emit-value map-options label="Which fader on the page" :model-value="actionOf(d).strip" :options="numbers(8)" @update:model-value="(strip) => change(d, { strip })" />
              <q-select v-if="more(d) === 'button'" outlined dense emit-value map-options label="Which button" :model-value="actionOf(d).button" :options="numbers(MOST_BUTTONS)" @update:model-value="(button) => change(d, { button })" />
              <q-select v-if="more(d) === 'key'" outlined dense emit-value map-options label="Which one on the page" :model-value="actionOf(d).no" :options="numbers(KEYS_ON_PAGE, 1)" @update:model-value="(no) => change(d, { no })" />
              <q-select v-if="more(d) === 'attr'" outlined dense emit-value map-options label="Which value" :model-value="actionOf(d).attr" :options="Object.entries(ATTRS).map(([value, a]) => ({ value, label: a.name }))" @update:model-value="(attr) => change(d, { attr })" />
              <q-select v-if="more(d) === 'group'" outlined dense emit-value map-options label="Which group" :model-value="actionOf(d).no" :options="state.show.groups.map((g) => ({ value: g.id, label: `${g.id} ${g.name}` }))" @update:model-value="(no) => change(d, { no })" />
              <template v-if="more(d) === 'layout'">
                <q-select outlined dense emit-value map-options label="Which layout" :model-value="actionOf(d).no" :options="layouts.map((l, i) => ({ value: i + 1, label: `${i + 1} ${l.name}` }))" @update:model-value="(no) => change(d, { no })" />
                <q-select outlined dense emit-value map-options label="In which window" :model-value="actionOf(d).window" :options="numbers(MOST_WINDOWS, 1)" @update:model-value="(window) => change(d, { window })" />
              </template>
              <template v-if="more(d) === 'preset'">
                <q-select outlined dense emit-value map-options label="Which pool" :model-value="actionOf(d).type" :options="TYPES.map((t) => ({ value: t.id, label: t.name }))" @update:model-value="(type) => change(d, { type, no: 1 })" />
                <q-select outlined dense emit-value map-options label="Which one" :model-value="actionOf(d).no" :options="state.show.presets.filter((p) => p.type === actionOf(d).type).map((p, i) => ({ value: i + 1, label: `${i + 1} ${p.name}` }))" @update:model-value="(no) => change(d, { no })" />
              </template>
            </div>
            <q-select v-if="ACTIONS[actionOf(d)?.do]?.place" outlined dense emit-value map-options label="What kind of control it is" :model-value="actionOf(d).way ?? 'place'" :options="Object.entries(WAYS).map(([value, label]) => ({ value, label }))" @update:model-value="(way) => change(d, { way })" />
          </div>
          <p v-else class="note">Move a fader, turn a knob or press a button to choose what it does. It keeps working while this window is open.</p>
          <details>
            <summary>Everything it does ({{ Object.keys(d.map).length }})</summary>
            <ul class="midi__all">
              <li v-for="(action, key) in d.map" :key="key"><button type="button" @click="picked = { name: d.name, key }"><span>{{ controlName(d.name, key) }}</span><span>{{ actionName(state.show, action) }}</span></button></li>
            </ul>
          </details>
          <q-toggle :model-value="d.motors" label="It has motor faders" @update:model-value="(motors) => set(d, { motors })" />
          <p v-if="!d.motors" class="note">A fader that stands somewhere else takes over when it passes the level on the screen.</p>
          <template v-if="d.known">
            <q-select outlined dense emit-value map-options label="MIDI channel of its lights and motors" hint="The “global channel” in Behringer’s X-Touch Editor. Try another one if nothing lights up or moves." :model-value="d.channel" :options="numbers(16, 1)" @update:model-value="(channel) => set(d, { channel })" />
          </template>
        </template>
        <div class="form__buttons form__buttons--start">
          <q-btn v-if="d.on && !d.standard" flat no-caps color="primary" @click="standard(d)">{{ d.known ? 'Back to the standard setup' : 'Empty its setup' }}</q-btn>
          <q-btn v-if="!d.there" flat no-caps color="negative" @click="set(d, { forget: true })">Forget it</q-btn>
        </div>
      </section>
    </div>
  </ec-dialog>
</template>

<script setup>
import { ref, watch } from 'vue';
import { Dialog } from 'quasar';
import EcConfirmDialog from '@sj-tech-sweden/ui/vue/EcConfirmDialog.vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import EcEmptyState from '@sj-tech-sweden/ui/vue/EcEmptyState.vue';
import EcStatusChip from '@sj-tech-sweden/ui/vue/EcStatusChip.vue';
import { ACTIONS, actionName, canPlace, controlName, MOST_WINDOWS, WAYS } from '../engine/controls.js';
import { MOST_BUTTONS } from '../engine/desk.js';
import { KEYS_ON_PAGE } from '../engine/engine.js';
import { ATTRS, TYPES } from '../engine/rig.js';
import { hosted, link, midi, moved, setMidi } from '../link.js';
import { midiOpen, state } from '../useConsole.js';
import { layouts } from '../useLayouts.js';

const picked = ref(null); // { name, key }: the control that was moved, or picked from the list
watch(moved, (control) => { if (midiOpen.value) picked.value = control; });
watch(midiOpen, () => { picked.value = null; });

const pickedOf = (d) => (picked.value?.name === d.name ? picked.value.key : null);
const actionOf = (d) => d.map[pickedOf(d)];
const more = (d) => ACTIONS[actionOf(d).do].with;
const numbers = (count, from = 0) => Array.from({ length: count }, (_, i) => ({ value: i + from, label: `${i + 1}` }));
const choices = (d) => [{ value: '', label: 'Nothing' }, ...Object.entries(ACTIONS).filter(([, a]) => !a.place || canPlace(pickedOf(d))).map(([value, a]) => ({ value, label: a.name }))];
const fresh = (what) => ({ do: what, ...{ strip: { strip: 0 }, button: { strip: 0, button: 0 }, key: { no: 1 }, attr: { attr: 'dim' }, layout: { no: 1, window: 1 }, group: { no: state.show.groups[0]?.id ?? 1 }, preset: { type: 'look', no: 1 } }[ACTIONS[what].with] });

const set = (d, changes) => setMidi({ name: d.name, ...changes });
const assign = (d, action) => {
  const way = actionOf(d)?.way; // the control itself stays the same
  set(d, { key: pickedOf(d), action: action && way && ACTIONS[action.do].place ? { ...action, way } : action });
};
const change = (d, changes) => set(d, { key: pickedOf(d), action: { ...actionOf(d), ...changes } });
const standard = (d) => Dialog.create({
  component: EcConfirmDialog,
  componentProps: { title: d.known ? 'Go back to the standard setup?' : 'Empty its setup?', message: `What you chose for the controls of ${d.name} is lost.`, okLabel: d.known ? 'Go back' : 'Empty it', cancelLabel: 'Cancel', danger: true },
}).onOk(() => set(d, { standard: true }));
</script>
