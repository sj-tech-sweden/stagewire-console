// The way to the engine, when this page was opened by the console program (engine/console). The
// engine there is the one that counts. The one in this page runs the same commands, so the screen
// answers at once, and the two compare notes when nothing happens. On its own, as in the version to
// click around in, the page is its own engine and nothing goes to any lights.

import { ref, shallowRef } from 'vue';
import { digestOf } from './engine/digest.js';
import { PLAYBACK } from './engine/remote.js';

const engineSays = globalThis.document?.querySelector('meta[name="console-engine"]')?.content;
export const hosted = !!engineSays;
export const outside = engineSays === 'outside'; // this page is on another device than the engine
export const link = ref(hosted ? 'lost' : 'none'); // 'none', 'on' or 'lost'
export const lights = ref(null); // what the outputs do, from the engine
export const midi = ref([]); // the MIDI controllers that the engine knows
export const moved = ref(null); // the control on one of them that was used last

export const wantedLayout = shallowRef({}); // { no, window }: a button on a controller asked for it

export const stagewire = ref(null); // the connection to StageWire, as the engine sees it
export const askStagewire = (what, more = {}) => socket?.send(JSON.stringify({ type: 'stagewire', do: what, ...more }));
export const fromStagewire = ref(null); // the last answer: swJobs, swRig, swSynced, swOutdated, swFixtures, swSent, swTaken, swProblem or swChanged

export const timecode = ref(null); // the clock and where it comes from
export const ownFixtures = shallowRef([]); // My fixtures, kept apart from the show
export const earlierShows = shallowRef([]); // { file, name, at }: the ones that made place for another, the last one first
export const earlierShow = shallowRef(null); // { file, text }: one that was asked for
export const ask = (type, message) => { if (socket?.readyState === 1) socket.send(JSON.stringify({ type, ...message })); };

export const remote = ref(null); // the other devices, for a screen on the engine's own computer
// On another device: who it is. A key from an earlier time gets it in, or a code that the console shows.
const KEY = 'stagewire-console.device.v1';
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const store = (key) => { try { if (key) localStorage.setItem(KEY, JSON.stringify(key)); else localStorage.removeItem(KEY); } catch { /* then it asks again next time */ } };
export const door = ref({ step: outside ? 'knocking' : 'in', why: '', name: '' }); // 'code', 'knocking' or 'in'
export const level = ref('full'); // or 'playback'

export const GONE = 'The engine does not answer. The lights stay as they are';
const ONLY = 'This device can only play back';

let ahead = 0; // how much further the engine's clock is than this page's
export const now = () => performance.now() / 1000 + ahead;

let socket;
export const setLights = (set) => socket?.send(JSON.stringify({ type: 'lights', set }));

export const setMidi = (set) => socket?.send(JSON.stringify({ type: 'midi', set }));

// Follows the engine at the other end. `changed` is called when something came in, and `say` when a
// controller asked for something that can't be done. `keys` is what keys on another device do here: key(key),
// tap({ kind, id }) and pad(), which is asked for what is lit and typed.
export function connect(engine, changed, say, keys) {
  if (!hosted) return;
  const alone = engine.run;
  const waiting = new Set(); // commands that have no answer yet
  let count = 0;
  let heard = 0;
  const send = (message) => socket.send(JSON.stringify(message));

  engine.run = (command, args) => {
    if (link.value !== 'on') return GONE;
    if (level.value === 'playback' && !PLAYBACK.includes(command)) return ONLY;
    // Only the engine knows every step back, so it sends the whole show as it was
    const problem = ['undo', 'redo'].includes(command) ? undefined : alone(command, args);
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
      if (!outside) keys.pad();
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
    layout({ no, window }) { if (!outside) wantedLayout.value = { no, window }; },
    say({ text }) { say(text, true); },
    key({ key }) { keys.key(key); },
    tap(target) { keys.tap(target); },
    pad() { keys.pad(); },
    stagewire({ type, ...now_ }) { stagewire.value = now_; },
    timecode(message) { timecode.value = message; },
    fixtures({ list }) { ownFixtures.value = list; },
    earlier({ shows }) { earlierShows.value = shows; },
    earlierShow({ file, text }) { earlierShow.value = { file, text }; },
    remote({ type, ...now_ }) { remote.value = now_; },
    welcome({ level: mine, name, token }) {
      if (token) store({ token });
      code = null;
      level.value = mine;
      door.value = { step: 'in', why: '', name };
    },
    refused({ why }) {
      if (why === 'token' || why === 'removed') store(null);
      // An old key and a new code: try the code
      if (why === 'token' && code) return open();
      code = null;
      leave();
      door.value = { ...door.value, step: 'code', why };
    },
    swJobs(message) { fromStagewire.value = message; },
    swRig(message) { fromStagewire.value = message; },
    swSynced(message) { fromStagewire.value = message; },
    swOutdated(message) { fromStagewire.value = message; },
    swProblem(message) { fromStagewire.value = message; },
    swFixtures(message) { fromStagewire.value = message; },
    swSent(message) { fromStagewire.value = message; },
    swTaken(message) { fromStagewire.value = message; },
    swChanged(message) { fromStagewire.value = { ...message }; },
  };

  let code = null; // { code, name } that someone typed or scanned
  let again;
  // Drops the connection without waiting for the other end, which may be out of reach
  function leave() {
    clearTimeout(again);
    if (socket) {
      socket.onopen = socket.onmessage = socket.onclose = null;
      socket.close();
      socket = null;
    }
    link.value = 'lost';
    waiting.clear();
  }
  function open() {
    leave();
    if (outside && !code && !stored()) return void (door.value = { ...door.value, step: 'code' });
    heard = performance.now();
    socket = new WebSocket(`ws://${location.host}/`);
    if (outside) {
      socket.onopen = () => {
        const key = stored();
        send(key ? { type: 'hello', token: key.token } : { type: 'pair', ...code });
      };
    }
    socket.onmessage = ({ data }) => {
      heard = performance.now();
      const message = JSON.parse(data);
      answers[message.type]?.(message);
      if (message.type !== 'sync') changed();
    };
    socket.onclose = () => {
      leave();
      again = setTimeout(open, 1000);
    };
  }
  enter = (typed, name) => {
    code = { code: typed, name };
    door.value = { ...door.value, step: 'knocking', why: '' };
    open();
  };
  forget = () => {
    if (socket?.readyState === 1) send({ type: 'leave' });
    setTimeout(() => {
      store(null);
      open();
      door.value = { ...door.value, why: '' };
    }, 200);
  };
  // The address in the picture that a camera reads has the code in it, after the #, so it is never sent as part of the address
  const scanned = /^#pair=(\d{6})$/.exec(globalThis.location?.hash ?? '')?.[1];
  if (scanned) history.replaceState(null, '', location.pathname);
  if (outside && scanned) code = { code: scanned, name: thisDevice() };
  open();
  // Back from sleep, or on the network again: don't wait
  if (outside) for (const what of ['online', 'visibilitychange', 'pageshow']) (what === 'visibilitychange' ? document : window).addEventListener(what, ({ type, persisted }) => { if ((type !== 'pageshow' || persisted) && !document.hidden && link.value === 'lost' && door.value.step !== 'code') open(); });
  // Both ends say something every second. A long silence means that the other one hangs or is out of reach.
  setInterval(() => {
    if (!socket) return;
    const silent = performance.now() - heard;
    if (link.value === 'on' && silent > 4000) link.value = 'lost';
    if (socket.readyState === 1 && door.value.step === 'in') {
      send({ type: 'here' });
      if (link.value === 'lost' && silent < 1500) send({ type: 'again' });
    }
    if (outside && silent > 6000) open();
  }, 1000);
}

// Gets this device in with a code, and out again for good
export let enter = () => {};
export let forget = () => {};
export function thisDevice() {
  const { userAgent = '', maxTouchPoints = 0 } = globalThis.navigator ?? {};
  if (/iPhone/.test(userAgent)) return 'iPhone';
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'iPad'; // it says it is a Mac
  if (/Android/.test(userAgent)) return /Mobile/.test(userAgent) ? 'Android phone' : 'Android tablet';
  return /Macintosh/.test(userAgent) ? 'Mac' : /Windows/.test(userAgent) ? 'Windows computer' : 'Computer';
}
