// The connection to StageWire. It lives in the engine, because the lights in StageWire's 3D view come
// from here and go on without a screen, and because no screen should ever see the key to the account.
//
// Signing in happens in the browser: StageWire shows the same code as the console, and the person
// allows it there. Then this reads the jobs and the rig for the screens, and keeps a socket open to
// the job of the show. On that socket it hears that the rig changed, and it sends the light while
// somebody looks at it (StageWire's api/app/domains/lighting/live_console.py).
//
// `io` does the talking (engine/console/web.mjs): http(id, method, url, headers, body) answers in
// `web`, socketOpen(url), socketSend(text) and socketClose() answer in `socket`. saveStagewire(text)
// keeps the key on this computer, apart from the show, and computer() is the name of this computer.

const API = '/api/v1';
const OWN = '/lighting/own-fixtures/console';
const JOBS = 50; // a page of StageWire's own list; the search finds the rest
const POLL = 2; // seconds between two looks if it is allowed yet
const RENEW = 45 * 60; // StageWire's short key lasts an hour
const HELLO = 10;
const FRAME = 0.04; // 25 times a second is as smooth as the 3D view draws
const WHOLE = 2; // every universe whole again, for a view that missed something
const REFUSED = 'StageWire has signed this console out. Connect it again.';

// What someone types: with or without https, and maybe the address of a page in it
export function tidyAddress(text) {
  const found = /^\s*(?:(https?):\/\/)?([^\s/?#@]+)/i.exec(text ?? '');
  if (!found) return '';
  const host = found[2].toLowerCase();
  const near = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|[^.]+(:\d+)?$|.*\.(local|lan)(:\d+)?$)/.test(host);
  return `${(found[1] ?? (near ? 'http' : 'https')).toLowerCase()}://${host}`;
}

export function createStagewire(io, saved, { engine, tell, send }) {
  let kept = {}; // { address, api, refresh, who, editor }
  try { kept = JSON.parse(saved) ?? {}; } catch { /* never connected */ }
  let step = kept.refresh ? 'on' : 'off'; // 'off', 'asking', 'waiting' for the person, or 'on'
  let problem = '';
  let asked = null; // { code, link, device } while waiting
  let pollAt = 0;
  let time = 0;

  const calls = new Map();
  let count = 0;
  let round = 0; // goes up when the person cancels or signs out, so late answers are dropped
  const http = (method, url, { headers = {}, body } = {}, done) => {
    const now = round;
    calls.set(++count, (...answer) => { if (now === round) done(...answer); });
    io.http(count, method, url, JSON.stringify({ accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}), ...headers }), body ? JSON.stringify(body) : '');
  };
  const read = (text) => { try { return JSON.parse(text); } catch { return null; } };
  const why = (status, text) => {
    if (!status) return `StageWire can’t be reached: ${text}`;
    const detail = read(text)?.detail;
    return typeof detail === 'string' ? detail : `StageWire answered with error ${status}`;
  };

  // --- the key ---
  let access = '';
  let renewed = -Infinity;
  let queue = null; // who waits for a new key
  const keep = () => io.saveStagewire(JSON.stringify(kept));
  function take({ access_token, refresh_token, user }) {
    access = access_token;
    renewed = time;
    kept = { ...kept, refresh: refresh_token, who: user.full_name || user.email, editor: ['admin', 'manager'].includes(user.role) };
    keep();
  }
  function forget(text = '') {
    round++;
    calls.clear();
    queue = null;
    access = '';
    kept = { address: kept.address };
    keep();
    step = 'off';
    problem = text;
    hangUp();
  }
  // done(text of what went wrong)
  function renew(done) {
    if (queue) return void queue.push(done);
    queue = [done];
    http('POST', `${kept.api}${API}/auth/refresh`, { headers: { 'x-refresh-token': kept.refresh } }, (status, text) => {
      const waiting = queue;
      queue = null;
      const answer = status === 200 ? read(text) : null;
      if (answer) take(answer);
      else if (status === 401) return forget(REFUSED);
      for (const one of waiting) one(answer ? '' : why(status, text));
    });
  }
  // done(text of what went wrong, the answer, its status)
  function api(path, done, { method = 'GET', body } = {}, again = true) {
    const go = () => http(method, `${kept.api}${API}${path}`, { headers: { authorization: `Bearer ${access}` }, body }, (status, text) => {
      if (status === 401 && again) {
        access = '';
        api(path, done, { method, body }, false);
      } else done(status === 200 ? '' : why(status, text), text, status);
    });
    if (access && time - renewed < RENEW) go();
    else renew((text) => (text ? done(text, '', 0) : go()));
  }

  // --- signing in ---
  function connect({ address }) {
    if (step === 'on') return;
    round++;
    const wanted = tidyAddress(address);
    if (!wanted) return void (problem = 'Type the address you open StageWire on');
    kept = { address: wanted };
    step = 'asking';
    problem = '';
    const stop = (text) => { step = 'off'; problem = text; };
    // StageWire's own page says where its API is. It can be on another address.
    http('GET', `${wanted}/env-config.js`, {}, (status, text, url) => {
      if (!status) return stop(why(0, text));
      const site = tidyAddress(url || wanted); // it may have sent us on, from http to https
      const said = status === 200 && /API_BASE_URL["']?\s*:\s*["'](https?:\/\/[^"']+?)\/*["']/.exec(text);
      kept = { address: site, api: said ? said[1] : site };
      http('POST', `${kept.api}${API}/auth/devices/start`, { body: { name: `StageWire Console on ${io.computer() || 'a computer'}`.slice(0, 80) } }, (code, reply) => {
        const start = code === 200 ? read(reply) : null;
        if (!start?.device_code) {
          if ([404, 405].includes(code)) return stop(read(reply)?.detail ? 'This StageWire is too old for the console. Update StageWire first.' : 'There is no StageWire on that address');
          return stop(start || code === 200 ? 'There is no StageWire on that address' : why(code, reply));
        }
        asked = { device: start.device_code, code: start.user_code, link: `${site}${start.path}` };
        step = 'waiting';
        pollAt = time + POLL;
        say();
      });
    });
  }
  function poll() {
    pollAt = Infinity; // until this one is answered
    http('POST', `${kept.api}${API}/auth/devices/collect`, { body: { device_code: asked.device } }, (status, text) => {
      pollAt = time + POLL;
      if (status === 202 || !status || status >= 500) return; // not yet, or a network that comes back
      const answer = status === 200 ? read(text) : null;
      if (answer) {
        asked = null;
        step = 'on';
        problem = '';
        return take(answer);
      }
      asked = null;
      step = 'off';
      problem = status === 403 ? 'It was not allowed in StageWire' : 'Nobody allowed it in time. Try again.';
    });
  }

  // --- the job of the show, and its light ---
  let room = null; // { job, at, open, hello, tries }
  let wantedUntil = 0;
  let sentAt = 0;
  let wholeAt = 0;
  let last = new Map(); // universe -> the levels that StageWire has
  function hangUp() {
    if (room) io.socketClose();
    room = null;
    wantedUntil = 0;
  }
  const tellRoom = (type, payload) => io.socketSend(JSON.stringify({ type, payload }));
  function follow() {
    const job = step === 'on' ? engine.state.show.stagewire?.id : undefined;
    if (room && room.job !== job) hangUp();
    if (!job) return;
    room ??= { job, at: 0, open: false, hello: 0, tries: 0 };
    if (room.open) {
      if (kept.editor && time - room.hello >= HELLO) {
        room.hello = time;
        tellRoom('lighting.console.hello', { name: io.computer() || 'Console' });
      }
    } else if (time >= room.at) {
      const mine = room;
      mine.at = Infinity; // until it opened or failed
      mine.tries++;
      const later = () => { mine.at = time + Math.min(30, 2 ** mine.tries); };
      const go = () => {
        if (room !== mine) return;
        mine.at = time + 30; // it says when it opened or failed; this is for when it says nothing
        io.socketOpen(`${kept.api.replace(/^http/, 'ws')}${API}/ws/jobs/${job}?token=${encodeURIComponent(access)}`);
      };
      if (access && time - renewed < RENEW) go();
      else renew((text) => (text ? later() : go()));
    }
  }

  const status = () => ({
    type: 'stagewire', step, problem, address: kept.address ?? '', who: kept.who ?? '', editor: !!kept.editor,
    ...(asked ? { code: asked.code, link: asked.link } : {}), live: !!room?.open, seen: time < wantedUntil,
  });
  let told = '';
  function say() {
    const text = JSON.stringify(status());
    if (text !== told) tell(status());
    told = text;
  }

  // What a screen can ask for. The answers of StageWire go on as they came: a job can be big, and
  // reading it here would hold up the effects.
  const wants = {
    connect,
    cancel() { if (step !== 'on') forget(); },
    signOut() {
      if (kept.refresh) http('POST', `${kept.api}${API}/auth/logout`, { headers: { 'x-refresh-token': kept.refresh } }, () => {});
      forget();
    },
    // StageWire searches, as in its own list of jobs. The text goes back with the answer, because an
    // answer to what was typed before can come later.
    jobs({ search }, screen) {
      const text = typeof search === 'string' ? search.trim().slice(0, 200) : '';
      const path = `/jobs?newest_first=true&limit=${JOBS}${text ? `&search=${encodeURIComponent(text)}` : ''}`;
      api(path, (bad, answer) => send(screen, bad ? JSON.stringify({ type: 'swProblem', text: bad }) : `{"type":"swJobs","search":${JSON.stringify(text)},"jobs":${answer}}`));
    },
    rig({ job }, screen) {
      const parts = { job: `/jobs/${encodeURIComponent(job)}`, graph: `/jobs/${encodeURIComponent(job)}/graph`, types: `/jobs/${encodeURIComponent(job)}/fixture-types`, own: OWN };
      const got = [];
      let failed = false;
      for (const [name, path] of Object.entries(parts)) {
        api(path, (bad, answer, status) => {
          if (failed) return;
          // A StageWire from before it had own fixtures
          const none = name === 'own' && status === 404;
          const text = none ? '[]' : answer;
          if (bad && !none) {
            failed = true;
            return send(screen, JSON.stringify({ type: 'swProblem', text: bad }));
          }
          got.push(`"${name}":${text}`);
          if (got.length === 4) send(screen, `{"type":"swRig",${got.join()}}`);
        });
      }
    },
    // What was changed here to the job, all of it or nothing (changesFor in ../stagewire.js). The
    // answer has the rig as it is there now.
    push({ job, changes }, screen) {
      api(`/jobs/${encodeURIComponent(job)}/lighting/console-sync`, (bad, text, status) => {
        const { code } = (status === 409 && read(text)?.detail) || {};
        if (code) send(screen, '{"type":"swOutdated"}');
        else if ([404, 405].includes(status) && ['Not Found', 'Method Not Allowed'].includes(read(text)?.detail)) send(screen, JSON.stringify({ type: 'swProblem', text: 'This StageWire is too old to get changes from the console. Update StageWire first.' }));
        else if (status === 422) send(screen, JSON.stringify({ type: 'swProblem', text: 'StageWire did not accept the changes. Nothing was changed there.' }));
        else send(screen, bad ? JSON.stringify({ type: 'swProblem', text: bad }) : `{"type":"swSynced","job":${JSON.stringify(job)},"answer":${text}}`);
      }, { method: 'POST', body: changes });
    },
    // The fixtures that this company made itself, with every channel
    fixtures(_, screen) {
      api(OWN, (bad, text, status) => {
        if (status === 404) send(screen, '{"type":"swFixtures","fixtures":[],"old":true}');
        else send(screen, bad ? JSON.stringify({ type: 'swProblem', text: bad }) : `{"type":"swFixtures","fixtures":${text}}`);
      });
    },
    // One of ours to StageWire. When it has one of that name, the person has to say that it may be replaced.
    send({ fixture }, screen) {
      const { name, manufacturer: maker = '' } = fixture;
      api('/lighting/own-fixtures', (bad, _, status) => {
        if (status === 409) send(screen, JSON.stringify({ type: 'swTaken', name, maker }));
        else if ([404, 405].includes(status)) send(screen, JSON.stringify({ type: 'swProblem', text: 'This StageWire is too old to keep fixtures. Update StageWire first.' }));
        else if (status === 422) send(screen, JSON.stringify({ type: 'swProblem', text: `StageWire did not accept ${name}. Look at its modes: each needs a name of its own.` }));
        else send(screen, JSON.stringify(bad ? { type: 'swProblem', text: bad } : { type: 'swSent', name }));
      }, { method: 'PUT', body: fixture });
    },
  };

  return {
    status,
    message(screen, message, now) {
      time = now;
      if (Object.hasOwn(wants, message.do) && (step === 'on' || !['jobs', 'rig', 'push', 'fixtures', 'send'].includes(message.do))) wants[message.do](message, screen);
      say();
    },
    web(id, code, text, url, now) {
      time = now;
      const done = calls.get(id);
      calls.delete(id);
      done?.(code, text, url);
      say();
    },
    socket(what, text, now) {
      time = now;
      if (!room) return;
      if (what === 'open') {
        Object.assign(room, { open: true, tries: 0, hello: -Infinity });
        last = new Map();
        follow();
        tell({ type: 'swChanged' }); // it may have changed while nobody listened
      } else if (what === 'closed') {
        Object.assign(room, { open: false, at: time + Math.min(30, 2 ** room.tries) });
        room.tries = Math.max(1, room.tries);
        wantedUntil = 0;
      } else if (text.includes('"lighting.console.wanted"')) {
        if (time >= wantedUntil) last = new Map(); // a new view knows nothing yet
        wantedUntil = time + (read(text)?.payload?.seconds ?? 25);
      } else if (/"(graph\.device\.|job\.update|lighting\.fixture|history\.restore)/.test(text.slice(0, 60))) {
        // Only what can change a rig. Sound people edit the same job.
        if (!/"graph\.device\.upsert"/.test(text) || /"fixture_id"|"rigging_point"/.test(text)) tell({ type: 'swChanged' });
      }
      say();
    },
    idle(now) {
      time = now;
      if (step === 'waiting' && now >= pollAt) poll();
      follow();
      say();
    },
    // The levels of this frame: Map universe -> Uint8Array
    light(levels, now) {
      if (now >= wantedUntil || !room?.open || !kept.editor || now - sentAt < FRAME) return;
      sentAt = now;
      const whole = now - wholeAt >= WHOLE;
      if (whole) wholeAt = now;
      const sources = [{ kind: 'console', name: io.computer() || 'Console' }];
      for (const [universe, now_] of levels) {
        const before = last.get(universe);
        if (whole || !before) tellRoom('lighting.console.frame', { universe, sources, levels: Array.from(now_) });
        else {
          const changes = [];
          for (let i = 0; i < now_.length; i++) if (now_[i] !== before[i]) changes.push([i + 1, now_[i]]);
          if (changes.length) tellRoom('lighting.console.frame', { universe, sources, changes });
        }
        last.set(universe, Uint8Array.from(now_));
      }
    },
  };
}
