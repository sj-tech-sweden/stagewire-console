# Development

How to build, test and release the console. The rules for changing the code are in [AGENTS.md](../AGENTS.md).

**In this guide:** [The parts](#the-parts) · [What you need](#what-you-need) · [The screen](#the-screen) ·
[The console program](#the-console-program) · [The engine tests](#the-engine-tests) · [The fixture library](#the-fixture-library) ·
[The guides and their pictures](#the-guides-and-their-pictures) · [Versions of Windows and macOS](#versions-of-windows-and-macos) · [Releases](#releases)

## The parts

| Folder | What it is |
|---|---|
| `app/` | The screen: Vue 3, Quasar and StageWire's shared design system (`@sj-tech-sweden/ui`). `app/src/engine/` holds the console's rules |
| `engine/` | QLC+'s engine built without its interface, the program that sends the DMX (`console/`), and tests |
| `desktop/` | The app for Mac and Windows (Electron). It starts the program and shows the screen |
| `docs/` | These guides |

The rules sit behind two calls, `run(command, args)` and `output()`. The screen runs them to answer at once. The program,
`engine/console/main.cpp`, runs the same ones (`app/dist/host.js`) in Qt's JavaScript engine, and those are the ones that count. It turns them into DMX
(`app/src/engine/dmx.js`) and sends it with QLC+'s sACN and Art-Net plugins, 50 times a second. It keeps the show, and serves the
screen at `http://127.0.0.1:7790`, to this computer only until somebody allows other devices. When the screen freezes or closes, the lights go on.

## What you need

- Node, for the screen and the desktop app.
- For the engine: Python 3, git, CMake, Ninja, pkg-config, a C++ compiler and Qt 6 with Qt Multimedia and Qt WebSockets.

On Ubuntu 24.04:

    sudo apt install cmake ninja-build pkg-config g++ libasound2-dev libudev-dev \
        qt6-base-dev qt6-declarative-dev qt6-multimedia-dev qt6-websockets-dev qt6-tools-dev qt6-l10n-tools

## The screen

    cd app
    npm install
    npm run dev                     # open the address it prints
    npm test                        # the console's rules and the layouts
    npm run build                   # one self-contained page, dist/index.html
    node test/screen.cjs            # uses the built page in a browser (needs Playwright)
    node test/touch.cjs             # and with several fingers at once

The rules also run in Qt, whose JavaScript is older than Node's. To run their tests there, in the version that the app has:

    pip install "PySide6-Essentials==$(python3 app/test/qt/run.py --version)"
    python3 app/test/qt/run.py

## The console program

    python3 engine/test.py --build-only
    (cd app && npm run build)
    python3 engine/package.py                                      # collects it in desktop/console
    node engine/console/test.cjs desktop/console/console desktop/console   # Linux; needs Playwright
    (cd desktop && npm install && npm start)                       # the app in a window
    (cd desktop && npm run dist)                                   # a .dmg or an installer in desktop/out

## The engine tests

    python3 engine/test.py

This downloads QLC+ at a fixed commit, builds its engine and sACN plugin unmodified, and runs:

- **fader test**: a simulated motor fader, set up with QLC+'s X-Touch Compact profile, drives our executors.
- **output test**: 20 fixtures on four universes. The levels that arrive as sACN are compared with what
  an MA-style console should send, and the frame rate is measured.

PASS and FAIL lines are requirements. NOTE lines show how QLC+ behaves, without judging it.

QLC+ turns multicast loopback off, so on one computer the output test uses unicast.
`sudo engine/output-test/multicast_linux.sh` runs it over multicast on Linux.

GitHub runs the same tests on Linux, Mac and Windows when `engine/` or `desktop/` changes, and packs the
app for Mac and Windows. The downloads are under the run's artifacts.

## The fixture library

`app/src/library.json` is made from QLC+'s fixture definitions:

    node engine/make-library.js

## The guides and their pictures

When something changes on the screen, change its guide in the same pull request. The pictures in `docs/images/` are taken by a script that
drives the real program with the demo show. Build the program first, as [above](#the-console-program), then:

    node docs/make-screenshots.cjs                                 # all of them (needs Playwright)
    node docs/make-screenshots.cjs desktop/console cues patch      # only these parts

The parts are `overview`, `start`, `layouts`, `values`, `presets`, `cues`, `show`, `patch`, `timecode`, `control` and `phone`.

## Versions of Windows and macOS

Qt and Electron decide the oldest versions that work: Windows 10 version 1809 and macOS 13. When one of them is updated, check its list of
[supported platforms](https://doc.qt.io/qt-6/supported-platforms.html). The numbers are in [Getting started](getting-started.md#1-install-it), `README.md`,
`engine/CMakeLists.txt` and `engine/package.py`, which stops when a part of the Mac app needs a newer macOS.

With a new version of Qt, run `python3 engine/licences/qt_parts.py` with that version. It collects the licences of the parts that Qt
takes from others. `engine/package.py` stops when they are of another version.

## Releases

The version in `desktop/package.json` is the one that the app shows, with the commit it was built from.

The release called `try` always has the newest build. Real versions come from release-please: it keeps a pull
request open with the next number and the changelog, and merging that makes the release with the apps on it.
The release is marked as a preview until the Windows file is there, so the app doesn't tell people about it too early. The Mac files follow when the Mac
build is ready. When GitHub had no Mac and cancelled it, run the failed jobs again.
What people read on the release comes from `.github/release-notes`: write a short `<version>.md` there before you merge. Without one it shows the changelog.
It reads the commit messages, which start with `feat:` or `fix:`. For its pull request to start the tests it needs
a secret called `RELEASE_PLEASE_TOKEN`; without one, Actions must be allowed to create pull requests.

Renovate keeps the packages and the fixed commits of QLC+ (once a month), RtMidi and miniaudio up to date.
