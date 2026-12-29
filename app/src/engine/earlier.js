// Shows that made place for another one. They are kept in a folder beside the show, each with when that was and its name
// in the name of its file. A screen asks for one with earlier { file }, and gets earlierShow { file, text }.

import { demoShow } from './demo.js';

const MOST = 20;
const two = (n) => String(n).padStart(2, '0');
const NAME = /^(\d{4})-(\d\d)-(\d\d) (\d\d)\.(\d\d)\.(\d\d) (.*)\.json$/;

const fileOf = (name, d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())} ${name.replace(/[\\/:*?"<>|.\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'show'}.json`;

export function createEarlier(io, { tell }) {
  let files = (io.earlierShows ? JSON.parse(io.earlierShows()) : []).filter((file) => NAME.test(file)).sort().reverse();
  const status = () => ({ type: 'earlier', shows: files.map((file) => {
    const [, y, m, d, h, min, , name] = NAME.exec(file);
    return { file, name, at: `${y}-${m}-${d} ${h}:${min}` };
  }) });
  return {
    status,
    // One without fixtures and cues is nothing to come back to, and the demo can always be loaded
    keep(show, now = new Date()) {
      if (!io.keepShow || (!show.fixtures.length && !show.executors.some((x) => x.cues.length))) return;
      const text = JSON.stringify(show);
      if (text === JSON.stringify(demoShow())) return;
      const file = fileOf(show.name, now);
      io.keepShow(file, text);
      files = [file, ...files.filter((one) => one !== file)].sort().reverse();
      for (const old of files.splice(MOST)) io.dropShow(old);
      tell(status());
    },
    // Only a name from the list, so nobody can ask for another file
    read: (file) => (files.includes(file) ? io.earlierShow(file) : ''),
  };
}
