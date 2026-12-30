# Trial: the engine without QLC+ and Qt

A test of how the console program (`engine/console`) could work without QLC+ and Qt. Nothing in the app uses it, and it is only on this branch.

- `engine.mjs` runs the same rules (`app/dist/host.js`) and serves the same screen, in the JavaScript that the desktop app has inside already
  (Electron's, the same as Chrome's). It has the files, the web sockets, StageWire and the other devices.
- `sender.cpp` is a small program without any library that sends the sACN and Art-Net, and tells `engine.mjs` when to work out a frame.

Not in it: real MIDI controllers and timecode in sound (`engine/console/midi.h` and `ltc.h`, which would move to the sender), and packing in the app.

## Try it

    cd app && npm ci && npm run build && cd ../trial && npm ci && cd ..
    cmake -S trial -B trial/build -DCMAKE_BUILD_TYPE=Release && cmake --build trial/build --config Release
    node trial/engine.mjs        # the screen is at http://127.0.0.1:7790, and it has a show of its own

## Measure

- `node trial/test.mjs` runs the test of the real program on it, all but the timecode in sound. It needs Playwright.
- `node trial/compare.mjs` runs both programs with the same show: the same levels on every channel, and how evenly the packets come.
- `trial/bench/` has how long the rules take for a frame in Node (`node.mjs`) and in the app's Qt (`qt.py`), and how exact JavaScript's own timer is.
- `.github/workflows/trial.yml` does it on Windows and Mac, against the app that was built from `main` on 2026-12-30.
