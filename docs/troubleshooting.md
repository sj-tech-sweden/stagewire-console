# Troubleshooting

**In this guide:** [No light](#no-light) · [The wrong light](#the-wrong-light) · [The app](#the-app) ·
[Controllers and devices](#controllers-and-devices) · [StageWire](#stagewire) · [Report a problem](#report-a-problem)

## No light

Go down this list. The first ones are the most common.

1. **Is the console sending?** The chip at the top is green and says **sACN** or **Art-Net**. If it says **Lights off**, tap it and
   [choose how to send](patch.md#send-dmx).
2. **Is anything on in the console?** The stage shows levels. If they are 0, look at the grand master, blackout and the executor.
3. **Is it the right network?** Choose the network of the DMX node in the same window. Wi-Fi and cable are separate choices.
4. **Is it the right universe?** Universe 1 in the patch is **Art-Net universe 0**.
5. **Does multicast get through?** Type the address of the node under **Only to this address** and try again.
6. **Does the computer allow it?**
   - Mac: **System Settings → Privacy & Security → Local Network**, and switch on StageWire Console. If it is on and still nothing arrives,
     switch it off and on again. macOS sometimes blocks it after a restart.
   - Windows: allow StageWire Console through the firewall, for the kind of network you are on.
7. **Is the fixture set as in the patch?** The same address and the same mode.

USB DMX adapters are not supported. You need a node for sACN or Art-Net.

## The wrong light

| What you see | Try |
|---|---|
| Colours are mixed up, or the head does strange things | The mode in the patch is not the one on the fixture. Change it with **Change type** |
| Every fixture is one step off | The address in the patch, or on the fixture |
| Pan or tilt goes the wrong way | [Turn it around](patch.md#change-fixtures) in the patch |
| A colour preset does nothing on a head with a colour wheel | [Give the wheel its colours](fixture-types.md#colour-wheels-and-other-ranges) |
| The light doesn't follow an executor | You hold a value: press **Clear** twice. Or the fixture is parked |
| An executor went off by itself | Later ones took over all it did. [That can be switched off](cues-and-executors.md#who-wins) |
| A change in one cue changed later ones | That is [tracking](cues-and-executors.md#tracking). Undo, and tick **Only this cue** |

## The app

**The computer won't open it.** It is not signed yet. See [Install it](getting-started.md#1-install-it).

**"The lighting engine did not start".** Another program may use port 7790. The message says where the log is.

**"Show not saved" at the top.** The disk is full, or the console may not write there. Tap the message and save to a file at once.

**"The last show can't be read".** The console opened the show from the last good start, and kept the damaged one beside it as
`show.damaged.json`. Open your own copy with **⋮ → Open a show file** if you have one.

**Where the show is kept:**

| | Folder |
|---|---|
| Mac | `~/Library/Application Support/StageWire Console/show` |
| Windows | `%APPDATA%\StageWire Console\show` |

Shows that made place for another one are in the folder `earlier` there.

## Controllers and devices

| What you see | Try |
|---|---|
| The MIDI controller says **Taken** | Another program uses it. Close that one, and it works a moment later |
| The X-Touch Compact works, but nothing lights up or moves | Another **MIDI channel** in the window for MIDI controllers |
| A fader does nothing at first | Without motors it takes over when it passes the level on the screen |
| A phone can't open the address | It has to be on the network you chose. Allow the console through the firewall |
| "That code does not work any more" | A code works once, for five minutes. Press **Add a device** again |
| Sound timecode has no level on a Mac | Allow the microphone for StageWire Console, under **Privacy & Security** |

## StageWire

| What you see | Try |
|---|---|
| It does not connect | The address should be the one you use in the browser. Update StageWire if it is an old version |
| My changes are not sent | Your account has to be a manager or an admin, and StageWire a version that can take them |
| The 3D view stays dark | Turn on **Live light** there. Your account has to be a manager or an admin |
| The 3D view says that a fixture has no 3D layout | Open **⋮ → StageWire** in the console and press **Send to StageWire** or **Sync** |
| A fixture has no channels | Choose its type in the patch |

## Report a problem

[Make an issue](https://github.com/sj-tech-sweden/stagewire-console/issues). Say what you did, what you expected and what happened, and add your
show file if you can. The show file holds the whole rig and all cues, so leave it out if those are private.
