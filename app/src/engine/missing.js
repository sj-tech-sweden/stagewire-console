// Another screen can have deleted something a moment ago. Then a command that is about it says so, and takes no step.

const PRESET = new Set(['setPreset', 'copyPreset', 'setEffect', 'storeStep', 'setStep', 'removeStep', 'storePreset', 'storeLook', 'editLook', 'trimLook']);
const FIXTURE = new Set(['patchName', 'patchNumber', 'patchMove']);
const FIXTURES = new Set(['patchAddress', 'patchType', 'patchPlace', 'patchHang', 'patchRemove']);
const CUE = new Set(['editCue', 'cueTime', 'trimCue', 'blockCue', 'removeCue', 'changeCue']);
const EXECUTOR = new Set(['go', 'back', 'press', 'fader', 'setExec', 'goto', 'off', 'flash', 'level', 'storeCue']);
const NAMES = { presets: 'preset', groups: 'group', executors: 'executor' };
const gone = (what) => `That ${what} is not there any more`;

// Gives { problem } or { args }: without the fixtures that are gone, when others are left
export function withoutGone({ show }, command, args) {
  const has = (kind, id) => show[kind].some((one) => one.id === id);
  if (CUE.has(command) && !show.executors.find((x) => x.id === args.exec)?.cues[args.cue]) return { problem: gone('cue') };
  if (EXECUTOR.has(command) && !has('executors', args.exec)) return { problem: gone('executor') };
  if (PRESET.has(command) && args.id !== undefined && !has('presets', args.id)) return { problem: gone('preset') };
  if (command === 'storeGroup' && args.id !== undefined && !has('groups', args.id)) return { problem: gone('group') };
  if (['rename', 'remove'].includes(command) && !has(args.kind, args.id)) return { problem: gone(NAMES[args.kind]) };
  if (FIXTURE.has(command) && !has('fixtures', args.id)) return { problem: gone('fixture') };
  if (command === 'storeEvent' && args.id !== undefined && !show.timecode.events.some((e) => e.id === args.id)) return { problem: gone('event') };
  if (FIXTURES.has(command)) {
    const ids = args.ids.filter((id) => has('fixtures', id));
    return ids.length ? { args: { ...args, ids } } : { problem: gone('fixture') };
  }
  return { args };
}
