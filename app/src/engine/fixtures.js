// My fixtures: the fixture types someone made or opened from a file, kept on this computer apart from
// any show, so that every show can use them. A show has copies of the types it uses, as with the
// library, so nothing here changes a rig by itself.
//
// One is { maker, model, weight, power, types }, with a type for every mode, and there is one of each
// name. From a screen: fixtures { do: 'save', fixture, was } or { do: 'remove', key }, where `was` is the
// key it had before when it got another name. To the screens: fixtures { list }.

import { badType, readType, ROLES } from './patch.js';

const MOST = 2000;
const tidy = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
export const fixtureKey = ({ maker, model }) => `${tidy(maker)}|${tidy(model)}`.toLowerCase();
const more = (value) => (Number(value) > 0 && Number(value) < 100000 ? Number(value) : undefined);

// A fixture as it is kept, or null when it makes no sense. It may come from a file or from another
// console by way of StageWire, so nothing about it is sure.
export function readOwn(found) {
  if (!found || !Array.isArray(found.types) || !found.types.length) return null;
  const maker = tidy(found.maker);
  const model = tidy(found.model);
  const types = [];
  for (const type of found.types) {
    if (!Array.isArray(type?.channels) || !type.channels.every((c) => Array.isArray(c) && typeof c[0] === 'string' && Object.hasOwn(ROLES, c[1]))) return null;
    const next = { ...type, maker, model, mode: tidy(type.mode), own: true };
    try {
      if (badType(next)) return null;
      types.push(readType(next));
    } catch { return null; }
  }
  const [weight, power] = [more(found.weight), more(found.power)];
  return { maker, model, ...(weight ? { weight } : {}), ...(power ? { power } : {}), types };
}

export function createFixtures(saved, { save, tell }) {
  let list = [];
  try { list = JSON.parse(saved).map(readOwn).filter(Boolean); } catch { /* none yet */ }
  const status = () => ({ type: 'fixtures', list });
  const set = (next) => {
    list = next.sort((a, b) => (fixtureKey(a) < fixtureKey(b) ? -1 : 1));
    save(JSON.stringify(list));
    tell(status());
  };
  const without = (...keys) => list.filter((f) => !keys.includes(fixtureKey(f)));
  return {
    status,
    // Gives what went wrong
    ask(message) {
      if (message.do === 'remove') set(without(message.key));
      else if (message.do === 'save') {
        const fixture = readOwn(message.fixture);
        if (!fixture) return 'This fixture could not be kept';
        const next = without(fixtureKey(fixture), message.was);
        if (next.length >= MOST) return `There is room for ${MOST} fixtures`;
        set([...next, fixture]);
      }
      return '';
    },
  };
}
