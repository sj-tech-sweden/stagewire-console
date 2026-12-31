// The files of the console: the show and the settings. They are written one after the other while everything goes on,
// because a slow disk can take a second and the effects must go on.
import fs from 'node:fs';
import path from 'node:path';

export const read = (name) => { try { return fs.readFileSync(name, 'utf8'); } catch { return ''; } };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export function createFiles(folder, time) {
  fs.mkdirSync(path.join(folder, 'earlier'), { recursive: true });
  const waiting = new Map(); // name -> [text, secret]
  const failed = new Set();
  let writing = null;
  const at = (name) => path.join(folder, name);

  // Written next to the old one and then swapped, so a crash can't leave half a show
  async function write(name, text, secret) {
    const next = `${at(name)}.new`;
    if (secret) await fs.promises.rm(next, { force: true }); // one that is there keeps who may read it
    const file = await fs.promises.open(next, 'w', secret ? 0o600 : 0o666);
    try { await file.writeFile(text); await file.sync(); } finally { await file.close(); }
    // On Windows a file can't be replaced while something reads it, such as a virus scanner or a backup
    for (let i = 0; ; i++) {
      try { return await fs.promises.rename(next, at(name)); } catch (e) { if (i === 5) throw e; }
      await wait(40 << i);
    }
  }
  async function writeAll() {
    while (waiting.size) {
      const [[name, [text, secret]]] = waiting;
      waiting.delete(name);
      const from = performance.now();
      try {
        await write(name, text, secret);
        failed.delete(name);
      } catch (e) {
        failed.add(name);
        console.error(`could not save ${at(name)}: ${e.message}`);
      }
      time('write', from);
    }
    writing = null;
  }

  return {
    read: (name) => read(at(name)),
    save(name, text, secret = false) {
      waiting.set(name, [text, secret]); // only the newest counts
      writing ??= writeAll();
    },
    /** When all of it is on the disk */
    done: async () => { while (writing) await writing; },
    /** Whether the last try to write this file failed */
    failed: (name) => failed.has(name),
    list(name) { try { return fs.readdirSync(at(name)).filter((file) => file.endsWith('.json')).sort(); } catch { return []; } },
    remove(name) {
      waiting.delete(name);
      try { fs.rmSync(at(name), { force: true }); } catch (e) { console.error(`could not remove ${at(name)}: ${e.message}`); } // Windows, when something reads it
    },
  };
}
