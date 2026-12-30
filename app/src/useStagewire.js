// StageWire on the screen: the jobs to choose from, the rig of the job of this show, what is different
// here and there, and making them the same. The engine does the talking (engine/stagewire.js).

import { computed, ref, shallowRef, watch } from 'vue';
import { LOCKED } from './engine/lock.js';
import { hasChanges, isEmpty, isNothing, planRig, questions, sentOf, settle } from './engine/sync.js';
import { fixtureKey } from './engine/fixtures.js';
import { askStagewire, fromStagewire, ownFixtures, stagewire } from './link.js';
import { changesFor, fromStagewireOwn, isBlank, rigFrom, toStagewire, withIds } from './stagewire.js';
import { confirmDo, run, say, state } from './useConsole.js';

export const jobs = shallowRef(null); // the newest ones that fit what was typed, null until they came
export const searched = ref(''); // what those were searched for
export const searching = ref(false);
let typed = '';
export const rig = shallowRef(null);
let raw = null; // the same as StageWire sent it
export const asking = ref(''); // 'rig', 'push', 'fixtures' or 'send' while StageWire is asked
export const trouble = ref(''); // what went wrong with that

export const job = computed(() => state.show.stagewire ?? null);
export const connected = computed(() => stagewire.value?.step === 'on');

export function askJobs(search = '') {
  if (!connected.value) return;
  typed = search.trim().slice(0, 200);
  searching.value = true;
  trouble.value = '';
  askStagewire('jobs', { search: typed });
}
export function askRig() {
  if (!connected.value || !job.value) return;
  asking.value = 'rig';
  trouble.value = '';
  askStagewire('rig', { job: job.value.id });
}

// The fixtures that StageWire keeps, null until they came
export const shared = shallowRef(null);
export const tooOld = ref(false); // this StageWire keeps none
export function askShared() {
  if (!connected.value) return;
  asking.value = 'fixtures';
  trouble.value = '';
  askStagewire('fixtures');
}
export function sendFixture(fixture, replace = false) {
  asking.value = 'send';
  trouble.value = '';
  askStagewire('send', { fixture: toStagewire(fixture, replace) });
}

export const plan = computed(() => (rig.value && rig.value.job.id === job.value?.id ? planRig(state.show, rig.value) : null));
// Nothing of this job is here yet
export const first = computed(() => !state.show.fixtures.some((f) => rig.value?.fixtures.some((r) => r.sw === f.sw?.id)));
export const news = computed(() => !!plan.value && !isEmpty(plan.value)); // something to take
export const waiting = computed(() => !!plan.value && hasChanges(plan.value) && !!stagewire.value?.editor); // something changed here that StageWire can get
export const asks = computed(() => (plan.value ? questions(plan.value) : []));
export const blank = computed(() => {
  if (!plan.value) return 0;
  return [...plan.value.add, ...plan.value.change.filter((c) => c.what.includes('type')).map((c) => c.from)].filter(isBlank).length;
});

// Makes both the same, with the answers to what was changed in both places. StageWire comes first: when it
// doesn't take the changes, nothing happens here either. `done` gets the show as it was just before.
const copy = () => JSON.parse(JSON.stringify(state.show));
let pushed = null; // { take, sent, done } until it answers
export function sync({ done, ...choices }) {
  if (state.locked) return say(LOCKED, true);
  const show = copy(); // as it is now, whatever happens before the answer
  const { push, take } = settle(show, planRig(show, rig.value), choices);
  if (isNothing(push)) return run('takeRig', { rig: rig.value, ...take }) && done(show);
  pushed = { take, sent: sentOf(show, push), done };
  asking.value = 'push';
  trouble.value = '';
  askStagewire('push', { job: rig.value.job.id, changes: changesFor(show, raw, push) });
}

let soon;
watch(fromStagewire, (message) => {
  if (message.type === 'swJobs') {
    if (message.search !== typed) return; // more was typed since
    jobs.value = message.jobs;
    searched.value = message.search;
    searching.value = false;
    return;
  }
  if (message.type === 'swRig') {
    if (message.job.id === job.value?.id) {
      raw = message;
      rig.value = rigFrom(raw, ownFixtures.value);
    }
  } else if (message.type === 'swSynced') {
    const { take, sent, done } = pushed ?? {};
    pushed = null;
    if (take && message.job === job.value?.id && raw) {
      const { ids, graph, types } = message.answer;
      raw = { ...raw, graph, types };
      const now = rigFrom(raw, ownFixtures.value);
      rig.value = now;
      const before = copy();
      if (run('takeRig', { rig: now, ...take, sent: withIds(sent, ids) })) done(before);
    }
  } else if (message.type === 'swOutdated') {
    pushed = null;
    askRig();
    trouble.value = 'Somebody changed the rig in StageWire just now, so nothing was sent. Look at the changes again.';
    return;
  } else if (message.type === 'swFixtures') {
    shared.value = message.fixtures.map((f) => ({ id: f.id, by: f.updated_by, ...fromStagewireOwn(f) })).filter((f) => f.types);
    tooOld.value = !!message.old;
  } else if (message.type === 'swSent') {
    say(`${message.name} is in StageWire. Every job can use it from its fixture library.`);
    return askShared();
  } else if (message.type === 'swTaken') {
    const mine = ownFixtures.value.find((f) => fixtureKey(f) === fixtureKey({ maker: message.maker, model: message.name }));
    const there = mine && shared.value?.find((f) => fixtureKey(f) === fixtureKey(mine));
    if (mine) confirmDo(`Replace ${mine.model} in StageWire?`, `It is there already${there?.by ? `, from ${there.by}` : ''}. Jobs that use it keep the one they have.`, 'Replace', () => sendFixture(mine, true));
  } else if (message.type === 'swProblem' && pushed) {
    // It may have got there before the answer was lost, so look again before anybody sends it twice
    pushed = null;
    askRig();
    trouble.value = message.text;
    return;
  } else if (message.type === 'swProblem') {
    trouble.value = message.text;
    searching.value = false;
  } else {
    // Somebody is working on it, so wait until they pause
    clearTimeout(soon);
    soon = setTimeout(askRig, 1500);
    return;
  }
  asking.value = '';
});
watch(() => [connected.value, job.value?.id], ([on, id], [, before]) => {
  if (id !== before) rig.value = null;
  if (on) askRig();
  else {
    jobs.value = null;
    shared.value = null;
    asking.value = '';
    searching.value = false;
  }
});
