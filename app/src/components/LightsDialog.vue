<template>
  <ec-dialog v-model="lightsOpen" title="Lights" :close-label="'Close'" size="sm">
    <div v-if="!hosted" class="form">
      <p>This is the version to click around in. It can’t reach any lights.</p>
      <p>The console program for Mac and Windows sends DMX over the network, as sACN or Art-Net.</p>
    </div>
    <p v-else-if="link === 'lost' || !lights" class="problem" role="alert">The engine does not answer. The lights stay as they are while it runs.</p>
    <div v-else class="form">
      <q-select v-model="set.protocol" outlined dense emit-value map-options label="Send DMX as" :options="PROTOCOLS" @update:model-value="apply" />
      <template v-if="set.protocol !== 'off'">
        <q-select v-model="set.network" outlined dense emit-value map-options label="Network" :options="networks" @update:model-value="apply" />
        <q-input v-model.trim="set.target" outlined dense clearable label="Only to this address" :hint="set.protocol === 'sacn' ? 'Leave it empty to send to every node (multicast)' : 'Leave it empty to send to the whole network (broadcast)'" :error="badTarget" error-message="An address looks like 192.168.1.50" @change="apply" @clear="apply" />
      </template>
      <p v-if="lights.problem" class="problem" role="alert">{{ lights.problem }}</p>
      <p v-else class="note" role="status">{{ text }}</p>
      <p v-if="set.protocol === 'artnet'" class="note">Universe 1 in the patch is Art-Net universe 0.</p>
    </div>
  </ec-dialog>
</template>

<script setup>
import { computed, reactive, watch } from 'vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import { hosted, lights, link, setLights } from '../link.js';
import { lightsOpen } from '../useConsole.js';

const PROTOCOLS = [{ value: 'off', label: 'Off' }, { value: 'sacn', label: 'sACN' }, { value: 'artnet', label: 'Art-Net' }];
const set = reactive({ protocol: 'off', network: '', target: '' });
watch([lightsOpen, () => !!lights.value], () => {
  const { protocol = 'off', network = '', target = '' } = lights.value ?? {};
  Object.assign(set, { protocol, network, target });
}, { immediate: true });

const networks = computed(() => (lights.value?.networks ?? []).map(({ address, name }) => ({ value: address, label: address === '127.0.0.1' ? 'This computer only' : `${name}, ${address}` })));
const badTarget = computed(() => !!set.target && !/^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(set.target));
function apply() {
  // Take the first real network, so choosing a protocol is enough
  if (set.protocol !== 'off' && !set.network) set.network = networks.value.find((n) => n.value !== '127.0.0.1')?.value ?? '127.0.0.1';
  if (!badTarget.value) setLights({ protocol: set.protocol, network: set.network, target: set.target ?? '' });
}
const text = computed(() => {
  const { protocol, universes, rate } = lights.value;
  if (!protocol || protocol === 'off') return 'Nothing is sent.';
  if (!universes) return 'No fixture has an address yet, so there is nothing to send.';
  return `Sending ${universes} universe${universes > 1 ? 's' : ''}, ${rate} times a second.`;
});
</script>
