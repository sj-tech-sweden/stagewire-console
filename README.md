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

QLC+ is Apache 2.0, copyright Heikki Junnila, Massimo Callegari and contributors. None of its code
is copied into this repository.
