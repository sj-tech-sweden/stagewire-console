# Working in this repository

- **Design:** use `@sj-tech-sweden/ui` first: its `--ec-*` tokens and `Ec*` components. Something other
  apps could use belongs in that repository, not here. StageWire's own rules are in its `AGENTS.md`, section 9.
- **Meanings follow MA and dot2, the look follows StageWire.** Yellow is selected, red is a value held in
  the programmer, purple is an effect, green is running. Plain words, no MA jargon where a plain word exists.
- **The screen decides nothing.** Every action goes through `run(command, args)` in `app/src/engine/`, so
  the program in `engine/console` and a Companion module can use the same rules. Add rules and their tests there.
- **The rules also run in Qt's JavaScript engine**, which is older. `old-js.js` fills in missing functions, and
  nothing in `src/engine/` may use the browser.
- **The engine is the one that counts.** A screen runs the same commands to answer at once, and they compare
  notes (`src/link.js`, `src/engine/digest.js`). So a command may only depend on the state, its arguments and `now()`.
- **Values are latest-wins, on dimmers too.** QLC+ mixes colours highest-wins, so the console
  mixes by itself and uses QLC+ for the outputs only. One exception, chosen per executor: `brightest`, for its dimmers.
- **Entries are links.** Cues, looks and the programmer hold `{ p }`, a link to a preset, so a changed preset
  changes them all. Effects also keep the place of the fixture in the row, in pixels too (`placesOf`).
- **Effects with own steps** (`app/src/engine/effects.js`): a step holds entries like a cue, in `values` per fixture and in `any` for
  every fixture. `stepsFor` in `engine.js` reads them for one fixture. Whoever goes through all stored values takes `stepsIn(show)` too.
- **Tracking** (`app/src/engine/tracking.js`): a change to a cue that must leave the later ones alone goes through `keepAfter`. When
  cues take other places in a list, `moved` in `engine.js` lets what plays, the timeline and undo follow.
- **Cue times** (`app/src/engine/cuetimes.js`): `run.fade` is the whole of a cue, for the progress and for what waits until it is done.
  How far one value is comes from `progressOf`. What was on its way when the next cue starts becomes `run.prev`, through `standing`.
- **Times** are seconds, or `{ beats }` that follow the tempo (`app/src/engine/time.js`).
- **Channels with ranges** (`app/src/engine/channels.js`): colour wheel, prism, focus and everything without a role have
  `{ rest, ranges }` as their `how`. `about(channels)` says which channel each value of the console turns. Values that are
  `raw` in `rig.js` mean something else on every type: never hand them from one type to another, and move them by channel
  name when a type changes (`moveRaw` in `patch.js`). The library keeps ranges packed as text (`pack` in `library.js`).
- **Bigger modes:** the screen runs what gives fixtures another type or mode through `changeTypes` (`app/src/changeTypes.js`). It asks before
  fixtures move (`suggestAddresses` in `patch.js`), and the new addresses go along in the same command as `at`. After a sync
  `afterSync` in `sync.js` finds them, and the window asks. The sync itself never moves one.
- **Cells** (`app/src/engine/cells.js`): a type has `pixels`, and only when it needs them `grid` (how they sit) and `cells`
  (which channel is for which). A fixture has a copy of `pixels` and `grid`; `spotOf` says where one is as it hangs.
  `app/src/qxf.js` reads and writes QLC+'s files, and `engine/make-library.js` makes the library with the same code.
- **My fixtures** (`app/src/engine/fixtures.js`) are kept in `fixtures.json`, apart from the show. A show copies the types it uses. `toStagewire` in
  `app/src/stagewire.js` has to fit StageWire's `api/app/domains/lighting/own_fixtures.py`: check every type of the library against it after a change.
- **Other devices** (`app/src/engine/remote.js`, `engine/console/door.h`): the console listens on this computer only, and on one network when
  someone switched that on. `host.js` decides per message what a device may do (`may`), and it counts as outside until its connection is gone.
  A new command for the executors goes in `PLAYBACK`. A command with a button that can be held goes in `HOLDS`.
- **Companion** (`app/src/engine/feed.js`) gets a summary instead of the state, and its module is in
  `sj-tech-sweden/companion-module-stagewire-console`. Something new that can light a key goes in `deskOf`, and in `src/desk.ts` there. Never take
  something out or change what it means. `tap` and `key` go to the window that was used last (`pad` in `host.js`), because what is lit and typed
  lives in the screens (`useConsole.js`). Another program on this computer has no origin, so it counts as outside too.
- **StageWire is optional.** Everything about the rig can be made and changed in the console (`app/src/engine/patch.js`).
- **Timecode** (`app/src/engine/timecode.js`) is a hand that presses buttons: it runs ordinary commands, in the engine
  only. Times are seconds; frames are only how they are written. `engine/console/ltc.h` reads the sound.
- **The connection to StageWire** lives in the engine (`app/src/engine/stagewire.js`, `engine/console/web.h`), so the key
  never reaches the screen. The screen reads the job and writes changes for it (`app/src/stagewire.js`), and `sync.js` decides what goes which way:
  a fixture keeps `sw.was`, what StageWire last said, and `sw.mine`, how it was here then. What changed on one side goes to the other, what changed
  on both is a question. What is sent has to fit StageWire's `api/app/domains/lighting/console_sync.py`. A new command that deletes fixtures or trusses calls `rememberGone`.
- **Layouts** are split trees (`app/src/layout.js`): windows can't overlap or leave holes. They are kept
  per computer, apart from the show. What one window has of its own, such as `clock`, is on its node and moves along in `swapWindows`.
- **Qt's JavaScript memory:** `QV4_GC_TIMELIMIT=0` in `main.cpp` has to stay. Without it Qt 6.10.2 crashes after a few hundred commands. The "busy hands"
  part of `engine/console/test.cjs` shows it at once, so run that when Qt is updated.
- **Names that keep coming and going** in the rules belong in a `Map`, not in an object with `delete`, as `moves` and `clocks` in `engine.js`. Qt's
  JavaScript up to 6.11.2 mixes such an object up and then crashes. Plain numbers as names, as in `state.running`, are fine.
- **No `WeakMap` or `WeakSet`** in the rules. Qt's JavaScript, 6.4 to 6.12 at least, crashes when it looks in one after a key has been cleaned
  away. Use `remembered()` in `channels.js`.
- **Unpack at most one parameter of a function** in the rules: `f({ a }, { b })` loses `a` in Qt's JavaScript up to 6.11.3, and says nothing. `old-js.test.js` looks for it.
- **The tests of the rules run twice:** in Node, and in the JavaScript of the app's own Qt (`app/test/qt/run.py`). A test that needs files or the browser is
  left out there by name, in `build.mjs`. What a rule works out for every frame goes through `keep()` in `engine.js`, which forgets it at every command.
- **Several windows** on one computer are separate pages (`app/src/windows.js`), numbered by `#window=2`. What only the screen knows and
  every window needs, such as `armed`, goes through `share()`. The app opens and remembers them (`desktop/main.cjs`).
- **Executors** 1 to 16 have a fader; from 101 on they are one button (`isKey` in `desk.js`).
- **Covered executors** go off in `tick()` (`dropCovered`), not in a command. What is held (flash, swap, on while held) never
  covers anything, and pool buttons and executors with another priority don't either.
- **Blind:** `output()` is what the screen shows, `output(at, { live: true })` is what the lights get. The host, the DMX and StageWire use
  the last one. In blind `state.programmer` is what is being made and `state.aside` what stays on the lights.
- **The selection is a row** (`app/src/engine/selection.js`): its order is what `order`, `spread`, `nudge` with `fan`, effects and groups go by.
  A sort there never leaves two equal, and a random order gets its `seed` from the screen, so every engine comes to the same one.
- **When the rules fail** in a frame, `frame()` in `host.js` gives null and the lights stay as they are. A saved show that can't be read makes place for
  `show.before.json`, the one of the last good start. `canPlay` in `show.js` tries a file before it is opened, on an engine of its own.
- **Several fingers:** a browser gives no click while another finger is down. `app/src/touch.js` makes them, so `@click` works everywhere. What follows a
  finger remembers its `pointerId`, and leaves the other ones alone. What is held down has `touch-action: none`, or a scroll lets go of it.
- **After an accident** what played goes on (`playing.js`, `playing.json`). A new part of the state that plays or is chosen comes along by itself; what is
  only true while a key is held down has to be let go of in `goOn`. Shows that made place for another one are in `earlier/` (`earlier.js`).
- **Undo:** a command that calls `remember()` needs a name in `app/src/engine/history.js`. Turning a knob goes through `rememberTurn`, which makes one step for as long as the hand goes on. Screens know only the names; the steps are in the engine.
- **Park** (`app/src/engine/park.js`) is `show.parked`, put on at the end of `output()`. `base` doesn't have it, so what is set or stored never does.
- **The lock** (`app/src/engine/lock.js`) refuses every command that is not on its list. A new command that plays or sets values goes there.
- **MIDI** lives in the engine only (`app/src/engine/midi.js`). It runs commands and reads the state, so the show
  never knows about a controller. A new device with its own quirks goes in `KNOWN` in `controls.js`.
- **QLC+, RtMidi and miniaudio stay unmodified** and pinned to one commit in `engine/test.py`. Renovate moves them.
- **Commit messages** start with `feat:`, `fix:`, `docs:`, `ci:` and so on. release-please makes the version and the
  changelog from them, so they say what a person using the console notices.
- **The guides** for users are in `docs/`. A change that a user sees goes in its guide too, and `node docs/make-screenshots.cjs` retakes the pictures.
- After a change in `app/`: `npm test`, `npm run build`, then `node test/screen.cjs` and `node test/touch.cjs`.
- After a change in `engine/`: `python3 engine/test.py`, and `engine/console/test.cjs` for the program.
