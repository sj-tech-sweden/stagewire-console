// Requests and one web socket to StageWire. The rules decide what to say (app/src/engine/stagewire.js).
import tls from 'node:tls';
import { WebSocket } from '#ws';

const PATIENCE = 20000; // ms

// The certificates that this computer trusts count too, for a StageWire with one of a company's own
let trusted = false;
function trust(url) {
  if (trusted || !/^(https|wss):/.test(url)) return;
  trusted = true;
  try { tls.setDefaultCACertificates([...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])]); } catch (e) { console.error(`the certificates of this computer can't be read: ${e.message}`); }
}

async function ask(method, url, headers, body) {
  trust(url);
  // The key is in the headers, so only a plain page may send us somewhere else, and never to a less safe place
  const plain = !headers.authorization && !headers['x-refresh-token'] && method === 'GET';
  const signal = AbortSignal.timeout(PATIENCE);
  for (let at = url, left = 10; ; left--) {
    const response = await fetch(at, { method, headers, ...(body && { body }), redirect: 'manual', signal });
    const next = plain && left && response.status >= 300 && response.status < 400 && response.headers.get('location');
    const to = next && new URL(next, at);
    if (!to || !['http:', 'https:'].includes(to.protocol) || (new URL(at).protocol === 'https:' && to.protocol !== 'https:')) return [response.status, await response.text(), at];
    await response.body?.cancel();
    at = to.href;
  }
}

/** `answered(id, status, text, url)` has status 0 and the reason when there was no answer. `heard(what, text)` is about the socket. */
export function createWeb(answered, heard) {
  let socket = null;
  function close() {
    socket?.removeAllListeners().on('error', () => {}).close(); // what it still has to say is about the past
    socket = null;
  }
  return {
    request(id, method, url, headers, body) {
      let wanted = {};
      try { wanted = JSON.parse(headers || '{}'); } catch { /* none */ }
      ask(method, url, wanted, body).catch((e) => [0, e.name === 'TimeoutError' ? 'it takes too long' : e.cause?.message || e.message, url]).then((answer) => answered(id, ...answer));
    },
    open(url) {
      close();
      trust(url);
      let why = '';
      try { socket = new WebSocket(url, { handshakeTimeout: PATIENCE }); } catch (e) { setImmediate(() => heard('closed', e.message)); return; }
      socket.on('open', () => heard('open', ''));
      socket.on('message', (text) => heard('text', String(text)));
      socket.on('error', (e) => { why = e.message; });
      socket.on('close', () => heard('closed', why)); // also when it never got through
    },
    // On a slow line the light is left out rather than sent too late
    send(text) { if (socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < 256 * 1024) socket.send(text); },
    close,
  };
}
