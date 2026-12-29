// Which fixtures get colours, positions or anything else and no light with it. Values alone don't light a lamp, and
// that is easy to miss while something else on the stage gives the light.

import { has } from './rig.js';

// `sets` belong together, such as the cues of one executor: a dimmer in one of them is enough
export function darkIn(show, sets) {
  const set = (id, attrs) => sets.some((values) => Object.entries(values[id] ?? {}).some(([attr, entry]) => entry && attrs(attr)));
  const dimmer = (attr) => attr === 'dim' || attr === 'fxDim';
  return show.fixtures.filter((f) => has(f, 'dim') && set(f.id, () => true) && !set(f.id, dimmer)).length;
}
export function darkText(show, sets) {
  const count = darkIn(show, sets);
  return count ? `no dimmer in it for ${count === 1 ? '1 fixture' : `${count} fixtures`}, dark unless something else gives light` : '';
}
