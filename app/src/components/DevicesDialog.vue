<template>
  <ec-dialog v-model="devicesOpen" title="Other devices" close-label="Close" size="sm">
    <div v-if="!hosted" class="form">
      <p>This is the version to click around in. In the program for Mac and Windows, a phone, an iPad or another computer can show the console and control it, and Companion can put its keys on a Stream Deck.</p>
    </div>
    <p v-else-if="link === 'lost' || !remote" class="problem" role="alert">The engine does not answer. The lights stay as they are while it runs.</p>
    <div v-else class="form">
      <q-toggle :model-value="remote.on" label="Allow other devices" @update:model-value="allow" />
      <template v-if="remote.on">
        <q-select outlined dense emit-value map-options label="On this network" :model-value="remote.address || remote.network?.address" :options="networks" @update:model-value="choose" />
        <p v-if="remote.problem" class="problem" role="alert">{{ remote.problem }}</p>
        <p v-if="alone" class="note">Only programs on this computer get in, such as Companion. For a phone or another computer, choose a network.</p>
        <p v-else class="note">Anyone on this network can see what is sent, because it is not encrypted. Use the network of the lights, not one for guests. This computer may ask if the console may accept connections: allow it.</p>

        <section v-if="remote.pair" class="pairing" aria-label="A new device">
          <svg v-if="!alone" :viewBox="`0 0 ${qr.size} ${qr.size}`" role="img" aria-label="Code to scan with the camera of the device"><rect :width="qr.size" :height="qr.size" fill="#fff" /><path :d="qr.path" fill="#000" /></svg>
          <div>
            <template v-if="alone">
              <p>In Companion, add StageWire Console with the address</p>
              <p class="pairing__address">{{ HERE }}</p>
              <p>and the code</p>
            </template>
            <template v-else>
              <p>Scan this with the camera, or open</p>
              <p class="pairing__address">{{ address }}</p>
              <p>and type</p>
            </template>
            <p class="pairing__code">{{ remote.pair.code.slice(0, 3) }} {{ remote.pair.code.slice(3) }}</p>
            <p class="note">{{ LEVELS[remote.pair.level] }}. The code works once, for {{ left }}.<template v-if="!alone"> For Companion, type {{ remote.address }} and the code in its settings.</template></p>
          </div>
          <q-btn no-caps flat color="primary" label="Cancel" @click="ask('remote', { do: 'stopPair' })" />
        </section>
        <template v-else>
          <p v-if="remote.result" class="note" role="status">{{ remote.result }}.</p>
          <div class="form__buttons form__buttons--start">
            <q-btn no-caps color="primary" icon="add" label="Add a device" :disable="!remote.address" @click="add" />
            <q-btn-toggle v-model="level" no-caps unelevated toggle-color="secondary" :options="Object.entries(LEVELS).map(([value, label]) => ({ value, label }))" aria-label="What it may do" />
          </div>
        </template>
      </template>

      <template v-if="remote.devices.length">
        <h3>Devices</h3>
        <ul class="devices">
          <li v-for="d in remote.devices" :key="d.id">
            <div>
              <button type="button" :aria-label="`Rename ${d.name}`" @click="rename(d)">{{ d.name }}</button>
              <small :class="{ 'is-here': d.here }">{{ d.here ? 'Connected' : seen(d.seen) }}</small>
            </div>
            <q-select outlined dense emit-value map-options :aria-label="`What ${d.name} may do`" :model-value="d.level" :options="Object.entries(LEVELS).map(([value, label]) => ({ value, label }))" @update:model-value="(to) => ask('remote', { do: 'device', id: d.id, level: to })" />
            <q-btn flat round icon="delete_outline" :aria-label="`Remove ${d.name}`" @click="confirmDelete(d.name, () => ask('remote', { do: 'remove', id: d.id }), 'It is disconnected at once, and needs a new code to come back.')" />
          </li>
        </ul>
      </template>
    </div>
  </ec-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { encode } from 'uqr';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import { ask, hosted, lights, link, remote } from '../link.js';
import { ask as askText, confirmDelete, devicesOpen } from '../useConsole.js';

const LEVELS = { full: 'Full control', playback: 'Playback only' };
const level = ref('full');
const HERE = '127.0.0.1';
const networks = computed(() => [...(lights.value?.networks ?? []).filter((n) => n.address !== HERE).map(({ address: value, name }) => ({ value, label: `${name}, ${value}` })), { value: HERE, label: 'Only this computer, for Companion' }]);
const alone = computed(() => remote.value?.address === HERE);
const set = (changes) => ask('remote', { do: 'set', ...changes });
const named = (value) => (value === HERE ? { address: HERE, name: 'this computer' } : (lights.value?.networks ?? []).find((n) => n.address === value));
const choose = (value) => set({ network: named(value) });
// The network of the lights is the likely one
function allow(on) {
  const network = remote.value.network ?? named(networks.value.find((n) => n.value === lights.value?.network)?.value ?? networks.value[0]?.value);
  set({ on, network });
}
const add = () => ask('remote', { do: 'pair', level: level.value });
const rename = (d) => askText('Rename the device', 'Name', d.name, (name) => ask('remote', { do: 'device', id: d.id, name }));

const address = computed(() => `http://${remote.value.address}:${location.port}`);
const qr = computed(() => {
  const { data, size } = encode(`${address.value}/#pair=${remote.value.pair.code}`, { border: 3 });
  return { size, path: data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('') };
});

// The engine tells how long the code works when it makes it, and this counts down
const until = ref(0);
const now = ref(performance.now());
const clock = setInterval(() => { now.value = performance.now(); }, 1000);
onBeforeUnmount(() => clearInterval(clock));
watch(() => remote.value?.pair, (pair) => {
  now.value = performance.now();
  until.value = now.value + (pair?.left ?? 0) * 1000;
}, { immediate: true });
const left = computed(() => {
  const seconds = Math.max(0, Math.round((until.value - now.value) / 1000));
  return seconds > 60 ? `${Math.ceil(seconds / 60)} more minutes` : `${seconds} more seconds`;
});
// A code nobody looks at has no use
watch(devicesOpen, (open) => { if (!open && remote.value?.pair) ask('remote', { do: 'stopPair' }); });

const seen = (at) => (at ? `Last here ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(at)}` : '');
</script>
