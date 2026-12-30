<template>
  <ec-dialog v-model="fixturesOpen" title="My fixtures" close-label="Close" size="md">
    <div class="form">
      <p class="note">Fixtures you made yourself. They are kept on this computer, for every show.</p>
      <div class="form__buttons form__buttons--start">
        <q-btn no-caps color="primary" icon="add" label="Make a fixture" @click="newType('', undefined, 'own')" />
        <q-btn no-caps flat color="primary" icon="folder_open" label="Open a QLC+ fixture file" @click="file.click()" />
        <input ref="file" type="file" accept=".qxf" hidden @change="read" />
      </div>

      <ec-empty-state v-if="!ownFixtures.length" icon="lightbulb" title="None yet" text="A fixture you make or change in the patch comes here too." />
      <ul v-else class="fixtures">
        <li v-for="f in ownFixtures" :key="fixtureKey(f)">
          <button type="button" @click="editOwn(f)"><b>{{ typeName(f) }}</b><small>{{ modes(f) }}</small></button>
          <ec-status-chip v-if="shared" :label="WHERE[where(f)]" :tone="where(f) === 'same' ? 'success' : where(f) === 'other' ? 'warning' : 'neutral'" />
          <q-btn v-if="connected && where(f) !== 'same'" flat round icon="cloud_upload" :disable="!!asking || tooOld || !stagewire.editor" :aria-label="`Send ${typeName(f)} to StageWire`" @click="sendFixture(f)"><q-tooltip>Send to StageWire</q-tooltip></q-btn>
          <q-btn v-if="connected && where(f) === 'other'" flat round icon="cloud_download" :aria-label="`Get ${typeName(f)} from StageWire`" @click="getOther(f)"><q-tooltip>Get the one from StageWire</q-tooltip></q-btn>
          <q-btn v-if="canReset(f)" flat round icon="restart_alt" :aria-label="`Reset ${typeName(f)} to the library`" @click="resetType(f)"><q-tooltip>Reset to the library</q-tooltip></q-btn>
          <q-btn flat round icon="delete_outline" :aria-label="`Delete ${typeName(f)}`" @click="confirmDelete(typeName(f), () => removeOwn(f), 'Shows that use it keep it. You can’t undo this.')" />
        </li>
      </ul>

      <template v-if="inShow.length">
        <h3>Only in this show</h3>
        <ul class="fixtures">
          <li v-for="f in inShow" :key="fixtureKey(f)">
            <div><b>{{ typeName(f) }}</b><small>{{ modes(f) }}</small></div>
            <q-btn flat no-caps color="primary" label="Keep it here" @click="keepOwn(f)" />
          </li>
        </ul>
      </template>

      <h3>StageWire</h3>
      <template v-if="connected">
        <p v-if="trouble" class="problem" role="alert">{{ trouble }}</p>
        <p v-if="tooOld" class="note">This StageWire is too old to keep fixtures. Update StageWire first.</p>
        <p v-else-if="!stagewire.editor" class="note">Your StageWire account can only look, so it can’t send fixtures there.</p>
        <p v-else class="note">A fixture you send with <q-icon name="cloud_upload" size="18px" /> can be used in the planning of every job.</p>
        <template v-if="theirs.length">
          <p class="note">These are in StageWire and not here:</p>
          <ul class="fixtures">
            <li v-for="f in theirs" :key="f.id">
              <div><b>{{ typeName(f) }}</b><small>{{ modes(f) }}{{ f.by ? `. From ${f.by}` : '' }}</small></div>
              <q-btn flat no-caps color="primary" icon="cloud_download" label="Get it" @click="keepOwn(f)" />
            </li>
          </ul>
        </template>
      </template>
      <template v-else>
        <p class="note">Connect to StageWire to use your fixtures in the planning there, and to get the ones from others.</p>
        <q-btn class="form__left" flat no-caps color="primary" label="Connect to StageWire" @click="connect" />
      </template>
    </div>
  </ec-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import EcEmptyState from '@sj-tech-sweden/ui/vue/EcEmptyState.vue';
import EcStatusChip from '@sj-tech-sweden/ui/vue/EcStatusChip.vue';
import { fixtureKey } from '../engine/fixtures.js';
import { typeName } from '../engine/patch.js';
import { ownFixtures, stagewire } from '../link.js';
import { confirmDelete, confirmDo, fixturesOpen, stagewireOpen } from '../useConsole.js';
import { asking, askShared, connected, sendFixture, shared, tooOld, trouble } from '../useStagewire.js';
import { canReset, editOwn, keepOwn, newType, onlyInShow, openTypeFile, removeOwn, resetType } from '../useTypes.js';

const WHERE = { same: 'In StageWire', other: 'Differs from StageWire', none: 'Only here' };
watch([fixturesOpen, connected], ([open, on]) => { if (open && on) askShared(); }, { immediate: true });

const modes = ({ types }) => types.map((t) => [t.mode, `${t.channels.length} ch`].filter(Boolean).join(', ')).join(' · ');
const inShow = computed(onlyInShow);
const theirs = computed(() => (shared.value ?? []).filter((f) => !ownFixtures.value.some((mine) => fixtureKey(mine) === fixtureKey(f))));
const text = (f) => JSON.stringify([f.maker, f.model, f.types]);
const thereOf = (f) => shared.value?.find((one) => fixtureKey(one) === fixtureKey(f));
// They differ, and the one from StageWire is the right one
function getOther(f) {
  const there = thereOf(f);
  confirmDo(`Replace your ${f.model}?`, `You get the one from StageWire${there.by ? `, from ${there.by}` : ''}. Shows that use yours keep it. You can’t undo this.`, 'Replace', () => keepOwn(there));
}
function where(f) {
  const there = thereOf(f);
  return !there ? 'none' : text(there) === text(f) && (!f.weight || f.weight === there.weight) && (!f.power || f.power === there.power) ? 'same' : 'other';
}

const file = ref(null);
function read(event) {
  const [found] = event.target.files;
  event.target.value = '';
  if (found) openTypeFile(found, undefined, 'own');
}
function connect() {
  fixturesOpen.value = false;
  stagewireOpen.value = true;
}
</script>
