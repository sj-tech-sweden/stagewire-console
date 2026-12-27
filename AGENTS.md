# Working in this repository

- **Design:** use `@sj-tech-sweden/ui` first: its `--ec-*` tokens and `Ec*` components. Something other
  apps could use belongs in that repository, not here. StageWire's own rules are in its `AGENTS.md`, section 9.
- **Meanings follow MA and dot2, the look follows StageWire.** Yellow is selected, red is a value held in
  the programmer, purple is an effect, green is running. Plain words, no MA jargon where a plain word exists.
- **The screen decides nothing.** Every action goes through `run(command, args)` in `app/src/engine/`, so
  the C++ engine and a Companion module can take over behind it. Add rules and their tests there.
- **Values are latest-wins, on dimmers too.** QLC+ mixes colours highest-wins, so the console needs its
  own layer on top (see `Layer` in `engine/output-test/main.cpp`).
- **Entries are links.** Cues, looks and the programmer hold `{ p }`, a link to a preset, so a changed preset
  changes them all. Effects also keep the place of the fixture in the row, in pixels too (`placesOf`).
- **Times** are seconds, or `{ beats }` that follow the tempo (`app/src/engine/time.js`).
- **StageWire is optional.** Everything about the rig can be made and changed in the console (`app/src/engine/patch.js`).
- **Layouts** are split trees (`app/src/layout.js`): windows can't overlap or leave holes. They are kept
  per computer, apart from the show.
- **QLC+ stays unmodified** and pinned to one commit in `engine/test.py`.
- After a change in `app/`: `npm test`, `npm run build`, then `node test/screen.cjs`.
- After a change in `engine/`: `python3 engine/test.py`.
