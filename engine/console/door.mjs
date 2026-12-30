// Serves the screen: one page and one web socket on the same port. There is one door for this computer
// and one for other devices (app/src/engine/remote.js). Only a request for an address we know gets an answer.
import http from 'node:http';
import { WebSocketServer } from '#ws';

const STRANGER = 4096; // bytes. Until we know who it is it has nothing longer to say
const LONGEST = 64 << 20;

/** `names` are the addresses it answers to. `asks` has arrived(socket, stranger), and for this computer also quit() and unsaved(). */
export function createDoor(page, names, outside, asks) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: LONGEST });
  const own = Buffer.from(page.replace('<head>', `<head><meta name="console-engine" content="${outside ? 'outside' : 'here'}">`)); // tells the page that we are here
  const known = (request) => names.includes(request.headers.host);

  const server = http.createServer({ headersTimeout: 30000, requestTimeout: 30000, connectionsCheckingInterval: 5000 }, (request, response) => {
    response.setHeader('Connection', 'close');
    const ours = known(request) && !outside && request.headers['x-console'] !== undefined; // a web page can't send this header to us
    if (ours && request.method === 'POST' && request.url === '/quit') {
      response.writeHead(204).end();
      return asks.quit();
    }
    if (ours && request.method === 'GET' && request.url === '/unsaved') return response.end(asks.unsaved() ? 'yes' : 'no');
    const found = known(request) && request.method === 'GET' && (request.url === '/' || request.url.startsWith('/?'));
    response.writeHead(found ? 200 : 404, { 'Content-Type': found ? 'text/html; charset=utf-8' : 'text/plain', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store' });
    return response.end(found ? own : 'Not here');
  });
  if (outside) server.maxConnections = 32;

  server.on('upgrade', (request, socket, head) => {
    socket.on('error', () => {});
    // A browser always says which page it is. Something else, such as Companion, has no page but needs a key.
    const { origin } = request.headers;
    if (!known(request) || (origin && !names.some((name) => origin === `http://${name}`))) return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    return sockets.handleUpgrade(request, socket, head, (it) => {
      it.stranger = outside || !origin;
      // ws keeps a long message until it is complete. A stranger doesn't get that far.
      let since = head.length;
      const count = (data) => {
        if (!it.stranger) return socket.off('data', count);
        since += data.length;
        return since > STRANGER * 2 ? it.terminate() : undefined;
      };
      if (it.stranger) socket.prependListener('data', count);
      it.on('message', (data) => {
        since = 0;
        if (it.stranger && data.length > STRANGER) it.terminate();
      });
      it.on('error', () => {}); // close follows
      asks.arrived(it, it.stranger);
    });
  });

  return {
    listen: (port, address) => new Promise((done, fail) => { server.once('error', fail); server.listen(port, address, done); }),
    /** Everyone goes, but not at once: the one who closes it may be in the middle of something */
    close() {
      server.close();
      setImmediate(() => { for (const it of sockets.clients) it.terminate(); server.closeAllConnections(); });
    },
  };
}
