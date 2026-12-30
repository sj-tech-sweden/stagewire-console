// The keys of a keyboard, wherever the hand was last. What someone types in a field stays there.
import { nextList } from './engine/desk.js';
import { level } from './link.js';
import { cancel, editing } from './useLayouts.js';
import { arm, armed, arranging, line, run, say, state, travel } from './useConsole.js';

let byKeys = false; // going from key to key with Tab, where Space presses the one that it is on
let swallowed = false;

function goOn() {
  const exec = nextList(state);
  if (!exec) return say('Space is Go for the cue list that runs. Press Go on one first');
  if (run('go', { exec: exec.id })) say(`Cue ${exec.cues[state.running[exec.id].cue].no} in ${exec.name}`);
}

function onKey(event) {
  if (event.key === 'Tab') byKeys = true;
  if (event.defaultPrevented || document.querySelector('.q-dialog, .q-menu')) return;
  const only = level.value === 'playback';
  const at = document.activeElement;
  const commands = document.getElementById('command-line');
  const typing = at?.matches('input, textarea, select, [contenteditable]') && !(at === commands && !line.value);
  const command = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (event.key === 'Escape') {
    if (only) return;
    if (editing.value) cancel();
    else if (arranging.value) arranging.value = false;
    else if (armed.value) arm(armed.value);
    else run('clear');
  } else if (typing || editing.value || event.altKey) return;
  else if (command && !only && (key === 'z' || key === 'y')) {
    event.preventDefault();
    travel(key === 'y' || event.shiftKey ? 'redo' : 'undo');
  } else if (command) return;
  else if (event.key === ' ' && !(byKeys && at?.matches('button, a, [tabindex]'))) {
    // Without this the key that was clicked last would be pressed again
    event.preventDefault();
    event.stopPropagation();
    swallowed = true;
    if (!event.repeat) goOn();
  } else if (/^[\d+-]$/.test(event.key) && commands && at !== commands) {
    event.preventDefault();
    commands.focus();
    line.value += event.key;
  }
}
function onKeyUp(event) {
  if (event.key !== ' ' || !swallowed) return;
  swallowed = false;
  event.preventDefault();
  event.stopPropagation();
}
const onPointer = () => { byKeys = false; };

const HEARD = [['keydown', onKey], ['keyup', onKeyUp], ['pointerdown', onPointer]];
export const listen = () => { for (const [name, what] of HEARD) window.addEventListener(name, what, true); };
export const unlisten = () => { for (const [name, what] of HEARD) window.removeEventListener(name, what, true); };
