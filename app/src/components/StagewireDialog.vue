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
        <p v-if="outside.length" class="problem" role="alert">
          {{ outside.length === 1 ? 'One fixture has' : `${outside.length} fixtures have` }} too many channels for the address in StageWire, and no address here: {{ names(outside.map((f) => `${f.id} on ${f.sw.was.address}`)) }}.
        </p>
        <p v-if="misfits.sharing.length" class="problem" role="alert">
          These fixtures share channels now, with the addresses from StageWire: {{ names(misfits.sharing) }}.
        </p>
        <div v-if="misfits.moves.length" class="form__buttons form__buttons--start"><q-btn no-caps outline color="primary" label="Suggest new addresses" @click="suggest" /></div>
        <p v-else-if="outside.length || misfits.sharing.length" class="note">There is no free room for {{ outside.length + misfits.sharing.length === 1 ? 'it' : 'them' }}. Change the addresses in Patch.</p>
        <section v-if="plan && busy" class="form" aria-label="What is new">
          <template v-if="lines.length">
            <h3>{{ first ? 'In this job' : 'Changed in StageWire' }}</h3>
            <ul class="sw__news"><li v-for="line in lines" :key="line">{{ line }}</li></ul>
          </template>
          <p v-else-if="first" class="note">There are no fixtures in this job yet.</p>
          <p v-if="blank" class="note">StageWire doesn’t know what the channels of {{ blank === 1 ? 'one fixture do' : `${blank} fixtures do` }}. Choose the type in Patch afterwards.</p>

          <template v-if="changedHere.length">
            <h3>Changed here</h3>
            <ul class="sw__news"><li v-for="line in changedHere" :key="line">{{ line }}</li></ul>
          </template>
          <template v-if="asks.length">
            <h3>{{ linking ? 'Different here and in StageWire' : 'Changed in both places' }}</h3>
            <p class="note">Which one do you want to keep?</p>
            <div v-if="asks.length > 1" class="form__buttons form__buttons--start">
              <q-btn no-caps flat dense color="primary" label="All from here" @click="answerAll('here')" />
              <q-btn no-caps flat dense color="primary" label="All from StageWire" @click="answerAll('there')" />
            </div>
            <fieldset v-for="q in questionsOf" :key="q.key" class="sw__ask">
              <legend>{{ q.title }}</legend>
              <q-option-group v-model="answers[q.key]" dense :options="q.options" />
            </fieldset>
          </template>
          <template v-if="count">
            <h3>{{ count === 1 ? 'One fixture is only here' : `${count} fixtures are only here` }}</h3>
            <q-option-group v-model="others" dense :options="otherOptions" :aria-label="`What to do with ${count === 1 ? 'it' : 'them'}`" />
          </template>

          <q-checkbox v-if="editor && (changedHere.length || asks.length)" v-model="send" dense label="Send my changes to StageWire" />
          <p v-if="!editor && (changedHere.length || asks.length)" class="note">Your StageWire account can only look, so what you changed stays here.</p>
          <p v-if="!first" class="note">Fixture numbers, looks and cues stay as they are.</p>
          <div class="form__buttons form__buttons--start">
            <q-btn no-caps unelevated color="primary" :icon="label === 'Sync' ? 'sync' : incoming ? 'download' : 'upload'" :label="label" :disable="!ready || !!asking" :loading="asking === 'push'" @click="go" />
          </div>
        </section>
        <template v-else-if="plan">
          <p role="status"><q-icon name="check_circle" color="positive" size="20px" /> {{ rig.fixtures.length ? 'The rig here is the same as in StageWire.' : 'There are no fixtures in this job yet. They come here when somebody adds them in StageWire.' }}</p>
          <template v-if="alone.length">
            <p class="note">{{ alone.length === 1 ? 'One fixture is only here.' : `${alone.length} fixtures are only here.` }}</p>
            <div class="form__buttons form__buttons--start">
              <q-btn v-if="editor" no-caps flat color="primary" :label="`Send ${them} to StageWire`" :disable="!!asking" :loading="asking === 'push'" @click="sync({ others: 'send', also: alone, done: () => say('They are in StageWire now.') })" />
              <q-btn no-caps flat color="negative" :label="`Remove ${them}`" @click="confirmDelete(them, () => run('takeRig', { rig, drop: { fixtures: alone } }), `Also out of the looks and cues. You can undo this.`)" />
            </div>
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
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import { Dialog } from 'quasar';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import EcSelect from '@sj-tech-sweden/ui/vue/EcSelect.vue';
import { addressText, typeIn, typeName } from '../engine/patch.js';
import { afterSync, landed, leftOut } from '../engine/sync.js';
import NewAddresses from './NewAddresses.vue';
import { askStagewire, hosted, link, stagewire } from '../link.js';
import { sameName } from '../stagewire.js';
import { asking, askJobs, askRig, asks, blank, connected, first, job, jobs, plan, rig, searched, searching, sync, trouble } from '../useStagewire.js';
import { confirmDelete, run, say, stagewireOpen, state } from '../useConsole.js';

const address = ref('');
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
const names = (list) => (list.length > 8 ? `${list.slice(0, 8).join(', ')} and ${list.length - 8} more` : list.join(', '));
// What the last sync put on top of each other, until that is solved
const last = shallowRef();
watch(() => job.value?.id, () => { last.value = undefined; });
const misfits = computed(() => afterSync(state.show, last.value));
function suggest() {
  const found = misfits.value;
  if (!found.moves.length) return;
  Dialog.create({ component: NewAddresses, componentProps: { ...found, synced: true } }).onOk(() => {
    if (JSON.stringify(misfits.value) !== JSON.stringify(found)) return suggest(); // changed on another screen
    if (run('patchAddress', { ids: found.moves.map((m) => m.id), at: found.moves.map(({ id, to }) => ({ id, ...to })) })) say(`${some(found.moves.length, 'fixture')} moved to ${found.moves.length === 1 ? 'a new address' : 'new addresses'}.`);
  });
}
const outside = computed(() => leftOut(state.show));
const fieldLines = (change) => Object.entries(NAMES).flatMap(([key, name]) => {
  const ids = change.filter((c) => !c.what.includes('link') && c.what.includes(key)).map((c) => c.id);
  return ids.length ? [`New ${name} for fixture ${names(ids)}`] : [];
});
const lines = computed(() => {
  const { add, change, trusses } = plan.value;
  const out = [];
  if (add.length) out.push(some(add.length, first.value ? 'fixture' : 'new fixture'));
  const linked = change.filter((c) => c.what.includes('link')).length;
  if (linked) out.push(`${some(linked, 'fixture')} that ${linked === 1 ? 'is' : 'are'} patched here already, on the same address`);
  out.push(...fieldLines(change));
  if (trusses.add.length) out.push(`${some(trusses.add.length, first.value ? 'truss' : 'new truss')}: ${names(trusses.add.map((t) => t.name))}`);
  if (trusses.change.length) out.push(`${some(trusses.change.length, 'changed truss')}: ${names(trusses.change.map((c) => c.from.name))}`);
  return out;
});
const trussOf = (id) => state.show.stage.trusses.find((t) => t.id === id);
const fixtureOf = (id) => state.show.fixtures.find((f) => f.id === id);
const changedHere = computed(() => {
  if (first.value) return [];
  const { send: mine, trusses: { send: hung } } = plan.value;
  const types = (list) => [...new Set(list.map(({ id }) => typeName(typeIn(state.show, fixtureOf(id)))))];
  // The same type with other channels takes the place of a layout that StageWire has, so that is said
  const over = mine.change.filter((c) => c.what.includes('type') && !c.from.bare && sameName(c.from.type, typeIn(state.show, fixtureOf(c.id))));
  const out = fieldLines(mine.change.map((c) => (over.includes(c) ? { ...c, what: c.what.filter((field) => field !== 'type') } : c)));
  if (over.length) out.push(`The channels of ${names(types(over))}. They replace the 3D layout in StageWire`);
  if (mine.layout.length) out.push(`What the channels do, for StageWire’s 3D view: ${names(types(mine.layout))}`);
  if (mine.gone.length) out.push(`Deleted: ${names(mine.gone.map((g) => g.from.name))}`);
  if (hung.change.length) out.push(`${some(hung.change.length, 'changed truss')}: ${names(hung.change.map((c) => trussOf(c.id).name))}`);
  if (hung.gone.length) out.push(`Deleted ${hung.gone.length === 1 ? 'truss' : 'trusses'}: ${names(hung.gone.map((g) => g.from.name))}`);
  return out;
});

// ── What was changed in both places ──
const answers = reactive({});
const answerAll = (side) => { for (const q of asks.value) answers[q.key] = side; };
const metres = (list) => list.map((value, i) => `${['x', 'y', 'z'][i]} ${value}`).join(', ');
const VALUES = {
  name: [(one) => one.name, (from) => from.name],
  address: [addressText, (from) => addressText(from)],
  type: [(one) => { const type = state.show.types.find((t) => t.id === one.type); return [typeName(type), type?.mode].filter(Boolean).join(', '); }, ({ type }) => [typeName(type), type.mode].filter(Boolean).join(', ')],
  spot: [(one) => [one.place, one.pos ? metres(one.pos) : `${metres([one.x, one.y, one.z])}, ${one.length} m long`].filter(Boolean).join(', '),
    (from) => [rig.value.trusses.find((t) => t.sw === from.on)?.name, from.pos ? metres(from.pos) : from.length ? `${metres([from.x, from.y, from.z])}, ${from.length} m long` : ''].filter(Boolean).join(', ') || 'No place'],
};
// One that is found by its address can have another name in StageWire, although nobody changed it
const linking = computed(() => plan.value.change.some((c) => c.what.includes('link') && asks.value.some((q) => q.id === c.id)));
const questionsOf = computed(() => asks.value.map((q) => {
  const one = q.kind === 'fixtures' ? fixtureOf(q.id) : trussOf(q.id);
  const called = !one ? q.from.name : q.kind === 'fixtures' ? `Fixture ${one.id}, ${one.name}` : one.name;
  const pair = (here, there) => [{ value: 'here', label: here }, { value: 'there', label: there }];
  if (q.field === 'gone') return { key: q.key, title: `${called} was deleted in StageWire`, options: pair(canSend.value ? 'Keep it, and put it back in StageWire' : 'Keep it here', 'Delete it here too') };
  if (q.field === 'deleted') return { key: q.key, title: `${called} was deleted here, and changed in StageWire`, options: pair(canSend.value ? 'Delete it in StageWire too' : 'Leave it out here', 'Bring it back') };
  const [here, there] = VALUES[q.field];
  if (q.field === 'type' && here(one) === there(q.from)) return { key: q.key, title: `${called}: what its channels do`, options: pair('The way it is here', 'The way it is in StageWire') };
  return { key: q.key, title: `${called}: ${NAMES[q.field]}`, options: pair(`Here: ${here(one)}`, `StageWire: ${there(q.from)}`) };
}));

// ── The fixtures that are only here ──
const count = computed(() => plan.value?.send.add.length ?? 0);
const alone = computed(() => plan.value?.local ?? []);
const them = computed(() => (alone.value.length === 1 ? 'it' : 'them'));
const editor = computed(() => !!stagewire.value?.editor);
const others = ref('keep');
const send = ref(true);
const canSend = computed(() => editor.value && send.value);
const otherOptions = computed(() => [
  ...(editor.value ? [{ value: 'send', label: 'Send to StageWire' }] : []),
  { value: 'keep', label: 'Keep only here' },
  { value: 'delete', label: 'Delete, also out of the looks and cues' },
]);
// The first time, what is here may be from another show. Afterwards it was added to this one.
watch([first, editor, () => job.value?.id], ([isFirst, may]) => { others.value = isFirst || !may ? 'keep' : 'send'; send.value = true; }, { immediate: true });

const incoming = computed(() => lines.value.length > 0);
const sends = computed(() => canSend.value && (changedHere.value.length > 0 || asks.value.some((q) => answers[q.key] === 'here')) || (count.value > 0 && others.value === 'send'));
// Without anything else to do, changes that only look can't send are no reason to press a button
const busy = computed(() => incoming.value || asks.value.length > 0 || count.value > 0 || changedHere.value.length > 0);
const ready = computed(() => asks.value.every((q) => answers[q.key]) && (incoming.value || asks.value.length > 0 || count.value > 0 || sends.value));
const label = computed(() => (first.value && incoming.value ? 'Bring in the rig' : sends.value || (canSend.value && !ready.value) ? (incoming.value || asks.value.length ? 'Sync' : 'Send to StageWire') : incoming.value ? 'Take the changes' : asks.value.length ? 'Done' : others.value === 'delete' ? 'Delete here' : 'Keep only here'));

function go() {
  const [sent, took, title] = [sends.value, incoming.value, job.value.title];
  sync({
    answers: { ...answers }, send: canSend.value, others: others.value,
    done: (before) => {
      last.value = landed(before, state.show);
      say(sent ? `The rig here and in "${title}" are the same now.` : took ? `The rig of "${title}" is here. Undo brings the old one back.` : '');
      suggest();
    },
  });
}
const light = computed(() => {
  const { editor, live, seen } = stagewire.value;
  if (!editor) return 'Your StageWire account can only look, so the 3D view there can’t be lit from here.';
  if (!live) return 'Not connected to the job right now. It tries again by itself.';
  return seen ? 'Somebody is looking at your light in StageWire’s 3D view right now.' : 'Turn on Live light in StageWire’s 3D view to see your light there.';
});
</script>
