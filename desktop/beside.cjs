// For the test version (new-engine.yml), which stands beside the released app on one computer. It has shows of its own,
// that start as a copy of those of the released app, and never writes in the folder of that. Goes away with the test.
const { app, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
// Not what was playing, or lights would go on by themselves, and not the sign-in to StageWire: two that use it sign each other out
const SHOW = ['show.json', 'show.before.json', 'midi.json', 'timecode.json', 'fixtures.json', 'remote.json', 'lights.json', 'earlier'];

function copyShows() {
  const from = path.join(app.getPath('appData'), 'StageWire Console');
  const to = app.getPath('userData');
  const show = path.join(to, 'show');
  if (fs.existsSync(show) || !fs.existsSync(path.join(from, 'show'))) return;
  const next = `${show}.new`; // so half a copy never counts
  fs.rmSync(next, { recursive: true, force: true });
  fs.mkdirSync(next, { recursive: true });
  for (const one of SHOW) if (fs.existsSync(path.join(from, 'show', one))) fs.cpSync(path.join(from, 'show', one), path.join(next, one), { recursive: true });
  // The layouts of the screen
  const layouts = path.join(from, 'Local Storage');
  if (fs.existsSync(layouts)) fs.cpSync(layouts, path.join(to, 'Local Storage'), { recursive: true, filter: (file) => path.basename(file) !== 'LOCK' });
  fs.renameSync(next, show);
}

/** Waits until no other console runs, and brings the shows the first time. False when the person gives up. */
exports.prepare = async (address, parts) => {
  const own = fs.readFileSync(path.join(parts, 'index.html'), 'utf8');
  const other = () => fetch(address).then(async (r) => (await r.text()).replace(/<meta name="console-engine"[^>]*>/, '') !== own, () => false);
  if (await other()) {
    const gone = new AbortController();
    const asked = dialog.showMessageBox({
      type: 'info', message: 'The other StageWire Console is still running', detail: `Two at a time would both send to the lights. Quit it, and ${app.getName()} goes on by itself.`, buttons: ['Cancel'], signal: gone.signal,
    });
    let given = false;
    asked.then(() => { given = !gone.signal.aborted; });
    while (await other()) {
      await wait(300);
      if (given) return false;
    }
    gone.abort();
    await wait(3000); // it closes its files
  }
  for (let left = 10; ; left--) {
    try { copyShows(); return true; } catch (error) {
      if (!left) {
        dialog.showErrorBox('The shows could not be copied', `${error.message}\n\n${app.getName()} starts with an empty show. Nothing changed in the other StageWire Console.`);
        return true;
      }
    }
    await wait(500);
  }
};
