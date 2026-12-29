// Several windows on this computer, for one with more screens. Each is a page of its own that follows the
// engine by itself. What only the pages know, such as that Store is lit, goes over a channel between them.

import { watch } from 'vue';
import { hosted, outside } from './link.js';

export const windowNo = Number(/^#window=([1-9]\d?)$/.exec(globalThis.location?.hash ?? '')?.[1] ?? 1);
export const canOpen = hosted && !outside;
// The app takes this over and gives the window its number (desktop/main.cjs). In a browser it is the next one.
export const openAnother = () => window.open(`/#window=${windowNo + 1}`, `console-${windowNo + 1}`, 'popup,width=1280,height=800');
if (canOpen && windowNo > 1) document.title += ` ${windowNo}`;

const channel = canOpen && globalThis.BroadcastChannel ? new BroadcastChannel('stagewire-console') : null;
const takes = {};
channel?.addEventListener('message', ({ data }) => takes[data.name]?.(data.value));

// Keeps something the same in every window. `wanted` can say no to what another one sends.
export function share(name, one, wanted = () => true) {
  let known = one.value;
  watch(one, (value) => {
    if (value === known) return;
    known = value;
    channel?.postMessage({ name, value });
  }, { flush: 'sync' });
  takes[name] = (value) => {
    if (!wanted(value)) return;
    known = value;
    one.value = value;
  };
}
