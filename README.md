# StageWire Console

A busking lighting console for StageWire. It works the way dot2 and grandMA3 do (programmer, groups,
presets, executors), looks like StageWire, and is meant to run on QLC+'s engine on Mac and Windows.

**Not tried on real lights yet.** It sends sACN and Art-Net, and tests check the DMX that arrives.
MIDI controllers work in tests with a pretended X-Touch Compact, not tried with a real one. The
StageWire connection was tried against a StageWire server on Linux. The Companion module was tried against
the console program, not with a real Stream Deck. No USB DMX yet.

| Folder | What it is |
|---|---|
| `app/` | The screen: Vue 3, Quasar and StageWire's shared design system (`@sj-tech-sweden/ui`) |
| `engine/` | QLC+'s engine built without its interface, the program that sends the DMX (`console/`), and tests |
| `desktop/` | The app for Mac and Windows (Electron): starts the program and shows the screen |

## The screen

    cd app
    npm install
    npm run dev                     # open the address it prints
    npm test                        # the console's rules and the layouts
    npm run build                   # one self-contained page, dist/index.html
    node test/screen.cjs            # uses the built page in a browser (needs Playwright)

`src/engine/` holds the console's rules behind two calls, `run(command, args)` and `output()`.

## The console program

`engine/console/main.cpp` runs the same rules (`app/dist/host.js`) in Qt's JavaScript engine, turns them into
DMX (`app/src/engine/dmx.js`) and sends it with QLC+'s sACN and Art-Net plugins, 50 times a second. It keeps
the show, and serves the screen at `http://127.0.0.1:7790`, to this computer only. When the screen freezes or
closes, the lights go on.

    python3 engine/test.py --build-only
    (cd app && npm run build)
    python3 engine/package.py                                      # collects it in desktop/console
    node engine/console/test.cjs desktop/console/console desktop/console   # Linux; needs Playwright
    (cd desktop && npm install && npm start)                       # the app in a window
    (cd desktop && npm run dist)                                   # a .dmg or an installer in desktop/out

The app is not signed with a certificate, so Mac and Windows warn the first time.

## More screens

**Open another window** under ⋮ (Ctrl+N or Cmd+N in the app) gives a second window with a layout of its own, from the same list of layouts.
The app opens the same windows in the same places next time. One that was on a screen that is gone comes to the first screen. Closing a window
closes only that one, and the last one asks to quit. Store, Edit and Delete can be pressed in one window and used in another, and a button on a MIDI
controller can choose the layout of a window.

## Presets, effects and buttons

- A **preset** goes to the selected fixtures, or to fixtures of its own. A **look** holds different
  colours, positions and effects per fixture and needs no selection.
- **Edit** and then a group shows the fixtures in it: add, take out, put them in another order, or give it another name.
- **Values follow their group** (`app/src/engine/groups.js`). What you set after picking a group, in the pool or with `group 2 at 100`, stays
  tied to it in cues and looks: add a fixture to the group and it is in them too. What you set on fixtures picked one by one does not change.
- An **effect** is a preset too, so changing it changes every cue that uses it. A pool button can set
  values, be a toggle, or be on while it is held.
- **Own steps:** besides the ready shapes an effect can go through steps of your own, for brightness, colour, position and
  gobo. **Make steps on the stage** lets you set a look, press **Add step**, and set the next one. Presets can be added as steps too. A step made from a
  preset follows it when it changes. Each step has its own length and fade. Positions are fixed places, or a movement from
  where the heads point.
- **Pixels:** on an LED bar an effect can run through all the pixels of all the bars, do the same on
  every bar, or treat a bar as one light. On a matrix it goes from side to side, from top to bottom or
  pixel by pixel. Picking single pixels by hand is not possible yet.
- **Fade times** are kept per kind of value, in seconds or in beats that follow the tempo. They can be
  set from presets or from a fader.
- Each **executor** has a fader and one to four buttons that can be set up (`app/src/engine/desk.js`). Executors
  from 101 on are only a button, in a window of their own.
- **Swap** starts an executor for as long as its button is held, and takes the light off every fixture that is not
  in it. An executor can be set up to stay lit.
- **Cues track:** a value stays until a later cue changes it. The arrow at a cue in the list shows what it sets itself and
  which earlier cue the rest comes from. **Block** stores all of that in the cue, so changes before it stop there. Taking values
  out, deleting, storing and changing a cue can all leave the cues after it as they are. A cue can get a number in between, such as 1.5.
- A cue has a fade for everything. The clock next to it opens **times of their own**: a delay, and a fade and a delay for each kind of
  value, with dimmers going down apart from up. Each executor has its own time to go off. A cue that starts in the middle of
  another one goes on from where the light is.
- An executor with one cue **goes off by itself** when later ones have taken over everything it does. This can be
  switched off, for example for front light that has to come back after a blinder. A list of cues stays on, unless it is set to go off.
- An executor has a **priority**. The latest one is on top of the others with the same priority, high ones are over them and low
  ones under them. For house light or front light there is also **the brightest wins**: nothing else pulls its dimmers down,
  only the programmer, a swap, the master and blackout.
- **Clear** lets go of the selection first and then of all values. The arrow next to it lets go of one kind of value, or of the selected
  fixtures only, and tapping an encoder twice lets go of that value. **Give back** is for a cue: from there on, what runs
  underneath decides about that kind of value.
- In **Blind** you set values without the lights, for the next song. What you had set before stays on the lights, and executors keep
  working. Pool buttons only set values then. Store as usual. When you leave, what is left is thrown away or fades to the lights.
  **Change it**, under the arrow at a cue, opens the cue in Blind, by itself, to change and save it. A changed preset or look changes the lights if it is in use.
- The **lock** at the top is for a show that runs. Executors, values, tempo and Blind work, and storing, changing, deleting, the patch and
  opening shows don't, on any screen or device. Tap it to lock, and hold it for a second to unlock. An executor can also be locked by itself.
- **Highlight** makes the selected fixtures bright and white, without effects on their light. Then go through them one by one to point
  and focus them, with the others dimmed if you like. It is never stored. A controller can have keys for it, and the command line knows
  `highlight`, `next` and `previous`.
- **The selection is a row**, in the order the fixtures were picked (`app/src/engine/selection.js`). Drag a box around fixtures on the stage,
  or use the selection tools above it: every other one, every third or a half, with one more press for the next part, and another
  order, such as from left to right, from the middle out or random. A group keeps the order it was stored with, and effects follow it.
- **Spread** a value over the selection: `1 thru 8 at 100 thru 20` in the command line, `at 20 thru 100 thru 20` from the middle, or switch on
  Spread in the selection tools and turn a value. Knobs on a controller do the same then.
- **Park** (the pin over the stage) holds the selected fixtures as they are now, whole or one kind of value: a work light, a hazer or a
  broken moving head. Cues, effects, highlight, the master and blackout don't change them until you unpark them. It is kept in the show, also after a
  new start, and the top of the screen says how many are parked. On the command line: `park`, `park 3 + 4`, `unpark 3` and `unpark all`.
- **Undo** says what it takes back, and **Redo** does it again. Hold Undo to see the last 40 steps, from every screen, and tap one to go back to
  before it. A controller can have keys for both, and the command line knows `undo` and `redo`.
- A **look** shows what is in it under Edit. Its values can be taken to the stage, changed there and saved again.
- **The stage** has its own trusses and towers, kept in the show. Fixtures move along with what they hang on.

## Companion and Stream Deck

[companion-module-stagewire-console](https://github.com/sj-tech-sweden/companion-module-stagewire-console) puts the console on a Stream Deck
through Bitfocus Companion: executors, groups, presets, and a keypad with Store, Edit, numbers, Thru and Highlight. Under ⋮, choose Other devices,
switch it on, and choose **Only this computer** when Companion runs on the same one, or a network. Then add a device and type the code in Companion.
The keypad types on the command line of the window that was used last. While Store, Edit or Delete is lit, a number and Enter is an
executor and `group 2` a group, on the screen too.

## StageWire

Choose StageWire under ⋮ and type its address. A page opens in the browser with a code: check that it is the
same and choose Allow. Then choose a job. The search is the one of StageWire’s own list: title, venue or Stockwire id, over all jobs.

- Its fixtures, types, addresses, places and trusses come in. Fixtures that were already patched by hand on
  the same address are taken as the same ones.
- When somebody changes the rig in StageWire, the console says so and shows what is new. It comes in when you
  choose it. Looks, cues and fixture numbers stay, and so does what you changed in the console yourself.
- While somebody has live light on in StageWire's 3D view, the console sends the light there.

Nothing in StageWire is changed. The console stays signed in for 30 days after it was last used, with a key in a
file only this user can read. The person who allows it needs to be a manager or an admin for the live light.
StageWire has to be new enough to know the console.

## Timecode

Choose Timecode under ⋮. The console follows **MIDI timecode**, **sound timecode** (LTC, on any channel of a
sound input) or a clock of its own, and runs a timeline: cues, looks, effects, flashes, blackout and tempo.

- **Record** puts everything you press on the timeline while the clock runs, and the faders of executors, the grand master and the speed and size of effects as
  curves with points that can be changed. Presets that are pressed on selected fixtures are recorded too, and so is
  letting go of them with **Clear**, and the tempo. Values that are set by hand without a preset are not: store them in a preset or a cue.
- Presets from the timeline lie over the executors and under the programmer. When both are empty, **Clear** takes them away.
- A fader that the timeline moves can be taken by hand. It keeps away from it until its next move there.
- An executor that is started gets its fader where it stood in the recording.
- When the time jumps, the console goes to what should be on there, or waits for the next event.
- When the time is lost it runs on for a moment, and then keeps the lights as they are, turns off what the
  timeline started, or starts an executor of your choice.
- **Disarm** takes the timeline away from the lights. What you press yourself always works.
- The source is kept on this computer. The timeline is in the show, and can go to a CSV file and back.

It was tried with made-up timecode and one recording of a real tape, not with a real sound card or a real show.

## MIDI controllers

Faders, knobs and buttons run the same commands as the screen, and motor faders and button lights follow the
show. An **X-Touch Compact** in its standard mode works when it is plugged in. Others are switched on under ⋮,
MIDI controllers, where you also choose what a control does by moving it.

| X-Touch Compact | What it does |
|---|---|
| Faders 1 to 8, main fader | The executors on the page, the grand master |
| Button rows 1, 2 and 4 | The first three buttons of each executor |
| Button row 3 | Selects groups 1 to 8 |
| Knobs over the faders | Dimmer, pan, tilt, red, green, blue, zoom, strobe of the selected fixtures |
| First two knobs at the right | Speed and size of all effects |
| Main button, rewind, fast forward, loop, stop | Blackout, page back, page forward, tap tempo, clear |

Both layers do the same. The setup is kept per computer, not in the show. A fader without a motor takes over
when it passes the level on the screen. `app/src/engine/controls.js` has the devices and choices, `midi.js`
the behaviour, and `engine/console/midi.h` reaches the devices through RtMidi.

## Releases

The release called `try` always has the newest build. Real versions come from release-please: it keeps a pull
request open with the next number and the changelog, and merging that makes the release with the apps on it.
It reads the commit messages, which start with `feat:` or `fix:`. For its pull request to start the tests it needs
a secret called `RELEASE_PLEASE_TOKEN`; without one, Actions must be allowed to create pull requests.

Renovate keeps the packages and the fixed commits of QLC+ (once a month), RtMidi and miniaudio up to date.

## The engine

    python3 engine/test.py

This downloads QLC+ at a fixed commit, builds its engine and sACN plugin unmodified, and runs:

- **fader test**: a simulated motor fader, set up with QLC+'s X-Touch Compact profile, drives our executors.
- **output test**: 20 fixtures on four universes. The levels that arrive as sACN are compared with what
  an MA-style console should send, and the frame rate is measured.

PASS and FAIL lines are requirements. NOTE lines show how QLC+ behaves, without judging it.

You need git, CMake, Ninja, pkg-config, a C++ compiler and Qt 6 with Qt Multimedia and Qt WebSockets.
On Ubuntu 24.04:

    sudo apt install cmake ninja-build pkg-config g++ libasound2-dev libudev-dev \
        qt6-base-dev qt6-declarative-dev qt6-multimedia-dev qt6-websockets-dev qt6-tools-dev qt6-l10n-tools

GitHub runs the same tests on Linux, Mac and Windows when `engine/` or `desktop/` changes, and packs the
app for Mac and Windows. The downloads are under the run's artifacts.

QLC+ turns multicast loopback off, so on one computer the output test uses unicast.
`sudo engine/output-test/multicast_linux.sh` runs it over multicast on Linux.

## Other devices

A phone, an iPad or another computer on the same network can show the console and control it.

1. Open the menu, choose **Other devices**, switch **Allow other devices** on and pick the network.
2. Choose **Full control** or **Playback only** (executors, master and tempo) and press **Add a device**.
3. Scan the code with the camera of the device, or open the address and type the six digits. They work once, for five minutes.

- The device comes back by itself next time. It is in the list until you remove it, and then it is out at once.
- Until you switch it on, nothing on the network can reach the console. Devices can't let in other devices or stop the console.
- **What is sent is not encrypted.** Use the network of the lights, not one for guests. It is not made for the internet.
- When a device loses the connection it says so in red and tries again. The lights stay as they are, and a flash it held lets go.
- When the computer gets another address, the devices need a new code. A fixed address avoids that.
- A phone turns its screen off by itself. Set that to never while you use it.

## The patch and the fixture library

The console patches a rig by itself; a StageWire job is one way to fill it, not a condition. The show
holds the fixtures and the types they use, so a show file is complete. The library to pick from,
`app/src/library.json`, is made from QLC+'s fixture definitions by `node engine/make-library.js`.

A fixture that is not there can be made in the patch, and one that is wrong can be changed:

- Give it cells in columns and rows, say where number 1 is and how the others follow, and fill in their
  channels in one go. The picture shows the order. A light that hangs turned around or upside down is set in the patch.
- Or paste the channel list from the manual: `1 Dimmer`, `3-26 RGB`, `8 x RGBW`. Lines such as `0-10 Open` tell
  what the channel above them does. The tables of a manual can be pasted as they are, also when each cell comes
  on a line of its own, and with all modes at once. The editor says what it found before anything is replaced.
- Choose several channels at once to say what they do, which cell they belong to and what their values mean.
- **Try it** sends what you see to one real fixture, cell by cell or a channel at a time. It stops when the
  editor closes, in a blackout, and when the screen is lost.
- **My fixtures** in the menu holds the ones you made, on this computer and for every show. The fixture editor
  keeps a fixture there too, unless you say no. A show has its own copy.
- With StageWire connected, **Send to StageWire** puts a fixture in the fixture library there, for planning in every
  job. Fixtures that others sent can be fetched to this console.
- QLC+ fixture files (`.qxf`) can be opened and saved, with all their modes. The console says what it left out.

Pan, tilt, dimmers, colours, zoom and focus can have a fine channel.

A colour wheel, a prism, focus and channels that do something else (frost, an iris, macros) keep the ranges of
their values, with a name for each. In the fixture editor they are typed in, or pasted from the manual. Each range
of a colour wheel gets its colour, or two for half and half. Then:

- A colour preset turns a wheel to the colour that is nearest, at once and without a fade. On a fixture that also
  mixes colours the wheel stays open. A wheel can be put anywhere by hand, and the next colour takes it back.
- The other channels have encoders of their own, up to 12 on a fixture, that say which range they are in. They
  come with the Beam presets, and the arrow on an encoder lists its ranges. Such a value only goes to fixtures of
  one type, because it means something else on another.
- A channel with a reset or a calibration on it can't be turned. It is set by choosing a range, and the console asks first.

RtMidi, by Gary P. Scavone, has a licence like MIT's. miniaudio, by David Reid, is in the public domain. Both are
downloaded at a fixed commit, too.

QLC+ is Apache 2.0, copyright Heikki Junnila, Massimo Callegari and contributors. None of its code
is copied into this repository. `app/src/library.json` holds names and channel orders from its
fixture library, in another form.
