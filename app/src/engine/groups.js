// Values follow the group they were set on. An entry that was set while its fixture was selected with a group
// has `g`, the number of that group. When the fixtures of the group change, every place with such entries
// changes too: the programmer, cues, looks and the steps of effects. What was set on single fixtures stays as it is.

import { stepsIn } from './effects.js';
import { ATTRS, FX_ATTRS, has } from './rig.js';

export const withGroup = (entry, group) => (entry && group ? { ...entry, g: group } : entry);
const plain = ({ g, ...entry }) => JSON.stringify(entry);

// Runs `change`, which may change the groups of the show, and lets the values follow. `linksTo` gives the links
// of a preset for some fixtures, see engine.js.
export function followGroups(state, change, linksTo) {
  const before = state.show.groups.map((g) => [g.id, [...g.fixtures]]);
  const result = change();
  const { show } = state;
  const fixture = (id) => show.fixtures.find((f) => f.id === id);
  const looks = show.presets.filter((p) => p.type === 'look');
  // Looks first: what links to them asks them for the new fixtures
  const maps = [...looks.map((p) => p.values), ...stepsIn(show).map((s) => s.values), state.programmer, state.aside, state.played, ...show.executors.flatMap((e) => e.cues.map((c) => c.values))];
  // Pool buttons that are on, and events on the timeline with fixtures
  const runs = [...Object.entries(state.toggles), ...show.timecode.events.filter((e) => e.ids).map((e) => [e.of, e])];

  for (const [group, old] of before) {
    const now = show.groups.find((g) => g.id === group)?.fixtures;
    if (now?.join() === old.join()) continue;
    if (!now) { // its number can be used again
      for (const values of maps) for (const entries of Object.values(values)) for (const entry of Object.values(entries)) if (entry?.g === group) delete entry.g;
      for (const via of [state.via, ...runs.map(([, run]) => run.via ?? {})]) for (const id of Object.keys(via)) if (via[id] === group) delete via[id];
      continue;
    }
    const added = now.filter((id) => !old.includes(id) && fixture(id));
    const gone = old.filter((id) => !now.includes(id));
    for (const values of maps) follow(values, { group, old, now, added, gone });
    for (const [, run] of runs) {
      if (!Object.values(run.via ?? {}).includes(group)) continue;
      const left = run.ids.filter((id) => !(gone.includes(id) && run.via[id] === group));
      const more = added.filter((id) => !left.includes(id));
      run.ids = [...left, ...more];
      for (const id of gone) if (run.via[id] === group) delete run.via[id];
      for (const id of more) run.via[id] = group;
    }
    for (const id of gone) if (state.via[id] === group) delete state.via[id];
  }
  for (const [id, run] of runs) {
    const look = looks.find((p) => p.id === +id);
    if (look) run.ids = Object.keys(look.values).map(Number);
  }
  return result;

  function follow(values, { group, old, now, added, gone }) {
    const found = {}; // attribute -> the fixtures that have it from this group
    for (const [id, entries] of Object.entries(values)) for (const [attr, entry] of Object.entries(entries)) if (entry?.g === group) (found[attr] ??= []).push(+id);
    // "Nothing from here on" can't say where it came from. When the whole group had it, a new one gets it.
    const members = old.filter(fixture);
    const none = members.length ? Object.keys(values[members[0]] ?? {}).filter((attr) => members.every((id) => values[id]?.[attr] === null)) : [];
    const free = (attr) => added.filter((id) => values[id]?.[attr] === undefined && has(fixture(id), attr));
    const give = (id, attr, entry) => { (values[id] ??= {})[attr] = entry; };

    for (const [attr, ids] of Object.entries(found)) {
      const entries = ids.map((id) => values[id][attr]);
      const [first] = entries;
      const more = free(attr);
      const out = ids.filter((id) => gone.includes(id));
      const preset = first.p && entries.every((e) => e.p === first.p) && show.presets.find((p) => p.id === first.p);
      // An effect knows the place of every fixture in its row, so the whole row gets new places
      let row = null;
      if (preset && attr in FX_ATTRS) {
        const all = Object.keys(values).map(Number).filter((id) => values[id][attr]?.p === first.p && values[id][attr].n === first.n);
        row = all.length === first.n ? all : ids;
        if (row.every((id) => ids.includes(id))) row = now.filter((id) => row.includes(id) || more.includes(id));
        else row = [...row.filter((id) => !out.includes(id)).sort((a, b) => values[a][attr].i - values[b][attr].i), ...more];
      }
      const same = entries.every((e) => plain(e) === plain(first));
      const type = fixture(ids[0])?.type;
      for (const id of out) delete values[id][attr];
      if (row) {
        const links = linksTo(preset, row);
        for (const id of row) if (links[id]?.[attr]) give(id, attr, withGroup(links[id][attr], more.includes(id) ? group : values[id]?.[attr]?.g));
      } else if (preset) {
        const links = linksTo(preset, more);
        for (const id of more) if (links[id]?.[attr]) give(id, attr, withGroup(links[id][attr], group));
      } else if (same) {
        // A plain channel value means something else on another type
        for (const id of more) if (!ATTRS[attr]?.raw || fixture(id).type === type) give(id, attr, { ...first });
      }
    }
    for (const attr of none) for (const id of free(attr)) give(id, attr, null);
    for (const id of gone) if (values[id] && !Object.keys(values[id]).length) delete values[id];
  }
}
