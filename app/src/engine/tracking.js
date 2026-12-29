// What a cue holds by itself, and what comes from the cues before it. A value stays until a later cue in the
// list sets another one, or null for "nothing from here on".

const clone = (value) => JSON.parse(JSON.stringify(value));
const each = (values, what) => { for (const [id, entries] of Object.entries(values)) for (const [attr, entry] of Object.entries(entries)) what(id, attr, entry); };
const put = (values, id, attr, entry) => { (values[id] ??= {})[attr] = entry; };

// What a cue looks like with everything that tracks in from the cues before it.
export function tracked(exec, cueIndex) {
  const out = {};
  for (const cue of exec.cues.slice(0, cueIndex + 1)) {
    for (const [id, entries] of Object.entries(cue.values)) out[id] = { ...out[id], ...entries };
  }
  return out;
}

// Whether two entries give the same light, and follow the same preset and group. No value and "nothing from here
// on" are the same when nothing comes in.
export function sameEntry(a, b) {
  if (!a || !b) return !a && !b;
  const text = (entry) => JSON.stringify(Object.keys(entry).sort().map((key) => [key, entry[key]]));
  return text(a) === text(b);
}

// What tracks in, by the cue that it comes from: [{ cue, values }], in the order of the list
export function trackedIn(exec, index) {
  const found = [];
  const seen = clone(exec.cues[index].values);
  for (let cue = index - 1; cue >= 0; cue--) {
    const values = {};
    each(exec.cues[cue].values, (id, attr, entry) => {
      if (seen[id] && attr in seen[id]) return;
      put(seen, id, attr, entry);
      if (entry) put(values, id, attr, entry);
    });
    if (Object.keys(values).length) found.unshift({ cue, values });
  }
  return found;
}

// What a cue sets that was there already, so it changes nothing. All of it in the first cue is new.
export function repeatsIn(exec, index) {
  const values = {};
  if (index < 1) return values;
  const before = tracked(exec, index - 1);
  each(exec.cues[index].values, (id, attr, entry) => { if (sameEntry(entry, before[id]?.[attr])) put(values, id, attr, entry); });
  return values;
}

// Runs `change` on the list and keeps `next`, and so every cue after it, as it was: what is different for it
// afterwards is stored in it.
export function keepAfter(exec, next, change) {
  const was = next && tracked(exec, exec.cues.indexOf(next));
  change();
  if (!next) return;
  const is = tracked(exec, exec.cues.indexOf(next));
  const keep = (id, attr) => { if (!sameEntry(is[id]?.[attr], was[id]?.[attr])) put(next.values, id, attr, clone(was[id]?.[attr] ?? null)); };
  each(was, keep);
  each(is, (id, attr) => { if (!was[id] || !(attr in was[id])) keep(id, attr); });
}

// A number for a cue: more than nothing, with up to three decimals. Null when it is not one.
export function cueNumber(no) {
  const value = Math.round(Number(no) * 1000) / 1000;
  return value > 0 && value < 10000 ? value : null;
}
