// A short number for everything two engines have to agree on. Times are left out: they differ by a
// few milliseconds and that is fine.
export function digestOf({ show, selection, via, programmer, played, running, toggles, master, blackout, bpm, speed, size, page, highlight, lowlight, step, part, fan, blind, aside, preview, locked, past, future, kept }, hash = sumOf) {
  const cues = Object.entries(running).filter(([, r]) => !r.off).map(([id, r]) => [id, r.cue]);
  const on = Object.entries(toggles).filter(([, r]) => !r.off).map(([id, r]) => [id, r.ids]);
  const { types, ...rest } = show;
  const text = JSON.stringify([rest, types.map((t) => [t.id, t.model, t.channels.length]), selection, via, programmer, played, cues, on, master, blackout, bpm, speed, size, page, highlight, lowlight, step, part, fan, blind, aside, preview, locked, past, future, kept]);
  return hash(text);
}
// main.cpp has the same one, because a long text takes Qt's JavaScript as long as a few frames
function sumOf(text) {
  let sum = 2166136261;
  for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 16777619);
  return sum >>> 0;
}
