# StageWire Console

A busking lighting console for StageWire. It works the way dot2 and grandMA3 do (programmer, groups,
presets, executors), looks like StageWire, and is meant to run on QLC+'s engine on Mac and Windows.

**It can't control lights yet.** The screen runs on a demo rig, with its own rules in JavaScript. The
engine is only proven by tests. The two are not connected.

| Folder | What it is |
|---|---|
| `app/` | The screen: Vue 3, Quasar and StageWire's shared design system (`@sj-tech-sweden/ui`) |
| `engine/` | QLC+'s engine built without its interface, and tests of what the console needs from it |

## The screen

    cd app
    npm install
    npm run dev                     # open the address it prints
    npm test                        # the console's rules and the layouts
    npm run build                   # one self-contained page, dist/index.html
    node test/screen.cjs            # uses the built page in a browser (needs Playwright)

`src/engine/` holds the console's rules behind two calls, `run(command, args)` and `output()`. The
rules will move into the C++ engine; the screen, and later a Companion module, keep the same calls.

## Presets, effects and buttons

- A **preset** goes to the selected fixtures, or to fixtures of its own. A **look** holds different
  colours, positions and effects per fixture and needs no selection.
- An **effect** is a preset too, so changing it changes every cue that uses it. A pool button can set
  values, be a toggle, or be on while it is held.
- **Pixels:** on an LED bar an effect can run through all the pixels of all the bars, do the same on
  every bar, or treat a bar as one light. Picking single pixels by hand is not possible yet.
- **Fade times** are kept per kind of value, in seconds or in beats that follow the tempo. They can be
  set from presets or from a fader.
- Each **executor** has a fader and three buttons that can be set up (`app/src/engine/desk.js`).

## The engine

    python3 engine/test.py

This downloads QLC+ at a fixed commit, builds its engine and sACN plugin unmodified, and runs:

- **fader test**: a simulated motor fader, set up with QLC+'s X-Touch Compact profile, drives our executors.
- **output test**: 20 fixtures on four universes. The levels that arrive as sACN are compared with what
  an MA-style console should send, and the frame rate is measured.

PASS and FAIL lines are requirements. NOTE lines show how QLC+ behaves, without judging it.

You need git, CMake, Ninja, pkg-config, a C++ compiler and Qt 6 with Qt Multimedia.
On Ubuntu 24.04:

    sudo apt install cmake ninja-build pkg-config g++ libasound2-dev libudev-dev \
        qt6-base-dev qt6-declarative-dev qt6-multimedia-dev qt6-tools-dev qt6-l10n-tools

GitHub runs the same tests on Linux, Mac and Windows when `engine/` changes.

QLC+ turns multicast loopback off, so on one computer the output test uses unicast.
`sudo engine/output-test/multicast_linux.sh` runs it over multicast on Linux.

## The patch and the fixture library

The console patches a rig by itself; a StageWire job is one way to fill it, not a condition. The show
holds the fixtures and the types they use, so a show file is complete. The library to pick from,
`app/src/library.json`, is made from QLC+'s fixture definitions by `python3 engine/make_library.py`.

QLC+ is Apache 2.0, copyright Heikki Junnila, Massimo Callegari and contributors. None of its code
is copied into this repository. `app/src/library.json` holds names and channel orders from its
fixture library, in another form.
