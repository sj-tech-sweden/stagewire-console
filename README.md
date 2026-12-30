# StageWire Console

A lighting console for Mac and Windows that you can busk with. It works the way dot2 and grandMA3 do: select fixtures, give them
values, store the result on a fader. It sends DMX over the network as sACN or Art-Net, on as many universes as your rig needs. It works by itself, and
it can take the rig from a job in [StageWire](https://github.com/sj-tech-sweden/stagewire).

![The console: groups to the left, the stage in the middle, presets to the right, values and executors below](docs/images/overview.webp)

**[Download the newest build](https://github.com/sj-tech-sweden/stagewire-console/releases/tag/try)** ·
**[Getting started](docs/getting-started.md)** · **[All guides](#guides)**

> **Not tried on real lights yet.** Tests check the DMX that arrives, but nobody has run a show with it. The same goes for a real
> MIDI controller and a real Stream Deck. USB DMX adapters don't work. The app is not signed, so Windows and Mac warn the first
> time you open it, and macOS can block it from the network. [Install it](docs/getting-started.md#1-install-it) says what to do.

It needs Windows 10 (version 1809 or later), Windows 11, or macOS 13 or later.

## How it works

### 1. Say what you have

Add your fixtures from a library of more than 1,700 types, with their address and the truss they hang on. Fixtures that are missing you can make by
pasting the channel list from the manual. → [Patch and output](docs/patch.md)

![The patch, with the form for adding fixtures](docs/images/add-fixtures.webp)

### 2. Select, and set

Tap a group or fixtures on the stage, then a colour, a position or an effect. It goes to the lights at once. Yellow is what you selected, and
red is what you hold yourself. → [Select fixtures and set values](docs/values.md)

![Four moving heads selected and set to blue](docs/images/first-look.webp)

### 3. Store it

Press **Store** and tap an executor. The look is now on a fader. Store again on the same one, and it becomes a list of cues with times
of their own. → [Cues and executors](docs/cues-and-executors.md)

<img src="docs/images/store.webp" width="420" alt="Naming the look Blue wash while storing it in executor 1">

### 4. Play

Run cues with **▶**, and put colours, looks and effects on top with one tap. The latest one you start wins. Effects and fades can follow the
tempo you tap. → [Presets, looks and effects](docs/presets-and-effects.md)

![Executors that are running are green](docs/images/executors.webp)

Change a preset later, and every cue that uses it changes along. At a new venue you correct your positions once.

## Guides

**Start here**

| Guide | What you learn |
|---|---|
| [Getting started](docs/getting-started.md) | Install it, patch a rig, get light, and store your first look |
| [The screen](docs/screen.md) | What everything is, what the colours mean, layouts and more screens |

**Build a show**

| Guide | What you learn |
|---|---|
| [Patch and output](docs/patch.md) | Fixtures, addresses, sACN and Art-Net, the stage, show files |
| [Fixture types](docs/fixture-types.md) | Make a fixture that is not in the library, or correct one |
| [Select fixtures and set values](docs/values.md) | Selecting, spreading, Clear, Highlight, Blind and Undo |
| [Groups, presets, looks and effects](docs/presets-and-effects.md) | The buttons you busk with, effects of your own, fade times |
| [Cues and executors](docs/cues-and-executors.md) | Cue lists, times, tracking, faders and buttons, and which one wins |

**Run a show**

| Guide | What you learn |
|---|---|
| [Show day](docs/show-day.md) | What to check, a page for busking, tempo, lock and park |
| [Troubleshooting](docs/troubleshooting.md) | No light, the wrong light, and other problems |
| [The command line](docs/command-line.md) | Everything you can type |

**Connect more**

| Guide | What you learn |
|---|---|
| [Controllers and other devices](docs/controllers.md) | MIDI faders, Stream Deck with Companion, phones and tablets |
| [Work with StageWire](docs/stagewire.md) | Bring in the rig, send your changes back, and light in the 3D view |
| [Timecode](docs/timecode.md) | Record a show and run it in time with music |

## For developers

[Development](docs/development.md) says how to build, test and release it, and what you need installed. The rules for
changing the code are in [AGENTS.md](AGENTS.md).

## Licences

StageWire Console is under the [MIT licence](LICENSE). What it is made with keeps its own licence:

QLC+ gives the engine for the outputs, and its fixture library. It is Apache 2.0, copyright Heikki Junnila, Massimo Callegari and
contributors. None of its code is copied into this repository. `app/src/library.json` holds names and channel orders from its fixture
library, in another form, and stays under [Apache 2.0](engine/licences/Apache-2.0.txt).

Qt, by The Qt Company and contributors, runs the program that sends the DMX. It is used unmodified under the LGPL, version 3, as
separate files that you can replace. RtMidi, by Gary P. Scavone, has a licence like MIT's. miniaudio, by David Reid, is in the public
domain. QLC+, RtMidi and miniaudio are downloaded at a fixed commit when the program is built.

The app has all the licence texts with it, in its folder `resources/console` (on a Mac `Contents/Resources/console`). `Licences.txt` there says what
is what, with the packages that the screen is made with.
