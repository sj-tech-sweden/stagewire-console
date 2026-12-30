<template>
  <ec-dialog v-model="open" @hide="close" persistent size="xl" fill :title="draft.file ? 'Fixture from a file' : 'Fixture type'" :subtitle="draft.file">
    <div class="type">
      <section class="form type__about" aria-label="The fixture">
        <div class="form__row">
          <q-input v-model="draft.maker" outlined dense label="Maker" />
          <q-input v-model="draft.model" outlined dense label="Name of the type" />
        </div>
        <div class="form__row">
          <ec-number-field v-model="draft.weight" outlined dense nullable live label="Weight, kg" :labels="NUMBER" :min="0" :max="2000" />
          <ec-number-field v-model="draft.power" outlined dense nullable live label="Power, W" :labels="NUMBER" :min="0" :max="20000" />
        </div>
        <div class="type__modes">
          <button v-for="(m, i) in draft.modes" :key="i" type="button" class="key" :aria-pressed="i === draft.at" @click="show(i)">{{ m.mode || 'Mode' }}<small>{{ m.rows.length }} ch</small></button>
          <button type="button" class="key" @click="copyMode"><q-icon name="add" size="18px" />Mode</button>
        </div>
        <div class="type__mode">
          <q-input v-model="mode.mode" outlined dense label="Name of the mode, as on the fixture" />
          <q-btn v-if="draft.modes.length > 1" flat round icon="delete_outline" aria-label="Delete this mode" @click="dropMode" />
        </div>
        <template v-if="homeless.length">
          <q-select
            v-for="g in homeless" :key="g.id" outlined dense emit-value map-options :label="`Instead of ${g.name || 'the deleted mode'}, ${usersText(g.id)}`"
            :options="draft.modes.map((m, value) => ({ value, label: `${m.mode || 'Mode'}, ${m.rows.length} ch` }))" :model-value="homeIn(g)" @update:model-value="(at) => giveInstead(g, at)"
          />
          <p class="note">Their looks and cues stay.</p>
        </template>
        <details v-if="draft.notes.length" class="type__notes" open>
          <summary>{{ draft.notes.length === 1 ? 'One thing' : `${draft.notes.length} things` }} to know about this file</summary>
          <ul><li v-for="note in draft.notes" :key="note">{{ note }}</li></ul>
        </details>

        <h3>Cells</h3>
        <p class="note">Parts that light up by themselves, as on an LED bar or a matrix.</p>
        <div class="form__row">
          <ec-number-field v-model="mode.grid.cols" outlined dense integer live label="Side by side" :labels="NUMBER" :min="1" :max="512" />
          <ec-number-field v-model="mode.grid.rows" outlined dense integer live label="Rows" :labels="NUMBER" :min="1" :max="512" />
        </div>
        <template v-if="cells <= 512">
          <template v-if="cells > 1">
            <cell-grid :grid="mode.grid" :picked="lit" @pick="pickCell" />
            <div v-if="mode.grid.rows > 1 || mode.grid.right" class="form__row">
              <q-select v-model="corner" outlined dense emit-value map-options label="Number 1 is" :options="CORNERS" />
              <q-select v-if="mode.grid.cols > 1" v-model="order" outlined dense emit-value map-options label="Then they go" :options="ORDERS" />
            </div>
            <q-checkbox v-else v-model="fromRight" label="Number 1 is to the right" />
          </template>
          <div class="form__row">
            <q-select v-model="kind" outlined dense :label="cells > 1 ? 'Channels of a cell' : 'Colour channels'" :options="Object.keys(CELL_KINDS)" />
            <q-select v-if="cells > 1" v-model="byColour" outlined dense emit-value map-options label="In the order" :options="[{ value: false, label: 'Cell by cell' }, { value: true, label: 'Colour by colour' }]" />
          </div>
          <q-btn no-caps outline color="primary" class="form__left" :label="cells > 1 ? `Fill in ${cells} cells` : 'Fill in the colours'" @click="fill" />
        </template>
        <p v-if="wrong" class="problem">{{ wrong }}</p>

        <template v-if="fixture">
          <h3>Try it on fixture {{ fixture.id }}</h3>
          <p v-if="!fixture.address" class="note">It has no address yet.</p>
          <template v-else>
            <q-toggle v-model="trying" :label="trying ? `${fixture.name} shows this now` : 'Off'" />
            <template v-if="trying">
              <p class="type__live"><q-icon name="sensors" size="18px" /> Real light, on {{ addressText(fixture) }}. Pick cells in the picture to light only those.</p>
              <div class="type__colours"><button v-for="(c, name) in TRY" :key="name" type="button" :aria-label="name" :aria-pressed="tryColour === name" :style="{ background: `rgb(${c})` }" @click="tryColour = name" /></div>
              <label v-if="picked.length" class="slide"><span>{{ picked.length > 1 ? `The ${picked.length} chosen channels` : `Channel ${rows.indexOf(picked[0]) + 1}, ${picked[0].name}` }}<b>{{ level ?? 'Automatic' }}</b></span>
                <q-slider :model-value="level ?? 0" :min="0" :max="255" aria-label="Level" @update:model-value="(value) => (level = value)" /></label>
              <p v-else class="note">Choose a channel in the list to try its values by hand.</p>
            </template>
          </template>
        </template>
      </section>

      <section class="type__channels" aria-label="Channels">
        <div class="patch__tools">
          <h3>{{ rows.length }} channel{{ rows.length === 1 ? '' : 's' }}</h3>
          <q-select v-model="filter" outlined dense emit-value map-options label="Show" :options="filters" class="type__filter" />
          <q-btn no-caps flat color="primary" icon="content_paste" label="Paste a list" :aria-pressed="pasting" @click="pasting = !pasting" />
          <q-btn no-caps flat color="primary" icon="add" label="Channel" @click="add" />
        </div>
        <p :class="over ? 'problem' : 'note'">{{ footprint }}</p>
        <form v-if="pasting" class="form type__paste" @submit.prevent="paste">
          <q-input v-model="text" type="textarea" outlined autofocus label="Channels from the manual, one on each line" :placeholder="EXAMPLE" />
          <p class="note">Such as "1 Dimmer", "3-26 RGB" or "8 x RGBW". Lines with values, such as "0-10 Open", say what the channel above them does. You can paste the tables of all modes at once.</p>
          <div v-if="text.trim()" class="type__found" role="status">
            <p v-if="!found.length">No channels found yet.</p>
            <template v-else>
              <h4>{{ found.length > 1 ? `${found.length} modes found` : 'Found' }}</h4>
              <ul><li v-for="(m, i) in found" :key="i">{{ foundText(m, i) }}<span v-for="note in m.notes" :key="note" class="problem">{{ note }}</span></li></ul>
            </template>
          </div>
          <div class="form__buttons"><q-btn flat no-caps color="primary" label="Cancel" @click="pasting = false" /><q-btn no-caps color="primary" type="submit" :label="found.length > 1 ? `Take ${found.length} modes` : 'Replace the channels'" :disable="!found.length" /></div>
        </form>
        <div v-if="picked.length" class="type__bulk form">
          <div class="form__row form__row--three">
            <q-select outlined dense emit-value map-options label="Does" :model-value="same('role')" :options="ROLE_OPTIONS" @update:model-value="setRole" />
            <q-select outlined dense emit-value map-options label="Belongs to" :model-value="same('cell')" :options="cellOptions" @update:model-value="(cell) => picked.forEach((r) => (r.cell = cell))" />
            <type-values v-if="role !== undefined" :key="`${role} ${picked.length} ${rows.indexOf(picked[0])}`" :role="role" :model-value="same('how') ?? null" @update:model-value="(how) => picked.forEach((r) => (r.how = how))" />
          </div>
          <range-list
            v-if="role !== undefined && RANGED.includes(role) && same('how') !== undefined" :key="`${role} ${picked.length} ${rows.indexOf(picked[0])} ranges`"
            :role="role" :name="picked[0].name" :model-value="same('how')" :trying="trying" :level="level"
            @update:model-value="(how) => picked.forEach((r) => (r.how = how))" @try="(value) => (level = value)"
          />
          <div class="form__buttons form__buttons--start">
            <q-btn no-caps flat color="primary" icon="arrow_upward" aria-label="Move up" @click="shift(-1)" />
            <q-btn no-caps flat color="primary" icon="arrow_downward" aria-label="Move down" @click="shift(1)" />
            <q-btn v-if="picked.some((r) => FINE[r.role])" no-caps flat color="primary" label="Add fine channels" @click="addFine(mode, picked)" />
            <q-btn no-caps flat color="negative" icon="delete_outline" :label="`Delete ${picked.length}`" :disable="picked.length === rows.length" @click="drop" />
          </div>
        </div>
        <div ref="table" class="patch__table">
          <table>
            <thead><tr><th><q-checkbox dense :model-value="allPicked" aria-label="Pick all that are shown" @update:model-value="picked = allPicked ? [] : [...shown]" /></th><th>No.</th><th>Name</th><th>Does</th><th v-if="cellCount(mode) > 1">Cell</th></tr></thead>
            <tbody>
              <tr v-for="r in shown" :key="rows.indexOf(r)" :class="{ 'is-picked': picked.includes(r) }" @click="pick(r, $event)">
                <td @click.stop><q-checkbox dense :model-value="picked.includes(r)" :aria-label="`Pick channel ${rows.indexOf(r) + 1}`" @update:model-value="toggle(r)" /></td>
                <td>{{ rows.indexOf(r) + 1 }}</td>
                <td><input v-model="r.name" :aria-label="`Name of channel ${rows.indexOf(r) + 1}`" @click.stop /></td>
                <td :class="{ quiet: !r.role }">{{ ROLES[r.role] }}</td>
                <td v-if="cellCount(mode) > 1">{{ r.cell === null ? 'All' : r.cell + 1 }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
    <template #actions>
      <p v-if="problem" class="problem" role="alert">{{ problem }}</p>
      <p v-else-if="said" class="type__said" role="status">{{ said }}</p>
      <q-btn flat no-caps color="primary" icon="download" label="Save as QLC+ file" @click="save" />
      <q-checkbox v-if="draft.from === 'show'" v-model="also" label="Keep it in My fixtures too" />
      <q-checkbox v-else-if="here.length" v-model="also" label="Change it in this show too" />
      <q-space />
      <q-btn flat no-caps color="primary" label="Cancel" @click="close" />
      <q-btn no-caps color="primary" label="Save type" @click="keep" />
    </template>
  </ec-dialog>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import EcDialog from '@sj-tech-sweden/ui/vue/EcDialog.vue';
import EcNumberField from '@sj-tech-sweden/ui/vue/EcNumberField.vue';
import CellGrid from './CellGrid.vue';
import RangeList from './RangeList.vue';
import TypeValues from './TypeValues.vue';
import { RANGED } from '../engine/channels.js';
import { fixtureKey } from '../engine/fixtures.js';
import { addressText, badType, pixelsOf, ROLES } from '../engine/patch.js';
import { ownFixtures } from '../link.js';
import { writeFixture } from '../qxf.js';
import { addFine, asRole, CELL_KINDS, cellCount, fillCells, FINE, gridProblem, lightUp, newRow, readModes, typeOfMode } from '../typeDraft.js';
import { changeTypes } from '../changeTypes.js';
import { NUMBER, download, run, state } from '../useConsole.js';
import { draft as opened, keepOwn, ownOf } from '../useTypes.js';

const CORNERS = [['', 'Top left'], ['right', 'Top right'], ['bottom', 'Bottom left'], ['right bottom', 'Bottom right']].map(([value, label]) => ({ value, label }));
const ORDERS = [['', 'Row by row'], ['snake', 'Row by row, back and forth'], ['byColumn', 'Column by column'], ['byColumn snake', 'Column by column, back and forth']].map(([value, label]) => ({ value, label }));
const ROLE_OPTIONS = Object.entries(ROLES).map(([value, label]) => ({ value, label }));
const EXAMPLE = '1 Dimmer\n2 Strobe\n3-26 RGB';
const TRY = { White: [255, 255, 255], Red: [255, 0, 0], Green: [0, 255, 0], Blue: [0, 0, 255] };

// Made anew every time it opens, see App.vue
const draft = opened.value;
const open = ref(true);
const close = () => { opened.value = null; };
const mode = computed(() => draft.modes[draft.at]);
const rows = computed(() => mode.value.rows);
const cells = computed(() => mode.value.grid.cols * mode.value.grid.rows);
const wrong = computed(() => (cells.value > 512 ? 'A fixture can have 512 cells at most' : gridProblem(mode.value)));
const problem = ref('');
const said = ref('');

const picked = ref([]); // channels
const lit = ref([]); // cells
const filter = ref('');
const pasting = ref(false);
const text = ref('');
const kind = ref('RGB');
const byColour = ref(false);
function clear() {
  picked.value = [];
  lit.value = [];
  filter.value = '';
  pasting.value = false;
  problem.value = '';
  said.value = '';
}

const flags = (names) => computed({
  get: () => names.filter((name) => mode.value.grid[name]).join(' '),
  set: (value) => names.forEach((name) => { mode.value.grid[name] = value.split(' ').includes(name); }),
});
const corner = flags(['right', 'bottom']);
const order = flags(['byColumn', 'snake']);
const fromRight = computed({ get: () => !!mode.value.grid.right, set: (on) => { mode.value.grid.right = on; } });
watch(cells, () => { lit.value = lit.value.filter((k) => k < cells.value); });

// ── Modes ──
function show(i) {
  draft.at = i;
  clear();
}
function copyMode() {
  const { id, was, ...rest } = JSON.parse(JSON.stringify(mode.value));
  draft.modes.push({ ...rest, mode: `${rest.mode || 'Mode'} 2`.replace(/ \d+ 2$/, ` ${draft.modes.length + 1}`) });
  show(draft.modes.length - 1);
}
function dropMode() {
  if (mode.value.was !== undefined) draft.gone.push({ id: mode.value.id, was: mode.value.was, name: mode.value.mode.trim() });
  const at = draft.at;
  draft.at = Math.max(0, at - 1);
  draft.modes.splice(at, 1);
  clear();
}
// Deleted modes that fixtures in the show still have: they get another one. With one mode left it is that one.
const usersOf = (id) => state.show.fixtures.filter((f) => f.type === id).map((f) => f.id);
const homeless = computed(() => (draft.from === 'show' ? draft.gone.filter((g) => g.id && usersOf(g.id).length) : []));
function homeIn(g) {
  const at = draft.modes.indexOf(g.to);
  return at >= 0 ? at : draft.modes.length === 1 ? 0 : null;
}
function giveInstead(g, at) {
  g.to = draft.modes[at];
  problem.value = '';
}
function usersText(id) {
  const ids = usersOf(id);
  return `fixture${ids.length > 1 ? 's' : ''} ${ids.slice(0, 5).join(', ')}${ids.length > 5 ? ` and ${ids.length - 5} more` : ''} get${ids.length > 1 ? '' : 's'}`;
}

// ── Channels ──
const filters = computed(() => {
  const roles = [...new Set(rows.value.map((r) => r.role))];
  const own = [...new Set(rows.value.map((r) => r.cell).filter((c) => c !== null))].sort((a, b) => a - b);
  return [
    { value: '', label: 'All channels' }, ...(own.length ? [{ value: 'cell null', label: 'For the whole fixture' }] : []),
    ...roles.map((role) => ({ value: `role ${role}`, label: ROLES[role] })), ...own.map((c) => ({ value: `cell ${c}`, label: `Cell ${c + 1}` })),
  ];
});
const shown = computed(() => {
  const [what, value] = filter.value.split(' ');
  return what ? rows.value.filter((r) => String(r[what]) === value) : rows.value;
});
watch(filter, () => { picked.value = picked.value.filter((r) => shown.value.includes(r)); });
const allPicked = computed(() => shown.value.length > 0 && shown.value.every((r) => picked.value.includes(r)));
const toggle = (r) => { picked.value = picked.value.includes(r) ? picked.value.filter((one) => one !== r) : [...picked.value, r]; };
function pick(r, event) {
  if (event.ctrlKey || event.metaKey) return toggle(r);
  if (!event.shiftKey || !picked.value.length) return void (picked.value = [r]);
  const [a, b] = [shown.value.indexOf(picked.value[0]), shown.value.indexOf(r)];
  picked.value = shown.value.slice(Math.min(a, b), Math.max(a, b) + 1);
}
const same = (key) => (picked.value.every((r) => JSON.stringify(r[key]) === JSON.stringify(picked.value[0][key])) ? picked.value[0][key] : undefined);
const role = computed(() => (picked.value.length ? same('role') : undefined));
const cellOptions = computed(() => [{ value: null, label: 'The whole fixture' }, ...Array.from({ length: Math.min(512, Math.max(cells.value, cellCount(mode.value))) }, (_, k) => ({ value: k, label: `Cell ${k + 1}` }))]);
function setRole(next) {
  for (const r of picked.value) {
    // A name that only says what it did follows
    const old = ROLES[r.role];
    if (r.name.startsWith(old) && /^( \d+)?$/.test(r.name.slice(old.length))) r.name = ROLES[next] + r.name.slice(old.length);
    Object.assign(r, { role: next, how: asRole(r.how, next) });
  }
}
function add() {
  if (rows.value.length >= 512) return;
  rows.value.push(newRow());
  filter.value = '';
  picked.value = [rows.value.at(-1)];
}
function drop() {
  mode.value.rows = rows.value.filter((r) => !picked.value.includes(r));
  picked.value = [];
}
function shift(by) {
  const list = [...rows.value];
  const at = picked.value.map((r) => list.indexOf(r)).sort((a, b) => (a - b) * -by);
  if (at.some((i) => !list[i + by])) return;
  for (const i of at) [list[i], list[i + by]] = [list[i + by], list[i]];
  mode.value.rows = list;
}
function fill() {
  fillCells(mode.value, CELL_KINDS[kind.value], byColour.value);
  clear();
}
// What is in the pasted text, to look at before it is taken
const found = computed(() => (pasting.value ? readModes(text.value) : []));
// The mode here that a found one goes into: the one with that name, or the empty one of a new type
const homeOf = (m) => draft.modes.findIndex((one) => one.mode.trim().toLowerCase() === m.mode || (one.rows.length === m.rows.length && one.mode.match(/\d+/)?.[0] === String(m.rows.length)));
const isBlank = draft.modes.length === 1 && draft.modes[0].was === undefined && !draft.modes[0].mode ? JSON.stringify(draft.modes[0].rows) : null;
function homes() {
  if (found.value.length < 2) return [draft.at];
  const out = found.value.map((m) => (m.mode ? homeOf(m) : -1)).map((at, i, all) => (all.indexOf(at) === i ? at : -1));
  if (draft.modes.length === 1 && !out.includes(0) && JSON.stringify(draft.modes[0].rows) === isBlank) out[out.indexOf(-1)] = 0;
  return out;
}
function foundText(m, i) {
  const ranged = m.rows.filter((r) => Array.isArray(r.how) || r.how?.ranges?.length).length;
  const unknown = m.rows.filter((r) => !r.role).length;
  return [
    `${m.mode ? `${m.mode}: ` : ''}${m.rows.length} channel${m.rows.length === 1 ? '' : 's'}`, ranged ? `${ranged} with ranges` : '', unknown ? `${unknown} not recognised` : '',
    found.value.length > 1 && homes()[i] >= 0 && draft.modes[homes()[i]].mode ? `replaces ${draft.modes[homes()[i]].mode}` : '',
  ].filter(Boolean).join(', ');
}
function paste() {
  const at = homes();
  const list = found.value;
  if (!list.length) return;
  list.forEach((m, i) => {
    const into = at[i] >= 0 ? draft.modes[at[i]] : null;
    const grid = { cols: Math.max(1, cellCount(m)), rows: 1 };
    if (into) Object.assign(into, { rows: m.rows, grid, mode: into.mode || m.mode });
    else draft.modes.push({ mode: m.mode || `Mode ${draft.modes.length + 1}`, rows: m.rows, grid });
  });
  if (list.length > 1) draft.at = at[0] >= 0 ? at[0] : draft.modes.length - at.filter((one) => one < 0).length;
  text.value = '';
  clear();
  problem.value = list.flatMap((m) => m.notes.map((note) => (list.length > 1 && m.mode ? `${m.mode}: ${note}` : note))).join('. ');
}

// ── Does it fit where it is patched ──
const type = computed(() => typeOfMode(draft, mode.value));
const users = computed(() => (mode.value.id ? state.show.fixtures.filter((f) => f.type === mode.value.id) : []));
const over = computed(() => rows.value.length > 512 || users.value.some((f) => f.address && f.address + rows.value.length - 1 > 512));
const footprint = computed(() => {
  if (rows.value.length > 512) return 'A universe has 512 channels, so this is too many';
  const past = users.value.find((f) => f.address && f.address + rows.value.length - 1 > 512);
  if (past) return `Fixture ${past.id} starts on ${addressText(past)}, and would go past address 512. You get another address to choose when you save`;
  const fits = Math.floor(512 / rows.value.length);
  const used = users.value.length ? `. ${users.value.length} fixture${users.value.length > 1 ? 's use' : ' uses'} it` : '';
  return `${fits} of them fit${fits === 1 ? 's' : ''} in a universe${used}`;
});

// ── Try it live ──
const fixture = computed(() => state.show.fixtures.find((f) => f.id === draft.fixture));
const trying = ref(false);
const table = ref(null);
const tryColour = ref('White');
const level = ref(null);
watch(picked, () => { level.value = null; });
function pickCell(k) {
  lit.value = lit.value.includes(k) ? lit.value.filter((one) => one !== k) : [...lit.value, k];
  const own = rows.value.filter((r) => lit.value.includes(r.cell));
  if (trying.value) return;
  picked.value = own;
  // On a wide screen the list is beside the picture and moves there by itself
  nextTick(() => {
    const row = table.value?.querySelector('.is-picked');
    if (row) table.value.scrollTop = row.offsetTop - table.value.clientHeight / 3;
  });
}
const send = () => {
  if (!trying.value || !fixture.value) return;
  const levels = lightUp(type.value, lit.value, TRY[tryColour.value]);
  if (level.value !== null) for (const r of picked.value) levels[rows.value.indexOf(r)] = level.value;
  run('tryOut', { id: fixture.value.id, levels });
};
let again;
watch(trying, (on) => {
  clearInterval(again);
  if (on) again = setInterval(send, 2000);
  else if (state.test) run('tryOut', {});
});
watch([trying, lit, tryColour, level, type], send, { deep: true });
onBeforeUnmount(() => { trying.value = false; clearInterval(again); if (state.test) run('tryOut', {}); });

// ── Out of here ──
const allTypes = () => draft.modes.map((m) => typeOfMode(draft, m));
function check() {
  const bad = draft.modes.findIndex((m) => gridProblem(m));
  if (bad < 0) return true;
  if (bad !== draft.at) show(bad);
  problem.value = 'The number of cells and the channels do not agree yet';
  return false;
}
// The types of this show with the name that the fixture had when it was opened from My fixtures
const here = computed(() => (draft.was ? state.show.types.filter((t) => t.own && fixtureKey(t) === draft.was) : []));
const also = ref(true);
function keep() {
  if (!check()) return;
  const { gone, done, from, was } = draft;
  const wanted = type.value;
  const types = allTypes();
  problem.value = types.map(badType).find(Boolean) ?? '';
  if (problem.value) return;
  const lost = homeless.value.find((g) => homeIn(g) === null);
  if (lost) return void (problem.value = `Choose which mode ${usersText(lost.id)} instead of ${lost.name || 'the deleted one'}`);
  const taking = types.map((t, i) => ({ ...t, takes: homeless.value.filter((g) => homeIn(g) === i).map((g) => g.id) }));
  const after = (wrong) => {
    problem.value = wrong;
    if (!wrong) kept({ gone, done, from, was, wanted, types });
  };
  if (from === 'show') return changeTypes('typesSave', { types: taking, gone: gone.map((m) => m.id).filter(Boolean) }, after);
  // Only the modes that the show has
  const changed = also.value ? draft.modes.flatMap((m, i) => here.value.filter((t) => t.mode === m.was).map((t) => ({ ...types[i], id: t.id }))) : [];
  if (changed.length) changeTypes('typesSave', { types: changed }, after);
  else after('');
}
// It is in the show, and now in My fixtures
function kept({ gone, done, from, was, wanted, types }) {
  if (from === 'own' || also.value) {
    // The show can have fewer modes than My fixtures. Those stay.
    const old = from === 'show' ? (ownFixtures.value.find((f) => fixtureKey(f) === was) ?? ownOf(draft))?.types ?? [] : [];
    const replaced = [...draft.modes, ...gone].map((m) => m.was).filter((name) => name !== undefined);
    const rest = old.filter((t) => !replaced.includes(t.mode) && !types.some((n) => n.mode.trim() === t.mode));
    keepOwn({ maker: draft.maker, model: draft.model, weight: draft.weight, power: draft.power, types: [...types.map(({ id, ...t }) => t), ...rest] }, was);
  }
  const found = state.show.types.findLast((t) => (wanted.id ? t.id === wanted.id : t.model === wanted.model && t.mode === wanted.mode && t.channels.length === wanted.channels.length && pixelsOf(t) === wanted.pixels));
  close();
  done?.(found);
}
function save() {
  if (!check()) return;
  if (!draft.model.trim()) return void (problem.value = 'The type needs a name');
  const { text: file, name, notes } = writeFixture(allTypes(), draft);
  download(name, file, 'application/xml');
  problem.value = '';
  said.value = [`Saved ${name}`, ...notes].join('. ');
}
</script>
