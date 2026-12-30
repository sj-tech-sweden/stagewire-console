// Which version this is, and whether there is a newer one to download. Nothing updates by itself: the
// operator chooses when, and never in the middle of a show.

import { ref } from 'vue';
import { hosted, outside } from './link.js';
import { isNewer } from './version.js';

export const version = __VERSION__; // vite.config.js
export const build = __BUILD__;
export const newer = ref(''); // the version that is out, such as 0.3.0
export const DOWNLOAD = 'https://github.com/sj-tech-sweden/stagewire-console/releases/latest';

// Only the console's own computer asks, once when it starts. A show network is often not on the internet, so
// no answer is as good as nothing new.
if (hosted && !outside) {
  fetch('https://api.github.com/repos/sj-tech-sweden/stagewire-console/releases/latest', { credentials: 'omit', referrerPolicy: 'no-referrer' })
    .then((r) => (r.ok ? r.json() : {}))
    .then(({ tag_name: tag }) => { if (isNewer(tag, version)) newer.value = tag.replace(/^v/, ''); })
    .catch(() => {});
}
