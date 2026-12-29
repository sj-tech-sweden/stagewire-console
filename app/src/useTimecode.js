// Timecode on the screen: where the clock is now, and asking for something else. In the version to click
// around in there is no engine, so the page has a player of its own, with only the clock of its own.

import { computed, ref, shallowRef, watch } from 'vue';
import { createTimecode, eventName, fromCsv, RATES, timeLabel, toCsv } from './engine/timecode.js';
import { ask as askEngine, hosted, now, timecode as fromEngine } from './link.js';
import { engine, refresh, run, say, state, everyFrame } from './useConsole.js';

const DAY = 24 * 3600;
export const timecodeOpen = ref(false);
export const timecode = hosted ? fromEngine : shallowRef(null);

let local;
if (!hosted) {
  const alone = engine.run;
  local = createTimecode({ sound: () => ({}) }, '', { engine, run: (command, args) => engine.run(command, args), tell: (message) => { timecode.value = message; } });
  engine.run = (command, args) => {
    const was = local.before(command, args);
    const problem = alone(command, args);
    local.after(was, now());
    return problem;
  };
  timecode.value = local.status();
}
export function ask(what, more = {}) {
  if (hosted) return askEngine('timecode', { do: what, ...more });
  local.ask({ do: what, ...more }, now());
  local.frame(now());
  return refresh();
}

// Where the timeline is, in seconds, thirty times a second
export const position = ref(0);
function follow() {
  const t = timecode.value;
  if (!t || t.source === 'off') return;
  const at = t.at + (t.running ? Math.max(0, now() - t.since) : 0) + state.show.timecode.offset;
  position.value = ((at % DAY) + DAY) % DAY;
}
everyFrame(() => {
  local?.frame(now());
  follow();
});
// News of the clock counts at once, so that it never says it follows and still shows the time from before
watch(timecode, follow, { flush: 'sync' });
export const isUsed = computed(() => !!timecode.value && timecode.value.source !== 'off');
export const label = computed(() => (isUsed.value && !['none'].includes(timecode.value.lock) ? timeLabel(position.value, state.show.timecode.rate) : '--:--:--:--'));

// What to say about the clock, and how bad that is
export const condition = computed(() => {
  const t = timecode.value;
  if (!t || t.source === 'off') return { text: 'Off', tone: 'neutral' };
  if (t.problem) return { text: t.problem, tone: 'danger' };
  if (t.lock === 'lost') return { text: 'Lost', tone: 'danger' };
  if (t.lock === 'freewheel') return { text: 'Running on without it', tone: 'warning' };
  if (t.rate && t.rate !== state.show.timecode.rate) return { text: `Comes in at ${RATES[t.rate].name}, the show is ${RATES[state.show.timecode.rate].name}`, tone: 'warning' };
  if (t.lock === 'locked') return { text: t.source === 'own' ? 'Running' : 'Following', tone: 'success' };
  if (t.lock === 'still') return { text: 'Standing still', tone: 'neutral' };
  return { text: t.source === 'ltc' && t.level > 0.01 ? 'There is sound, but no timecode in it' : 'Waiting for timecode', tone: 'warning' };
});

export const events = computed(() => state.show.timecode.events.map((e) => ({ ...e, time: timeLabel(e.at, state.show.timecode.rate, true), name: eventName(state.show, e) })));
export const nextId = computed(() => (isUsed.value ? events.value.find((e) => !e.skip && e.at > position.value)?.id : undefined));

export function saveEvents() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([toCsv(state.show)], { type: 'text/csv' }));
  link.download = `${state.show.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'show'} timecode.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
export async function openEvents(file) {
  const { events: found, wrong } = fromCsv(state.show, await file.text());
  if (!run('importEvents', { events: found })) return;
  say(`${found.length} added to the timeline.${wrong.length ? ` These lines made no sense here: ${wrong.slice(0, 8).join(', ')}${wrong.length > 8 ? ' and more' : ''}` : ''}`, wrong.length > 0);
}
