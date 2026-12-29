<template>
  <ec-dialog v-model="stagewireOpen" title="StageWire" close-label="Close" size="md">
    <div v-if="!hosted" class="form">
      <p>This is the version to click around in. It can’t reach StageWire.</p>
      <p>The console program for Mac and Windows brings in the rig and the trusses of a StageWire job, and lights up its 3D view.</p>
    </div>
    <p v-else-if="link === 'lost' || !stagewire" class="problem" role="alert">The engine does not answer.</p>

    <div v-else-if="stagewire.step === 'waiting'" class="form">
      <p>Open StageWire, check that it shows this code, and choose Allow.</p>
      <p class="sw__code" aria-label="Code">{{ stagewire.code }}</p>
      <div class="form__buttons form__buttons--start">
        <q-btn no-caps unelevated color="primary" icon="open_in_new" label="Open StageWire" :href="stagewire.link" target="_blank" rel="noopener" />
        <q-btn no-caps flat label="Cancel" @click="askStagewire('cancel')" />
      </div>
      <p class="note" role="status">Waiting for you to allow it. On another device, open {{ stagewire.link }}</p>
    </div>

    <form v-else-if="stagewire.step !== 'on'" class="form" @submit.prevent="askStagewire('connect', { address })">
      <p>Bring in the rig and the trusses of a job, and light up StageWire’s 3D view from here. The console works without it too.</p>
      <q-input v-model="address" outlined dense label="Address of StageWire" hint="The one you open it on in the browser" autocomplete="url" />
      <p v-if="stagewire.problem" class="problem" role="alert">{{ stagewire.problem }}</p>
      <div class="form__buttons form__buttons--start">
        <q-btn type="submit" no-caps unelevated color="primary" label="Connect" :loading="stagewire.step === 'asking'" :disable="!address.trim()" />
      </div>
    </form>

    <div v-else class="form">
      <ec-select
        outlined dense label="Job" :model-value="job?.id ?? null" :options="options" :loading="searching" :empty-label="searching ? 'Searching…' : 'No job fits that'"
        remote hint="Search by title, venue or Stockwire id" @search="askJobs"
        @update:model-value="choose"
      />
      <p v-if="trouble" class="problem" role="alert">{{ trouble }}</p>
      <template v-if="job">
        <section v-if="plan && news" class="own" aria-label="What is new">
          <h3>{{ first ? 'In this job' : 'Changed in StageWire' }}</h3>
          <ul class="sw__news"><li v-for="line in lines" :key="line">{{ line }}</li></ul>
          <p v-if="blank" class="note">StageWire doesn’t know what the channels of {{ blank === 1 ? 'one fixture do' : `${blank} fixtures do` }}. Choose the type in Patch afterwards.</p>
          <q-checkbox v-if="extra" v-model="remove" dense :label="extra" />
          <p v-if="!first" class="note">Fixture numbers, looks and cues stay as they are, and so does what you changed here yourself.</p>
          <div class="form__buttons form__buttons--start">
            <q-btn no-caps unelevated color="primary" icon="download" :label="first ? 'Bring in the rig' : 'Take the changes'" @click="take" />
          </div>
        </section>
        <template v-else-if="plan">
          <p role="status"><q-icon name="check_circle" color="positive" size="20px" /> {{ rig.fixtures.length ? 'The rig here is the same as in StageWire.' : 'There are no fixtures in this job yet. They come here when somebody adds them in StageWire.' }}</p>
          <template v-if="extra && !first">
            <p class="note">{{ left }}</p>
            <div class="form__buttons form__buttons--start"><q-btn no-caps flat color="negative" label="Remove them" @click="confirmDelete('them', () => run('takeRig', { rig, remove: true }), 'They also go out of the looks and cues. You can undo this.')" /></div>
          </template>
        </template>
        <p v-else-if="!trouble" class="note" role="status">Reading the job…</p>
        <p class="note" role="status">{{ light }}</p>
      </template>
      <footer class="sw__who">
        <span>Connected to {{ stagewire.address.replace(/^https?:\/\//, '') }} as {{ stagewire.who }}</span>
        <q-btn no-caps flat dense label="Sign out" @click="askStagewire('signOut')" />
      </footer>
    </div>
  </ec-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import EcSelect from '@sj-tech-sweden/ui/vue/EcSelect.vue';
import { askStagewire, hosted, link, stagewire } from '../link.js';
import { askJobs, askRig, blank, connected, first, job, jobs, news, plan, rig, searched, searching, trouble } from '../useStagewire.js';
import { confirmDelete, run, say, stagewireOpen } from '../useConsole.js';

const address = ref('');
const remove = ref(false);
watch([stagewireOpen, connected], ([open, on]) => {
  if (!open) return;
  address.value ||= stagewire.value?.address ?? '';
  if (!on) return;
  askJobs();
  askRig();
}, { immediate: true });
watch(() => job.value?.id, () => stagewireOpen.value && askJobs()); // the whole list again, with this one in it

const day = (text) => (text ? new Date(text).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const options = computed(() => {
  const list = (jobs.value ?? []).map((j) => ({ value: j.id, label: j.title, caption: [day(j.start_date ?? j.event_date), j.venue_name, j.stockwire_job_id && `Stockwire ${j.stockwire_job_id}`].filter(Boolean).join(', ') }));
  // the job of this show, also when it is an old one: the field shows its name
  if (!searched.value && job.value && !list.some((o) => o.value === job.value.id)) list.unshift({ value: job.value.id, label: job.value.title });
  return list;
});
function choose(id) {
  const next = options.value.find((o) => o.value === id);
  if (next && id !== job.value?.id) run('stagewireJob', { job: { id, title: next.label } });
}

const some = (count, what) => `${count} ${what}${count === 1 ? '' : what.endsWith('s') ? 'es' : 's'}`;
const NAMES = { name: 'name', address: 'address', type: 'type or mode', spot: 'place' };
const lines = computed(() => {
  const { add, change, trusses } = plan.value;
  const out = [];
  if (add.length) out.push(some(add.length, first.value ? 'fixture' : 'new fixture'));
  const linked = change.filter((c) => c.what.includes('link')).length;
  if (linked) out.push(`${some(linked, 'fixture')} that ${linked === 1 ? 'is' : 'are'} patched here already, on the same address`);
  for (const [key, name] of Object.entries(NAMES)) {
    const ids = change.filter((c) => !c.what.includes('link') && c.what.includes(key)).map((c) => c.id);
    if (ids.length) out.push(`New ${name} for fixture ${ids.length > 8 ? `${ids.slice(0, 8).join(', ')} and ${ids.length - 8} more` : ids.join(', ')}`);
  }
  if (trusses.add.length) out.push(`${some(trusses.add.length, first.value ? 'truss' : 'new truss')}: ${trusses.add.map((t) => t.name).join(', ')}`);
  if (trusses.change.length) out.push(`${some(trusses.change.length, 'changed truss')}: ${trusses.change.map((c) => c.from.name).join(', ')}`);
  return out;
});
const count = computed(() => plan.value?.extra.length ?? 0);
const extra = computed(() => (count.value ? `Also remove the ${count.value === 1 ? 'one fixture' : `${count.value} fixtures`} here that ${count.value === 1 ? 'is' : 'are'} not in the job` : ''));
const left = computed(() => (count.value === 1 ? 'One fixture here is not in the job.' : `${count.value} fixtures here are not in the job.`));

function take() {
  if (!run('takeRig', { rig: rig.value, remove: remove.value })) return;
  remove.value = false;
  say(`The rig of "${job.value.title}" is here. Undo brings the old one back.`);
}
const light = computed(() => {
  const { editor, live, seen } = stagewire.value;
  if (!editor) return 'Your StageWire account can only look, so the 3D view there can’t be lit from here.';
  if (!live) return 'Not connected to the job right now. It tries again by itself.';
  return seen ? 'Somebody is looking at your light in StageWire’s 3D view right now.' : 'Turn on Live light in StageWire’s 3D view to see your light there.';
});
</script>
