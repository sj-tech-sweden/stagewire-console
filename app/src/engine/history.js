// What a step that can be undone is called, such as "stored cue 3 in Chorus". Every command that calls
// remember() has a line here; test/history.test.js checks that.

import { FX } from './effects.js';
import { execName } from './desk.js';
import { ATTRS, FX_ATTRS, TYPES } from './rig.js';

const count = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const KINDS = { executors: 'executor', groups: 'group', presets: 'preset' };
const kindName = (type) => TYPES.find((t) => t.id === type)?.name.toLowerCase() ?? 'values';

// was, is: { show, selection, programmer, blind, preview } before and after the command
const TEXTS = (args, was, is) => {
  const find = (kind, id) => was.show[kind].find((one) => one.id === id) ?? is.show[kind].find((one) => one.id === id);
  const exec = (id = args.exec) => execName(was.show.executors.find((x) => x.id === id) ?? {}) || execName(is.show.executors.find((x) => x.id === id) ?? {}) || `executor ${id}`;
  const cue = (at = args.cue, id = args.exec) => `cue ${was.show.executors.find((x) => x.id === id)?.cues[at]?.no ?? at + 1} in ${exec(id)}`;
  const named = (id = args.id) => find('presets', id)?.name ?? 'a preset';
  const fixtures = (ids) => (ids.length === 1 ? `fixture ${ids[0]}` : count(ids.length, 'fixture'));
  const picked = () => fixtures(was.selection);
  const attr = () => (ATTRS[args.attr]?.name ?? kindName(FX_ATTRS[args.attr])).toLowerCase();
  const truss = () => (was.show.stage?.trusses.find((t) => t.id === args.id) ?? is.show.stage?.trusses.find((t) => t.id === args.id))?.name ?? 'a truss';
  // The one that is new in a list, when there is one
  const added = (kind) => is.show[kind].find((one) => !was.show[kind].some((old) => old.id === one.id));
  const stored = (kind) => (added(kind) ? `stored ${added(kind).name}` : `changed ${find(kind, args.id)?.name}`);
  return {
    openShow: () => `opened ${is.show.name}`,
    nameShow: () => `renamed the show to ${is.show.name}`,
    blind: () => (is.blind ? 'went into Blind' : args.keep ? 'brought the values from Blind' : 'threw away the values from Blind'),
    changeCue: () => `opened ${cue()} in Blind`,
    cueDone: () => (was.preview ? `${args.keep ? 'saved' : 'cancelled'} ${cue(was.preview.cue, was.preview.exec)}` : 'closed a cue'),
    nudge: () => `turned ${attr()} of ${picked()}`,
    set: () => (args.quiet ? `turned ${attr()} of ${picked()}` : `set ${attr()} of ${picked()}${ATTRS[args.attr].raw || ATTRS[args.attr].snap ? '' : ` to ${Math.round(args.value * 10) / 10}${ATTRS[args.attr].unit}`}`),
    spread: () => `spread ${attr()} over ${picked()}`,
    preset: () => `set ${named()}`,
    pressPreset: () => `pressed ${named()}`,
    newEffect: () => `made the effect ${added('presets')?.name ?? FX[args.shape]?.name}`,
    newTime: () => `made the fade ${args.name}`,
    copyPreset: () => `copied ${named()}`,
    setPreset: () => `changed ${named()}`,
    setEffect: () => `changed ${named()}`,
    storeStep: () => `stored a step in ${named()}`,
    setStep: () => `changed a step in ${named()}`,
    removeStep: () => `deleted a step from ${named()}`,
    effectOff: () => 'took the effects off',
    clear: () => 'cleared the values',
    clearAll: () => 'cleared everything',
    allOff: () => 'stopped everything',
    letGo: () => `let go of ${args.attr ? attr() : kindName(args.type)}`,
    giveBack: () => `gave back ${kindName(args.type)}`,
    setExec: () => `set up ${exec()}`,
    storeGroup: () => stored('groups'),
    storeLook: () => stored('presets'),
    storePreset: () => stored('presets'),
    editLook: () => `took ${named()} to the stage`,
    trimLook: () => `took values out of ${named()}`,
    storeCue: () => {
      const before = was.show.executors.find((x) => x.id === args.exec)?.cues ?? [];
      const after = is.show.executors.find((x) => x.id === args.exec)?.cues ?? [];
      const made = after.find((c) => !before.some((old) => old.no === c.no));
      return made ? `stored cue ${made.no} in ${exec()}` : `changed a cue in ${exec()}`;
    },
    editCue: () => `changed ${cue()}`,
    cueTime: () => `changed the times of ${cue()}`,
    trimCue: () => `took values out of ${cue()}`,
    blockCue: () => `${args.on === false ? 'unblocked' : 'blocked'} ${cue()}`,
    moveExec: () => {
      const [from, to] = [args.exec, args.to].map((id) => was.show.executors.find((x) => x.id === id));
      return to.cues.length || to.kind ? `swapped ${exec(from.id)} and ${exec(to.id)}` : `moved ${exec()} to executor ${to.id}`;
    },
    copyExec: () => `copied ${exec()} to executor ${args.to}`,
    removeCue: () => `deleted ${cue()}`,
    rename: () => `renamed ${find(args.kind, args.id)?.name || `${KINDS[args.kind]} ${args.id}`} to ${args.name}`,
    remove: () => `deleted ${args.kind === 'executors' ? exec(args.id) : find(args.kind, args.id)?.name ?? `a ${KINDS[args.kind]}`}`,
    park: () => `parked ${fixtures(args.ids ?? was.selection)}`,
    unpark: () => (args.all ? 'unparked all' : `unparked ${fixtures(args.ids ?? was.selection)}`),
    stagewireJob: () => (args.job ? `chose the job ${args.job.title}` : 'let go of the job'),
    takeRig: () => (args.sent?.length ? 'synced the rig with StageWire' : 'took the rig from StageWire'),
    patchAdd: () => `added ${count(args.count ?? 1, 'fixture')}`,
    patchName: () => `renamed fixture ${args.id}`,
    setGroup: () => `changed the group ${find('groups', args.id)?.name}`,
    patchNumber: () => `gave fixture ${args.id} the number ${args.to}`,
    patchAddress: () => `changed the address of ${fixtures(args.ids)}`,
    patchType: () => `changed the type of ${fixtures(args.ids)}`,
    typesSave: () => 'changed a fixture type',
    typesReset: () => 'reset a fixture type',
    patchPlace: () => `moved ${fixtures(args.ids)}`,
    patchHang: () => `changed how ${fixtures(args.ids)} ${args.ids.length === 1 ? 'hangs' : 'hang'}`,
    patchMove: () => `moved fixture ${args.id}`,
    patchRemove: () => `deleted ${fixtures(args.ids)}`,
    stageSize: () => 'changed the size of the stage',
    truss: () => `changed ${truss()}`,
    trussRemove: () => `deleted ${truss()}`,
    setTimecode: () => 'set up the timecode',
    storeEvent: () => (args.id === undefined ? 'stored an event in the timeline' : 'changed an event in the timeline'),
    moveEvents: () => `moved ${count(args.ids.length, 'event')} in the timeline`,
    removeEvents: () => `deleted ${count(args.ids.length, 'event')} from the timeline`,
    importEvents: () => 'took events into the timeline',
  };
};

export const NAMED = Object.keys(TEXTS({}, {}, {}));

export function stepText(command, args, was, is) {
  try {
    return TEXTS(args, was, is)[command]() || 'a change';
  } catch {
    return 'a change'; // something odd in the command. It can still be undone
  }
}
