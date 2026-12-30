// The lock for a show that runs. What plays or sets values works, and what changes the show does not. A
// command that is not named here is refused, so a new one has to be added when it belongs to playing.

import { PLAYBACK } from './remote.js';

const LIVE = new Set([
  ...PLAYBACK, 'lock', 'undo', 'redo', 'select', 'step', 'order', 'part', 'spread', 'fan', 'highlight', 'lowlight', 'set', 'nudge', 'preset', 'pressPreset', 'poolOn', 'hold', 'togglesOff',
  'effectOff', 'setFade', 'clear', 'clearAll', 'letGo', 'giveBack', 'blind', 'park', 'unpark',
]);
export const LOCKED = 'The show is locked. Hold the lock at the top to change it';

// One executor can be locked by itself. These are the commands that change what is on it.
const CHANGES = ['storeCue', 'editCue', 'cueTime', 'removeCue', 'trimCue', 'blockCue', 'changeCue', 'setExec'];

// Why a command may not run now, or nothing
export function refusal(state, command, args) {
  if (state.locked && !LIVE.has(command)) return LOCKED;
  const ids = CHANGES.includes(command) ? [args.exec] : ['remove', 'rename'].includes(command) && args.kind === 'executors' ? [args.id]
    : command === 'moveExec' ? [args.exec, args.to] : command === 'copyExec' ? [args.to] : [];
  const id = ids.find((one) => state.show.executors.find((e) => e.id === one)?.locked);
  if (id === undefined) return undefined;
  if (command === 'setExec' && Object.keys(args).every((key) => ['exec', 'locked'].includes(key))) return undefined;
  return `Executor ${id} is locked`;
}
