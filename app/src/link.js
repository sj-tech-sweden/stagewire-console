// The way to the engine, when this page was opened by the console program (engine/console). The
// engine there is the one that counts. The one in this page runs the same commands, so the screen
// answers at once, and the two compare notes when nothing happens. On its own, as in the version to
// click around in, the page is its own engine and nothing goes to any lights.

import { ref } from 'vue';
import { digestOf } from './engine/digest.js';

export const hosted = !!globalThis.document?.querySelector('meta[name="console-engine"]');
export const link = ref(hosted ? 'lost' : 'none'); // 'none', 'on' or 'lost'
export const lights = ref(null); // what the outputs do, from the engine
export const midi = ref([]); // the MIDI controllers that the engine knows
export const moved = ref(null); // the control on one of them that was used last

export const stagewire = ref(null); // the connection to StageWire, as the engine sees it
export const askStagewire = (what, more = {}) => socket?.send(JSON.stringify({ type: 'stagewire', do: what, ...more }));
export const fromStagewire = ref(null); // the last answer: swJobs, swRig, swProblem or swChanged

export const timecode = ref(null); // the clock and where it comes from
export const ask = (type, message) => { if (socket?.readyState === 1) socket.send(JSON.stringify({ type, ...message })); };

export const GONE = 'The engine does not answer. The lights stay as they are';

let ahead = 0; // how much further the engine's clock is than this page's
export const now = () => performance.now() / 1000 + ahead;

let socket;
export const setLights = (set) => socket?.send(JSON.stringify({ type: 'lights', set }));

export const setMidi = (set) => socket?.send(JSON.stringify({ type: 'midi', set }));

// Follows the engine at the other end. `changed` is called when something came in, and `say` when a
// controller asked for something that can't be done.
export function connect(engine, changed, say) {
  if (!hosted) return;
  const alone = engine.run;
  const waiting = new Set(); // commands that have no answer yet
  let count = 0;
  let heard = 0;
  const send = (message) => socket.send(JSON.stringify(message));

  engine.run = (command, args) => {
    if (link.value !== 'on') return GONE;
    // Only the engine knows every step back, so it sends the whole show as it was
    const problem = command === 'undo' ? undefined : alone(command, args);
    if (!problem) {
      waiting.add(++count);
      send({ type: 'command', n: count, command, args });
    }
    return problem;
  };

  const answers = {
    snapshot({ at, type, ...from }) {
      ahead = at - performance.now() / 1000;
      engine.restore(from);
      link.value = 'on';
    },
    command({ command, args }) { alone(command, args); },
    ack({ n, problem }) {
      waiting.delete(n);
      if (problem) send({ type: 'again' });
    },
    sync({ at, beat, digest }) {
      if (link.value !== 'on') return;
      // The message took a moment, never the other way round
      ahead = Math.max(ahead, at - performance.now() / 1000);
      engine.follow(beat);
      if (digest !== undefined && !waiting.size && digest !== digestOf(engine.state)) send({ type: 'again' });
    },
    lights({ type, ...now_ }) { lights.value = now_; },
    midi({ devices }) { midi.value = devices; },
    moved({ name, key }) { moved.value = { name, key }; },
    say({ text }) { say(text, true); },
    stagewire({ type, ...now_ }) { stagewire.value = now_; },
    timecode(message) { timecode.value = message; },
    swJobs(message) { fromStagewire.value = message; },
    swRig(message) { fromStagewire.value = message; },
    swProblem(message) { fromStagewire.value = message; },
    swChanged(message) { fromStagewire.value = { ...message }; },
  };

  function open() {
    socket = new WebSocket(`ws://${location.host}/`);
    socket.onmessage = ({ data }) => {
      heard = performance.now();
      const message = JSON.parse(data);
      answers[message.type]?.(message);
      if (message.type !== 'sync') changed();
    };
    socket.onclose = () => {
      link.value = 'lost';
      waiting.clear();
      setTimeout(open, 1000);
    };
  }
  open();
  // The engine says something every second. A long silence means that it hangs.
  setInterval(() => { if (link.value === 'on' && performance.now() - heard > 4000) link.value = 'lost'; else if (link.value === 'lost' && socket.readyState === 1 && performance.now() - heard < 1500) send({ type: 'again' }); }, 1000);
}
