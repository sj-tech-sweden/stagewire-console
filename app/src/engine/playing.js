// What plays, kept beside the show, so that it goes on when the program stopped by accident. It is thrown away when
// the program is closed as it should be. host.js saves it after every change.

import { howOf } from './desk.js';
import { dmxOf } from './dmx.js';

const LONGEST = 15 * 60; // seconds. After that it is another evening, and nobody expects lights to come on
const TRIES = 2; // when it keeps stopping, what plays may be the reason
const FROM_SHOW = ['show', 'past', 'future', 'canUndo', 'canRedo', 'stepNo', 'kept', 'test'];

// `clock` is the time of the day in seconds, because the engine's own time starts again with the computer
export function keepPlaying(engine, at, clock, tries = 0) {
  return JSON.stringify({ at, clock, tries, ...engine.snapshot(FROM_SHOW) });
}

// Goes on with it. Returns how many times that was tried, or 0 when it wasn't.
export function goOn(engine, text, at, clock) {
  const before = engine.snapshot();
  try {
    const { at: was, clock: then, tries, state, moves, turned, ...rest } = JSON.parse(text);
    const passed = clock - then;
    if (!(passed > -60 && passed < LONGEST) || tries >= TRIES) return 0;
    // As far on its way as it would be now
    const by = at - was - Math.max(0, passed);
    const { show } = before.state;
    const exec = (id) => show.executors.find((x) => x.id === Number(id));
    const preset = (id) => show.presets.find((p) => p.id === Number(id));
    const later = (runs, wanted) => Object.fromEntries(Object.entries(runs ?? {}).filter(wanted).map(([id, run]) => [id, { ...run, start: run.start + by }]));
    // What was held down is let go of: nobody can do that any more
    const running = later(state.running, ([id, run]) => exec(id)?.cues[run.cue] && !run.borrowed);
    for (const run of Object.values(running)) Object.assign(run, { flash: false, swap: false });
    const toggles = later(state.toggles, ([id]) => preset(id) && howOf(preset(id)) !== 'hold');
    const preview = state.preview && exec(state.preview.exec)?.cues[state.preview.cue] ? state.preview : null;
    engine.restore({ ...rest, moves: later(moves, () => true), state: { ...state, running, toggles, preview, selection: state.selection.filter((id) => show.fixtures.some((f) => f.id === id)) } });
    engine.tick(at);
    dmxOf(engine.state.show, engine.output(at, { live: true }).out, null);
    return tries + 1;
  } catch {
    engine.restore(before);
    return 0;
  }
}
